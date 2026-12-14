# API's infrastructure

**Dormant for now.** Before you change anything here, read [What's deployed](../../../docs/engineering/how-tos/deploying.md#whats-deployed).

What only the API needs: its ECR repository, its ECS service, its task definition's shape, its listener rule and target group, its security group, its task execution role, and its log group. The [deploy workflow](../../../.github/workflows/deploy.yml) rolls out each commit's image by registering a revision of the task definition, so the service ignores later changes to it here.

It also holds the internal load balancer, in the private subnets, reachable only from inside the VPC. The environment's own hosts, such as the web client's BFF, call the API through it, at the `internal_load_balancer_dns_name` output. It's here, rather than in the [platform](../../../infra/platform), since the API is its only host. [load_balancer.tf](load_balancer.tf) says why it's separate from the public load balancer.

It also holds the rules that let the API's tasks reach the [database](../../../infra/database), on the database's security group and its own, so that deleting the API deletes its access too.

Its task execution role may read the secret with its database role's credentials, from the database configuration, which ECS injects as `PGUSER` and `PGPASSWORD` when each task starts.

It looks up what the platform, database, and [network](../../../infra/network) configurations create by name, in [lookups.tf](lookups.tf).

An operator applies it from their workstation, after the database, with the settings in the environment's `live-config.yaml`, in `envs/`. See [docs/engineering/how-tos/infrastructure.md](../../../docs/engineering/how-tos/infrastructure.md) for the steps.
