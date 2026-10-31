# Plans and applies the platform configuration against a mocked AWS provider,
# so these run offline, with no AWS credentials. The mocked lookups stand in
# for what the dns and network configurations create.

mock_provider "aws" {
  # Otherwise the mock renders each policy document as a random string, which
  # the resources that use them reject as invalid JSON. The tests check the
  # documents' statements instead.
  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{}"
    }
  }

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
      cidr_block = "10.0.0.0/16"
      id         = "vpc-0123456789abcdef0"
    }
  }

  mock_resource "aws_lb" {
    defaults = {
      arn      = "arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/b2c-starter-repo-dev/0123456789abcdef"
      dns_name = "b2c-starter-repo-dev-123456789.us-east-1.elb.amazonaws.com"
      zone_id  = "Z35SXDOTRQ7X7K"
    }
  }

  mock_resource "aws_cloudwatch_log_group" {
    defaults = {
      arn = "arn:aws:logs:us-east-1:123456789012:log-group:/ecs/b2c-starter-repo-dev-public-website"
    }
  }

  mock_resource "aws_ecr_repository" {
    defaults = {
      arn            = "arn:aws:ecr:us-east-1:123456789012:repository/b2c-starter-repo-public-website"
      repository_url = "123456789012.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-repo-public-website"
    }
  }

  mock_resource "aws_ecs_cluster" {
    defaults = {
      arn = "arn:aws:ecs:us-east-1:123456789012:cluster/b2c-starter-repo-dev"
    }
  }

  mock_resource "aws_ecs_task_definition" {
    defaults = {
      arn = "arn:aws:ecs:us-east-1:123456789012:task-definition/b2c-starter-repo-dev-public-website:1"
    }
  }

  mock_resource "aws_iam_role" {
    defaults = {
      arn = "arn:aws:iam::123456789012:role/b2c-starter-repo-dev-public-website-task-execution"
    }
  }

  mock_resource "aws_lb_listener" {
    defaults = {
      arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:listener/app/b2c-starter-repo-dev/0123456789abcdef/0123456789abcdef"
    }
  }

  mock_resource "aws_lb_target_group" {
    defaults = {
      arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/tf-20261030000000000000000001/0123456789abcdef"
    }
  }

  mock_resource "aws_security_group" {
    defaults = {
      id = "sg-0123456789abcdef0"
    }
  }

  mock_resource "aws_wafv2_web_acl" {
    defaults = {
      arn = "arn:aws:wafv2:us-east-1:123456789012:regional/webacl/b2c-starter-repo-dev/00000000-0000-0000-0000-000000000000"
    }
  }
}

# The mock gives every security group the same ID, so each but the public
# load balancer's gets its own, to tell them apart in their rules.
override_resource {
  target = aws_security_group.public_website
  values = {
    id = "sg-0000000000000000b"
  }
}

override_resource {
  target = aws_security_group.api
  values = {
    id = "sg-0000000000000000c"
  }
}

override_resource {
  target = aws_security_group.internal_load_balancer
  values = {
    id = "sg-0000000000000000d"
  }
}

# Likewise, the internal load balancer gets its own address, to tell it apart
# from the public one.
override_resource {
  target = aws_lb.internal
  values = {
    arn      = "arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/tf-lb-internal/0123456789abcdef"
    dns_name = "internal-tf-lb-internal-123456789.us-east-1.elb.amazonaws.com"
  }
}

