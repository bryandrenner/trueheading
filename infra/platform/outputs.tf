output "cluster_name" {
  description = "The ECS cluster that runs every deployable."
  value       = aws_ecs_cluster.main.name
}

output "load_balancer_dns_name" {
  description = "The load balancer's own DNS name, which the base domain and its subdomains alias."
  value       = aws_lb.main.dns_name
}
