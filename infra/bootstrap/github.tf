# CI's way into the environment's account: GitHub Actions workflows sign in
# with short-lived OIDC tokens, so CI holds no long-lived AWS keys.

# An account has at most one provider for GitHub's issuer, shared by every
# repository that deploys to the account from GitHub Actions. So an operator
# creates it by hand (see docs/engineering/how-tos/bootstrap.md), rather than this repository
# owning what other repositories depend on, and the bootstrap fails if it's
# missing.
data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

data "aws_iam_policy_document" "deploy_trust" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [data.aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    # GitHub sets `sub` to the repository's subject prefix, then `:ref:<ref>`,
    # for a job that doesn't use a GitHub environment. A job that does gets a
    # different `sub`, which this role doesn't trust.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["${var.github_subject_prefix}:ref:refs/heads/main"]
    }
  }
}

# The role that the deploy workflow assumes. It has only the permissions that
# each deployment step needs, in deploy_permissions.tf. It can't change its own
# permissions, so an operator applies the bootstrap whenever they change.
resource "aws_iam_role" "deploy" {
  assume_role_policy   = data.aws_iam_policy_document.deploy_trust.json
  description          = "Assumed by GitHub Actions to deploy to the ${var.environment} environment."
  max_session_duration = 3600
  name                 = "${local.name_prefix}-deploy"
}

# Holds the deploy role to exactly the permissions declared here, and removes
# any that someone adds outside OpenTofu.
resource "aws_iam_role_policies_exclusive" "deploy" {
  policy_names = [aws_iam_role_policy.deploy.name]
  role_name    = aws_iam_role.deploy.name
}

resource "aws_iam_role_policy_attachments_exclusive" "deploy" {
  policy_arns = []
  role_name   = aws_iam_role.deploy.name
}
