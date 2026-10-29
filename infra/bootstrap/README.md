# Bootstrap

Prepares an environment's AWS account for OpenTofu and CI: the bucket for the environment's OpenTofu state, GitHub's OIDC provider, and the role that the deploy workflow assumes.

An operator applies it from their workstation, with one `.tfvars` file per environment, such as [dev.tfvars](dev.tfvars). See [docs/bootstrap.md](../../docs/bootstrap.md) for the steps.
