output "certificate_arn" {
  description = "The certificate for the base domain and its subdomains."
  value       = aws_acm_certificate.base_domain.arn
}

output "name_servers" {
  description = "The zone's name servers, which the parent domain's NS records for the base domain must list."
  value       = aws_route53_zone.base_domain.name_servers
}
