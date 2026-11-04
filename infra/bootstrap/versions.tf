# The bootstrap creates CI's way into the environment's AWS account: the role
# that the deploy workflow assumes. See docs/engineering/how-tos/bootstrap.md.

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
    key          = "bootstrap.tfstate"
    region       = var.region
    use_lockfile = true
  }

  # Encrypts the state and plans client-side, so the bucket only ever holds
  # ciphertext. A passphrase, rather than a KMS key, so that no key has to exist
  # first.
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