override_resource {
  target = aws_ecr_repository.deployable["api"]
  values = {
    arn            = "arn:aws:ecr:us-east-1:123456789012:repository/b2c-starter-repo-api"
    repository_url = "123456789012.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-repo-api"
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
    condition     = toset([for repository in aws_ecr_repository.deployable : repository.name]) == toset(["b2c-starter-repo-api", "b2c-starter-repo-public-website"])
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
run "describes_the_security_groups_in_characters_that_ec2_accepts" {
  command = plan

  assert {
    condition = alltrue([
      for description in concat(
        [
          aws_security_group.api.description,
          aws_security_group.internal_load_balancer.description,
          aws_security_group.load_balancer.description,
          aws_security_group.public_website.description,
        ],
        [for rule in aws_vpc_security_group_ingress_rule.load_balancer : rule.description],
        [
          aws_vpc_security_group_egress_rule.api_https.description,
          aws_vpc_security_group_egress_rule.internal_load_balancer_to_api.description,
          aws_vpc_security_group_egress_rule.load_balancer_to_public_website.description,
          aws_vpc_security_group_egress_rule.public_website_https.description,
          aws_vpc_security_group_ingress_rule.api_from_internal_load_balancer.description,
          aws_vpc_security_group_ingress_rule.internal_load_balancer_from_vpc.description,
          aws_vpc_security_group_ingress_rule.public_website_from_load_balancer.description,
        ],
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
      && one(record.alias).name == "b2c-starter-repo-dev-123456789.us-east-1.elb.amazonaws.com"
      && one(record.alias).zone_id == "Z35SXDOTRQ7X7K"
    ])
    error_message = "Each record should alias the load balancer, in the base domain's zone."
  }
}

run "outputs_each_deployables_registry" {
  command = apply

  assert {
    condition     = keys(output.repository_urls) == ["api", "public-website"]
    error_message = "Each deployable's registry should be an output, keyed by its Nx project."
  }
}

run "serves_the_public_website_at_the_base_domain" {
  command = apply

  assert {
    condition = (
      one(one(aws_lb_listener_rule.public_website.condition).host_header).values == toset(["b2cstarter.example.com"])
      && aws_lb_listener_rule.public_website.listener_arn == aws_lb_listener.https.arn
    )
    error_message = "HTTPS requests for the base domain should have their own rule."
  }

  assert {
    condition = (
      one(aws_lb_listener_rule.public_website.action).type == "forward"
      && one(aws_lb_listener_rule.public_website.action).target_group_arn == aws_lb_target_group.public_website.arn
    )
    error_message = "The base domain's rule should forward to the public website's target group."
  }

  assert {
    condition = (
      aws_lb_target_group.public_website.target_type == "ip"
      && aws_lb_target_group.public_website.port == 8080
      && aws_lb_target_group.public_website.protocol == "HTTP"
    )
    error_message = "The target group should send plain HTTP to each task's own address, on nginx's unprivileged port."
  }

  assert {
    condition = (
      one(aws_lb_target_group.public_website.health_check).path == "/"
      && one(aws_lb_target_group.public_website.health_check).matcher == "200"
    )
    error_message = "A task should be healthy only while it serves the homepage."
  }
}

run "runs_the_public_website_in_the_private_subnets" {
  command = apply

  assert {
    condition = (
      aws_ecs_service.public_website.name == "b2c-starter-repo-dev-public-website"
      && aws_ecs_service.public_website.cluster == aws_ecs_cluster.main.arn
    )
    error_message = "The service should be named for the environment and the deployable, as the deploy workflow expects."
  }

  assert {
    condition = (
      !one(aws_ecs_service.public_website.network_configuration).assign_public_ip
      && toset(one(aws_ecs_service.public_website.network_configuration).subnets) == toset(["subnet-0000000000000000a", "subnet-0000000000000000b"])
      && data.aws_subnets.private.tags.Tier == "private"
    )
    error_message = "The tasks should run in the private subnets, with no public IP address."
  }

  assert {
    condition = (
      one(aws_ecs_service.public_website.load_balancer).container_name == "public-website"
      && one(aws_ecs_service.public_website.load_balancer).container_port == 8080
      && one(aws_ecs_service.public_website.load_balancer).target_group_arn == aws_lb_target_group.public_website.arn
    )
    error_message = "The service should register its container's port in the target group."
  }

  assert {
    condition     = aws_ecs_service.public_website.propagate_tags == "SERVICE"
    error_message = "The tasks should carry the service's tags, so the budget counts their cost."
  }
}

run "rolls_back_a_rollout_that_fails" {
  command = plan

  assert {
    condition = (
      one(aws_ecs_service.public_website.deployment_circuit_breaker).enable
      && one(aws_ecs_service.public_website.deployment_circuit_breaker).rollback
    )
    error_message = "A rollout whose tasks keep failing should roll back to the previous version."
  }
}

run "shapes_the_public_websites_task_for_the_deploy_workflow" {
  command = apply

  assert {
    condition = (
      aws_ecs_task_definition.public_website.family == "b2c-starter-repo-dev-public-website"
      && aws_ecs_task_definition.public_website.requires_compatibilities == toset(["FARGATE"])
      && aws_ecs_task_definition.public_website.network_mode == "awsvpc"
    )
    error_message = "The task definition's family should be named as the deploy workflow expects, for Fargate."
  }

  assert {
    condition     = one(aws_ecs_task_definition.public_website.runtime_platform).cpu_architecture == "X86_64"
    error_message = "The task should run on x86-64, which the deploy workflow builds and pushes."
  }

  assert {
    condition = (
      one(jsondecode(aws_ecs_task_definition.public_website.container_definitions)).name == "public-website"
      && one(jsondecode(aws_ecs_task_definition.public_website.container_definitions)).image == "123456789012.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-repo-public-website:not-yet-deployed"
    )
    error_message = "The container should be named for the deployable, with a placeholder image from its registry, which each rollout replaces."
  }

  assert {
    condition = (
      one(jsondecode(aws_ecs_task_definition.public_website.container_definitions)).logConfiguration.options.awslogs-group == "/ecs/b2c-starter-repo-dev-public-website"
      && aws_cloudwatch_log_group.public_website.retention_in_days > 0
    )
    error_message = "The tasks' output should go to a log group that expires it."
  }
}

run "lets_ecs_pull_the_image_and_write_logs_and_nothing_more" {
  command = apply

  assert {
    condition     = aws_iam_role.public_website_task_execution.name == "b2c-starter-repo-dev-public-website-task-execution"
    error_message = "The task execution role should end in `-task-execution`, which the deploy role may pass to ECS."
  }

  assert {
    condition = toset(one([
      for principal in data.aws_iam_policy_document.ecs_tasks_trust.statement[0].principals :
      principal.identifiers if principal.type == "Service"
    ])) == toset(["ecs-tasks.amazonaws.com"])
    error_message = "Only ECS tasks should assume the task execution role."
  }

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.public_website_task_execution.statement :
      statement.resources if statement.resources != toset(["*"])
      ])) == toset([
      "arn:aws:ecr:us-east-1:123456789012:repository/b2c-starter-repo-public-website",
      "arn:aws:logs:us-east-1:123456789012:log-group:/ecs/b2c-starter-repo-dev-public-website:*",
    ])
    error_message = "The task execution role should reach only the public website's registry and log group."
  }

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.public_website_task_execution.statement :
      statement.actions if statement.resources == toset(["*"])
    ])) == toset(["ecr:GetAuthorizationToken"])
    error_message = "Only ECR's authorization token, which isn't scoped to a repository, should apply to every resource."
  }
}

