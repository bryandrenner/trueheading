# Plans the bootstrap against a mocked AWS provider, so these run offline, with
# no AWS credentials.

mock_provider "aws" {}

variables {
  aws_account_id    = "123456789012"
  environment       = "dev"
  github_repository = "example-owner/example-repository"
  region            = "us-east-1"
  state_passphrase  = "a-test-passphrase-of-adequate-length"
}

run "names_the_state_bucket_for_the_environment_and_account" {
  command = plan

  assert {
    condition     = aws_s3_bucket.state.bucket == "starter-repository-dev-opentofu-state-123456789012"
    error_message = "The state bucket's name should hold the environment and the account ID."
  }
}

run "lets_only_the_main_branch_assume_the_deploy_role" {
  command = plan

  assert {
    condition = toset(one([
      for condition in data.aws_iam_policy_document.deploy_trust.statement[0].condition :
      condition.values if condition.variable == "token.actions.githubusercontent.com:sub"
    ])) == toset(["repo:example-owner/example-repository:ref:refs/heads/main"])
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
