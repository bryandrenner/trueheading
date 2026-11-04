# The zone that answers for the base domain. Its parent domain, which may be
# hosted elsewhere, such as in Cloudflare, delegates the base domain to it
# with NS records for the zone's name servers, by hand (see
# docs/engineering/how-tos/infrastructure.md). The parent's other subdomains are left alone.
resource "aws_route53_zone" "base_domain" {
  comment = "The ${var.environment} environment's base domain."
  name    = var.base_domain
}
