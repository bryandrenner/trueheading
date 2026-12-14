# Plans and applies the database configuration against a mocked AWS provider, so
# these run offline, with no AWS credentials. The mocked lookups stand in for
# what the network configuration creates.

mock_provider "aws" {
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

  mock_resource "aws_db_instance" {
    defaults = {
      address = "b2c-starter-dev.abcdefghijkl.us-east-1.rds.amazonaws.com"
      master_user_secret = [
        {
          kms_key_id    = "arn:aws:kms:us-east-1:123456789012:key/00000000-0000-0000-0000-000000000000"
          secret_arn    = "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-00000000-AbCdEf"
          secret_status = "active"
        },
      ]
    }
  }

  mock_resource "aws_security_group" {
    defaults = {
      id = "sg-0123456789abcdef0"
    }
  }
}

variables {
  allocated_storage_gb   = 20
  aws_account_id         = "123456789012"
  backup_retention_days  = 7
  environment            = "dev"
  instance_class         = "db.t4g.micro"
  postgres_major_version = "18"
  region                 = "us-east-1"
  state_bucket           = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase       = "a-test-passphrase-of-adequate-length"
}

# Its deployables look the secret up by this name, and read these fields, and the
# password must stay out of the state.
run "keeps_the_api_roles_credentials_in_a_secret" {
  command = plan

  assert {
    condition     = aws_secretsmanager_secret.api_role.name == "b2c-starter-dev-api-database-role"
    error_message = "The secret should be named for the environment, so that the deployables' configurations can look it up."
  }

  assert {
    condition     = aws_secretsmanager_secret.api_role.recovery_window_in_days == 0
    error_message = "The secret should be deleted at once, so that applying the configuration again can reuse its name."
  }

  assert {
    condition     = aws_secretsmanager_secret_version.api_role.secret_string == null
    error_message = "The credentials should be written only through the write-only attribute, so that they stay out of the state."
  }
}

# The DB migrator looks the secret up by this name, and the password must stay out of
# the state, as the API role's must.
run "keeps_the_identity_roles_credentials_in_a_secret" {
  command = plan

  assert {
    condition     = aws_secretsmanager_secret.identity_role.name == "b2c-starter-dev-identity-database-role"
    error_message = "The secret should be named for the environment, so that the DB migrator's configuration can look it up."
  }

  assert {
    condition     = aws_secretsmanager_secret.identity_role.recovery_window_in_days == 0
    error_message = "The secret should be deleted at once, so that applying the configuration again can reuse its name."
  }

  assert {
    condition     = aws_secretsmanager_secret_version.identity_role.secret_string == null
    error_message = "The credentials should be written only through the write-only attribute, so that they stay out of the state."
  }
}

# A rename in the network configuration can't fail these, since its resources are
# mocked, so this pins the names they're looked up by.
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

# Each deployable that uses the database looks up the security group by its name,
# and infrastructure.md's steps look for the instance by its identifier.
run "names_what_others_look_up_for_the_environment" {
  command = plan

  assert {
    condition     = aws_db_instance.main.identifier == "b2c-starter-dev"
    error_message = "The instance should be named for the environment, so that an operator can find it."
  }

  assert {
    condition     = aws_security_group.database.name == "b2c-starter-dev-database"
    error_message = "The security group should be named for the environment, so that the deployables' configurations can look it up."
  }
}

run "runs_the_given_major_version_of_postgresql" {
  command = plan

  assert {
    condition     = aws_db_instance.main.engine == "postgres" && aws_db_instance.main.engine_version == "18"
    error_message = "The instance should run the given major version of PostgreSQL, with no minor version, so that RDS's minor upgrades don't show as drift."
  }

  assert {
    condition     = aws_db_instance.main.auto_minor_version_upgrade
    error_message = "RDS should apply minor versions itself."
  }
}

run "keeps_the_database_in_the_private_subnets" {
  command = plan

  assert {
    condition     = !aws_db_instance.main.publicly_accessible
    error_message = "The instance should have no public address."
  }

  assert {
    condition     = aws_db_subnet_group.main.subnet_ids == toset(["subnet-0000000000000000a", "subnet-0000000000000000b"])
    error_message = "The subnet group should hold the private subnets."
  }

  assert {
    condition     = aws_db_instance.main.db_subnet_group_name == aws_db_subnet_group.main.name
    error_message = "The instance should be in the subnet group of private subnets."
  }
}

