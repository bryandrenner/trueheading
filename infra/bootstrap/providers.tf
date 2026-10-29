provider "aws" {
  # The provider refuses to change any account but the environment's own, so a
  # stale AWS profile can't apply the bootstrap to the wrong account.
  allowed_account_ids = [var.aws_account_id]
  region              = var.region

  default_tags {
    tags = {
      Environment = var.environment
      ManagedBy   = "opentofu"
      Project     = "starter-repository"
      Stack       = "bootstrap"
    }
  }
}
