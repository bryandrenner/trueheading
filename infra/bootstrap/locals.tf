locals {
  name_prefix = "b2c-starter-repo-${var.environment}"

  # Bucket names are global across AWS, so the account ID makes this one unique.
  state_bucket_name = "${local.name_prefix}-opentofu-state-${var.aws_account_id}"
}
