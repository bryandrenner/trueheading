# Every resource in the VPC gets a security group of its own. Stripping the
# default group's rules keeps anything that falls back to it unreachable.
resource "aws_default_security_group" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name = "${local.name_prefix}-default"
  }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name = local.name_prefix
  }
}

resource "aws_vpc" "main" {
  cidr_block = var.vpc_cidr

  # Lets tasks resolve AWS's service endpoints, and the database's hostname.
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name = local.name_prefix
  }
}