run "admits_no_one_by_itself" {
  command = apply

  assert {
    condition     = aws_db_instance.main.vpc_security_group_ids == toset(["sg-0123456789abcdef0"])
    error_message = "The instance should be in its own security group, and no other."
  }

  assert {
    condition     = length(aws_security_group.database.ingress) == 0
    error_message = "The security group should admit nothing by itself. Each deployable that uses the database adds its own rule."
  }

  assert {
    condition     = aws_security_group.database.vpc_id == "vpc-0123456789abcdef0"
    error_message = "The security group should be in the environment's VPC."
  }
}

run "leaves_the_master_credentials_to_rds" {
  command = plan

  assert {
    condition     = aws_db_instance.main.manage_master_user_password
    error_message = "RDS should generate the master password, and keep it in Secrets Manager."
  }

  assert {
    condition     = aws_db_instance.main.password == null
    error_message = "This configuration should set no password, which would put it in the repository or the state."
  }
}

run "outputs_where_the_credentials_are_rather_than_what_they_are" {
  command = apply

  assert {
    condition     = output.master_user_secret_arn == "arn:aws:secretsmanager:us-east-1:123456789012:secret:rds!db-00000000-AbCdEf"
    error_message = "The ARN of the secret that holds the master credentials should be an output."
  }

  assert {
    condition     = output.address == "b2c-starter-dev.abcdefghijkl.us-east-1.rds.amazonaws.com"
    error_message = "The instance's hostname should be an output."
  }
}

run "encrypts_its_storage" {
  command = plan

  assert {
    condition     = aws_db_instance.main.storage_encrypted
    error_message = "The instance's storage should be encrypted."
  }
}

run "keeps_automated_backups" {
  command = plan

  assert {
    condition     = aws_db_instance.main.backup_retention_period == 7
    error_message = "RDS should keep automated backups for the given number of days."
  }

  assert {
    condition     = aws_db_instance.main.copy_tags_to_snapshot
    error_message = "Backups should carry the instance's tags, so that they can be found and counted by the `Project` tag."
  }
}

# Only a deliberate destroy reaches this, since `mise destroy-deploy-env` leaves it up.
# Whatever that left behind would stay in the account, and go on being charged.
run "leaves_nothing_behind_when_destroyed" {
  command = plan

  assert {
    condition = (
      aws_db_instance.main.skip_final_snapshot
      && aws_db_instance.main.delete_automated_backups
      && !aws_db_instance.main.deletion_protection
    )
    error_message = "A destroy should succeed, and leave no snapshot or backup behind."
  }
}

# Otherwise a change would wait for the maintenance window, and each plan until
# then would show it again.
run "applies_changes_when_applied" {
  command = plan

  assert {
    condition     = aws_db_instance.main.apply_immediately
    error_message = "A change should take effect when it's applied."
  }
}

# The mocked provider accepts any description, but EC2 accepts only these
# characters, at create time.
run "describes_the_security_group_in_characters_that_ec2_accepts" {
  command = plan

  assert {
    condition     = can(regex("^[a-zA-Z0-9. _:/()#,@\\[\\]+=&;{}!$*-]{1,255}$", aws_security_group.database.description))
    error_message = "A security group's description may only hold letters, digits, spaces, and . _-:/()#,@[]+=&;{}!$*, up to 255 characters."
  }
}

run "rejects_turning_backups_off" {
  command = plan

  variables {
    backup_retention_days = 0
  }

  expect_failures = [var.backup_retention_days]
}

run "rejects_a_minor_version" {
  command = plan

  variables {
    postgres_major_version = "18.6"
  }

  expect_failures = [var.postgres_major_version]
}

run "rejects_less_storage_than_rds_allows" {
  command = plan

  variables {
    allocated_storage_gb = 19
  }

  expect_failures = [var.allocated_storage_gb]
}

run "rejects_a_malformed_instance_class" {
  command = plan

  variables {
    instance_class = "t4g.micro"
  }

  expect_failures = [var.instance_class]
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
