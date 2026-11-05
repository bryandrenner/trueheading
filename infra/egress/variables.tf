variable "aws_account_id" {
  description = "The ID of the environment's AWS account. The AWS provider refuses to change any other account."
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "The AWS account ID must be 12 digits."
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
