# The environment's DNS: the Route 53 zone for its base domain, and the
# certificate that every host under it serves. It's its own configuration
# because recreating the zone gives it new name servers, which means redoing
# the manual delegation, so it outlives teardowns of the layers after it. See
# docs/infrastructure.md.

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
    bucket       = "b2c-starter-repo-${var.environment}-opentofu-state-${var.aws_account_id}"
    key          = "dns.tfstate"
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
