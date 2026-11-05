output "nat_public_ip" {
  description = "The public IP address that tasks' outbound traffic comes from, for allowlisting by external services. It changes each time this configuration is torn down and applied again."
  value       = aws_eip.nat.public_ip
}
