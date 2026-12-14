locals {
  # Matches the network configuration's, which names the resources that this
  # one looks up with it. The deployables' configurations look up the database's
  # security group by a name built from it.
  name_prefix = "b2c-starter-${var.environment}"
}
