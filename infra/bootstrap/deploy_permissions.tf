# What the deploy workflow may do, and nothing more: push each deployable's
# image, register task definitions, run the DB migrator's one-off task, and roll
# out the environment's services.
# Each statement is scoped to the environment's own resources, by the names
# that each deployable's configuration gives them, since nothing else limits
# the role (see docs/engineering/proposals/account-split-plan.md).

data "aws_iam_policy_document" "deploy" {
  statement {
    sid = "SignInToEcr"
    # ECR's authorization token isn't scoped to a repository.
    actions   = ["ecr:GetAuthorizationToken"]
    effect    = "Allow"
    resources = ["*"]
  }

  # Each registry is named for its image alone (see the technical spec), so
  # it's matched by the product's prefix, without the environment's name.
  statement {
    sid = "PushImages"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:DescribeImages",
      "ecr:DescribeRepositories",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    effect    = "Allow"
    resources = ["arn:aws:ecr:${var.region}:${var.aws_account_id}:repository/b2c-starter-*"]
  }

  statement {
    sid = "RegisterTaskDefinitions"
    # Neither action can be scoped to a task definition.
    actions = [
      "ecs:DescribeTaskDefinition",
      "ecs:RegisterTaskDefinition",
    ]
    effect    = "Allow"
    resources = ["*"]
  }

  # The workflow tags each task definition it registers, so that it's found,
  # and removed, with the environment's other resources.
  statement {
    sid       = "TagRegisteredTaskDefinitions"
    actions   = ["ecs:TagResource"]
    effect    = "Allow"
    resources = ["arn:aws:ecs:${var.region}:${var.aws_account_id}:task-definition/${local.name_prefix}-*:*"]

    condition {
      test     = "StringEquals"
      values   = ["RegisterTaskDefinition"]
      variable = "ecs:CreateAction"
    }
  }

  statement {
    sid = "RollOutServices"
    actions = [
      "ecs:DescribeServices",
      "ecs:UpdateService",
    ]
    effect    = "Allow"
    resources = ["arn:aws:ecs:${var.region}:${var.aws_account_id}:service/${local.name_prefix}/*"]
  }

  # The workflow finds the DB migrator's subnets and security group by name. These
  # only read, and can't be scoped to a resource.
  statement {
    sid = "FindTaskNetwork"
    actions = [
      "ec2:DescribeSecurityGroups",
      "ec2:DescribeSubnets",
      "ec2:DescribeVpcs",
    ]
    effect    = "Allow"
    resources = ["*"]
  }

  # Only the DB migrator's task definition, and only in the environment's cluster.
  statement {
    sid       = "RunDbMigrator"
    actions   = ["ecs:RunTask"]
    effect    = "Allow"
    resources = ["arn:aws:ecs:${var.region}:${var.aws_account_id}:task-definition/${local.name_prefix}-db-migrator:*"]

    condition {
      test     = "ArnEquals"
      values   = ["arn:aws:ecs:${var.region}:${var.aws_account_id}:cluster/${local.name_prefix}"]
      variable = "ecs:cluster"
    }
  }

  # To wait for the task, and to stop one that overruns, so that it doesn't hold
  # the migrations' lock against the next rollout.
  statement {
    sid = "WatchTasks"
    actions = [
      "ecs:DescribeTasks",
      "ecs:StopTask",
    ]
    effect    = "Allow"
    resources = ["arn:aws:ecs:${var.region}:${var.aws_account_id}:task/${local.name_prefix}/*"]
  }

  # The workflow has the task carry its task definition's tags, so the budget
  # counts its cost by the `Project` tag.
  statement {
    sid       = "TagRunTasks"
    actions   = ["ecs:TagResource"]
    effect    = "Allow"
    resources = ["arn:aws:ecs:${var.region}:${var.aws_account_id}:task/${local.name_prefix}/*"]

    condition {
      test     = "StringEquals"
      values   = ["RunTask"]
      variable = "ecs:CreateAction"
    }
  }

  # A task definition names the role that ECS uses to start its tasks, so
  # registering one, or running one, passes that role. Only the deployables' task execution
  # roles may be passed, and only to ECS tasks.
  statement {
    sid       = "PassTaskExecutionRoles"
    actions   = ["iam:PassRole"]
    effect    = "Allow"
    resources = ["arn:aws:iam::${var.aws_account_id}:role/${local.name_prefix}-*-task-execution"]

    condition {
      test     = "StringEquals"
      values   = ["ecs-tasks.amazonaws.com"]
      variable = "iam:PassedToService"
    }
  }
}

resource "aws_iam_role_policy" "deploy" {
  name   = "deploy"
  policy = data.aws_iam_policy_document.deploy.json
  role   = aws_iam_role.deploy.name
}
