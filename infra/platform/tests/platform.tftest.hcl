# Plans and applies the platform configuration against a mocked AWS provider,
# so these run offline, with no AWS credentials. The mocked lookups stand in
# for what the dns and network configurations create.

mock_provider "aws" {
  mock_data "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000"
    }
  }

  mock_data "aws_route53_zone" {
    defaults = {
      zone_id = "Z0123456789ABCDEFGHIJ"
    }
  }

  mock_data "aws_subnets" {
    defaults = {
      ids = ["subnet-0000000000000000a", "subnet-0000000000000000b"]
    }
  }

  mock_data "aws_vpc" {
    defaults = {
      id = "vpc-0123456789abcdef0"
    }
  }

  mock_resource "aws_lb" {
    defaults = {
      arn      = "arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/b2c-starter-dev/0123456789abcdef"
      dns_name = "b2c-starter-dev-123456789.us-east-1.elb.amazonaws.com"
      zone_id  = "Z35SXDOTRQ7X7K"
    }
  }

  mock_resource "aws_security_group" {
    defaults = {
      id = "sg-0123456789abcdef0"
    }
  }

  mock_resource "aws_wafv2_web_acl" {
    defaults = {
      arn = "arn:aws:wafv2:us-east-1:123456789012:regional/webacl/b2c-starter-dev/00000000-0000-0000-0000-000000000000"
    }
  }
}

variables {
  aws_account_id   = "123456789012"
  base_domain      = "b2cstarter.example.com"
  environment      = "dev"
  region           = "us-east-1"
  state_bucket     = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase = "a-test-passphrase-of-adequate-length"
}

run "looks_up_the_issued_certificate_for_the_base_domain" {
  command = plan

  assert {
    condition     = data.aws_acm_certificate.base_domain.domain == "b2cstarter.example.com" && data.aws_acm_certificate.base_domain.statuses == tolist(["ISSUED"])
    error_message = "The certificate should be looked up by the base domain, and only once it's issued."
  }
}

run "looks_up_the_network_by_name" {
  command = plan

  assert {
    condition     = data.aws_vpc.main.tags.Name == "b2c-starter-dev"
    error_message = "The VPC should be looked up by the name that the network configuration gives it."
  }

  assert {
    condition     = data.aws_subnets.public.tags.Tier == "public"
    error_message = "The load balancer's subnets should be looked up by their tier."
  }
}

run "runs_the_cluster_on_fargate" {
  command = plan

  assert {
    condition     = aws_ecs_cluster.main.name == "b2c-starter-dev"
    error_message = "The cluster should be named for the environment."
  }

  assert {
    condition     = aws_ecs_cluster_capacity_providers.main.capacity_providers == toset(["FARGATE"])
    error_message = "The cluster should run tasks on Fargate."
  }

  assert {
    condition     = one(aws_ecs_cluster_capacity_providers.main.default_capacity_provider_strategy).capacity_provider == "FARGATE"
    error_message = "Tasks should run on Fargate by default."
  }
}

run "puts_the_load_balancer_on_the_internet" {
  command = plan

  assert {
    condition     = aws_lb.main.name == "b2c-starter-dev" && aws_lb.main.load_balancer_type == "application"
    error_message = "The environment should have an application load balancer, named for it."
  }

  assert {
    condition     = !aws_lb.main.internal && toset(aws_lb.main.subnets) == toset(["subnet-0000000000000000a", "subnet-0000000000000000b"])
    error_message = "The load balancer should face the internet, from the public subnets."
  }

  assert {
    condition     = aws_lb.main.drop_invalid_header_fields
    error_message = "The load balancer should drop invalid header fields."
  }
}

run "lets_anyone_reach_the_listeners" {
  command = plan

  assert {
    condition = alltrue([
      for name, port in { http = 80, https = 443 } :
      aws_vpc_security_group_ingress_rule.load_balancer[name].cidr_ipv4 == "0.0.0.0/0"
      && aws_vpc_security_group_ingress_rule.load_balancer[name].from_port == port
      && aws_vpc_security_group_ingress_rule.load_balancer[name].to_port == port
      && aws_vpc_security_group_ingress_rule.load_balancer[name].ip_protocol == "tcp"
    ])
    error_message = "The load balancer should accept HTTP and HTTPS from anywhere."
  }

  assert {
    condition     = length(aws_vpc_security_group_ingress_rule.load_balancer) == 2
    error_message = "The load balancer should accept nothing else."
  }
}

# The mocked provider accepts any description, but EC2 accepts only these
# characters, at create time.
run "describes_the_security_groups_in_characters_that_ec2_accepts" {
  command = plan

  assert {
    condition = alltrue([
      for description in concat(
        [aws_security_group.load_balancer.description],
        [for rule in aws_vpc_security_group_ingress_rule.load_balancer : rule.description],
      ) :
      can(regex("^[a-zA-Z0-9. _:/()#,@\\[\\]+=&;{}!$*-]{1,255}$", description))
    ])
    error_message = "Security group and rule descriptions may only hold letters, digits, spaces, and . _-:/()#,@[]+=&;{}!$*, up to 255 characters."
  }
}

