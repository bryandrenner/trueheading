# The API's service, behind the internal load balancer, so that it's reachable
# only from inside the VPC, such as from the web client's BFF. The public `api.`
# host arrives with personal API keys (see docs/upcoming-epics.md).
#
# OpenTofu owns the service and its task definition's shape, such as its
# resources, ports, roles, and logging. The deploy workflow owns which image
# runs: each rollout registers a revision of the family's latest task
# definition with only the image changed, then points the service at it. So
# the service ignores changes to its task definition here, and a change to the
# shape reaches the service with the next rollout.

# What ECS needs to start the tasks: to pull the image, to read its database role's
# credentials, and to send the tasks' output to their log group. The tasks themselves get no role, since the API
# calls no AWS APIs yet.
data "aws_iam_policy_document" "api_task_execution" {
  statement {
    # ECR's authorization token isn't scoped to a repository.
    actions   = ["ecr:GetAuthorizationToken"]
    effect    = "Allow"
    resources = ["*"]
  }

  statement {
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:GetDownloadUrlForLayer",
    ]
    effect    = "Allow"
    resources = [aws_ecr_repository.api.arn]
  }

  statement {
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    effect    = "Allow"
    resources = ["${aws_cloudwatch_log_group.api.arn}:*"]
  }

  # Encrypted with Secrets Manager's AWS-managed key, which needs no permission
  # of its own.
  statement {
    actions   = ["secretsmanager:GetSecretValue"]
    effect    = "Allow"
    resources = [data.aws_secretsmanager_secret.api_role.arn]
  }
}

# Lets ECS assume the task execution role, only for this account's tasks.
data "aws_iam_policy_document" "ecs_tasks_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    effect  = "Allow"

    principals {
      identifiers = ["ecs-tasks.amazonaws.com"]
      type        = "Service"
    }

    condition {
      test     = "StringEquals"
      values   = [var.aws_account_id]
      variable = "aws:SourceAccount"
    }
  }
}

# Where the tasks' output goes, so that a failed rollout can be diagnosed,
# until the Grafana stack receives each host's telemetry.
resource "aws_cloudwatch_log_group" "api" {
  name              = "/ecs/${local.name_prefix}-${local.api.name}"
  retention_in_days = 7
}

resource "aws_ecs_service" "api" {
  # The target group must be attached to the load balancer, by the listener
  # rule, before the service can register tasks in it.
  depends_on = [aws_lb_listener_rule.api]

  cluster         = data.aws_ecs_cluster.main.arn
  desired_count   = 1
  name            = "${local.name_prefix}-${local.api.name}"
  task_definition = aws_ecs_task_definition.api.arn

  # Tags each task with the service's tags, so the budget counts its cost by
  # the `Project` tag.
  enable_ecs_managed_tags = true
  propagate_tags          = "SERVICE"

  capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 1
  }

  # A rollout whose tasks keep failing to start, or to pass the load
  # balancer's health check, is stopped, and the service rolls back to the
  # last version that completed, which keeps serving throughout. So a rollout
  # completes only once the API reports healthy.
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  load_balancer {
    container_name   = local.api.name
    container_port   = local.api.port
    target_group_arn = aws_lb_target_group.api.arn
  }

  network_configuration {
    assign_public_ip = false
    security_groups  = [aws_security_group.api.id]
    subnets          = data.aws_subnets.private.ids
  }

  lifecycle {
    ignore_changes = [task_definition]
  }
}

# The shape of the task, which the deploy workflow copies for each rollout.
# Its image is a placeholder tag, which no build pushes, so until the first
# rollout after this configuration is applied, the service's tasks fail to
# start. So applying this configuration is followed by a rollout (see
# docs/engineering/how-tos/infrastructure.md).
resource "aws_ecs_task_definition" "api" {
  cpu                      = 256
  execution_role_arn       = aws_iam_role.api_task_execution.arn
  family                   = "${local.name_prefix}-${local.api.name}"
  memory                   = 512
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([
    {
      essential = true
      image     = "${aws_ecr_repository.api.repository_url}:not-yet-deployed"
      name      = local.api.name

      # The API refuses to start without a name for its telemetry, or the
      # connection string. It leaves `ASPNETCORE_ENVIRONMENT` unset, so it runs as
      # Production, and sends HSTS.
      #
      # `SSL Mode=Require`, since RDS refuses connections without TLS. It doesn't
      # check who signed RDS's certificate, which would need RDS's certificate
      # bundle in the image; the connection stays inside the VPC. The chiseled
      # image has no GSS library, so without the last setting, Npgsql logs a
      # misleading error looking for it.
      environment = [
        {
          name  = "ConnectionStrings__database"
          value = "Host=${data.aws_db_instance.main.address};Port=${local.database_port};Database=${data.aws_db_instance.main.db_name};SSL Mode=Require;GSS Encryption Mode=Disable"
        },
        {
          name  = "OTEL_SERVICE_NAME"
          value = local.api.name
        },
      ]

      # The role that isn't the schema's owner, so that row-level security applies
      # to it, rather than the master user. Npgsql reads these by these standard
      # names, so nothing has to join them into the connection string. ECS reads
      # them when each task starts, so a new password reaches the API with its next
      # rollout.
      secrets = [
        {
          name      = "PGPASSWORD"
          valueFrom = "${data.aws_secretsmanager_secret.api_role.arn}:password::"
        },
        {
          name      = "PGUSER"
          valueFrom = "${data.aws_secretsmanager_secret.api_role.arn}:username::"
        },
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.api.name
          awslogs-region        = var.region
          awslogs-stream-prefix = local.api.name
        }
      }

      portMappings = [
        {
          containerPort = local.api.port
          protocol      = "tcp"
        }
      ]
    }
  ])

  # The deploy workflow builds images on x86-64 runners, and refuses to push
  # any other architecture (see tools/commands/src/push-image.ts).
  runtime_platform {
    cpu_architecture        = "X86_64"
    operating_system_family = "LINUX"
  }
}

