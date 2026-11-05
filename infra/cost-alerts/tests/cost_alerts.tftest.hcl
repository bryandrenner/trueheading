# Plans and applies the cost alerts against a mocked AWS provider, so these run
# offline, with no AWS credentials. They check the state machine's definition
# as data, rather than running it.

mock_provider "aws" {
  # Otherwise the mock renders each policy document as a random string, which
  # the resources that use them reject as invalid JSON. The tests check the
  # documents' statements instead.
  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{}"
    }
  }

  # The state machine and the schedule reject a role whose ARN isn't valid.
  mock_resource "aws_iam_role" {
    defaults = {
      arn = "arn:aws:iam::123456789012:role/b2c-starter-dev-teardown-reminder"
    }
  }

  mock_resource "aws_sfn_state_machine" {
    defaults = {
      arn = "arn:aws:states:us-east-1:123456789012:stateMachine:b2c-starter-dev-teardown-reminder"
    }
  }

  mock_resource "aws_sns_topic" {
    defaults = {
      arn = "arn:aws:sns:us-east-1:123456789012:b2c-starter-dev-teardown-reminder"
    }
  }
}

variables {
  alert_emails       = ["alice@example.com", "bob@example.com"]
  aws_account_id     = "123456789012"
  daily_budget_usd   = 1
  environment        = "dev"
  region             = "us-east-1"
  reminder_hour      = 19
  reminder_time_zone = "America/Chicago"
  state_bucket       = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase   = "a-test-passphrase-of-adequate-length"
}

run "checks_at_the_reminder_hour_in_its_time_zone" {
  command = plan

  assert {
    condition     = aws_scheduler_schedule.teardown_reminder.schedule_expression == "cron(0 19 * * ? *)"
    error_message = "The check should run daily, on the hour of the reminder hour."
  }

  assert {
    condition     = aws_scheduler_schedule.teardown_reminder.schedule_expression_timezone == "America/Chicago"
    error_message = "The reminder hour should be in the reminder's time zone, so that it follows daylight saving time."
  }
}

run "starts_the_check_on_schedule" {
  command = apply

  assert {
    condition     = aws_scheduler_schedule.teardown_reminder.target[0].arn == "arn:aws:states:us-east-1:123456789012:stateMachine:b2c-starter-dev-teardown-reminder"
    error_message = "The schedule should start the state machine that checks the environment."
  }
}

run "looks_for_the_network_platform_and_database_by_name" {
  command = apply

  assert {
    condition = contains(
      jsondecode(aws_sfn_state_machine.teardown_reminder.definition).States.FindNatGateway.Arguments.Filter,
      { Name = "tag:Name", Values = ["b2c-starter-dev"] },
    )
    error_message = "The check should look for the NAT gateway by the name that the network configuration gives it."
  }

  assert {
    condition     = strcontains(jsondecode(aws_sfn_state_machine.teardown_reminder.definition).States.FindLoadBalancer.Assign.loadBalancerCount, "LoadBalancerName = 'b2c-starter-dev'")
    error_message = "The check should count only the load balancer with the name that the platform configuration gives it."
  }

  assert {
    condition = contains(
      jsondecode(aws_sfn_state_machine.teardown_reminder.definition).States.FindDatabase.Arguments.Filters,
      { Name = "db-instance-id", Values = ["b2c-starter-dev"] },
    )
    error_message = "The check should look for the instance by the identifier that the database configuration gives it."
  }
}

# Nothing else would catch a wrong spelling: a real response has no such field,
# which counts as 0, so the check would succeed, and never mention the instance.
run "counts_the_database_by_the_field_that_step_functions_returns" {
  command = apply

  assert {
    condition     = jsondecode(aws_sfn_state_machine.teardown_reminder.definition).States.FindDatabase.Assign.databaseCount == "{% $count($states.result.DbInstances) %}"
    error_message = "The check should count `DbInstances`, as Step Functions' SDK integration spells it, rather than `DBInstances`, as RDS's API does."
  }
}

run "reminds_while_any_expensive_layer_is_up" {
  command = apply

  assert {
    condition = alltrue([
      for count in ["$natGatewayCount", "$loadBalancerCount", "$databaseCount"] :
      strcontains(one(jsondecode(aws_sfn_state_machine.teardown_reminder.definition).States.IsAnythingUp.Choices).Condition, "${count} > 0")
    ])
    error_message = "Any NAT gateway, load balancer, or database that's up should bring a reminder."
  }

  assert {
    condition = alltrue([
      for count in ["$natGatewayCount", "$loadBalancerCount", "$databaseCount"] :
      strcontains(jsondecode(aws_sfn_state_machine.teardown_reminder.definition).States.Remind.Arguments.Message, count)
    ])
    error_message = "The reminder should say how many of each are up."
  }
}

run "emails_the_reminder_through_the_topic" {
  command = apply

  assert {
    condition     = jsondecode(aws_sfn_state_machine.teardown_reminder.definition).States.Remind.Arguments.TopicArn == "arn:aws:sns:us-east-1:123456789012:b2c-starter-dev-teardown-reminder"
    error_message = "The reminder should be published to the topic that emails the alert addresses."
  }

  assert {
    condition     = toset(keys(aws_sns_topic_subscription.teardown_reminder)) == toset(["alice@example.com", "bob@example.com"])
    error_message = "Each alert address should be subscribed to the topic."
  }

  assert {
    condition     = alltrue([for subscription in aws_sns_topic_subscription.teardown_reminder : subscription.protocol == "email"])
    error_message = "The topic should email each alert address."
  }
}

run "reports_a_check_that_fails" {
  command = apply

  assert {
    condition = alltrue([
      for name in ["FindNatGateway", "FindLoadBalancer", "FindDatabase"] :
      jsondecode(aws_sfn_state_machine.teardown_reminder.definition).States[name].Catch[0].Next == "ReportFailure"
    ])
    error_message = "A failed lookup should email the alert addresses, rather than fail quietly."
  }
}

run "lets_the_check_only_read_and_publish" {
  command = plan

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.teardown_reminder_check.statement : statement.actions
    ])) == toset(["ec2:DescribeNatGateways", "elasticloadbalancing:DescribeLoadBalancers", "rds:DescribeDBInstances", "sns:Publish"])
    error_message = "The check's role should only describe the NAT gateways, load balancers, and database instances, and publish the reminder."
  }
}

run "trusts_only_this_accounts_services" {
  command = plan

  assert {
    condition = alltrue([
      for document in [data.aws_iam_policy_document.teardown_reminder_check_trust, data.aws_iam_policy_document.teardown_reminder_schedule_trust] :
      one(document.statement[0].condition).variable == "aws:SourceAccount" && one(document.statement[0].condition).values == tolist(["123456789012"])
    ])
    error_message = "Each role should trust its service only on behalf of the environment's account."
  }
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

run "rejects_an_hour_past_the_end_of_the_day" {
  command = plan

  variables {
    reminder_hour = 24
  }

  expect_failures = [var.reminder_hour]
}

run "rejects_a_fractional_hour" {
  command = plan

  variables {
    reminder_hour = 19.5
  }

  expect_failures = [var.reminder_hour]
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
