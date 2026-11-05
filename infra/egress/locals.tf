locals {
  # Matches the network configuration's, which names the resources that this one
  # looks up with it. The cost alerts look for the NAT gateway by it too.
  name_prefix = "b2c-starter-${var.environment}"
}
