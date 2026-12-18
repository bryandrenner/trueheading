using B2cStarter.AppHost;

var builder = DistributedApplication.CreateBuilder(args);

// This clone's slot on the workstation, which moves each fixed port below, the
// dashboard's, and the databases' volume, so that clones run side by side. Slot 0 keeps
// them as they're named. See CloneSlot.cs.
var slot = CloneSlot.ReadFrom(Path.GetFullPath(Path.Combine(builder.AppHostDirectory, "..", "..")));
builder.MoveDashboardToSlot(slot);

// PostgreSQL's latest major that RDS offers. From PostgreSQL 18 on, the image keeps its
// data in a folder per major version, under `/var/lib/postgresql`. So the volume goes
// there, rather than where `WithDataVolume` would put it, which the image refuses. Each
// clone's slot has its own. See "Rebuild the local databases", in CONTRIBUTING.md.
var postgres = builder
    .AddPostgres("postgres")
    .WithImage(PinnedImages.Postgres)
    // Which `AddPostgres` sets, though the image names its own, so it would be there twice.
    .WithImageRegistry(null)
    .WithVolume(slot.PostgresVolume, "/var/lib/postgresql");

var database = postgres.AddDatabase("database", databaseName: "b2c_starter");

// The identity host's own database, on the same server, so that the product's holds no
// credentials.
var identityDatabase = postgres.AddDatabase(
    "identity-database",
    databaseName: "b2c_starter_identity"
);

// Every email that a host sends locally goes to Mailpit, which keeps it, rather than to
// anyone's inbox. The dashboard links to its inbox, to read what was sent. See "Send an
// email", in docs/engineering/how-tos/local-development.md.
// Its inbox and API are at a fixed port, its own default, in slot 0, where the end-to-end
// tests read the email.
var mailpit = builder
    .AddContainer("mailpit", PinnedImages.Mailpit)
    .WithHttpEndpoint(port: 8025, targetPort: 8025, name: "http")
    .WithEndpoint(targetPort: 1025, name: "smtp", scheme: "tcp")
    .InSlot(slot)
    .WithUrlForEndpoint("http", url => url.DisplayText = "Inbox")
    .WithUrlForEndpoint("smtp", url => url.DisplayLocation = UrlDisplayLocation.DetailsOnly)
    .WithHttpHealthCheck("/readyz", endpointName: "http");

// The roles that the API and the identity host connect as, which the DB migrator
// creates, as when deployed, so that neither can do anything here that it couldn't do
// there. Superusers and tables' owners skip row-level security, which would hide a
// missing policy.
const string apiDatabaseRole = "b2c_starter_api";
var apiDatabaseRolePassword = builder.AddParameter(
    "api-database-role-password",
    new GenerateParameterDefault { MinLength = 32, Special = false },
    secret: true,
    persist: true
);
const string identityDatabaseRole = "b2c_starter_identity";
var identityDatabaseRolePassword = builder.AddParameter(
    "identity-database-role-password",
    new GenerateParameterDefault { MinLength = 32, Special = false },
    secret: true,
    persist: true
);

// The same program as the DB migrator's image runs when deployed. It runs once per
// start of the AppHost, so applying a new migration takes a restart. See "Add a
// database migration", in docs/engineering/how-tos/local-development.md.
var migrator = builder
    .AddProject<Projects.B2cStarter_DbMigrator>("db-migrator")
    .WithReference(database)
    .WithReference(identityDatabase, connectionName: "identityDatabase")
    .WithEnvironment("ApiDatabaseRole__Username", apiDatabaseRole)
    .WithEnvironment("ApiDatabaseRole__Password", apiDatabaseRolePassword)
    .WithEnvironment("IdentityDatabaseRole__Username", identityDatabaseRole)
    .WithEnvironment("IdentityDatabaseRole__Password", identityDatabaseRolePassword)
    .WaitFor(database)
    .WaitFor(identityDatabase);

