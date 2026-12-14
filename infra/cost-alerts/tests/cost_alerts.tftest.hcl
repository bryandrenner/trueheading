# Plans the cost alerts against a mocked AWS provider, so these run offline, with
# no AWS credentials.

mock_provider "aws" {}

variables {
  alert_emails     = ["alice@example.com", "bob@example.com"]
  aws_account_id   = "123456789012"
  daily_budget_usd = 1
  environment      = "dev"
  region           = "us-east-1"
  state_bucket     = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase = "a-test-passphrase-of-adequate-length"
}

run "budgets_the_projects_daily_cost" {
  command = plan

  assert {
    condition     = aws_budgets_budget.daily.time_unit == "DAILY" && aws_budgets_budget.daily.limit_amount == "1" && aws_budgets_budget.daily.limit_unit == "USD"
    error_message = "The budget should be the daily budget, in US dollars."
  }

  assert {
    condition     = one(aws_budgets_budget.daily.cost_filter).name == "TagKeyValue" && one(aws_budgets_budget.daily.cost_filter).values == tolist(["user:Project$b2c-starter"])
    error_message = "The budget should count only the project's resources, by their `Project` tag."
  }

  assert {
    condition     = one(aws_budgets_budget.daily.cost_types).include_credit == false
    error_message = "The budget should count what the resources use, even where credits pay for it."
  }
}

run "alerts_each_address_when_over_budget" {
  command = plan

  assert {
    condition     = one(aws_budgets_budget.daily.notification).threshold == 100 && one(aws_budgets_budget.daily.notification).threshold_type == "PERCENTAGE" && one(aws_budgets_budget.daily.notification).notification_type == "ACTUAL"
    error_message = "The budget should alert once the day's actual costs pass it."
  }

  assert {
    condition     = toset(one(aws_budgets_budget.daily.notification).subscriber_email_addresses) == toset(["alice@example.com", "bob@example.com"])
    error_message = "The budget should email each alert address."
  }
}

run "rejects_no_alert_addresses" {
  command = plan

  variables {
    alert_emails = []
  }

  expect_failures = [var.alert_emails]
}

run "rejects_more_alert_addresses_than_budgets_allows" {
  command = plan

  variables {
    alert_emails = [for index in range(11) : "person${index}@example.com"]
  }

  expect_failures = [var.alert_emails]
}

run "rejects_a_malformed_alert_address" {
  command = plan

  variables {
    alert_emails = ["alice@example.com, bob@example.com"]
  }

  expect_failures = [var.alert_emails]
}

run "rejects_a_repeated_alert_address" {
  command = plan

  variables {
    alert_emails = ["alice@example.com", "alice@example.com"]
  }

  expect_failures = [var.alert_emails]
}

run "rejects_a_budget_of_nothing" {
  command = plan

  variables {
    daily_budget_usd = 0
  }

  expect_failures = [var.daily_budget_usd]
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
