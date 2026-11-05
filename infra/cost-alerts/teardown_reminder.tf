# A nightly reminder to tear down the environment's most expensive layers. At
# `reminder_hour`, a schedule starts a state machine, which looks for the
# network's NAT gateway, the platform's load balancer, and the database's
# instance, by the names those configurations give them. If any is up, it emails
# the alert addresses. If the check itself fails, it emails them that, rather
# than failing quietly.
#
# The state machine calls the AWS APIs directly, so there's no code to build
# or maintain. Each run is a handful of state transitions, well within Step
# Functions' free tier.

locals {
  # In JSONata (https://docs.jsonata.org), which Step Functions evaluates in
  # each `{% %}` expression. See
  # https://docs.aws.amazon.com/step-functions/latest/dg/transforming-data.html.
  teardown_reminder_definition = jsonencode({
    Comment       = "Emails a reminder if the ${var.environment} environment's network, platform, or database is still up."
    QueryLanguage = "JSONata"
    StartAt       = "FindNatGateway"

    States = {
      FindNatGateway = {
        Type     = "Task"
        Resource = "arn:aws:states:::aws-sdk:ec2:describeNatGateways"
        Arguments = {
          Filter = [
            { Name = "tag:Name", Values = [local.name_prefix] },
            # A deleted NAT gateway stays listed for about an hour.
            { Name = "state", Values = ["pending", "available"] },
          ]
        }
        Assign = {
          natGatewayCount = "{% $count($states.result.NatGateways) %}"
        }
        Catch = [local.teardown_reminder_catch]
        Next  = "FindLoadBalancer"
      }

      FindLoadBalancer = {
        Type     = "Task"
        Resource = "arn:aws:states:::aws-sdk:elasticloadbalancingv2:describeLoadBalancers"
        # Asking for the load balancer by name fails when it's missing, so
        # this lists them all, and counts the one with the platform's name.
        Arguments = {}
        Assign = {
          loadBalancerCount = "{% $count($states.result.LoadBalancers[LoadBalancerName = '${local.name_prefix}']) %}"
        }
        Catch = [local.teardown_reminder_catch]
        Next  = "FindDatabase"
      }

      FindDatabase = {
        Type     = "Task"
        Resource = "arn:aws:states:::aws-sdk:rds:describeDBInstances"
        # Asking for the instance by its identifier fails when it's missing, so
        # this filters by it instead.
        Arguments = {
          Filters = [
            { Name = "db-instance-id", Values = [local.name_prefix] },
          ]
        }
        # `DbInstances`, as Step Functions spells it, rather than `DBInstances`,
        # as RDS's own API does. Counting a misspelled field gives 0, with no
        # error, so the reminder would never mention the instance.
        Assign = {
          databaseCount = "{% $count($states.result.DbInstances) %}"
        }
        Catch = [local.teardown_reminder_catch]
        Next  = "IsAnythingUp"
      }

      IsAnythingUp = {
        Type = "Choice"
        Choices = [
          {
            Condition = "{% $natGatewayCount > 0 or $loadBalancerCount > 0 or $databaseCount > 0 %}"
            Next      = "Remind"
          },
        ]
        Default = "AllTornDown"
      }

      Remind = {
        Type     = "Task"
        Resource = "arn:aws:states:::sns:publish"
        Arguments = {
          TopicArn = aws_sns_topic.teardown_reminder.arn
          Subject  = "b2c-starter: ${var.environment} is still up"
          Message  = "{% 'The ${var.environment} environment is still up, and charged by the hour. NAT gateways: ' & $natGatewayCount & '. Load balancers: ' & $loadBalancerCount & '. Databases: ' & $databaseCount & '.\\n\\nIf no one is using it, tear down its database, platform, and network.' %}"
        }
        End = true
      }

      ReportFailure = {
        Type     = "Task"
        Resource = "arn:aws:states:::sns:publish"
        Arguments = {
          TopicArn = aws_sns_topic.teardown_reminder.arn
          Subject  = "b2c-starter: couldn't check whether ${var.environment} is up"
          Message  = "{% 'The nightly check of the ${var.environment} environment failed, so it may still be up. ' & $failure.Error & ': ' & $failure.Cause %}"
        }
        Next = "Failed"
      }

      Failed = {
        Type  = "Fail"
        Error = "{% $failure.Error %}"
        Cause = "{% $failure.Cause %}"
      }

      AllTornDown = {
        Type = "Succeed"
      }
    }
  })

  teardown_reminder_catch = {
    ErrorEquals = ["States.ALL"]
    Assign = {
      failure = "{% $states.errorOutput %}"
    }
    Next = "ReportFailure"
  }
}

