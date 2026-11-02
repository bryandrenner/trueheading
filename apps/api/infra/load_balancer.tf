# An internal load balancer, reachable only from inside the VPC, through which
# the environment's own hosts, such as the web client's BFF, call the API. It's
# a load balancer of its own, rather than a listener on the platform's public
# one, since a task calling the public one would reach it through the NAT
# gateway, from the gateway's public address, which its security group can't
# tell apart from the internet's.
#
# It's here, rather than in the platform, since the API is its only host. A
# second internal host would need names to route by, such as from a private
# hosted zone, and would move it to the platform.

resource "aws_lb" "internal" {
  internal           = true
  load_balancer_type = "application"
  security_groups    = [aws_security_group.internal_load_balancer.id]
  subnets            = data.aws_subnets.private.ids

  drop_invalid_header_fields = true

  # Unnamed, since a name with the environment's would exceed the 32
  # characters that load balancers allow, for a longer environment name.
  tags = {
    Name = "${local.name_prefix}-internal"
  }
}

# Plain HTTP, as from the public load balancer to the tasks, since the traffic
# stays inside the VPC. The API's rule, in service.tf, forwards every request to
# it. Any request that no rule matches gets a 404.
resource "aws_lb_listener" "internal_http" {
  load_balancer_arn = aws_lb.internal.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "fixed-response"

    fixed_response {
      content_type = "text/plain"
      message_body = "Not found"
      status_code  = "404"
    }
  }
}

# Lets anything in the VPC reach the internal listener. The API's egress rule,
# in service.tf, lets the load balancer reach the API's tasks, and nothing else.
resource "aws_security_group" "internal_load_balancer" {
  # EC2 rejects an apostrophe, among other characters, in a security group's
  # description, and replaces the group to change it.
  description = "Internal load balancer for the ${var.environment} environment."
  name        = "${local.name_prefix}-internal-load-balancer"
  vpc_id      = data.aws_vpc.main.id
}

# From the whole VPC, until the web client's BFF, its first caller, arrives
# with a security group of its own to allow instead.
resource "aws_vpc_security_group_ingress_rule" "internal_load_balancer_from_vpc" {
  cidr_ipv4         = data.aws_vpc.main.cidr_block
  description       = "HTTP from inside the VPC."
  from_port         = 80
  ip_protocol       = "tcp"
  security_group_id = aws_security_group.internal_load_balancer.id
  to_port           = 80
}
