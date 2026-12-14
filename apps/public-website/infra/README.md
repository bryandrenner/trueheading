# Public website's infrastructure

**Dormant for now.** Before you change anything here, read [What's deployed](../../../docs/engineering/how-tos/deploying.md#whats-deployed).

What only the public website needs: its ECR repository, its ECS service, its task definition's shape, its rule on the load balancer's HTTPS listener and its target group, its security group, its task execution role, and its log group. The [deploy workflow](../../../.github/workflows/deploy.yml) rolls out each commit's image by registering a revision of the task definition, so the service ignores later changes to it here.

It looks up what the [platform](../../../infra/platform) and [network](../../../infra/network) configurations create by name, in [lookups.tf](lookups.tf).

An operator applies it from their workstation, after the platform, with the settings in the environment's `live-config.yaml`, in `envs/`. See [docs/engineering/how-tos/infrastructure.md](../../../docs/engineering/how-tos/infrastructure.md) for the steps.
