# Plans and applies the DNS configuration against a mocked AWS provider, so
# these run offline, with no AWS credentials.

mock_provider "aws" {
  # ACM reports one validation option for each of the certificate's names. The
  # apex and its wildcard share the same record.
  mock_resource "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000"
      domain_validation_options = [
        {
          domain_name           = "b2cstarter.example.com"
          resource_record_name  = "_0123456789abcdef.b2cstarter.example.com."
          resource_record_type  = "CNAME"
          resource_record_value = "_fedcba9876543210.acm-validations.aws."
        },
        {
          domain_name           = "*.b2cstarter.example.com"
          resource_record_name  = "_0123456789abcdef.b2cstarter.example.com."
          resource_record_type  = "CNAME"
          resource_record_value = "_fedcba9876543210.acm-validations.aws."
        },
      ]
    }
  }

  mock_resource "aws_route53_zone" {
    defaults = {
      name_servers = [
        "ns-1.awsdns-01.com",
        "ns-2.awsdns-02.net",
        "ns-3.awsdns-03.org",
        "ns-4.awsdns-04.co.uk",
      ]
      zone_id = "Z0123456789ABCDEFGHIJ"
    }
  }
}

variables {
  aws_account_id   = "123456789012"
  base_domain      = "b2cstarter.example.com"
  environment      = "dev"
  region           = "us-east-1"
  state_bucket     = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase = "a-test-passphrase-of-adequate-length"
}

run "creates_a_zone_for_the_base_domain" {
  command = plan

  assert {
    condition     = aws_route53_zone.base_domain.name == "b2cstarter.example.com"
    error_message = "The zone should be named for the base domain."
  }
}

run "outputs_the_zones_name_servers" {
  command = apply

  assert {
    condition = output.name_servers == tolist([
      "ns-1.awsdns-01.com",
      "ns-2.awsdns-02.net",
      "ns-3.awsdns-03.org",
      "ns-4.awsdns-04.co.uk",
    ])
    error_message = "The zone's name servers should be an output, for the parent domain's NS records."
  }
}

run "certifies_the_base_domain_and_its_subdomains" {
  command = plan

  assert {
    condition     = aws_acm_certificate.base_domain.domain_name == "b2cstarter.example.com"
    error_message = "The certificate should cover the base domain, where the public website is served."
  }

  assert {
    condition     = toset(aws_acm_certificate.base_domain.subject_alternative_names) == toset(["*.b2cstarter.example.com"])
    error_message = "The certificate should cover every subdomain of the base domain, where the other hosts are served."
  }

  assert {
    condition     = aws_acm_certificate.base_domain.validation_method == "DNS"
    error_message = "The certificate should be validated through DNS."
  }
}

run "validates_the_certificate_through_a_record_in_the_zone" {
  command = apply

  assert {
    condition     = aws_route53_record.certificate_validation.zone_id == "Z0123456789ABCDEFGHIJ"
    error_message = "The validation record should be in the base domain's zone."
  }

  assert {
    condition     = aws_route53_record.certificate_validation.name == "_0123456789abcdef.b2cstarter.example.com."
    error_message = "The validation record should have the name that ACM asks for."
  }

  assert {
    condition     = aws_route53_record.certificate_validation.type == "CNAME"
    error_message = "The validation record should have the type that ACM asks for."
  }

  assert {
    condition     = toset(aws_route53_record.certificate_validation.records) == toset(["_fedcba9876543210.acm-validations.aws."])
    error_message = "The validation record should point where ACM asks."
  }
}

run "rejects_an_uppercase_base_domain" {
  command = plan

  variables {
    base_domain = "B2CStarter.example.com"
  }

  expect_failures = [var.base_domain]
}

run "rejects_a_base_domain_with_a_trailing_dot" {
  command = plan

  variables {
    base_domain = "b2cstarter.example.com."
  }

  expect_failures = [var.base_domain]
}

run "rejects_a_url_for_the_base_domain" {
  command = plan

  variables {
    base_domain = "https://b2cstarter.example.com"
  }

  expect_failures = [var.base_domain]
}

run "rejects_a_malformed_account_id" {
  command = plan

  variables {
    aws_account_id = "REPLACE_WITH_THE_DEV_ACCOUNT_ID"
  }

  expect_failures = [var.aws_account_id]
}

run "rejects_a_short_state_passphrase" {
  command = plan

  variables {
    state_passphrase = "too-short"
  }

  expect_failures = [var.state_passphrase]
}
