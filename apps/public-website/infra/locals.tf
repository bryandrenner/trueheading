locals {
  # Matches the platform and network configurations', which name the resources
  # that this one looks up with it.
  name_prefix = "b2c-starter-${var.environment}"

  public_website = {
    # The name of its Nx project, its container, and its log stream prefix.
    name = "public-website"
    # nginx's unprivileged port. See ../nginx/default.conf.
    port = 8080
  }
}
