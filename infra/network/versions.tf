# The environment's network: a VPC across availability zones, with public
# subnets for the load balancer and the NAT gateway, and private subnets for
# tasks and, later, the database. It's its own configuration because it rarely
# changes, and both the platform and the database sit in it. See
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
    key          = "network.tfstate"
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
