# Bootstrap

Prepares an environment's AWS account for OpenTofu and CI: the bucket for the environment's OpenTofu state, and the role that the deploy workflow assumes through GitHub's OIDC provider. The provider is shared by every repository that deploys to the account, so an operator creates it by hand.

An operator applies it from their workstation, with one `.tfvars` file per environment, such as [dev.tfvars](dev.tfvars). See [docs/bootstrap.md](../../docs/bootstrap.md) for the steps.
