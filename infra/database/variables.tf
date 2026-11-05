variable "allocated_storage_gb" {
  description = "The instance's storage, in gigabytes."
  type        = number

  validation {
    # RDS's bounds for PostgreSQL on gp3.
    condition     = var.allocated_storage_gb == floor(var.allocated_storage_gb) && var.allocated_storage_gb >= 20 && var.allocated_storage_gb <= 65536
    error_message = "The allocated storage must be a whole number of gigabytes, from 20 to 65,536."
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

variable "backup_retention_days" {
  description = "How many days RDS keeps the instance's automated backups."
  type        = number

  validation {
    # RDS's upper bound. RDS reads 0 as turning automated backups off.
    condition     = var.backup_retention_days == floor(var.backup_retention_days) && var.backup_retention_days >= 1 && var.backup_retention_days <= 35
    error_message = "The backup retention must be a whole number of days, from 1 to 35, so that automated backups stay on."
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

variable "instance_class" {
  description = "The instance's class, such as `db.t4g.micro`."
  type        = string

  validation {
    condition     = can(regex("^db\\.[a-z0-9]+\\.[a-z0-9]+$", var.instance_class))
    error_message = "The instance class must look like `db.t4g.micro`."
  }
}

variable "postgres_major_version" {
  description = "PostgreSQL's major version, such as `18`: the latest that RDS offers in GA (see docs/engineering/technical-spec.md). RDS applies its minor versions itself."
  type        = string

  validation {
    condition     = can(regex("^[1-9][0-9]*$", var.postgres_major_version))
    error_message = "The PostgreSQL major version must be a whole number, such as `18`, with no minor version."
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
