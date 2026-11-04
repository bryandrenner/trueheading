# A backstop for the nightly reminder: AWS Budgets emails the alert addresses
# when the project's costs for a day pass the daily budget, whatever caused
# them. Billing data arrives 8 to 24 hours late, so the alert can come the day
# after.
#
# It counts only resources tagged with the project, so it needs `Project`
# turned on as a cost allocation tag, by hand (see docs/engineering/how-tos/infrastructure.md).
# Until then, it counts nothing, and never alerts.
resource "aws_budgets_budget" "daily" {
  budget_type  = "COST"
  limit_amount = tostring(var.daily_budget_usd)
  limit_unit   = "USD"
  name         = "${local.name_prefix}-daily"
  time_unit    = "DAILY"

  cost_filter {
    name   = "TagKeyValue"
    values = ["user:Project$b2c-starter"]
  }

  # Counts what the resources use, even where credits pay for it, since spent
  # credits are spent money too.
  cost_types {
    include_credit = false
    include_refund = false
  }

  # Daily budgets can only alert on actual costs, not forecast ones.
  notification {
    comparison_operator        = "GREATER_THAN"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
  }
}
