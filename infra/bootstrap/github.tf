# CI's way into the environment's account: GitHub Actions workflows sign in
# with short-lived OIDC tokens, so CI holds no long-lived AWS keys.

data "aws_iam_policy_document" "deploy_trust" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    # GitHub sets `sub` to `repo:<owner>/<name>:ref:<ref>` for a job that
    # doesn't use a GitHub environment. A job that does gets a different `sub`,
    # which this role doesn't trust.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repository}:ref:refs/heads/main"]
    }
  }
}

# An account has at most one provider for GitHub's issuer.
resource "aws_iam_openid_connect_provider" "github" {
  client_id_list = ["sts.amazonaws.com"]
  url            = "https://token.actions.githubusercontent.com"
}

# The role that the deploy workflow assumes. It starts with no permissions, and
# gains only those that each deployment step needs, as stories add them. It
# can't change its own permissions, so an operator applies the bootstrap
# whenever they change.
resource "aws_iam_role" "deploy" {
  assume_role_policy   = data.aws_iam_policy_document.deploy_trust.json
  description          = "Assumed by GitHub Actions to deploy to the ${var.environment} environment."
  max_session_duration = 3600
  name                 = "${local.name_prefix}-deploy"
}

# Holds the deploy role to exactly the permissions declared here, none yet, and
# removes any that someone adds outside OpenTofu.
resource "aws_iam_role_policies_exclusive" "deploy" {
  policy_names = []
  role_name    = aws_iam_role.deploy.name
}

resource "aws_iam_role_policy_attachments_exclusive" "deploy" {
  policy_arns = []
  role_name   = aws_iam_role.deploy.name
}
