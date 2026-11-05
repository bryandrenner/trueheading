# What this configuration uses from the ones applied before it, found by name
# rather than by reading their state (see docs/engineering/how-tos/infrastructure.md). If one of
# them hasn't been applied, the plan fails here, naming what's missing.

# From the platform configuration.
data "aws_ecs_cluster" "main" {
  cluster_name = local.name_prefix
}

# From the database configuration.
data "aws_db_instance" "main" {
  db_instance_identifier = local.name_prefix
}

data "aws_secretsmanager_secret" "api_role" {
  name = "${local.name_prefix}-api-database-role"
}

data "aws_security_group" "database" {
  name   = "${local.name_prefix}-database"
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
