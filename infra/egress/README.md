# Egress

**Dormant for now.** Before you change anything here, read [What's deployed](../../docs/engineering/how-tos/deploying.md#whats-deployed).

The environment's NAT gateway, its Elastic IP address, and the route that sends the private subnets' traffic for the internet through it. Tasks reach ECR, Secrets Manager, and anything else outside the VPC this way.

It's separate from the [network](../network) because the NAT gateway is charged by the hour, while the [database](../database) keeps the network's VPC and subnets in use. So `mise destroy-deploy-env` can destroy this while the database stays up.

It looks up what the network creates by name, in [lookups.tf](lookups.tf).

An operator applies it from their workstation, after the network, with the settings in the environment's `live-config.yaml`, in `envs/`. See [docs/engineering/how-tos/infrastructure.md](../../docs/engineering/how-tos/infrastructure.md) for the steps.
