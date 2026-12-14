# Network

**Dormant for now.** Before you change anything here, read [What's deployed](../../docs/engineering/how-tos/deploying.md#whats-deployed).

The environment's VPC, across two or more availability zones, each with a public and a private subnet. The load balancer and the NAT gateway, from the [egress](../egress) configuration, sit in the public subnets. Tasks and the database sit in the private subnets, and reach the internet through the NAT gateway, or S3 through a gateway endpoint.

Nothing here is charged by the hour, and the database keeps its VPC and subnets in use, so `mise destroy-deploy-env` leaves it up.

The other configurations look up the VPC by its name, such as `b2c-starter-dev`, and its subnets by their `Tier` tag, `public` or `private`.

An operator applies it from their workstation, after [dns](../dns), with the settings in the environment's `live-config.yaml`, in `envs/`, and what only it needs in a `.tfvars` file per environment, such as [dev.tfvars](dev.tfvars). See [docs/engineering/how-tos/infrastructure.md](../../docs/engineering/how-tos/infrastructure.md) for the steps.
