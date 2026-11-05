output "address" {
  description = "The instance's hostname, which resolves only to a private address, in the VPC's range."
  value       = aws_db_instance.main.address
}

output "api_role_secret_arn" {
  description = "The ARN of the Secrets Manager secret that holds the credentials of the role that the API connects as."
  value       = aws_secretsmanager_secret.api_role.arn
}

output "identity_role_secret_arn" {
  description = "The ARN of the Secrets Manager secret that holds the credentials of the role that the identity host connects as."
  value       = aws_secretsmanager_secret.identity_role.arn
}

output "master_user_secret_arn" {
  description = "The ARN of the Secrets Manager secret in which RDS keeps the master credentials. The credentials themselves aren't in this configuration's state or outputs."
  value       = one(aws_db_instance.main.master_user_secret).secret_arn
}
