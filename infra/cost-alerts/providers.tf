provider "aws" {
  # The provider refuses to change any account but the environment's own, so a
  # stale AWS profile can't apply this configuration to the wrong account.
  allowed_account_ids = [var.aws_account_id]
  region              = var.region

  default_tags {
    tags = {
      Environment = var.environment
      ManagedBy   = "opentofu"
      Project     = "b2c-starter-repo"
      Stack       = "cost-alerts"
    }
  }
}
