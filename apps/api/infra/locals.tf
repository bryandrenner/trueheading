locals {
  api = {
    # The name of its Nx project, its container, and its log stream prefix.
    name = "api"
    # ASP.NET Core's port in Microsoft's images, which set it through
    # `ASPNETCORE_HTTP_PORTS`.
    port = 8080
  }

  # The port that the database configuration gives the instance.
  database_port = 5432

  # Matches the platform, database, and network configurations', which name the
  # resources that this one looks up with it.
  name_prefix = "b2c-starter-${var.environment}"
}
