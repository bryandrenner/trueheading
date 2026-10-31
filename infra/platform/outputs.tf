output "cluster_name" {
  description = "The ECS cluster that runs every deployable."
  value       = aws_ecs_cluster.main.name
}

output "internal_load_balancer_dns_name" {
  description = "The internal load balancer's DNS name, through which the environment's own hosts call the API. It resolves only to private addresses, in the VPC."
  value       = aws_lb.internal.dns_name
}

output "load_balancer_dns_name" {
  description = "The load balancer's own DNS name, which the base domain and its subdomains alias."
  value       = aws_lb.main.dns_name
}

output "repository_urls" {
  description = "Each deployable's registry, keyed by its Nx project, for pushing and pulling its images."
  value       = { for deployable, repository in aws_ecr_repository.deployable : deployable => repository.repository_url }
}
