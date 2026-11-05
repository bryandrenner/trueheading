# Cost alerts

Emails the environment's alert addresses each evening while its NAT gateway, from the [egress](../egress) configuration, or its platform's load balancer is still up, and whenever the project's costs for a day pass a daily budget. It outlives teardowns of those layers, so that it can remind you to tear them down. It doesn't look for the database, which stays up on purpose through a teardown.

The addresses come from the environment's `live-obfuscated.enc.yaml`, in `envs/`, as `TF_VAR_alert_emails`. The hour, its time zone, and the budget are in each environment's `.tfvars` file, such as [dev.tfvars](dev.tfvars).

An operator applies it from their workstation, after the [bootstrap](../bootstrap). See [docs/engineering/how-tos/infrastructure.md](../../docs/engineering/how-tos/infrastructure.md#setting-up-the-cost-alerts) for the steps, including turning on the `Project` cost allocation tag by hand.
