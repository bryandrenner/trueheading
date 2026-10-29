# Points the base domain and every subdomain one level below it at the load
# balancer, which routes by host. So adding a host needs only a rule on the
# load balancer. Records that the dns configuration creates, such as the
# certificate's validation record, take precedence over the wildcard.
resource "aws_route53_record" "load_balancer" {
  for_each = {
    apex     = var.base_domain
    wildcard = "*.${var.base_domain}"
  }

  name    = each.value
  type    = "A"
  zone_id = data.aws_route53_zone.base_domain.zone_id

  alias {
    evaluate_target_health = false
    name                   = aws_lb.main.dns_name
    zone_id                = aws_lb.main.zone_id
  }
}
