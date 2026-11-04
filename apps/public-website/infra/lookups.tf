# What this configuration uses from the ones applied before it, found by name
# rather than by reading their state (see docs/engineering/how-tos/infrastructure.md). If one of
# them hasn't been applied, the plan fails here, naming what's missing.

# From the platform configuration.
data "aws_ecs_cluster" "main" {
  cluster_name = local.name_prefix
}

data "aws_lb" "main" {
  name = local.name_prefix
}

data "aws_lb_listener" "https" {
  load_balancer_arn = data.aws_lb.main.arn
  port              = 443
}

data "aws_security_group" "load_balancer" {
  name   = "${local.name_prefix}-load-balancer"
  vpc_id = data.aws_vpc.main.id
}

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