# Named with the `-task-execution` suffix, which the deploy role may pass to
# ECS (see infra/bootstrap/deploy_permissions.tf).
resource "aws_iam_role" "api_task_execution" {
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
  description        = "Lets ECS start the API tasks in the ${var.environment} environment."
  name               = "${local.name_prefix}-${local.api.name}-task-execution"
}

resource "aws_iam_role_policy" "api_task_execution" {
  name   = "task-execution"
  policy = data.aws_iam_policy_document.api_task_execution.json
  role   = aws_iam_role.api_task_execution.id
}

# The API is the internal load balancer's only host, so it gets every request.
# A second internal host would need names to route by, such as from a private
# hosted zone.
resource "aws_lb_listener_rule" "api" {
  listener_arn = aws_lb_listener.internal_http.arn
  priority     = 100

  action {
    target_group_arn = aws_lb_target_group.api.arn
    type             = "forward"
  }

  condition {
    path_pattern {
      values = ["/*"]
    }
  }
}

resource "aws_lb_target_group" "api" {
  # The API's requests are short, so a stopping task needn't drain for long.
  deregistration_delay = 30
  port                 = local.api.port
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = data.aws_vpc.main.id

  # Unnamed, since a name would exceed the 32 characters that target groups
  # allow, and would keep a replacement from being created before the original
  # is destroyed.
  tags = {
    Name = "${local.name_prefix}-${local.api.name}"
  }

  # `/health`, rather than `/alive`, so that a task that can't reach a
  # dependency, such as the database, never takes requests, and fails its
  # rollout. The chiseled image has no shell, so the load balancer's check is
  # the only one; the task definition has none of its own.
  health_check {
    healthy_threshold   = 2
    interval            = 10
    matcher             = "200"
    path                = "/health"
    timeout             = 5
    unhealthy_threshold = 3
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Lets the internal load balancer reach the tasks, the tasks reach ECR, Secrets
# Manager, and CloudWatch Logs, through the NAT gateway and the S3 gateway endpoint, and the
# tasks reach the database.
resource "aws_security_group" "api" {
  # EC2 rejects an apostrophe, among other characters, in a security group's
  # description, and replaces the group to change it.
  description = "API tasks in the ${var.environment} environment."
  name        = "${local.name_prefix}-${local.api.name}"
  vpc_id      = data.aws_vpc.main.id
}

resource "aws_vpc_security_group_egress_rule" "internal_load_balancer_to_api" {
  description                  = "HTTP to the API tasks."
  from_port                    = local.api.port
  ip_protocol                  = "tcp"
  referenced_security_group_id = aws_security_group.api.id
  security_group_id            = aws_security_group.internal_load_balancer.id
  to_port                      = local.api.port
}

resource "aws_vpc_security_group_egress_rule" "api_https" {
  cidr_ipv4         = "0.0.0.0/0"
  description       = "HTTPS to AWS services, such as ECR and CloudWatch Logs."
  from_port         = 443
  ip_protocol       = "tcp"
  security_group_id = aws_security_group.api.id
  to_port           = 443
}

resource "aws_vpc_security_group_egress_rule" "api_to_database" {
  description                  = "PostgreSQL to the database."
  from_port                    = local.database_port
  ip_protocol                  = "tcp"
  referenced_security_group_id = data.aws_security_group.database.id
  security_group_id            = aws_security_group.api.id
  to_port                      = local.database_port
}

# On the database's security group, but here, since it's the API that needs it,
# so that deleting the API deletes its access too.
resource "aws_vpc_security_group_ingress_rule" "database_from_api" {
  description                  = "PostgreSQL from the API tasks."
  from_port                    = local.database_port
  ip_protocol                  = "tcp"
  referenced_security_group_id = aws_security_group.api.id
  security_group_id            = data.aws_security_group.database.id
  to_port                      = local.database_port
}

resource "aws_vpc_security_group_ingress_rule" "api_from_internal_load_balancer" {
  description                  = "HTTP from the internal load balancer."
  from_port                    = local.api.port
  ip_protocol                  = "tcp"
  referenced_security_group_id = aws_security_group.internal_load_balancer.id
  security_group_id            = aws_security_group.api.id
  to_port                      = local.api.port
}
