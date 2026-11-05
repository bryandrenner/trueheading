# One NAT gateway, rather than one per availability zone, keeps the environment's
# fixed cost down. If its zone fails, tasks in the others lose their way out too.
# Production's resilience is decided with launch readiness (see
# docs/upcoming-epics.md).

resource "aws_eip" "nat" {
  domain = "vpc"

  tags = {
    Name = "${local.name_prefix}-nat"
  }
}

resource "aws_nat_gateway" "main" {
  allocation_id = aws_eip.nat.id
  # Sorted, since a lookup's order isn't guaranteed, and a different subnet would
  # replace the gateway. Which zone it's in doesn't matter.
  subnet_id = sort(data.aws_subnets.public.ids)[0]

  tags = {
    Name = local.name_prefix
  }
}

# In the network configuration's private route table, which stays when this is
# torn down, along with the subnets that use it. Until this is applied, they have
# no way out, except to S3, through the network's gateway endpoint.
resource "aws_route" "private_internet" {
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.main.id
  route_table_id         = data.aws_route_table.private.id
}
