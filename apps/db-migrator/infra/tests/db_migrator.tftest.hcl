# Plans and applies the DB migrator's configuration against a mocked AWS provider,
# so these run offline, with no AWS credentials. The mocked lookups stand in for
# what the database and network configurations create.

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
      master_user_secret = [
        {
          kms_key_id    = "arn:aws:kms:us-east-1:123456789012:key/mock"
          secret_arn    = "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-mock-AbCdEf"
          secret_status = "active"
        },
      ]
      port = 5432
    }
  }

  mock_data "aws_secretsmanager_secret" {
    defaults = {
      arn = "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-api-database-role-AbCdEf"
    }
  }

  mock_data "aws_security_group" {
    defaults = {
      id = "sg-0000000000000000e"
    }
  }

  mock_data "aws_vpc" {
    defaults = {
      id = "vpc-0123456789abcdef0"
    }
  }

  mock_resource "aws_cloudwatch_log_group" {
    defaults = {
      arn = "arn:aws:logs:us-east-1:123456789012:log-group:/ecs/b2c-starter-dev-db-migrator"
    }
  }

  mock_resource "aws_ecr_repository" {
    defaults = {
      arn            = "arn:aws:ecr:us-east-1:123456789012:repository/b2c-starter-db-migrator"
      repository_url = "123456789012.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-db-migrator"
    }
  }

  mock_resource "aws_ecs_task_definition" {
    defaults = {
      arn = "arn:aws:ecs:us-east-1:123456789012:task-definition/b2c-starter-dev-db-migrator:1"
    }
  }

  mock_resource "aws_iam_role" {
    defaults = {
      arn = "arn:aws:iam::123456789012:role/b2c-starter-dev-db-migrator-task-execution"
    }
  }

  mock_resource "aws_security_group" {
    defaults = {
      id = "sg-0000000000000000c"
    }
  }
}

# The mock gives every secret the same ARN, so this tells the identity role's apart.
override_data {
  target = data.aws_secretsmanager_secret.identity_role
  values = {
    arn = "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-identity-database-role-GhIjKl"
  }
}

variables {
  aws_account_id   = "123456789012"
  environment      = "dev"
  region           = "us-east-1"
  state_bucket     = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase = "a-test-passphrase-of-adequate-length"
}

# A rename in the database or network configuration can't fail these, since their
# resources are mocked, so these pin the names they're looked up by.
run "looks_up_the_database_by_name" {
  command = plan

  assert {
    condition     = data.aws_db_instance.main.db_instance_identifier == "b2c-starter-dev"
    error_message = "The instance should be looked up by the name that the database configuration gives it."
  }

  assert {
    condition     = data.aws_security_group.database.name == "b2c-starter-dev-database"
    error_message = "The database's security group should be looked up by the name that the database configuration gives it."
  }
}

# A rename in the database configuration can't fail these, since its resources are
# mocked, so this pins the names that its secrets are looked up by.
run "looks_up_the_roles_secrets_by_name" {
  command = plan

  assert {
    condition     = data.aws_secretsmanager_secret.api_role.name == "b2c-starter-dev-api-database-role"
    error_message = "The API role's secret should be looked up by the name that the database configuration gives it."
  }

  assert {
    condition     = data.aws_secretsmanager_secret.identity_role.name == "b2c-starter-dev-identity-database-role"
    error_message = "The identity role's secret should be looked up by the name that the database configuration gives it."
  }
}

run "looks_up_the_network_by_name" {
  command = plan

  assert {
    condition     = data.aws_vpc.main.tags.Name == "b2c-starter-dev"
    error_message = "The VPC should be looked up by the name that the network configuration gives it."
  }
}

run "gives_the_db_migrator_a_registry_with_immutable_tags" {
  command = plan

  assert {
    condition     = aws_ecr_repository.db_migrator.name == "b2c-starter-db-migrator"
    error_message = "The registry should be named for the image, as the deploy workflow expects."
  }

  assert {
    condition     = aws_ecr_repository.db_migrator.image_tag_mutability == "IMMUTABLE"
    error_message = "The registry's tags should be immutable, so a commit's SHA always names the same image."
  }
}

# The mocked provider accepts any description, but EC2 accepts only these
# characters, at create time.
run "describes_the_security_groups_in_characters_that_ec2_accepts" {
  command = plan

  assert {
    condition = alltrue([
      for description in [
        aws_security_group.db_migrator.description,
        aws_vpc_security_group_egress_rule.db_migrator_https.description,
        aws_vpc_security_group_egress_rule.db_migrator_to_database.description,
        aws_vpc_security_group_ingress_rule.database_from_db_migrator.description,
      ] :
      can(regex("^[a-zA-Z0-9. _:/()#,@\\[\\]+=&;{}!$*-]{1,255}$", description))
    ])
    error_message = "Security group and rule descriptions may only hold letters, digits, spaces, and . _-:/()#,@[]+=&;{}!$*, up to 255 characters."
  }
}

