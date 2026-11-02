# The one load balancer in front of every host under the base domain. It routes
# each request by its host (see Hostnames in the technical spec). Each
# deployable's configuration has a rule for its host, such as in
# apps/public-website/infra/service.tf. A request for any other host gets a 404.

resource "aws_lb" "main" {
  load_balancer_type = "application"
  name               = local.name_prefix
  security_groups    = [aws_security_group.load_balancer.id]
  subnets            = data.aws_subnets.public.ids

  # Rejects requests with headers that aren't valid HTTP, rather than passing
  # them on to the hosts, which closes off request smuggling through them.
  drop_invalid_header_fields = true
  internal                   = false
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "redirect"

    redirect {
      port        = "443"
      protocol    = "HTTPS"
      status_code = "HTTP_301"
    }
  }
}

resource "aws_lb_listener" "https" {
  certificate_arn   = data.aws_acm_certificate.base_domain.arn
  load_balancer_arn = aws_lb.main.arn
  port              = 443
  protocol          = "HTTPS"

  # TLS 1.2 and 1.3 only, with forward-secret AEAD ciphers, and post-quantum
  # key exchange for the clients that offer it. See
  # https://docs.aws.amazon.com/elasticloadbalancing/latest/application/describe-ssl-policies.html.
  ssl_policy = "ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09"

  default_action {
    type = "fixed-response"

    fixed_response {
      content_type = "text/plain"
      message_body = "Not found"
      status_code  = "404"
    }
  }
}

# Lets anyone reach the listeners. Each deployable's egress rule, in its own
# configuration, lets the load balancer reach that deployable's tasks, and
# nothing else.
resource "aws_security_group" "load_balancer" {
  # EC2 rejects an apostrophe, among other characters, in a security group's
  # description, and replaces the group to change it.
  description = "Load balancer for the ${var.environment} environment."
  name        = "${local.name_prefix}-load-balancer"
  vpc_id      = data.aws_vpc.main.id
}

resource "aws_vpc_security_group_ingress_rule" "load_balancer" {
  for_each = {
    http  = 80
    https = 443
  }

  cidr_ipv4         = "0.0.0.0/0"
  description       = "${upper(each.key)} from anywhere."
  from_port         = each.value
  ip_protocol       = "tcp"
  security_group_id = aws_security_group.load_balancer.id
  to_port           = each.value
}
