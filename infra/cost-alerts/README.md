# Cost alerts

**Dormant for now.** Before you change anything here, read [What's deployed](../../docs/engineering/how-tos/deploying.md#whats-deployed).

Emails the environment's alert addresses whenever the project's costs for a day pass a daily budget. It outlives teardowns of the environment's costly layers, so that it still counts what's left up, such as the database.

The addresses come from the environment's `live-obfuscated.enc.yaml`, in `envs/`, as `TF_VAR_alert_emails`. The budget is in each environment's `.tfvars` file, such as [dev.tfvars](dev.tfvars).

An operator applies it from their workstation, after the [bootstrap](../bootstrap). See [docs/engineering/how-tos/infrastructure.md](../../docs/engineering/how-tos/infrastructure.md#setting-up-the-cost-alerts) for the steps, including turning on the `Project` cost allocation tag by hand.
