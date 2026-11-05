# What this configuration uses from the ones applied before it, found by name
# rather than by reading their state (see docs/engineering/how-tos/infrastructure.md). If one of
# them hasn't been applied, the plan fails here, naming what's missing.

# From the network configuration.
data "aws_route_table" "private" {
  vpc_id = data.aws_vpc.main.id

  tags = {
    Name = "${local.name_prefix}-private"
  }
}

data "aws_subnets" "public" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.main.id]
  }

  tags = {
    Tier = "public"
  }
}

data "aws_vpc" "main" {
  tags = {
    Name = local.name_prefix
  }
}
