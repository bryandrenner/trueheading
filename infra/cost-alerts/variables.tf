variable "alert_emails" {
  description = "The email addresses that get the environment's cost alerts, such as `[\"alice@example.com\", \"bob@example.com\"]`. Not secret, but encrypted in the environment's `live-obfuscated.enc.yaml`, as `TF_VAR_alert_emails`."
  type        = list(string)

  validation {
    # AWS Budgets emails at most 10 addresses for each alert.
    condition     = length(var.alert_emails) >= 1 && length(var.alert_emails) <= 10
    error_message = "Give between 1 and 10 email addresses."
  }

  validation {
    condition     = alltrue([for email in var.alert_emails : can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", email))])
    error_message = "Each email address must look like `name@example.com`."
  }

  validation {
    condition     = length(distinct(var.alert_emails)) == length(var.alert_emails)
    error_message = "Each email address must be given only once."
  }
}

variable "aws_account_id" {
  description = "The ID of the environment's AWS account. The AWS provider refuses to change any other account."
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "The AWS account ID must be 12 digits."
  }
}

variable "daily_budget_usd" {
  description = "The project's daily cost, in US dollars, above which AWS Budgets emails an alert, such as `1`."
  type        = number

  validation {
    condition     = var.daily_budget_usd > 0
    error_message = "The daily budget must be more than zero."
  }
}

variable "environment" {
  description = "The environment's name, such as `dev`. Each environment has its own AWS account."
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9]*$", var.environment))
    error_message = "The environment's name must be lowercase letters and digits, starting with a letter."
  }
}

variable "region" {
  description = "The AWS region that holds the environment, such as `us-east-1`."
  type        = string
}

variable "reminder_hour" {
  description = "The hour of the day, from 0 to 23, in `reminder_time_zone`, at which the environment is checked, and a reminder emailed if its network, platform, or database is still up."
  type        = number

  validation {
    condition     = var.reminder_hour >= 0 && var.reminder_hour <= 23 && floor(var.reminder_hour) == var.reminder_hour
    error_message = "The reminder hour must be a whole number from 0 to 23."
  }
}

variable "reminder_time_zone" {
  description = "The IANA time zone of `reminder_hour`, such as `America/Chicago`. The check follows daylight saving time."
  type        = string
}

variable "state_bucket" {
  description = "The name of the S3 bucket that holds the environment's OpenTofu state, from its `live-config.yaml`."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$", var.state_bucket))
    error_message = "state_bucket must be an S3 bucket's name."
  }
}

variable "state_passphrase" {
  description = "The passphrase that encrypts the environment's OpenTofu state and plans, shared by all of its configurations. Losing it loses the state."
  type        = string
  sensitive   = true

  validation {
    # OpenTofu's pbkdf2 key provider requires at least 16 characters.
    condition     = length(var.state_passphrase) >= 16
    error_message = "The state passphrase must be at least 16 characters."
  }
}
