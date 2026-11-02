# The registry for the API's images, each tagged with the full SHA of the commit
# it's built from. Each environment's account has its own registry, named for
# the image alone, so promoting an image to another environment keeps its name.
resource "aws_ecr_repository" "api" {
  name = "b2c-starter-${local.api.name}"

  # Every image can be rebuilt from its commit, so tearing down this
  # configuration shouldn't wait for someone to empty the registry.
  force_delete = true

  # A tag always names the same image, so a rollout or a rollback deploys
  # exactly what was built and scanned for that commit.
  image_tag_mutability = "IMMUTABLE"
}
