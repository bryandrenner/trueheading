# What this configuration uses from the ones applied before it, found by name
# rather than by reading their state (see docs/engineering/how-tos/infrastructure.md). If one of
# them hasn't been applied, the plan fails here, naming what's missing.

# From the network configuration.
data "aws_subnets" "private" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.main.id]
  }

  tags = {
    Tier = "private"
  }
}

data "aws_vpc" "main" {
  tags = {
    Name = local.name_prefix
  }
}
