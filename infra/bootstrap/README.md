# Bootstrap

**Dormant for now.** Before you change anything here, read [What's deployed](../../docs/engineering/how-tos/deploying.md#whats-deployed).

Creates the role that the [deploy workflow](../../.github/workflows/deploy.yml) assumes through GitHub's OIDC provider, with only the permissions its steps need, in [deploy_permissions.tf](deploy_permissions.tf). The provider is shared by every repository that deploys to the account, and OpenTofu needs the state bucket before it can run, so an operator creates both by hand. It's its own configuration because its permissions change with the deploy workflow, rather than with any one layer.

An operator applies it from their workstation, with the settings in the environment's `live-config.yaml`, in `envs/`, and what only it needs in a `.tfvars` file per environment, such as [dev.tfvars](dev.tfvars). See [docs/engineering/how-tos/bootstrap.md](../../docs/engineering/how-tos/bootstrap.md) for the steps.
