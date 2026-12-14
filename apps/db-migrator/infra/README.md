# DB migrator's infrastructure

**Dormant for now.** Before you change anything here, read [What's deployed](../../../docs/engineering/how-tos/deploying.md#whats-deployed).

What only the DB migrator needs: its ECR repository, its task definition's shape, its security group, its task execution role, and its log group. It has no service, since it isn't a host: the [deploy workflow](../../../.github/workflows/deploy.yml) runs it as a one-off task before rolling out anything else, by registering a revision of the task definition with that commit's image.

Its task execution role may read the secret in which RDS keeps the [database's](../../../infra/database) master credentials, which ECS injects as `PGUSER` and `PGPASSWORD` when each task starts. So a task always has the current password, even after RDS rotates it. It may also read the secrets with the credentials of the API's and the identity host's database roles, which ECS injects as `ApiDatabaseRole__Username` and `ApiDatabaseRole__Password`, and `IdentityDatabaseRole__Username` and `IdentityDatabaseRole__Password`, since the DB migrator creates those roles, and sets their passwords. It migrates the identity host's database, `b2c_starter_identity`, on the same instance, and creates it on its first run.

It also holds the rules that let its tasks reach the database, on the database's security group and its own, so that deleting the DB migrator deletes its access too.

It looks up what the database and [network](../../../infra/network) configurations create by name, in [lookups.tf](lookups.tf). The deploy workflow finds the task's subnets and security group by name too, through the AWS CLI, in [migrate-database.ts](../../../tools/commands/src/migrate-database.ts).

An operator applies it from their workstation, after the database, with the settings in the environment's `live-config.yaml`, in `envs/`. See [docs/engineering/how-tos/infrastructure.md](../../../docs/engineering/how-tos/infrastructure.md) for the steps.
