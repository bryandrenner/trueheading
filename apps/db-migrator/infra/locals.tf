locals {
  # The name of its Nx project, its container, and its log stream prefix.
  db_migrator_name = "db-migrator"

  # The identity host's database, on the same instance, which the DB migrator creates
  # on its first run, so no configuration has a resource for it. The AppHost names it
  # the same.
  identity_database_name = "b2c_starter_identity"

  # The secret in which RDS keeps the master credentials.
  master_user_secret_arn = one(data.aws_db_instance.main.master_user_secret).secret_arn

  # Matches the database and network configurations', which name the resources
  # that this one looks up with it.
  name_prefix = "b2c-starter-${var.environment}"
}
