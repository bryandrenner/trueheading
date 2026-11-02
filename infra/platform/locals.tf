locals {
  # Matches the network configuration's, which names the VPC with it, and each
  # deployable's configuration's, which looks up this one's resources with it.
  name_prefix = "b2c-starter-${var.environment}"
}
