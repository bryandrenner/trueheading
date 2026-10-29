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
      arn      = "arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/b2c-starter-repo-dev/0123456789abcdef"
      dns_name = "b2c-starter-repo-dev-123456789.us-east-1.elb.amazonaws.com"
      zone_id  = "Z35SXDOTRQ7X7K"
    }
  }

  mock_resource "aws_security_group" {
    defaults = {
      id = "sg-0123456789abcdef0"
    }
  }
}

variables {
  aws_account_id   = "123456789012"
  base_domain      = "b2cstarter.example.com"
  environment      = "dev"
  region           = "us-east-1"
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
    condition     = data.aws_vpc.main.tags.Name == "b2c-starter-repo-dev"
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
    condition     = aws_ecs_cluster.main.name == "b2c-starter-repo-dev"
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

run "gives_each_deployable_a_registry_with_immutable_tags" {
  command = plan

  assert {
    condition     = toset([for repository in aws_ecr_repository.deployable : repository.name]) == toset(["b2c-starter-repo-public-website"])
    error_message = "Each deployable should have a registry named for its image."
  }

  assert {
    condition     = alltrue([for repository in aws_ecr_repository.deployable : repository.image_tag_mutability == "IMMUTABLE"])
    error_message = "Each registry's tags should be immutable, so a commit's SHA always names the same image."
  }
}

run "puts_the_load_balancer_on_the_internet" {
  command = plan

  assert {
    condition     = aws_lb.main.name == "b2c-starter-repo-dev" && aws_lb.main.load_balancer_type == "application"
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
run "describes_the_security_group_in_characters_that_ec2_accepts" {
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
      && one(record.alias).name == "b2c-starter-repo-dev-123456789.us-east-1.elb.amazonaws.com"
      && one(record.alias).zone_id == "Z35SXDOTRQ7X7K"
    ])
    error_message = "Each record should alias the load balancer, in the base domain's zone."
  }
}

run "outputs_each_deployables_registry" {
  command = apply

  assert {
    condition     = keys(output.repository_urls) == ["public-website"]
    error_message = "Each deployable's registry should be an output, keyed by its Nx project."
  }
}

run "rejects_an_uppercase_base_domain" {
  command = plan

  variables {
    base_domain = "B2CStarter.example.com"
  }

  expect_failures = [var.base_domain]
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
