output "deploy_role_arn" {
  description = "The role that the deploy workflow assumes."
  value       = aws_iam_role.deploy.arn
}

output "state_bucket" {
  description = "The bucket that holds the environment's OpenTofu state."
  value       = aws_s3_bucket.state.bucket
}
