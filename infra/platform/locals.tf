locals {
  # Each deployable that runs on the cluster, named for its Nx project. Its
  # registry is named for its image, as CONTRIBUTING.md's deployables list it.
  deployables = toset(["api", "public-website"])

  # Matches the network configuration's, which names the VPC with it.
  name_prefix = "b2c-starter-repo-${var.environment}"
}