run "redirects_http_to_https" {
  command = plan

  assert {
    condition     = aws_lb_listener.http.port == 80 && aws_lb_listener.http.protocol == "HTTP"
    error_message = "The load balancer should listen for HTTP."
  }

  assert {
    condition = (
      one(aws_lb_listener.http.default_action).type == "redirect"
      && one(one(aws_lb_listener.http.default_action).redirect).protocol == "HTTPS"
      && one(one(aws_lb_listener.http.default_action).redirect).port == "443"
      && one(one(aws_lb_listener.http.default_action).redirect).status_code == "HTTP_301"
    )
    error_message = "Every HTTP request should be permanently redirected to HTTPS."
  }
}

run "serves_https_with_the_certificate" {
  command = plan

  assert {
    condition     = aws_lb_listener.https.port == 443 && aws_lb_listener.https.protocol == "HTTPS"
    error_message = "The load balancer should listen for HTTPS."
  }

  assert {
    condition     = aws_lb_listener.https.certificate_arn == "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000"
    error_message = "The HTTPS listener should serve the base domain's certificate."
  }

  assert {
    condition     = startswith(aws_lb_listener.https.ssl_policy, "ELBSecurityPolicy-TLS13-1-2-")
    error_message = "The HTTPS listener should accept only TLS 1.2 and later."
  }
}

run "answers_an_unknown_host_with_a_404" {
  command = plan

  assert {
    condition = (
      one(aws_lb_listener.https.default_action).type == "fixed-response"
      && one(one(aws_lb_listener.https.default_action).fixed_response).status_code == "404"
    )
    error_message = "A request that no rule matches, such as for an unknown host, should get a 404."
  }
}

run "rate_limits_each_ip_at_the_load_balancer" {
  command = apply

  assert {
    condition = (
      aws_wafv2_web_acl_association.load_balancer.resource_arn == aws_lb.main.arn
      && aws_wafv2_web_acl_association.load_balancer.web_acl_arn == aws_wafv2_web_acl.main.arn
    )
    error_message = "The web ACL should be attached to the load balancer, so it covers every host behind it."
  }

  assert {
    condition = (
      aws_wafv2_web_acl.main.scope == "REGIONAL"
      && length(one(aws_wafv2_web_acl.main.default_action).allow) == 1
      && length(aws_wafv2_web_acl.main.rule) == 1
    )
    error_message = "The web ACL should allow every request that its one rule doesn't block."
  }

  assert {
    condition = (
      one(one(one(aws_wafv2_web_acl.main.rule).statement).rate_based_statement).aggregate_key_type == "IP"
      && one(one(one(aws_wafv2_web_acl.main.rule).statement).rate_based_statement).limit == 3000
    )
    error_message = "The rule should count each IP's requests, with a generous limit by default."
  }

  assert {
    condition     = one(one(one(one(aws_wafv2_web_acl.main.rule).action).block).custom_response).response_code == 429
    error_message = "An IP over the limit should get a 429."
  }

  assert {
    condition = (
      one(one(aws_wafv2_web_acl.main.rule).visibility_config).cloudwatch_metrics_enabled
      && one(one(aws_wafv2_web_acl.main.rule).visibility_config).sampled_requests_enabled
    )
    error_message = "The rule's blocked requests should show in WAF's metrics, with samples."
  }
}

run "takes_the_rate_limit_from_a_variable" {
  command = plan

  variables {
    rate_limit_per_ip = 10
  }

  assert {
    condition     = one(one(one(aws_wafv2_web_acl.main.rule).statement).rate_based_statement).limit == 10
    error_message = "The rule's limit should be the variable's value."
  }
}

run "points_the_base_domain_and_its_subdomains_at_the_load_balancer" {
  command = apply

  assert {
    condition = toset([for record in aws_route53_record.load_balancer : record.name]) == toset([
      "b2cstarter.example.com",
      "*.b2cstarter.example.com",
    ])
    error_message = "The base domain and its subdomains should have records."
  }

  assert {
    condition = alltrue([
      for record in aws_route53_record.load_balancer :
      record.zone_id == "Z0123456789ABCDEFGHIJ"
      && record.type == "A"
      && one(record.alias).name == "b2c-starter-dev-123456789.us-east-1.elb.amazonaws.com"
      && one(record.alias).zone_id == "Z35SXDOTRQ7X7K"
    ])
    error_message = "Each record should alias the load balancer, in the base domain's zone."
  }
}

run "rejects_an_uppercase_base_domain" {
  command = plan

  variables {
    base_domain = "B2CStarter.example.com"
  }

  expect_failures = [var.base_domain]
}

run "rejects_a_rate_limit_below_wafs_minimum" {
  command = plan

  variables {
    rate_limit_per_ip = 9
  }

  expect_failures = [var.rate_limit_per_ip]
}

run "rejects_a_fractional_rate_limit" {
  command = plan

  variables {
    rate_limit_per_ip = 100.5
  }

  expect_failures = [var.rate_limit_per_ip]
}

run "rejects_a_malformed_account_id" {
  command = plan

  variables {
    aws_account_id = "REPLACE_WITH_THE_DEV_ACCOUNT_ID"
  }

  expect_failures = [var.aws_account_id]
}

run "rejects_a_short_state_passphrase" {
  command = plan

  variables {
    state_passphrase = "too-short"
  }

  expect_failures = [var.state_passphrase]
}