run "shapes_the_task_for_the_deploy_workflow" {
  command = apply

  assert {
    condition = (
      aws_ecs_task_definition.db_migrator.family == "b2c-starter-dev-db-migrator"
      && aws_ecs_task_definition.db_migrator.requires_compatibilities == toset(["FARGATE"])
      && aws_ecs_task_definition.db_migrator.network_mode == "awsvpc"
      && one(aws_ecs_task_definition.db_migrator.runtime_platform).cpu_architecture == "X86_64"
    )
    error_message = "The task definition's family should be named as the deploy workflow expects, for Fargate on x86-64."
  }

  assert {
    condition = (
      one(jsondecode(aws_ecs_task_definition.db_migrator.container_definitions)).name == "db-migrator"
      && one(jsondecode(aws_ecs_task_definition.db_migrator.container_definitions)).image == "123456789012.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-db-migrator:not-yet-deployed"
    )
    error_message = "The container should be named for the deployable, with a placeholder image from its registry, which each run replaces."
  }

  assert {
    condition     = one(jsondecode(aws_ecs_task_definition.db_migrator.container_definitions)).logConfiguration.options.awslogs-group == "/ecs/b2c-starter-dev-db-migrator"
    error_message = "The tasks' output should go to the DB migrator's log group."
  }
}

run "connects_over_tls_with_no_credentials_in_the_connection_string" {
  command = apply

  assert {
    condition = {
      for variable in one(jsondecode(aws_ecs_task_definition.db_migrator.container_definitions)).environment :
      variable.name => variable.value
      } == {
      ConnectionStrings__database         = "Host=b2c-starter-dev.abc123.us-east-1.rds.amazonaws.com;Port=5432;Database=b2c_starter;SSL Mode=Require;GSS Encryption Mode=Disable"
      ConnectionStrings__identityDatabase = "Host=b2c-starter-dev.abc123.us-east-1.rds.amazonaws.com;Port=5432;Database=b2c_starter_identity;SSL Mode=Require;GSS Encryption Mode=Disable"
      OTEL_SERVICE_NAME                   = "db-migrator"
    }
    error_message = "Each connection string should name the instance and its database, require TLS, which RDS insists on, and hold no credentials, and the container should name the migrator in its telemetry, without which it refuses to start."
  }
}

run "reads_the_credentials_from_rdss_secret_when_each_task_starts" {
  command = apply

  assert {
    condition = {
      for secret in one(jsondecode(aws_ecs_task_definition.db_migrator.container_definitions)).secrets :
      secret.name => secret.valueFrom
      } == {
      ApiDatabaseRole__Password      = "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-api-database-role-AbCdEf:password::"
      ApiDatabaseRole__Username      = "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-api-database-role-AbCdEf:username::"
      IdentityDatabaseRole__Password = "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-identity-database-role-GhIjKl:password::"
      IdentityDatabaseRole__Username = "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-identity-database-role-GhIjKl:username::"
      PGPASSWORD                     = "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-mock-AbCdEf:password::"
      PGUSER                         = "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-mock-AbCdEf:username::"
    }
    error_message = "ECS should inject the master user's credentials under the names that Npgsql reads, and the API's and identity host's roles' under the names that the migrator's options read."
  }
}

run "lets_ecs_start_the_task_and_nothing_more" {
  command = apply

  assert {
    condition     = aws_iam_role.db_migrator_task_execution.name == "b2c-starter-dev-db-migrator-task-execution"
    error_message = "The task execution role should end in `-task-execution`, which the deploy role may pass to ECS."
  }

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.db_migrator_task_execution.statement :
      statement.resources if statement.resources != toset(["*"])
      ])) == toset([
      "arn:aws:ecr:us-east-1:123456789012:repository/b2c-starter-db-migrator",
      "${aws_cloudwatch_log_group.db_migrator.arn}:*",
      "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-api-database-role-AbCdEf",
      "arn:aws:secretsmanager:us-east-1:123456789012:secret:b2c-starter-dev-identity-database-role-GhIjKl",
      "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-mock-AbCdEf",
    ])
    error_message = "The task execution role should reach only the DB migrator's registry and log group, and the secrets of the database and its roles."
  }

  assert {
    condition = toset(flatten([
      for statement in data.aws_iam_policy_document.db_migrator_task_execution.statement :
      statement.actions if contains(statement.actions, "secretsmanager:GetSecretValue")
    ])) == toset(["secretsmanager:GetSecretValue"])
    error_message = "The task execution role should only read the secret."
  }
}

run "lets_the_tasks_reach_the_database" {
  command = apply

  assert {
    condition = (
      aws_vpc_security_group_ingress_rule.database_from_db_migrator.security_group_id == "sg-0000000000000000e"
      && aws_vpc_security_group_ingress_rule.database_from_db_migrator.referenced_security_group_id == "sg-0000000000000000c"
      && aws_vpc_security_group_ingress_rule.database_from_db_migrator.from_port == 5432
      && aws_vpc_security_group_ingress_rule.database_from_db_migrator.to_port == 5432
    )
    error_message = "The database should accept connections from the DB migrator's tasks, on PostgreSQL's port."
  }

  assert {
    condition = (
      aws_vpc_security_group_egress_rule.db_migrator_to_database.security_group_id == "sg-0000000000000000c"
      && aws_vpc_security_group_egress_rule.db_migrator_to_database.referenced_security_group_id == "sg-0000000000000000e"
      && aws_vpc_security_group_egress_rule.db_migrator_to_database.from_port == 5432
    )
    error_message = "The DB migrator's tasks should reach only the database on PostgreSQL's port."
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
