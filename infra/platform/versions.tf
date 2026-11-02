# The environment's platform: the ECS cluster that runs every deployable, and
# the load balancer that routes every host under the base domain. It's its own
# configuration because every deployable's configuration builds on it, and it
# outlives any one of them. See docs/infrastructure.md.

terraform {
  required_version = "~> 1.13"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.70"
    }
  }

  # The bucket that the bootstrap creates, named as infra/bootstrap/locals.tf
  # names it.
  backend "s3" {
    bucket       = "b2c-starter-${var.environment}-opentofu-state-${var.aws_account_id}"
    key          = "platform.tfstate"
    region       = var.region
    use_lockfile = true
  }

  # The same client-side encryption as the bootstrap's, with the same
  # passphrase.
  encryption {
    key_provider "pbkdf2" "passphrase" {
      passphrase = var.state_passphrase
    }

    method "aes_gcm" "passphrase" {
      keys = key_provider.pbkdf2.passphrase
    }

    state {
      method   = method.aes_gcm.passphrase
      enforced = true
    }

    plan {
      method   = method.aes_gcm.passphrase
      enforced = true
    }
  }
}
