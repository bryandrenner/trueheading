# How tasks in the private subnets reach ECR, Secrets Manager, and anything
# else outside the VPC.

# One NAT gateway, in the first zone, rather than one per zone, keeps the
# environment's fixed cost down. If its zone fails, tasks in the others lose
# their way out too. Production's resilience is decided with launch readiness
# (see docs/upcoming-epics.md).
resource "aws_eip" "nat" {
  domain = "vpc"

  tags = {
    Name = "${local.name_prefix}-nat"
  }
}

resource "aws_nat_gateway" "main" {
  depends_on = [aws_internet_gateway.main]

  allocation_id = aws_eip.nat.id
  subnet_id     = aws_subnet.public[var.availability_zones[0]].id

  tags = {
    Name = local.name_prefix
  }
}

# ECR serves image layers from S3. A gateway endpoint is free, and takes those
# downloads off the NAT gateway, which charges for each gigabyte.
resource "aws_vpc_endpoint" "s3" {
  route_table_ids   = [aws_route_table.private.id]
  service_name      = "com.amazonaws.${var.region}.s3"
  vpc_endpoint_type = "Gateway"
  vpc_id            = aws_vpc.main.id

  tags = {
    Name = "${local.name_prefix}-s3"
  }
}
