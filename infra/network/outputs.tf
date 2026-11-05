output "private_subnet_ids" {
  description = "The private subnets, for tasks and the database, keyed by availability zone."
  value       = { for zone, subnet in aws_subnet.private : zone => subnet.id }
}

output "public_subnet_ids" {
  description = "The public subnets, for the load balancer, keyed by availability zone."
  value       = { for zone, subnet in aws_subnet.public : zone => subnet.id }
}

output "vpc_id" {
  description = "The environment's VPC."
  value       = aws_vpc.main.id
}