run "lets_only_the_load_balancer_reach_the_public_website" {
  command = apply

  assert {
    condition = (
      aws_vpc_security_group_ingress_rule.public_website_from_load_balancer.security_group_id == "sg-0000000000000000b"
      && aws_vpc_security_group_ingress_rule.public_website_from_load_balancer.referenced_security_group_id == "sg-0123456789abcdef0"
      && aws_vpc_security_group_ingress_rule.public_website_from_load_balancer.from_port == 8080
      && aws_vpc_security_group_ingress_rule.public_website_from_load_balancer.to_port == 8080
    )
    error_message = "The tasks should accept connections only from the load balancer, on nginx's port."
  }

  assert {
    condition = (
      aws_vpc_security_group_egress_rule.load_balancer_to_public_website.security_group_id == "sg-0123456789abcdef0"
      && aws_vpc_security_group_egress_rule.load_balancer_to_public_website.referenced_security_group_id == "sg-0000000000000000b"
      && aws_vpc_security_group_egress_rule.load_balancer_to_public_website.from_port == 8080
    )
    error_message = "The load balancer should reach the tasks on nginx's port."
  }

  assert {
    condition     = one(aws_ecs_service.public_website.network_configuration).security_groups == toset(["sg-0000000000000000b"])
    error_message = "The tasks should be in their own security group."
  }
}

