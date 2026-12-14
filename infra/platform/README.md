# Platform

**Dormant for now.** Before you change anything here, read [What's deployed](../../docs/engineering/how-tos/deploying.md#whats-deployed).

The environment's ECS cluster on Fargate, and the load balancer that every host under the base domain shares. The load balancer redirects HTTP to HTTPS, serves the [dns](../dns) configuration's certificate, and answers any host without a rule of its own with a `404`. A WAF web ACL, in [web_acl.tf](web_acl.tf), limits how many requests each IP address may make to any host, and answers an address over the limit with a `429`. The limit is `rate_limit_per_ip`, in [variables.tf](variables.tf). Alias records point the base domain and its subdomains at it.

It holds only what's shared. Each deployable declares what only it needs in its own configuration, in an `infra/` folder beside its code, such as [apps/public-website/infra](../../apps/public-website/infra) or [apps/api/infra](../../apps/api/infra). See [The configurations](../../docs/engineering/how-tos/infrastructure.md#the-configurations) for how to tell which is which, and how to add a deployable.

An operator applies it from their workstation, after [network](../network), with the settings in the environment's `live-config.yaml`, in `envs/`. See [docs/engineering/how-tos/infrastructure.md](../../docs/engineering/how-tos/infrastructure.md) for the steps.