data "aws_iam_policy_document" "teardown_reminder_check" {
  statement {
    sid    = "FindTheExpensiveResources"
    effect = "Allow"
    # The first two don't support resource-level permissions, and the third names
    # no single instance, since it filters rather than asking for one.
    actions = [
      "ec2:DescribeNatGateways",
      "elasticloadbalancing:DescribeLoadBalancers",
      "rds:DescribeDBInstances",
    ]
    resources = ["*"]
  }

  statement {
    sid       = "EmailTheReminder"
    effect    = "Allow"
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.teardown_reminder.arn]
  }
}

data "aws_iam_policy_document" "teardown_reminder_check_trust" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["states.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.aws_account_id]
    }
  }
}

data "aws_iam_policy_document" "teardown_reminder_schedule" {
  statement {
    effect    = "Allow"
    actions   = ["states:StartExecution"]
    resources = [aws_sfn_state_machine.teardown_reminder.arn]
  }
}

data "aws_iam_policy_document" "teardown_reminder_schedule_trust" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.aws_account_id]
    }
  }
}

resource "aws_iam_role" "teardown_reminder_check" {
  assume_role_policy = data.aws_iam_policy_document.teardown_reminder_check_trust.json
  description        = "Assumed by the state machine that checks whether the ${var.environment} environment is still up."
  name               = "${local.name_prefix}-teardown-reminder-check"
}

resource "aws_iam_role" "teardown_reminder_schedule" {
  assume_role_policy = data.aws_iam_policy_document.teardown_reminder_schedule_trust.json
  description        = "Assumed by the schedule that starts the nightly check of the ${var.environment} environment."
  name               = "${local.name_prefix}-teardown-reminder-schedule"
}

resource "aws_iam_role_policy" "teardown_reminder_check" {
  name   = "check-and-remind"
  policy = data.aws_iam_policy_document.teardown_reminder_check.json
  role   = aws_iam_role.teardown_reminder_check.id
}

resource "aws_iam_role_policy" "teardown_reminder_schedule" {
  name   = "start-the-check"
  policy = data.aws_iam_policy_document.teardown_reminder_schedule.json
  role   = aws_iam_role.teardown_reminder_schedule.id
}

resource "aws_scheduler_schedule" "teardown_reminder" {
  description                  = "Checks nightly whether the ${var.environment} environment is still up."
  name                         = "${local.name_prefix}-teardown-reminder"
  schedule_expression          = "cron(0 ${var.reminder_hour} * * ? *)"
  schedule_expression_timezone = var.reminder_time_zone

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_sfn_state_machine.teardown_reminder.arn
    role_arn = aws_iam_role.teardown_reminder_schedule.arn
  }
}

resource "aws_sfn_state_machine" "teardown_reminder" {
  definition = local.teardown_reminder_definition
  name       = "${local.name_prefix}-teardown-reminder"
  role_arn   = aws_iam_role.teardown_reminder_check.arn
  type       = "STANDARD"
}

resource "aws_sns_topic" "teardown_reminder" {
  name = "${local.name_prefix}-teardown-reminder"
}

# SNS emails each address once, asking it to confirm the subscription. It gets
# no reminders until it does.
resource "aws_sns_topic_subscription" "teardown_reminder" {
  for_each = toset(var.alert_emails)

  endpoint  = each.value
  protocol  = "email"
  topic_arn = aws_sns_topic.teardown_reminder.arn
}
