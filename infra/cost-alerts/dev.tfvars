environment = "dev"
# Temporarily the organization's management account, until dev can have its
# own. See docs/account-split-plan.md.
aws_account_id = "227855172567"
region         = "us-east-1"
# The email addresses are in envs/dev/live-obfuscated.enc.yaml, as
# `TF_VAR_alert_emails`. See docs/infrastructure.md.
daily_budget_usd   = 1
reminder_hour      = 19
reminder_time_zone = "America/Chicago"
