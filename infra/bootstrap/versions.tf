# The bootstrap creates what every other OpenTofu configuration for an
# environment needs first: the bucket for their state, and CI's way into the
# environment's AWS account. See docs/bootstrap.md.

terraform {
  required_version = "~> 1.13"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.70"
    }
  }

  # The bootstrap's own state lives in the bucket it creates. Its first apply
  # can't use the bucket yet, so it overrides this backend with a local one,
  # then migrates (see docs/bootstrap.md).
  backend "s3" {
    bucket       = local.state_bucket_name
    key          = "bootstrap.tfstate"
    region       = var.region
    use_lockfile = true
  }

  # Encrypts the state and plans client-side, so the bucket only ever holds
  # ciphertext. A passphrase, rather than a KMS key, so the very first apply is
  # encrypted too, before any key could exist.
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
