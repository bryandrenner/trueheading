# Network

The environment's VPC, across two or more availability zones, each with a public and a private subnet. The load balancer and a single NAT gateway sit in the public subnets. Tasks, and later the database, sit in the private subnets, and reach the internet through the NAT gateway, or S3 through a gateway endpoint.

The other configurations look up the VPC by its name, such as `b2c-starter-dev`, and its subnets by their `Tier` tag, `public` or `private`.

An operator applies it from their workstation, after [dns](../dns), with the settings in the environment's `live-config.yaml`, in `envs/`, and what only it needs in a `.tfvars` file per environment, such as [dev.tfvars](dev.tfvars). See [docs/engineering/how-tos/infrastructure.md](../../docs/engineering/how-tos/infrastructure.md) for the steps.
