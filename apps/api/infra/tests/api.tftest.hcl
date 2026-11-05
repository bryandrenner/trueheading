# Plans and applies the API's configuration against a mocked AWS provider, so
# these run offline, with no AWS credentials. The mocked lookups stand in for
# what the platform and network configurations create.

mock_provider "aws" {
  # Otherwise the mock renders each policy document as a random string, which
  # the resources that use them reject as invalid JSON. The tests check the
  # documents' statements instead.
  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{}"
    }
  }

  mock_data "aws_db_instance" {
    defaults = {
      address = "b2c-starter-dev.abc123.us-east-1.rds.amazonaws.com"
      db_name = "b2c_starter"
    }
  }

  mock_data "aws_secretsmanager_secret" {
    defaults = {
      arn = "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-api-database-role-AbCdEf"
    }
  }

  mock_data "aws_ecs_cluster" {
    defaults = {
      arn = "arn:aws:ecs:us-east-1:123456789012:cluster/b2c-starter-dev"
    }
  }

  mock_data "aws_security_group" {
    defaults = {
      id = "sg-0000000000000000e"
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

  mock_resource "aws_cloudwatch_log_group" {
    defaults = {
      arn = "arn:aws:logs:us-east-1:123456789012:log-group:/ecs/b2c-starter-dev-api"
    }
  }

  mock_resource "aws_ecr_repository" {
    defaults = {
      arn            = "arn:aws:ecr:us-east-1:123456789012:repository/b2c-starter-api"
      repository_url = "123456789012.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-api"
    }
  }

  mock_resource "aws_ecs_task_definition" {
    defaults = {
      arn = "arn:aws:ecs:us-east-1:123456789012:task-definition/b2c-starter-dev-api:1"
    }
  }

  mock_resource "aws_iam_role" {
    defaults = {
      arn = "arn:aws:iam::123456789012:role/b2c-starter-dev-api-task-execution"
    }
  }

  mock_resource "aws_lb" {
    defaults = {
      arn      = "arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/tf-lb-internal/0123456789abcdef"
      dns_name = "internal-tf-lb-internal-123456789.us-east-1.elb.amazonaws.com"
    }
  }

  mock_resource "aws_lb_listener" {
    defaults = {
      arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:listener/app/tf-lb-internal/0123456789abcdef/0123456789abcdef"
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
}

# The mock gives every security group the same ID, so each gets its own, to tell
# them apart in their rules.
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

variables {
  aws_account_id   = "123456789012"
  environment      = "dev"
  region           = "us-east-1"
  state_bucket     = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase = "a-test-passphrase-of-adequate-length"
}

# A rename in the platform, database, or network configuration can't fail these,
# since their resources are mocked, so these pin the names they're looked up by.
run "looks_up_the_platform_by_name" {
  command = plan

  assert {
    condition     = data.aws_ecs_cluster.main.cluster_name == "b2c-starter-dev"
    error_message = "The cluster should be looked up by the name that the platform configuration gives it."
  }
}

run "looks_up_the_database_by_name" {
  command = plan

  assert {
    condition     = data.aws_security_group.database.name == "b2c-starter-dev-database"
    error_message = "The database's security group should be looked up by the name that the database configuration gives it."
  }

  assert {
    condition     = data.aws_db_instance.main.db_instance_identifier == "b2c-starter-dev"
    error_message = "The instance should be looked up by the identifier that the database configuration gives it."
  }

  assert {
    condition     = data.aws_secretsmanager_secret.api_role.name == "b2c-starter-dev-api-database-role"
    error_message = "The secret should be looked up by the name that the database configuration gives it."
  }
}

run "looks_up_the_network_by_name" {
  command = plan

  assert {
    condition     = data.aws_vpc.main.tags.Name == "b2c-starter-dev"
    error_message = "The VPC should be looked up by the name that the network configuration gives it."
  }

  assert {
    condition     = data.aws_subnets.private.tags.Tier == "private"
    error_message = "The private subnets should be looked up by their tier."
  }
}

run "gives_the_api_a_registry_with_immutable_tags" {
  command = plan

  assert {
    condition     = aws_ecr_repository.api.name == "b2c-starter-api"
    error_message = "The registry should be named for the image."
  }

  assert {
    condition     = aws_ecr_repository.api.image_tag_mutability == "IMMUTABLE"
    error_message = "The registry's tags should be immutable, so a commit's SHA always names the same image."
  }
}

run "outputs_the_registry" {
  command = apply

  assert {
    condition     = output.repository_url == "123456789012.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-api"
    error_message = "The registry should be an output."
  }
}

# The mocked provider accepts any description, but EC2 accepts only these
# characters, at create time.
run "describes_the_security_groups_in_characters_that_ec2_accepts" {
  command = plan

  assert {
    condition = alltrue([
      for description in [
        aws_security_group.api.description,
        aws_security_group.internal_load_balancer.description,
        aws_vpc_security_group_egress_rule.api_https.description,
        aws_vpc_security_group_egress_rule.api_to_database.description,
        aws_vpc_security_group_egress_rule.internal_load_balancer_to_api.description,
        aws_vpc_security_group_ingress_rule.api_from_internal_load_balancer.description,
        aws_vpc_security_group_ingress_rule.database_from_api.description,
        aws_vpc_security_group_ingress_rule.internal_load_balancer_from_vpc.description,
      ] :
      can(regex("^[a-zA-Z0-9. _:/()#,@\\[\\]+=&;{}!$*-]{1,255}$", description))
    ])
    error_message = "Security group and rule descriptions may only hold letters, digits, spaces, and . _-:/()#,@[]+=&;{}!$*, up to 255 characters."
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
      aws_ecs_service.api.name == "b2c-starter-dev-api"
      && aws_ecs_service.api.cluster == data.aws_ecs_cluster.main.arn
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
      aws_ecs_task_definition.api.family == "b2c-starter-dev-api"
      && aws_ecs_task_definition.api.requires_compatibilities == toset(["FARGATE"])
      && aws_ecs_task_definition.api.network_mode == "awsvpc"
      && one(aws_ecs_task_definition.api.runtime_platform).cpu_architecture == "X86_64"
    )
    error_message = "The task definition's family should be named as the deploy workflow expects, for Fargate on x86-64."
  }

  assert {
    condition = (
      one(jsondecode(aws_ecs_task_definition.api.container_definitions)).name == "api"
      && one(jsondecode(aws_ecs_task_definition.api.container_definitions)).image == "123456789012.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-api:not-yet-deployed"
    )
    error_message = "The container should be named for the deployable, with a placeholder image from its registry, which each rollout replaces."
  }

  assert {
    condition = {
      for variable in one(jsondecode(aws_ecs_task_definition.api.container_definitions)).environment :
      variable.name => variable.value
      } == {
      ConnectionStrings__database = "Host=b2c-starter-dev.abc123.us-east-1.rds.amazonaws.com;Port=5432;Database=b2c_starter;SSL Mode=Require;GSS Encryption Mode=Disable"
      OTEL_SERVICE_NAME           = "api"
    }
    error_message = "The container should name the API in its telemetry and its database over TLS, without which it refuses to start, with no credentials in the connection string, and leave ASP.NET Core's environment unset, so it runs as Production."
  }

  assert {
    condition = {
      for secret in one(jsondecode(aws_ecs_task_definition.api.container_definitions)).secrets :
      secret.name => secret.valueFrom
      } == {
      PGPASSWORD = "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-api-database-role-AbCdEf:password::"
      PGUSER     = "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-api-database-role-AbCdEf:username::"
    }
    error_message = "ECS should inject the credentials of the API's own role, rather than the master user's, under the names that Npgsql reads."
  }

  assert {
    condition     = one(jsondecode(aws_ecs_task_definition.api.container_definitions)).logConfiguration.options.awslogs-group == "/ecs/b2c-starter-dev-api"
    error_message = "The tasks' output should go to the API's log group."
  }
}

run "lets_ecs_start_the_api_and_nothing_more" {
  command = apply

  assert {
    condition     = aws_iam_role.api_task_execution.name == "b2c-starter-dev-api-task-execution"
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
      for statement in data.aws_iam_policy_document.api_task_execution.statement :
      statement.resources if statement.resources != toset(["*"])
      ])) == toset([
      "arn:aws:ecr:us-east-1:123456789012:repository/b2c-starter-api",
      "${aws_cloudwatch_log_group.api.arn}:*",
      "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-api-database-role-AbCdEf",
    ])
    error_message = "The task execution role should reach only the API's registry, its log group, and its role's secret."
  }

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.api_task_execution.statement :
      statement.actions if contains(statement.actions, "secretsmanager:GetSecretValue")
    ])) == toset(["secretsmanager:GetSecretValue"])
    error_message = "The task execution role should only read the secret."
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

run "lets_the_api_reach_the_database" {
  command = apply

  assert {
    condition = (
      aws_vpc_security_group_ingress_rule.database_from_api.security_group_id == "sg-0000000000000000e"
      && aws_vpc_security_group_ingress_rule.database_from_api.referenced_security_group_id == "sg-0000000000000000c"
      && aws_vpc_security_group_ingress_rule.database_from_api.from_port == 5432
      && aws_vpc_security_group_ingress_rule.database_from_api.to_port == 5432
    )
    error_message = "The database should accept connections from the API's tasks, on PostgreSQL's port."
  }

  assert {
    condition = (
      aws_vpc_security_group_egress_rule.api_to_database.security_group_id == "sg-0000000000000000c"
      && aws_vpc_security_group_egress_rule.api_to_database.referenced_security_group_id == "sg-0000000000000000e"
      && aws_vpc_security_group_egress_rule.api_to_database.from_port == 5432
      && aws_vpc_security_group_egress_rule.api_to_database.to_port == 5432
    )
    error_message = "The API's tasks should reach only the database on PostgreSQL's port."
  }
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