// Seeds the demo users, and whatever else the `demo` data set holds, once the databases
// are migrated, and before the hosts that use them start, so that a demo user can sign in
// at once. It's the master user, as the DB migrator is, so that row-level security lets it
// seed every team. It runs once per start, and `mise seed-db` runs it again. See "Sign in
// as a demo user", in CONTRIBUTING.md.
var seeder = builder
    .AddProject<Projects.B2cStarter_DbSeeder>("db-seeder")
    .WithReference(database)
    .WithReference(identityDatabase, connectionName: "identityDatabase")
    .WithEnvironment("Seed__DataSets__0", "demo")
    .WaitForCompletion(migrator);

// The identity host's sign-in UI, which the browser reaches through the identity host,
// as it reaches the web client's SPA through the BFF.
var identitySpa = builder
    .AddViteApp("identity-spa", "../identity-spa")
    .WithNpm(install: false)
    .WithHttpHealthCheck("/")
    .WithUrlForEndpoint("http", url => url.DisplayLocation = UrlDisplayLocation.DetailsOnly);

// The web client's BFF signs in through the identity host as a confidential client, with
// a secret that the AppHost generates once, and gives to both.
const string webClientOidcClientId = "web-client";
var webClientOidcClientSecret = builder.AddParameter(
    "web-client-oidc-client-secret",
    new GenerateParameterDefault { MinLength = 32, Special = false },
    secret: true,
    persist: true
);

// It sends its sign-in emails to Mailpit, which offers no TLS. Its links point to its
// `https` endpoint, which the browser on the workstation trusts. Mailpit is the only
// inbox, so there's none to flood, and the demo users and the end-to-end tests sign in
// as the same addresses many times a day, so it allows an address 1000 emails in 24
// hours, the most that the setting takes, rather than production's 10. Every request
// comes from the workstation, and a run of the end-to-end tests alone asks for more than
// production's 20 an hour from one IP, so it allows 1000.
var mailpitSmtp = mailpit.GetEndpoint("smtp");
var identity = builder
    .AddProject<Projects.B2cStarter_Identity>("identity")
    .InSlot(slot)
    .WithEnvironment(
        "ConnectionStrings__identityDatabase",
        ConnectionStringWithoutCredentials(identityDatabase)
    )
    .WithEnvironment("PGUSER", identityDatabaseRole)
    .WithEnvironment("PGPASSWORD", identityDatabaseRolePassword)
    .WithEnvironment("ViteDevServer__Url", identitySpa.GetEndpoint("http"))
    .WithEnvironment(
        "Email__SmtpHost",
        ReferenceExpression.Create($"{mailpitSmtp.Property(EndpointProperty.Host)}")
    )
    .WithEnvironment(
        "Email__SmtpPort",
        ReferenceExpression.Create($"{mailpitSmtp.Property(EndpointProperty.Port)}")
    )
    .WithEnvironment("Email__SmtpSecurity", "None")
    .WithEnvironment("Email__SenderAddress", "sign-in@b2c-starter.test")
    .WithEnvironment("Email__SenderName", "B2C Starter")
    .WithEnvironment("SignIn__EmailsPerAddressPerDay", "1000")
    .WithEnvironment("SignIn__RequestsPerIpPerHour", "1000")
    .WithEnvironment(
        $"OidcClients__{webClientOidcClientId}__ClientSecret",
        webClientOidcClientSecret
    )
    .WithHttpHealthCheck("/health", endpointName: "http")
    .WaitForCompletion(migrator)
    .WaitForCompletion(seeder)
    .WaitFor(identitySpa)
    .WaitFor(mailpit);
identity.WithEnvironment("SignIn__PublicUrl", identity.GetEndpoint("https"));

// `npm install` at the repository's root installs every workspace's packages,
// so the AppHost doesn't install them itself.
//
// The `dev` script passes `--ignore-lock`, because when Astro detects an AI
// agent, `astro dev` otherwise starts the server in the background and exits,
// leaving it outside the AppHost's control.
//
// It's at a fixed port, Astro's default, in slot 0, where the end-to-end tests open the
// homepage.
var publicWebsite = builder
    .AddJavaScriptApp("public-website", "../public-website")
    .WithNpm(install: false)
    .WithHttpEndpoint(port: 4321, env: "PORT")
    .InSlot(slot);

