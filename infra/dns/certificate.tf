# The certificate that every host serves: the website at the base domain, and
# every other host at a subdomain one level below it.
resource "aws_acm_certificate" "base_domain" {
  domain_name               = var.base_domain
  subject_alternative_names = ["*.${var.base_domain}"]
  validation_method         = "DNS"

  # A load balancer's listener holds on to the certificate, so a replacement
  # must exist before the old one can be deleted.
  lifecycle {
    create_before_destroy = true
  }
}

locals {
  # ACM validates `*.example.com` with the same record as `example.com`, so the
  # certificate's two names share one validation record.
  certificate_validation_record = one(distinct([
    for option in aws_acm_certificate.base_domain.domain_validation_options : {
      name  = option.resource_record_name
      type  = option.resource_record_type
      value = option.resource_record_value
    }
  ]))
}

# ACM issues the certificate once it can resolve this record, which needs the
# delegation to be in place. That only happens after the first apply, which
# outputs the name servers, so this configuration doesn't wait for issuance.
# ACM keeps checking for 72 hours. The configurations that use the certificate
# look it up only once it's issued.
resource "aws_route53_record" "certificate_validation" {
  name    = local.certificate_validation_record.name
  records = [local.certificate_validation_record.value]
  ttl     = 300
  type    = local.certificate_validation_record.type
  zone_id = aws_route53_zone.base_domain.zone_id
}
