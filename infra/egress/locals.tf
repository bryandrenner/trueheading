locals {
  # Matches the network configuration's, which names the resources that this one
  # looks up with it.
  name_prefix = "b2c-starter-${var.environment}"
}
