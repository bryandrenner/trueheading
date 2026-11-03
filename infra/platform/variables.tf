variable "aws_account_id" {
  description = "The ID of the environment's AWS account. The AWS provider refuses to change any other account."
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "The AWS account ID must be 12 digits."
  }
}

variable "base_domain" {
  description = "The environment's base domain, such as `b2cstarter.example.com`. The public website is served at it, and every other host at a subdomain of it."
  type        = string

  validation {
    # Lowercase, with at least two labels and no trailing dot, as Route 53 and
    # ACM report names, so that a second plan finds nothing to change.
    condition     = length(var.base_domain) <= 253 && can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]([a-z0-9-]*[a-z0-9])?$", var.base_domain))
    error_message = "The base domain must be a lowercase domain name, such as `b2cstarter.example.com`, with no scheme or trailing dot."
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

variable "rate_limit_per_ip" {
  description = "The most requests that one IP address may make to any of the environment's hosts in any 5 minutes. Past it, the address's requests get a 429 until its rate drops. Generous by default, since people behind one NAT, such as on a mobile carrier's network, share an address, and each page view requests its assets in a burst."
  type        = number
  default     = 3000

  validation {
    # WAF's bounds for a rate-based rule's limit.
    condition     = var.rate_limit_per_ip == floor(var.rate_limit_per_ip) && var.rate_limit_per_ip >= 10 && var.rate_limit_per_ip <= 2000000000
    error_message = "The rate limit per IP must be a whole number from 10 to 2,000,000,000."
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
