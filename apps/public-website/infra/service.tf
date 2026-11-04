# The public website's service, behind the load balancer at the base domain.
#
# OpenTofu owns the service and its task definition's shape, such as its
# resources, ports, roles, and logging. The deploy workflow owns which image
# runs: each rollout registers a revision of the family's latest task
# definition with only the image changed, then points the service at it. So
# the service ignores changes to its task definition here, and a change to the
# shape reaches the service with the next rollout.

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

# What ECS needs to start the tasks: to pull the image, and to send the tasks'
# output to their log group. The tasks themselves get no role, since nginx
# calls no AWS APIs.
data "aws_iam_policy_document" "public_website_task_execution" {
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
    resources = [aws_ecr_repository.public_website.arn]
  }

  statement {
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    effect    = "Allow"
    resources = ["${aws_cloudwatch_log_group.public_website.arn}:*"]
  }
}

# Where the tasks' output goes, so that a failed rollout can be diagnosed,
# until the Grafana stack receives each host's telemetry.
resource "aws_cloudwatch_log_group" "public_website" {
  name              = "/ecs/${local.name_prefix}-${local.public_website.name}"
  retention_in_days = 7
}

resource "aws_ecs_service" "public_website" {
  # The target group must be attached to the load balancer, by the listener
  # rule, before the service can register tasks in it.
  depends_on = [aws_lb_listener_rule.public_website]

  cluster         = data.aws_ecs_cluster.main.arn
  desired_count   = 1
  name            = "${local.name_prefix}-${local.public_website.name}"
  task_definition = aws_ecs_task_definition.public_website.arn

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
  # last version that completed, which keeps serving throughout.
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  load_balancer {
    container_name   = local.public_website.name
    container_port   = local.public_website.port
    target_group_arn = aws_lb_target_group.public_website.arn
  }

  network_configuration {
    assign_public_ip = false
    security_groups  = [aws_security_group.public_website.id]
    subnets          = data.aws_subnets.private.ids
  }

  lifecycle {
    ignore_changes = [task_definition]
  }
}

# The shape of the task, which the deploy workflow copies for each rollout.
# Its image is a placeholder tag, which no build pushes, so until the first
# rollout after this configuration is applied, the service's tasks fail to
# start, and the base domain answers with a 503. So applying this configuration
# is followed by a rollout (see docs/engineering/how-tos/infrastructure.md).
resource "aws_ecs_task_definition" "public_website" {
  cpu                      = 256
  execution_role_arn       = aws_iam_role.public_website_task_execution.arn
  family                   = "${local.name_prefix}-${local.public_website.name}"
  memory                   = 512
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([
    {
      essential = true
      image     = "${aws_ecr_repository.public_website.repository_url}:not-yet-deployed"
      name      = local.public_website.name

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.public_website.name
          awslogs-region        = var.region
          awslogs-stream-prefix = local.public_website.name
        }
      }

      portMappings = [
        {
          containerPort = local.public_website.port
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
resource "aws_iam_role" "public_website_task_execution" {
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
  description        = "Lets ECS start the public website tasks in the ${var.environment} environment."
  name               = "${local.name_prefix}-${local.public_website.name}-task-execution"
}

resource "aws_iam_role_policy" "public_website_task_execution" {
  name   = "task-execution"
  policy = data.aws_iam_policy_document.public_website_task_execution.json
  role   = aws_iam_role.public_website_task_execution.id
}

# With no priority, so the provider takes the next free one. Every deployable's
# rule on this listener comes from its own configuration, so nothing would catch
# two choosing the same one before an apply. Each rule matches its own host, so
# their order doesn't matter.
resource "aws_lb_listener_rule" "public_website" {
  listener_arn = data.aws_lb_listener.https.arn

  action {
    target_group_arn = aws_lb_target_group.public_website.arn
    type             = "forward"
  }

  condition {
    host_header {
      values = [var.base_domain]
    }
  }
}

resource "aws_lb_target_group" "public_website" {
  # The site is static, and its requests are short, so a stopping task needn't
  # drain for long.
  deregistration_delay = 30
  port                 = local.public_website.port
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = data.aws_vpc.main.id

  # Unnamed, since a name would exceed the 32 characters that target groups
  # allow, and would keep a replacement from being created before the original
  # is destroyed.
  tags = {
    Name = "${local.name_prefix}-${local.public_website.name}"
  }

  health_check {
    healthy_threshold   = 2
    interval            = 10
    matcher             = "200"
    path                = "/"
    timeout             = 5
    unhealthy_threshold = 3
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Lets the load balancer reach the tasks, and the tasks reach ECR and
# CloudWatch Logs, through the NAT gateway and the S3 gateway endpoint.
resource "aws_security_group" "public_website" {
  # EC2 rejects an apostrophe, among other characters, in a security group's
  # description, and replaces the group to change it.
  description = "Public website tasks in the ${var.environment} environment."
  name        = "${local.name_prefix}-${local.public_website.name}"
  vpc_id      = data.aws_vpc.main.id
}

# On the platform's security group, but here, since only this deployable needs
# it, and it goes when this deployable does.
resource "aws_vpc_security_group_egress_rule" "load_balancer_to_public_website" {
  description                  = "HTTP to the public website tasks."
  from_port                    = local.public_website.port
  ip_protocol                  = "tcp"
  referenced_security_group_id = aws_security_group.public_website.id
  security_group_id            = data.aws_security_group.load_balancer.id
  to_port                      = local.public_website.port
}

resource "aws_vpc_security_group_egress_rule" "public_website_https" {
  cidr_ipv4         = "0.0.0.0/0"
  description       = "HTTPS to AWS services, such as ECR and CloudWatch Logs."
  from_port         = 443
  ip_protocol       = "tcp"
  security_group_id = aws_security_group.public_website.id
  to_port           = 443
}

resource "aws_vpc_security_group_ingress_rule" "public_website_from_load_balancer" {
  description                  = "HTTP from the load balancer."
  from_port                    = local.public_website.port
  ip_protocol                  = "tcp"
  referenced_security_group_id = data.aws_security_group.load_balancer.id
  security_group_id            = aws_security_group.public_website.id
  to_port                      = local.public_website.port
}
