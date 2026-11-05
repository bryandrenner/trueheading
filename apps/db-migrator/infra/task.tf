# The DB migrator's one-off task, which applies the migrations and exits. The
# deploy workflow runs it before rolling out anything else, and stops if it fails,
# so new code never runs against an old schema.
#
# OpenTofu owns the task definition's shape, such as its resources, roles, settings,
# and logging. The deploy workflow owns which image runs: each run registers a
# revision of the family's latest task definition with only the image changed.

# What ECS needs to start the tasks: to pull the image, to read the database's
# credentials and those of the API's and the identity host's roles, and to send the
# tasks' output to their log group. The tasks themselves get no role, since the
# migrator calls no AWS APIs.
data "aws_iam_policy_document" "db_migrator_task_execution" {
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
    resources = [aws_ecr_repository.db_migrator.arn]
  }

  statement {
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    effect    = "Allow"
    resources = ["${aws_cloudwatch_log_group.db_migrator.arn}:*"]
  }

  # Encrypted with Secrets Manager's AWS-managed key, which needs no permission
  # of its own.
  statement {
    actions = ["secretsmanager:GetSecretValue"]
    effect  = "Allow"
    resources = [
      local.master_user_secret_arn,
      data.aws_secretsmanager_secret.api_role.arn,
      data.aws_secretsmanager_secret.identity_role.arn,
    ]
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

# Where the tasks' output goes, so that a failed migration can be diagnosed.
resource "aws_cloudwatch_log_group" "db_migrator" {
  name              = "/ecs/${local.name_prefix}-${local.db_migrator_name}"
  retention_in_days = 7
}

# The shape of the task, which the deploy workflow copies for each run. Its image
# is a placeholder tag, which no build pushes.
resource "aws_ecs_task_definition" "db_migrator" {
  cpu                      = 256
  execution_role_arn       = aws_iam_role.db_migrator_task_execution.arn
  family                   = "${local.name_prefix}-${local.db_migrator_name}"
  memory                   = 512
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([
    {
      essential = true
      image     = "${aws_ecr_repository.db_migrator.repository_url}:not-yet-deployed"
      name      = local.db_migrator_name

      # The migrator refuses to start without a name for its telemetry, or either
      # connection string. The identity database's is on the same instance, and the
      # migrator creates it if it doesn't exist.
      #
      # `SSL Mode=Require`, since RDS refuses connections without TLS. It doesn't
      # check who signed RDS's certificate, which would need RDS's certificate
      # bundle in the image; the connection stays inside the VPC. The chiseled
      # image has no GSS library, so without the last setting, Npgsql logs a
      # misleading error looking for it.
      environment = [
        {
          name  = "OTEL_SERVICE_NAME"
          value = local.db_migrator_name
        },
        {
          name  = "ConnectionStrings__database"
          value = "Host=${data.aws_db_instance.main.address};Port=${data.aws_db_instance.main.port};Database=${data.aws_db_instance.main.db_name};SSL Mode=Require;GSS Encryption Mode=Disable"
        },
        {
          name  = "ConnectionStrings__identityDatabase"
          value = "Host=${data.aws_db_instance.main.address};Port=${data.aws_db_instance.main.port};Database=${local.identity_database_name};SSL Mode=Require;GSS Encryption Mode=Disable"
        },
      ]

      # ECS reads these when each task starts, so a task always gets the current
      # password, though RDS rotates it. Npgsql reads them by these standard names,
      # so nothing has to join them into the connection string, which a password's
      # characters could break. Since this is the master user, keep this task
      # one-off: a long-running host would hold on to a rotated password.
      #
      # The API's and the identity host's roles go by the names that the migrator's
      # options read, since it creates those roles, and gives them those passwords, on
      # each run.
      secrets = [
        {
          name      = "ApiDatabaseRole__Password"
          valueFrom = "${data.aws_secretsmanager_secret.api_role.arn}:password::"
        },
        {
          name      = "ApiDatabaseRole__Username"
          valueFrom = "${data.aws_secretsmanager_secret.api_role.arn}:username::"
        },
        {
          name      = "IdentityDatabaseRole__Password"
          valueFrom = "${data.aws_secretsmanager_secret.identity_role.arn}:password::"
        },
        {
          name      = "IdentityDatabaseRole__Username"
          valueFrom = "${data.aws_secretsmanager_secret.identity_role.arn}:username::"
        },
        {
          name      = "PGPASSWORD"
          valueFrom = "${local.master_user_secret_arn}:password::"
        },
        {
          name      = "PGUSER"
          valueFrom = "${local.master_user_secret_arn}:username::"
        },
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.db_migrator.name
          awslogs-region        = var.region
          awslogs-stream-prefix = local.db_migrator_name
        }
      }
    }
  ])

  # The deploy workflow builds images on x86-64 runners, and refuses to push any
  # other architecture (see tools/commands/src/push-image.ts).
  runtime_platform {
    cpu_architecture        = "X86_64"
    operating_system_family = "LINUX"
  }
}

# Named with the `-task-execution` suffix, which the deploy role may pass to ECS
# (see infra/bootstrap/deploy_permissions.tf).
resource "aws_iam_role" "db_migrator_task_execution" {
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
  description        = "Lets ECS start the DB migrator tasks in the ${var.environment} environment."
  name               = "${local.name_prefix}-${local.db_migrator_name}-task-execution"
}

resource "aws_iam_role_policy" "db_migrator_task_execution" {
  name   = "task-execution"
  policy = data.aws_iam_policy_document.db_migrator_task_execution.json
  role   = aws_iam_role.db_migrator_task_execution.id
}

# Lets the tasks reach ECR, Secrets Manager, and CloudWatch Logs, through the NAT
# gateway and the S3 gateway endpoint, and reach the database. Nothing connects to
# them, so the group has no ingress rules. The deploy workflow finds it by this name.
resource "aws_security_group" "db_migrator" {
  # EC2 rejects an apostrophe, among other characters, in a security group's
  # description, and replaces the group to change it.
  description = "DB migrator tasks in the ${var.environment} environment."
  name        = "${local.name_prefix}-${local.db_migrator_name}"
  vpc_id      = data.aws_vpc.main.id
}

resource "aws_vpc_security_group_egress_rule" "db_migrator_https" {
  cidr_ipv4         = "0.0.0.0/0"
  description       = "HTTPS to AWS services, such as ECR and Secrets Manager."
  from_port         = 443
  ip_protocol       = "tcp"
  security_group_id = aws_security_group.db_migrator.id
  to_port           = 443
}

resource "aws_vpc_security_group_egress_rule" "db_migrator_to_database" {
  description                  = "PostgreSQL to the database."
  from_port                    = data.aws_db_instance.main.port
  ip_protocol                  = "tcp"
  referenced_security_group_id = data.aws_security_group.database.id
  security_group_id            = aws_security_group.db_migrator.id
  to_port                      = data.aws_db_instance.main.port
}

# On the database's security group, but here, since it's the DB migrator that needs
# it, so that deleting the DB migrator deletes its access too.
resource "aws_vpc_security_group_ingress_rule" "database_from_db_migrator" {
  description                  = "PostgreSQL from the DB migrator tasks."
  from_port                    = data.aws_db_instance.main.port
  ip_protocol                  = "tcp"
  referenced_security_group_id = aws_security_group.db_migrator.id
  security_group_id            = data.aws_security_group.database.id
  to_port                      = data.aws_db_instance.main.port
}