// The health check calls the `http` endpoint, since on Linux, such as on a CI
// runner, the HTTPS development certificate isn't trusted. The API accepts the access
// tokens that the identity host issues at its `https` endpoint, which they name as their
// issuer, and reads the signing keys from there, whose development certificate Aspire has
// the API trust, as it has the BFF. The web client's join step links to the terms and the
// privacy policy where the API says they are, on the public website, and its footer to
// them and to the public website's homepage.
var api = builder
    .AddProject<Projects.B2cStarter_Api>("api")
    .InSlot(slot)
    .WithEnvironment("ConnectionStrings__database", ConnectionStringWithoutCredentials(database))
    .WithEnvironment("PGUSER", apiDatabaseRole)
    .WithEnvironment("PGPASSWORD", apiDatabaseRolePassword)
    .WithEnvironment("Oidc__Authority", identity.GetEndpoint("https"))
    .WithEnvironment(
        "Join__TermsUrl",
        ReferenceExpression.Create($"{publicWebsite.GetEndpoint("http")}/terms")
    )
    .WithEnvironment(
        "Join__PrivacyPolicyUrl",
        ReferenceExpression.Create($"{publicWebsite.GetEndpoint("http")}/privacy")
    )
    .WithEnvironment("Join__HomepageUrl", publicWebsite.GetEndpoint("http"))
    .WithHttpHealthCheck("/health", endpointName: "http")
    .WaitForCompletion(migrator)
    .WaitForCompletion(seeder)
    .WaitFor(identity);

// The browser goes through the BFF, whose address the dashboard shows, so that the
// BFF's headers and cookies apply. It forwards to this, which isn't for opening itself,
// so the dashboard lists its URL only in its details.
var webClientSpa = builder
    .AddViteApp("web-client-spa", "../web-client-spa")
    .WithNpm(install: false)
    .WithHttpHealthCheck("/")
    .WithUrlForEndpoint("http", url => url.DisplayLocation = UrlDisplayLocation.DetailsOnly);

// It calls the API's `http` endpoint for the same reason as the health checks, and as
// it will when deployed, where the internal load balancer speaks plain HTTP. It signs in
// through the identity host's `https` endpoint, as the browser reaches it, whose
// development certificate Aspire has the BFF trust.
var webClient = builder
    .AddProject<Projects.B2cStarter_WebClient>("web-client")
    .InSlot(slot)
    .WithEnvironment("Api__Url", api.GetEndpoint("http"))
    .WithEnvironment("ViteDevServer__Url", webClientSpa.GetEndpoint("http"))
    .WithEnvironment("Oidc__Authority", identity.GetEndpoint("https"))
    .WithEnvironment("Oidc__ClientId", webClientOidcClientId)
    .WithEnvironment("Oidc__ClientSecret", webClientOidcClientSecret)
    .WithHttpHealthCheck("/health", endpointName: "http")
    .WaitFor(api)
    .WaitFor(webClientSpa)
    .WaitFor(identity);

// The identity host registers the web client as an OIDC client, at each of the BFF's
// endpoints, since the browser may open either.
string[] webClientEndpoints = ["https", "http"];
for (var index = 0; index < webClientEndpoints.Length; index++)
{
    var endpoint = webClient.GetEndpoint(webClientEndpoints[index]);
    identity
        .WithEnvironment(
            $"OidcClients__{webClientOidcClientId}__RedirectUris__{index}",
            ReferenceExpression.Create($"{endpoint}/signin-oidc")
        )
        .WithEnvironment(
            $"OidcClients__{webClientOidcClientId}__PostSignOutRedirectUris__{index}",
            ReferenceExpression.Create($"{endpoint}/signout-callback-oidc")
        );
}

builder.Build().Run();

// For a host that connects as its own role, given in `PGUSER` and `PGPASSWORD`, as when
// deployed, rather than through `WithReference`, which would give it the master user's.
ReferenceExpression ConnectionStringWithoutCredentials(
    IResourceBuilder<PostgresDatabaseResource> database
)
{
    var endpoint = postgres.Resource.PrimaryEndpoint;
    return ReferenceExpression.Create(
        $"Host={endpoint.Property(EndpointProperty.Host)};Port={endpoint.Property(EndpointProperty.Port)};Database={database.Resource.DatabaseName}"
    );
}
