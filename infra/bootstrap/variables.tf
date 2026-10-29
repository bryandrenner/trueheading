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

variable "github_repository" {
  description = "The GitHub repository whose workflows may deploy to the environment, as `owner/name`."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$", var.github_repository))
    error_message = "The GitHub repository must be given as `owner/name`."
  }
}

variable "region" {
  description = "The AWS region that holds the environment, such as `us-east-1`."
  type        = string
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
