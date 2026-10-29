locals {
  # The other configurations look up the VPC by this name, and its subnets by
  # their `Tier` tag.
  name_prefix = "b2c-starter-repo-${var.environment}"

  # Each zone's private subnet takes a sixteenth of the VPC from the bottom
  # half, and its public subnet takes one from the top half, so adding a zone
  # never moves an existing subnet.
  zone_indexes = { for index, zone in var.availability_zones : zone => index }
}
