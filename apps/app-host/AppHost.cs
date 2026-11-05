var builder = DistributedApplication.CreateBuilder(args);

// PostgreSQL's latest major that RDS offers, as in `infra/database/dev.tfvars`,
// pinned by tag and digest, so update them together. From PostgreSQL 18 on, the
// image keeps its data in a folder per major version, under `/var/lib/postgresql`.
// So the volume goes there, rather than where `WithDataVolume` would put it, which
// the image refuses. See "Discard the local database", in CONTRIBUTING.md.
var postgres = builder
    .AddPostgres("postgres")
    .WithImageTag("18.6")
    .WithImageSHA256("bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583")
    .WithVolume("b2c-starter-postgres-data", "/var/lib/postgresql");

var database = postgres.AddDatabase("database", databaseName: "b2c_starter");

// The same program as the DB migrator's image runs when deployed. It runs once per
// start of the AppHost, so applying a new migration takes a restart. See "Add a
// database migration", in CONTRIBUTING.md.
var migrator = builder
    .AddProject<Projects.B2cStarter_DbMigrator>("db-migrator")
    .WithReference(database)
    .WaitFor(database);

// The health check calls the `http` endpoint, since on Linux, such as on a CI
// runner, the HTTPS development certificate isn't trusted.
builder
    .AddProject<Projects.B2cStarter_Api>("api")
    .WithHttpHealthCheck("/health", endpointName: "http")
    .WaitForCompletion(migrator);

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
