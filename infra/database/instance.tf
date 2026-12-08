# The environment's RDS for PostgreSQL instance, in the private subnets. RDS
# generates its master credentials, and keeps them in Secrets Manager, so they're
# never in this configuration, its state, or its outputs. From PostgreSQL 15 on,
# RDS's default parameters also refuse connections without TLS.

resource "aws_db_instance" "main" {
  allocated_storage = var.allocated_storage_gb
  # The product's own database. Later services, such as Grafana, get their own
  # databases on this instance.
  db_name              = "b2c_starter"
  db_subnet_group_name = aws_db_subnet_group.main.name
  engine               = "postgres"
  # A major version alone, so that RDS's minor upgrades don't show as drift.
  engine_version = var.postgres_major_version
  identifier     = local.name_prefix
  instance_class = var.instance_class
  port           = 5432
  storage_type   = "gp3"
  username       = "postgres"

  # A change takes effect when it's applied, rather than at the next maintenance
  # window, so that a second plan finds nothing to change.
  apply_immediately = true

  # The technical spec has PostgreSQL follow RDS's GA major, so raising
  # `postgres_major_version` is expected. Minor versions apply themselves.
  allow_major_version_upgrade = true
  auto_minor_version_upgrade  = true

  backup_retention_period = var.backup_retention_days
  copy_tags_to_snapshot   = true

  # `mise destroy-deploy-env` leaves this configuration up, so its data survives a teardown.
  # Destroying it takes a deliberate command, such as to move the environment to
  # its own account, and leaves nothing behind in the account (see
  # docs/engineering/proposals/account-split-plan.md). An environment with real
  # users' data needs the opposite, which launch readiness decides (see
  # docs/upcoming-epics.md).
  delete_automated_backups = true
  deletion_protection      = false
  skip_final_snapshot      = true

  manage_master_user_password = true

  # One availability zone, to keep this environment's fixed cost down.
  # Production's resilience is decided with launch readiness.
  multi_az = false

  publicly_accessible    = false
  vpc_security_group_ids = [aws_security_group.database.id]

  # With the account's AWS-managed key, which needs no setup and costs nothing.
  storage_encrypted = true
}

resource "aws_db_subnet_group" "main" {
  description = "Private subnets for the database in the ${var.environment} environment."
  name        = local.name_prefix
  subnet_ids  = data.aws_subnets.private.ids
}

# Admits nothing by itself. Each deployable that uses the database adds its own
# ingress rule from its tasks' security group, in its own configuration, so that
# deleting the deployable deletes its access too. The database itself connects
# to nothing, so the group has no egress rules.
resource "aws_security_group" "database" {
  # EC2 rejects an apostrophe, among other characters, in a security group's
  # description, and replaces the group to change it.
  description = "PostgreSQL in the ${var.environment} environment."
  name        = "${local.name_prefix}-database"
  vpc_id      = data.aws_vpc.main.id
}
