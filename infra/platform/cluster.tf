# The cluster that runs every deployable's service, and the one-off tasks, such
# as the database migrator, on Fargate.

resource "aws_ecs_cluster" "main" {
  name = local.name_prefix

  # Telemetry goes to the self-hosted Grafana stack (see the technical spec),
  # so CloudWatch's per-metric charges would buy nothing. Set explicitly, since
  # the account's default may differ.
  setting {
    name  = "containerInsights"
    value = "disabled"
  }
}

resource "aws_ecs_cluster_capacity_providers" "main" {
  capacity_providers = ["FARGATE"]
  cluster_name       = aws_ecs_cluster.main.name

  default_capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 1
  }
}

# Lets ECS assume each deployable's task execution role, only for this
# account's tasks.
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
