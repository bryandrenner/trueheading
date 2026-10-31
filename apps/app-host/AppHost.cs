var builder = DistributedApplication.CreateBuilder(args);

// The health check calls the `http` endpoint, since on Linux, such as on a CI
// runner, the HTTPS development certificate isn't trusted.
builder
    .AddProject<Projects.B2cStarterRepo_Api>("api")
    .WithHttpHealthCheck("/health", endpointName: "http");

// `npm install` at the repository's root installs every workspace's packages,
// so the AppHost doesn't install them itself.
//
// The `dev` script passes `--ignore-lock`, because when Astro detects an AI
// agent, `astro dev` otherwise starts the server in the background and exits,
// leaving it outside the AppHost's control.
builder
    .AddJavaScriptApp("public-website", "../public-website")
    .WithNpm(install: false)
    .WithHttpEndpoint(env: "PORT");

builder.Build().Run();
