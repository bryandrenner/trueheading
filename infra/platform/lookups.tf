# What this configuration uses from the ones applied before it, found by name
# rather than by reading their state (see docs/infrastructure.md). If one of
# them hasn't been applied, the plan fails here, naming what's missing.

# From the dns configuration. ACM issues the certificate only once the base
# domain's delegation works, so until then, this finds nothing. Once the dns
# configuration replaces the certificate, the newer one is chosen.
data "aws_acm_certificate" "base_domain" {
  domain      = var.base_domain
  most_recent = true
  statuses    = ["ISSUED"]
  types       = ["AMAZON_ISSUED"]
}

data "aws_route53_zone" "base_domain" {
  name         = var.base_domain
  private_zone = false
}

# From the network configuration.
data "aws_subnets" "private" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.main.id]
  }

  tags = {
    Tier = "private"
  }
}

data "aws_subnets" "public" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.main.id]
  }

  tags = {
    Tier = "public"
  }
}

data "aws_vpc" "main" {
  tags = {
    Name = local.name_prefix
  }
}
