output "repository_url" {
  description = "The public website's registry, for pushing and pulling its images."
  value       = aws_ecr_repository.public_website.repository_url
}
