# Bootstrap

Prepares an environment's AWS account for OpenTofu and CI: the bucket for the environment's OpenTofu state, and the role that the [deploy workflow](../../.github/workflows/deploy.yml) assumes through GitHub's OIDC provider, with only the permissions its steps need, in [deploy_permissions.tf](deploy_permissions.tf). The provider is shared by every repository that deploys to the account, so an operator creates it by hand.

An operator applies it from their workstation, with the settings in the environment's `live-config.yaml`, in `envs/`, and what only it needs in a `.tfvars` file per environment, such as [dev.tfvars](dev.tfvars). See [docs/bootstrap.md](../../docs/bootstrap.md) for the steps.
