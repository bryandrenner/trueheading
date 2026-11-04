# What only the API needs. It's its own configuration, beside the API's code, so
# that the API's changes never touch the platform's state, and deleting the API
# removes it too. See docs/engineering/how-tos/infrastructure.md.

terraform {
  required_version = "~> 1.13"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.70"
    }
  }

  # The bucket that an operator creates by hand (see docs/engineering/how-tos/bootstrap.md).
  backend "s3" {
    bucket       = var.state_bucket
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