run "keeps_the_internal_load_balancer_inside_the_vpc" {
  command = plan

  assert {
    condition     = aws_lb.internal.internal && aws_lb.internal.load_balancer_type == "application"
    error_message = "The internal load balancer should be an application load balancer that faces only the VPC."
  }

  assert {
    condition     = toset(aws_lb.internal.subnets) == toset(["subnet-0000000000000000a", "subnet-0000000000000000b"]) && data.aws_subnets.private.tags.Tier == "private"
    error_message = "The internal load balancer should sit in the private subnets."
  }

  assert {
    condition     = aws_lb.internal.drop_invalid_header_fields
    error_message = "The internal load balancer should drop invalid header fields."
  }
}

run "lets_only_the_vpc_reach_the_internal_load_balancer" {
  command = apply

  assert {
    condition = (
      aws_vpc_security_group_ingress_rule.internal_load_balancer_from_vpc.security_group_id == "sg-0000000000000000d"
      && aws_vpc_security_group_ingress_rule.internal_load_balancer_from_vpc.cidr_ipv4 == "10.0.0.0/16"
      && aws_vpc_security_group_ingress_rule.internal_load_balancer_from_vpc.from_port == 80
      && aws_vpc_security_group_ingress_rule.internal_load_balancer_from_vpc.to_port == 80
    )
    error_message = "The internal load balancer should accept HTTP only from inside the VPC."
  }

  assert {
    condition     = aws_lb.internal.security_groups == toset(["sg-0000000000000000d"])
    error_message = "The internal load balancer should be in its own security group."
  }
}

run "answers_an_unmatched_internal_request_with_a_404" {
  command = plan

  assert {
    condition = (
      aws_lb_listener.internal_http.port == 80
      && aws_lb_listener.internal_http.protocol == "HTTP"
      && one(aws_lb_listener.internal_http.default_action).type == "fixed-response"
      && one(one(aws_lb_listener.internal_http.default_action).fixed_response).status_code == "404"
    )
    error_message = "The internal load balancer should listen for HTTP, and answer a request that no rule matches with a 404."
  }
}

run "outputs_the_internal_load_balancers_address" {
  command = apply

  assert {
    condition     = output.internal_load_balancer_dns_name == "internal-tf-lb-internal-123456789.us-east-1.elb.amazonaws.com"
    error_message = "The internal load balancer's DNS name should be an output, for the hosts that call the API."
  }
}

run "serves_the_api_only_through_the_internal_load_balancer" {
  command = apply

  assert {
    condition = (
      aws_lb_listener_rule.api.listener_arn == aws_lb_listener.internal_http.arn
      && one(one(aws_lb_listener_rule.api.condition).path_pattern).values == toset(["/*"])
    )
    error_message = "Every request to the internal load balancer should have the API's rule."
  }

  assert {
    condition = (
      one(aws_lb_listener_rule.api.action).type == "forward"
      && one(aws_lb_listener_rule.api.action).target_group_arn == aws_lb_target_group.api.arn
    )
    error_message = "The API's rule should forward to its target group."
  }

  assert {
    condition = (
      aws_lb_target_group.api.target_type == "ip"
      && aws_lb_target_group.api.port == 8080
      && aws_lb_target_group.api.protocol == "HTTP"
    )
    error_message = "The target group should send plain HTTP to each task's own address, on ASP.NET Core's port."
  }
}

run "takes_api_tasks_only_once_they_report_healthy" {
  command = plan

  assert {
    condition = (
      one(aws_lb_target_group.api.health_check).path == "/health"
      && one(aws_lb_target_group.api.health_check).matcher == "200"
    )
    error_message = "A task should be healthy only while its health check, which covers its dependencies, passes."
  }

  assert {
    condition = (
      one(aws_ecs_service.api.deployment_circuit_breaker).enable
      && one(aws_ecs_service.api.deployment_circuit_breaker).rollback
    )
    error_message = "A rollout whose tasks keep failing, or never report healthy, should roll back to the previous version."
  }
}

