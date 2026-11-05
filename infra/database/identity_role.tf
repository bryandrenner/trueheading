# The credentials of the role that the identity host connects to its own database as,
# which isn't the schema's owner, as the API's isn't. The DB migrator creates the role,
# and sets its password, on each run, and creates the identity database itself, so
# this configuration has no resource for that database.

locals {
  # Raise this to generate a new password. The next rollout's DB migrator gives it
  # to the role.
  identity_role_password_version = 1
}

# Ephemeral and write-only, so that the password is never in this configuration's
# state or plans.
ephemeral "aws_secretsmanager_random_password" "identity_role" {
  exclude_punctuation = true
  password_length     = 32
}

resource "aws_secretsmanager_secret" "identity_role" {
  description = "The credentials of the role that the identity host connects to its database as, in the ${var.environment} environment."
  name        = "${local.name_prefix}-identity-database-role"

  # Deletes it at once, so that applying this again can reuse the name, and nothing
  # stays behind in the account (see docs/engineering/proposals/account-split-plan.md).
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "identity_role" {
  secret_id = aws_secretsmanager_secret.identity_role.id

  # In the same shape as RDS's secret for the master user.
  secret_string_wo = jsonencode({
    password = ephemeral.aws_secretsmanager_random_password.identity_role.random_password
    username = "b2c_starter_identity"
  })
  secret_string_wo_version = local.identity_role_password_version
}
