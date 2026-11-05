output "address" {
  description = "The instance's hostname, which resolves only to a private address, in the VPC's range."
  value       = aws_db_instance.main.address
}

output "master_user_secret_arn" {
  description = "The ARN of the Secrets Manager secret in which RDS keeps the master credentials. The credentials themselves aren't in this configuration's state or outputs."
  value       = one(aws_db_instance.main.master_user_secret).secret_arn
}
