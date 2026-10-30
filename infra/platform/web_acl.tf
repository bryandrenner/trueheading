# Limits how many requests each IP address may make, at the load balancer, so
# it covers every host behind it, before any request reaches a task. Until the
# API's own limiter partitions by user (see Rate limiting in the technical
# spec), it's the only limit, and no request is signed in, so it applies to
# every request.
#
# WAF counts each address's requests over a sliding window, and answers its
# requests with a 429 while the count is over the limit. No proxy sits in
# front of the load balancer, so a request's source address is the client's.
# A CDN in front of it would need the limit keyed by a forwarded address
# instead.
#
# Blocked requests are counted in WAF's own CloudWatch metrics, which cost
# nothing, until the Grafana stack arrives.

locals {
  web_acl = {
    rate_limit_body_key = "too-many-requests"
    # One of the windows that WAF allows: 60, 120, 300, or 600 seconds. Five
    # minutes smooths out a page view's burst of requests for its assets.
    rate_limit_window_seconds = 300
  }
}

resource "aws_wafv2_web_acl" "main" {
  description = "Limits the requests from each IP address to every host in the ${var.environment} environment."
  name        = local.name_prefix
  # A web ACL for a load balancer, rather than for CloudFront.
  scope = "REGIONAL"

  custom_response_body {
    content      = "Too many requests"
    content_type = "TEXT_PLAIN"
    key          = local.web_acl.rate_limit_body_key
  }

  default_action {
    allow {}
  }

  rule {
    name     = "rate-limit-per-ip"
    priority = 0

    action {
      block {
        custom_response {
          custom_response_body_key = local.web_acl.rate_limit_body_key
          response_code            = 429
        }
      }
    }

    statement {
      rate_based_statement {
        aggregate_key_type    = "IP"
        evaluation_window_sec = local.web_acl.rate_limit_window_seconds
        limit                 = var.rate_limit_per_ip
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name_prefix}-rate-limit-per-ip"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = local.name_prefix
    sampled_requests_enabled   = true
  }
}

resource "aws_wafv2_web_acl_association" "load_balancer" {
  resource_arn = aws_lb.main.arn
  web_acl_arn  = aws_wafv2_web_acl.main.arn
}
