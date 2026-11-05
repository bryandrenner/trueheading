# Database

The environment's RDS for PostgreSQL instance, in the private subnets, with encrypted storage and automated backups. RDS generates its master credentials, and keeps them in Secrets Manager, in the secret that the `master_user_secret_arn` output names.

It also holds the secret with the credentials of the role that the API connects as, which the `api_role_secret_arn` output names. The [DB migrator](../../apps/db-migrator) creates that role on its first run, and sets its password on each. See [api_role.tf](api_role.tf).

Its security group admits nothing by itself. A deployable that uses the database adds an ingress rule from its tasks' security group, in its own configuration, as [the API's](../../apps/api/infra/service.tf) does. It looks up the group by its name, such as `b2c-starter-dev-database`.

It looks up what the [network](../network) creates by name, in [lookups.tf](lookups.tf).

An operator applies it from their workstation, after the [network](../network), and before each deployable's configuration, with the settings in the environment's `live-config.yaml`, in `envs/`, and what only it needs in a `.tfvars` file per environment, such as [dev.tfvars](dev.tfvars). See [docs/engineering/how-tos/infrastructure.md](../../docs/engineering/how-tos/infrastructure.md) for the steps.

`just env-down` leaves it up, so its data survives a teardown, and it goes on costing about $15 a month.

> [!CAUTION]
> Destroying this configuration by hand deletes the instance's data and its automated backups, with no final snapshot.
