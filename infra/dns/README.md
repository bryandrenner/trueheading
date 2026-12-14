# DNS

**Dormant for now.** Before you change anything here, read [What's deployed](../../docs/engineering/how-tos/deploying.md#whats-deployed).

The environment's Route 53 hosted zone for its base domain, and an ACM certificate for the base domain and its subdomains, validated through a DNS record in the zone. The parent domain delegates the base domain to the zone by hand, with NS records.

An operator applies it from their workstation, after the [bootstrap](../bootstrap), with the settings in the environment's `live-config.yaml`, in `envs/`. See [docs/engineering/how-tos/infrastructure.md](../../docs/engineering/how-tos/infrastructure.md) for the steps.