run "runs_the_api_in_the_private_subnets" {
  command = apply

  assert {
    condition = (
      aws_ecs_service.api.name == "b2c-starter-repo-dev-api"
      && aws_ecs_service.api.cluster == aws_ecs_cluster.main.arn
    )
    error_message = "The service should be named for the environment and the deployable, as the deploy workflow expects."
  }

  assert {
    condition = (
      !one(aws_ecs_service.api.network_configuration).assign_public_ip
      && toset(one(aws_ecs_service.api.network_configuration).subnets) == toset(["subnet-0000000000000000a", "subnet-0000000000000000b"])
    )
    error_message = "The tasks should run in the private subnets, with no public IP address."
  }

  assert {
    condition = (
      one(aws_ecs_service.api.load_balancer).container_name == "api"
      && one(aws_ecs_service.api.load_balancer).container_port == 8080
      && one(aws_ecs_service.api.load_balancer).target_group_arn == aws_lb_target_group.api.arn
    )
    error_message = "The service should register its container's port in the target group."
  }

  assert {
    condition     = aws_ecs_service.api.propagate_tags == "SERVICE"
    error_message = "The tasks should carry the service's tags, so the budget counts their cost."
  }
}

run "shapes_the_apis_task_for_the_deploy_workflow" {
  command = apply

  assert {
    condition = (
      aws_ecs_task_definition.api.family == "b2c-starter-repo-dev-api"
      && aws_ecs_task_definition.api.requires_compatibilities == toset(["FARGATE"])
      && aws_ecs_task_definition.api.network_mode == "awsvpc"
      && one(aws_ecs_task_definition.api.runtime_platform).cpu_architecture == "X86_64"
    )
    error_message = "The task definition's family should be named as the deploy workflow expects, for Fargate on x86-64."
  }

  assert {
    condition = (
      one(jsondecode(aws_ecs_task_definition.api.container_definitions)).name == "api"
      && one(jsondecode(aws_ecs_task_definition.api.container_definitions)).image == "123456789012.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-repo-api:not-yet-deployed"
    )
    error_message = "The container should be named for the deployable, with a placeholder image from its registry, which each rollout replaces."
  }

  assert {
    condition = {
      for variable in one(jsondecode(aws_ecs_task_definition.api.container_definitions)).environment :
      variable.name => variable.value
    } == { OTEL_SERVICE_NAME = "api" }
    error_message = "The container should name the API in its telemetry, without which it refuses to start, and leave ASP.NET Core's environment unset, so it runs as Production."
  }

  assert {
    condition     = one(jsondecode(aws_ecs_task_definition.api.container_definitions)).logConfiguration.options.awslogs-group == "/ecs/b2c-starter-repo-dev-api"
    error_message = "The tasks' output should go to the API's log group."
  }
}

run "lets_ecs_start_the_api_and_nothing_more" {
  command = apply

  assert {
    condition     = aws_iam_role.api_task_execution.name == "b2c-starter-repo-dev-api-task-execution"
    error_message = "The task execution role should end in `-task-execution`, which the deploy role may pass to ECS."
  }

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.api_task_execution.statement :
      statement.resources if statement.resources != toset(["*"])
      ])) == toset([
      "arn:aws:ecr:us-east-1:123456789012:repository/b2c-starter-repo-api",
      "${aws_cloudwatch_log_group.api.arn}:*",
    ])
    error_message = "The task execution role should reach only the API's registry and log group."
  }
}

run "lets_only_the_internal_load_balancer_reach_the_api" {
  command = apply

  assert {
    condition = (
      aws_vpc_security_group_ingress_rule.api_from_internal_load_balancer.security_group_id == "sg-0000000000000000c"
      && aws_vpc_security_group_ingress_rule.api_from_internal_load_balancer.referenced_security_group_id == "sg-0000000000000000d"
      && aws_vpc_security_group_ingress_rule.api_from_internal_load_balancer.from_port == 8080
      && aws_vpc_security_group_ingress_rule.api_from_internal_load_balancer.to_port == 8080
    )
    error_message = "The tasks should accept connections only from the internal load balancer, on ASP.NET Core's port."
  }

  assert {
    condition = (
      aws_vpc_security_group_egress_rule.internal_load_balancer_to_api.security_group_id == "sg-0000000000000000d"
      && aws_vpc_security_group_egress_rule.internal_load_balancer_to_api.referenced_security_group_id == "sg-0000000000000000c"
      && aws_vpc_security_group_egress_rule.internal_load_balancer_to_api.from_port == 8080
    )
    error_message = "The internal load balancer should reach the tasks on ASP.NET Core's port."
  }

  assert {
    condition     = one(aws_ecs_service.api.network_configuration).security_groups == toset(["sg-0000000000000000c"])
    error_message = "The tasks should be in their own security group."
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
