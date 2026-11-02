output "internal_load_balancer_dns_name" {
  description = "The internal load balancer's DNS name, through which the environment's own hosts call the API. It resolves only to private addresses, in the VPC."
  value       = aws_lb.internal.dns_name
}

output "repository_url" {
  description = "The API's registry, for pushing and pulling its images."
  value       = aws_ecr_repository.api.repository_url
}
