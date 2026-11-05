# The credentials of the role that the API connects as, which isn't the schema's
# owner, so that row-level security applies to it. The DB migrator creates the role,
# and sets its password, on each run. They're here, rather than in the API's
# configuration, since they're as long-lived as the role in the database, and both
# the DB migrator and the API read them.

locals {
  # Raise this to generate a new password. The next rollout's DB migrator gives it
  # to the role, and the API's new tasks read it.
  api_role_password_version = 1
}

# Ephemeral and write-only, so that the password is never in this configuration's
# state or plans.
ephemeral "aws_secretsmanager_random_password" "api_role" {
  exclude_punctuation = true
  password_length     = 32
}

resource "aws_secretsmanager_secret" "api_role" {
  description = "The credentials of the role that the API connects to the database as, in the ${var.environment} environment."
  name        = "${local.name_prefix}-api-database-role"

  # Deletes it at once, so that applying this again can reuse the name, and nothing
  # stays behind in the account (see docs/engineering/proposals/account-split-plan.md).
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "api_role" {
  secret_id = aws_secretsmanager_secret.api_role.id

  # In the same shape as RDS's secret for the master user.
  secret_string_wo = jsonencode({
    password = ephemeral.aws_secretsmanager_random_password.api_role.random_password
    username = "b2c_starter_api"
  })
  secret_string_wo_version = local.api_role_password_version
}
