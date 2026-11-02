# What only the API needs. It's its own configuration, beside the API's code, so
# that the API's changes never touch the platform's state, and deleting the API
# removes it too. See docs/infrastructure.md.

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
    key          = "api.tfstate"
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
