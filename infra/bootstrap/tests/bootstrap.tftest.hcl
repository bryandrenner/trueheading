# Plans the bootstrap against a mocked AWS provider, so these run offline, with
# no AWS credentials.

mock_provider "aws" {
  mock_data "aws_iam_openid_connect_provider" {
    defaults = {
      arn = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
    }
  }

  # Otherwise the mock renders each policy document as a random string, which
  # the resources that use them reject as invalid JSON. The tests check the
  # documents' statements instead.
  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{}"
    }
  }
}

variables {
  aws_account_id        = "123456789012"
  environment           = "dev"
  github_subject_prefix = "repo:example-owner@123/example-repository@456"
  region                = "us-east-1"
  state_bucket          = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase      = "a-test-passphrase-of-adequate-length"
}

run "lets_only_the_main_branch_assume_the_deploy_role" {
  command = plan

  assert {
    condition = toset(one([
      for condition in data.aws_iam_policy_document.deploy_trust.statement[0].condition :
      condition.values if condition.variable == "token.actions.githubusercontent.com:sub"
    ])) == toset(["repo:example-owner@123/example-repository@456:ref:refs/heads/main"])
    error_message = "The deploy role should trust only workflow runs on the repository's main branch."
  }

  assert {
    condition = toset(one([
      for condition in data.aws_iam_policy_document.deploy_trust.statement[0].condition :
      condition.values if condition.variable == "token.actions.githubusercontent.com:aud"
    ])) == toset(["sts.amazonaws.com"])
    error_message = "The deploy role should trust only tokens meant for AWS STS."
  }
}

run "trusts_the_accounts_existing_github_oidc_provider" {
  command = plan

  assert {
    condition = toset(one([
      for principal in data.aws_iam_policy_document.deploy_trust.statement[0].principals :
      principal.identifiers if principal.type == "Federated"
    ])) == toset(["arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"])
    error_message = "The deploy role should trust the GitHub OIDC provider that the account already has."
  }
}

run "scopes_the_deploy_roles_permissions_to_the_environment" {
  command = plan

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.deploy.statement :
      statement.resources if statement.resources != toset(["*"])
      ])) == toset([
      "arn:aws:ecr:us-east-1:123456789012:repository/b2c-starter-*",
      "arn:aws:ecs:us-east-1:123456789012:task-definition/b2c-starter-dev-*:*",
      "arn:aws:ecs:us-east-1:123456789012:task-definition/b2c-starter-dev-db-migrator:*",
      "arn:aws:ecs:us-east-1:123456789012:task/b2c-starter-dev/*",
      "arn:aws:ecs:us-east-1:123456789012:service/b2c-starter-dev/*",
      "arn:aws:iam::123456789012:role/b2c-starter-dev-*-task-execution",
    ])
    error_message = "The deploy role should reach only the product's registries, and the environment's task definitions, tasks, services, and task execution roles."
  }

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.deploy.statement :
      statement.actions if statement.resources == toset(["*"])
      ])) == toset([
      "ec2:DescribeSecurityGroups",
      "ec2:DescribeSubnets",
      "ec2:DescribeVpcs",
      "ecr:GetAuthorizationToken",
      "ecs:DescribeTaskDefinition",
      "ecs:RegisterTaskDefinition",
    ])
    error_message = "Only the actions that can't be scoped to a resource should apply to every resource."
  }
}

run "lets_the_deploy_role_run_only_the_db_migrator_in_the_environments_cluster" {
  command = plan

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.deploy.statement :
      statement.resources if contains(statement.actions, "ecs:RunTask")
    ])) == toset(["arn:aws:ecs:us-east-1:123456789012:task-definition/b2c-starter-dev-db-migrator:*"])
    error_message = "The deploy role should run no task definition but the DB migrator's."
  }

  assert {
    condition = alltrue([
      for statement in data.aws_iam_policy_document.deploy.statement :
      anytrue([
        for condition in statement.condition :
        condition.variable == "ecs:cluster" && toset(condition.values) == toset(["arn:aws:ecs:us-east-1:123456789012:cluster/b2c-starter-dev"])
      ])
      if contains(statement.actions, "ecs:RunTask")
    ])
    error_message = "The deploy role should run tasks only in the environment's cluster."
  }
}

run "lets_the_deploy_role_pass_task_execution_roles_only_to_ecs_tasks" {
  command = plan

  assert {
    condition = toset([
      for action in flatten([for statement in data.aws_iam_policy_document.deploy.statement : statement.actions]) :
      action if startswith(action, "iam:")
    ]) == toset(["iam:PassRole"])
    error_message = "The deploy role should have no IAM permission but passing roles."
  }

  assert {
    condition = alltrue([
      for statement in data.aws_iam_policy_document.deploy.statement :
      anytrue([
        for condition in statement.condition :
        condition.variable == "iam:PassedToService" && toset(condition.values) == toset(["ecs-tasks.amazonaws.com"])
      ])
      if contains(statement.actions, "iam:PassRole")
    ])
    error_message = "The deploy role should pass roles only to ECS tasks."
  }
}

run "holds_the_deploy_role_to_its_declared_policy" {
  command = plan

  assert {
    condition     = aws_iam_role_policies_exclusive.deploy.policy_names == toset(["deploy"])
    error_message = "The deploy role should have only the policy declared here."
  }
}

run "accepts_a_subject_prefix_without_immutable_ids" {
  command = plan

  variables {
    github_subject_prefix = "repo:example-owner/example-repository"
  }

  assert {
    condition = toset(one([
      for condition in data.aws_iam_policy_document.deploy_trust.statement[0].condition :
      condition.values if condition.variable == "token.actions.githubusercontent.com:sub"
    ])) == toset(["repo:example-owner/example-repository:ref:refs/heads/main"])
    error_message = "The deploy role should trust a repository without immutable subjects by its name alone."
  }
}

run "rejects_a_repository_name_without_the_subject_prefix" {
  command = plan

  variables {
    github_subject_prefix = "example-owner/example-repository"
  }

  expect_failures = [var.github_subject_prefix]
}

run "rejects_a_malformed_account_id" {
  command = plan

  variables {
    aws_account_id = "REPLACE_WITH_THE_DEV_ACCOUNT_ID"
  }

  expect_failures = [var.aws_account_id]
}

run "rejects_a_short_state_passphrase" {
  command = plan

  variables {
    state_passphrase = "too-short"
  }

  expect_failures = [var.state_passphrase]
}
