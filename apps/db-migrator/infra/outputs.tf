output "repository_url" {
  description = "The DB migrator's registry, for pushing and pulling its images."
  value       = aws_ecr_repository.db_migrator.repository_url
}
