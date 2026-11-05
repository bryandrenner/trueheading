# ECR serves image layers from S3. A gateway endpoint is free, and takes those
# downloads off the NAT gateway, in the egress configuration, which charges for
# each gigabyte.
resource "aws_vpc_endpoint" "s3" {
  route_table_ids   = [aws_route_table.private.id]
  service_name      = "com.amazonaws.${var.region}.s3"
  vpc_endpoint_type = "Gateway"
  vpc_id            = aws_vpc.main.id

  tags = {
    Name = "${local.name_prefix}-s3"
  }
}
