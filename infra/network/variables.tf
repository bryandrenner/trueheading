variable "availability_zones" {
  description = "The availability zones that the network spans, such as `[\"us-east-1a\", \"us-east-1b\"]`. Each gets a public and a private subnet. The first also holds the NAT gateway."
  type        = list(string)

  validation {
    # A load balancer and an RDS subnet group each need at least two zones.
    # The subnets' addressing has room for eight.
    condition     = length(var.availability_zones) >= 2 && length(var.availability_zones) <= 8 && length(distinct(var.availability_zones)) == length(var.availability_zones)
    error_message = "The network must span between two and eight distinct availability zones."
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

variable "vpc_cidr" {
  description = "The VPC's IPv4 address range, such as `10.0.0.0/16`. Each subnet gets a sixteenth of it."
  type        = string

  validation {
    # AWS allows a VPC from /16 to /28. Past /24, a sixteenth is too small for
    # a subnet, since AWS reserves five addresses in each.
    condition     = can(cidrnetmask(var.vpc_cidr)) && tonumber(split("/", var.vpc_cidr)[1]) >= 16 && tonumber(split("/", var.vpc_cidr)[1]) <= 24
    error_message = "The VPC's range must be an IPv4 CIDR block from /16 to /24, such as `10.0.0.0/16`."
  }
}
