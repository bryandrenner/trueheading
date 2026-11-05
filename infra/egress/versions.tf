# How tasks in the private subnets reach ECR, Secrets Manager, and anything else
# outside the VPC. It's its own configuration, rather than part of the network,
# because the NAT gateway is charged by the hour, while the database keeps the
# network's subnets and VPC in use. So this can be torn down while the database,
# and the network it sits in, stay up. See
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
    key          = "egress.tfstate"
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
