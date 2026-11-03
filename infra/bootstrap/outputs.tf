output "deploy_role_arn" {
  description = "The role that the deploy workflow assumes."
  value       = aws_iam_role.deploy.arn
}
