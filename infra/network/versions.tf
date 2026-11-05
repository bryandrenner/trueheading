# The environment's network: a VPC across availability zones, with public
# subnets for the load balancer and the NAT gateway, and private subnets for
# tasks and the database. It's its own configuration because it rarely changes,
# and everything else sits in it. Nothing here is charged by the hour, so it
# stays up, with the database, when the environment is torn down. See
# docs/engineering/how-tos/infrastructure.md.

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
