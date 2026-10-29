# Platform

The environment's ECS cluster on Fargate, an ECR repository for each deployable, and the load balancer that every host under the base domain shares. The load balancer redirects HTTP to HTTPS, serves the [dns](../dns) configuration's certificate, and answers any host without a rule of its own with a `404`. Alias records point the base domain and its subdomains at it.

To add a deployable, add its Nx project's name to `deployables` in [locals.tf](locals.tf).

An operator applies it from their workstation, after [network](../network), with one `.tfvars` file per environment, such as [dev.tfvars](dev.tfvars). See [docs/infrastructure.md](../../docs/infrastructure.md) for the steps.
