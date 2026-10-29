# A registry for each deployable's images, each tagged with the full SHA of the
# commit it's built from. Each environment's account has its own registries,
# named for the image alone, so promoting an image to another environment
# keeps its name.
resource "aws_ecr_repository" "deployable" {
  for_each = local.deployables

  name = "b2c-starter-repo-${each.key}"

  # Every image can be rebuilt from its commit, so tearing down the platform
  # shouldn't wait for someone to empty each registry.
  force_delete = true

  # A tag always names the same image, so a rollout or a rollback deploys
  # exactly what was built and scanned for that commit.
  image_tag_mutability = "IMMUTABLE"
}
