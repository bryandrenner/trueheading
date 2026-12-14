# Technical spec

The tools, technologies, and libraries this repository uses, and why. It records decisions, applying the [product vision](../product/product-vision.md) and the [engineering principles](engineering-principles.md) without restating them.

It describes the target architecture, and the AWS choices below are `prod`'s. [Status](../../README.md#status), in the README, says what's deployed now, and where `dev` runs.

- [Version policy](#version-policy)
- [Deployables](#deployables)
- [Decisions](#decisions)
  - [Workspace and build](#workspace-and-build)
    - [Nx and .NET](#nx-and-net)
  - [Front end](#front-end)
  - [Back end](#back-end)
    - [Identity host](#identity-host)
    - [BFF](#bff)
  - [Content and localization](#content-and-localization)
  - [Testing](#testing)
  - [Static analysis and formatting](#static-analysis-and-formatting)
  - [Containers and local environment](#containers-and-local-environment)
  - [Infrastructure and delivery](#infrastructure-and-delivery)
  - [Observability and analytics](#observability-and-analytics)
- [Conventions at one-way doors](#conventions-at-one-way-doors)
  - [Names](#names)
  - [Hostnames](#hostnames)
  - [Identifier formats](#identifier-formats)
  - [API paths](#api-paths)
  - [Web client paths](#web-client-paths)
  - [Time](#time)
  - [Database names](#database-names)
  - [Text](#text)
  - [Decimals](#decimals)
  - [Errors](#errors)
  - [Concurrency](#concurrency)
  - [Paging](#paging)
  - [Tenancy](#tenancy)
  - [API keys](#api-keys)
  - [Localized text keys](#localized-text-keys)
- [Avoided tools](#avoided-tools)
- [Accepted risks](#accepted-risks)

## Version policy

- **The latest stable release of every tool,** except for the constraints below. Where a project has LTS lines (Node.js, .NET), the latest LTS.
- **Pinned by lockfile:** `package-lock.json`, NuGet lock files, and `mise.lock`. Prettier is pinned exactly.
- **Kept current by Renovate,** once epic 10 adds it, grouped per ecosystem, with majors in their own PRs.

Constraints, where the latest release would cause a problem:

| Tool | Constraint | Why |
| --- | --- | --- |
| Node | One exact version, down to the patch | So that workstations, CI, and Node-based images build with the same runtime. A test keeps `mise.lock`, the floor of `package.json`'s `devEngines`, and each image's Node tag in step. |
| TypeScript | 6.x | TypeScript 7 has no stable programmatic API yet (expected in 7.1), and typescript-eslint needs one. |
| PostgreSQL | The latest major that RDS offers in GA | RDS offers new majors as previews first. |
| xUnit | The `xunit.v3` packages | The `xunit` package ID is the older v2 line, so updating it never reaches the current major. |

## Deployables

Every deployable is an OCI image, built once per commit and tagged with the full commit SHA. [Decisions](#decisions) says what each status means.

| Deployable | Status | Implementation |
| --- | --- | --- |
| **API** | In use | ASP.NET Core Minimal APIs. Publishes the `public` and `internal` OpenAPI documents. |
| **Identity** | In use | ASP.NET Core Identity and OpenIddict, as the OIDC provider, with its own React sign-in UI (`identity-spa`). A separate host, so credential handling stays out of the others, and an external identity provider can replace it. |
| **Web client** | In use | An ASP.NET Core BFF (`web-client`) that serves the React SPA (`web-client-spa`) and forwards to the API with YARP. |
| **Staff console** | Planned (epic 13) | Same shape as the web client, with its own OIDC client that requires MFA. |
| **Worker** | Planned (epic 12) | .NET Worker Service: outbox dispatch, email sending, and purges after retention and grace periods. |
| **Public website** | In use; Starlight planned (epic 18) | Astro and Starlight, built to static files and served by an unprivileged nginx image. |
| **DB migrator** | In use | A .NET worker that applies EF Core migrations to the product's and the identity host's databases, then exits. It runs before each rollout, and under the AppHost locally. |
| **DB seeder** | In use | A .NET console app that applies [seed data](#back-end) sets. It runs after the DB migrator locally, and in deployed environments that opt in. |

Self-hosted services run their upstream images on the same ECS cluster. Staff sign in to them through the identity host, so MFA applies. Until staff users exist, Grafana uses its built-in admin login.

| Service | Status | Runs | Backing stores |
| --- | --- | --- | --- |
| **Weblate** | Planned (epic 19) | Weblate's official image: the web app and its Celery workers | Its own database on the RDS instance; Valkey for its cache and task queue |
| **Observability** | Planned (epic 21) | OpenTelemetry Collector gateway, Loki, Tempo, Mimir, and Grafana | S3 for logs, traces, and metrics; Grafana's own database on the RDS instance |

Shared libraries:

- `ui`: React components and design tokens, with Storybook.
- `api-client`: a TypeScript client generated from the OpenAPI documents.
- `service-defaults`: telemetry, health checks, and resilience for every .NET host.
- `database`: the product's domain model, with its EF Core context and migrations.
- `identity-store`: the identity host's EF Core context and migrations, with Identity's and OpenIddict's tables.
- `spa-hosting`: how a .NET host serves a React SPA, used by the web client's BFF and the identity host.
- `email`: sending email over SMTP, and its templates.

## Decisions

A status says whether to look for a decision in the code, or to add it:

- **In use:** it's in the code, and something runs it.
- **Dormant (epic N):** it's built and kept, but nothing uses it until that [epic](../upcoming-epics.md) revives it. See [Status](../../README.md#status), in the README.
- **Planned (epic N):** it isn't in the code yet, and that epic adds it. "No epic" means that none names it, and "after the MVP" that none will until then.

A decision that's partly built says which part is which. Update a status in the change that makes it wrong.

### Workspace and build

| Concern | Status | Choice | License · governance | Notes |
| --- | --- | --- | --- | --- |
| Monorepo orchestration | In use | Nx, with the official `@nx/dotnet` plugin | MIT · Nrwl | Polyglot task graph with caching. Local cache only, with no Nx Cloud. The plugin is young (October 2025), so it was [spiked](#nx-and-net) first. |
| Workstation commands | In use | mise tasks | MIT · single maintainer | mise tasks act on the workstation or the whole repository, such as `mise prep`. A project's commands, checks included, are Nx targets. Both follow the dev handbook's [Dev commands standard](https://github.com/bryandrenner/dev-handbook/blob/main/handbook/engineering/topics/dev-commands.md). mise is already the one prerequisite, so it's the one command runner too. Real logic is in TypeScript scripts in `tools/commands/`, which are more testable than Bash and add no language. Only macOS is tested, through use. |
| Tool versions | In use | mise | MIT · single maintainer | One exact version of every tool it can install, on workstations, in CI, and in cloud sessions: `mise.toml` names each tool's major version, and `mise.lock` locks the exact one. It reads the .NET SDK's version from `global.json`. CI installs only what `mise.lock` records. It's the one prerequisite installed by hand, apart from Podman, which needs a virtual machine or a system service. |
| JS packages | In use | npm workspaces | Artistic-2.0 · GitHub | Vanilla. |
| .NET solution | In use | `.slnx`, Central Package Management, `Directory.Build.props` | MIT · .NET Foundation | One place for package versions and compiler strictness. |
| Bundler / dev server | In use | Vite | MIT · VoidZero | Used by the SPAs, Storybook, and Vitest. |

#### Nx and .NET

A spike on Nx and `@nx/dotnet` 24.0.2, with the .NET SDK 10.0.201, kept the plugin. The gotchas of .NET in this workspace, each with its fix:

- **Build without restore.** The plugin's `build` passes `--no-restore`, so a fresh clone fails. `build` depends on the plugin's opt-in `restore` target, uncached so it never replays without its files.
- **No tests on a fresh clone.** The plugin infers `test` from `IsTestProject`, which test packages set only after a restore, so `nx run-many -t test` finds none and passes. `Directory.Build.props` sets it for projects whose names end in `.Tests`.
- **Project names and `start`.** The plugin names a project after its `.csproj`, and infers no `start` target. A `project.json` beside it sets the Nx name, and a host's declares `start`.
- **`nx affected` misses generated clients.** A JavaScript target that depends on a .NET one, such as `api-client`'s generation, needs `implicitDependencies` as well as `dependsOn`.
- **Stale generated inputs.** A task that reads another's output names it in `inputs` with `dependentTasksOutputFiles`. Otherwise Nx can replay a typecheck against a stale client.
- **`nx add @nx/dotnet` needs an `nx.json`.** Create one first.
- **Per-project target names.** The plugin's options apply to every project it matches. To rename one project's `test` target, `nx.json` registers the plugin again for that project alone, with the same other options. The cross-host, image, SMTP, and database tests do this, so `mise verify` doesn't run them. What `build` and `restore` share is in `targetDefaults` instead, in entries whose `filter` names the plugin. If a filter matches nothing, Nx says nothing, and `build` loses its `restore`.
- **OpenAPI documents cache with the build.** The plugin finds them through `OpenApiDocumentsDirectory`, and `--file-name` in `OpenApiGenerateDocumentsOptions`.
- **The OpenAPI generator starts the host** without a running host's settings. So `AddValidatedOptions` validates on first use, rather than at startup, while it runs.
- **xUnit v3 on Microsoft.Testing.Platform** needs `global.json` to opt in, with `"test": { "runner": "Microsoft.Testing.Platform" }`.
- **`dotnet ef` with a library as its startup project** needs `GenerateRuntimeConfigurationFiles`.
- **EF Core's relational package needs a `PackageVersion`.** Npgsql's provider asks for an older one than EF Core's design package brings, and the conflict warning fails `mise verify`.
- **The AppHost's lock file differs by platform,** since the Aspire SDK references the DCP and dashboard packages for the build machine. `AspireUseCliBundle` takes them from the Aspire CLI's bundle instead, and `AspireCliInvocationMode` set to `DnxPinned` fetches the matching CLI through `dnx`.

### Front end

| Concern | Status | Choice | License · governance | Notes |
| --- | --- | --- | --- | --- |
| UI framework | In use | React, with React Compiler | MIT · Meta | Through Babel, since the compiler's Rust port is still experimental. |
| Component primitives | In use | shadcn/ui on the React Aria base | MIT; Apache-2.0 · Adobe | Copy-in components in `ui`. React Aria brings accessibility and i18n. |
| Styling | In use | Tailwind CSS | MIT · Tailwind Labs | Design tokens are CSS custom properties, shared by the SPAs and the public website (see [reskinning](how-tos/reskinning.md)). Dark mode follows the user's saved choice, or else the OS's. |
| Routing | In use | TanStack Router | MIT · TanStack (community) | Type-safe routes and search params. File-based, as its docs recommend. Alternative: React Router. |
| Server state | In use | TanStack Query | MIT · TanStack (community) | The de facto standard. |
| API client | In use | openapi-typescript and openapi-fetch | MIT · community | Generated from the committed OpenAPI documents, so a change to the API's contract fails typechecking. The generated types are committed. `nx typecheck` regenerates them first, which builds the API. |
| Forms and validation | In use | React Aria Components forms and Zod | MIT · community | Client schemas give quick feedback. The server stays authoritative, and its field [errors](#errors) map onto fields. |
| Messages (i18n) | In use | FormatJS (`react-intl`) | MIT · community | ICU MessageFormat (a Unicode standard), with `defaultMessage` in code and CLI extraction. |
| Dates and numbers | In use | `Intl` and `@internationalized/date` | Apache-2.0 · Adobe | Comes with React Aria. |
| Cookie consent | Planned (epic 20) | vanilla-cookieconsent | MIT · single maintainer | Gates analytics. Wrapped so it can be replaced. |
| Bot protection | Planned (epic 21) | ALTCHA, behind an `IBotChallenge` interface | MIT · ALTCHA | Self-hosted proof of work: no puzzles, no third-party tracking. Alternative: Cloudflare Turnstile (proprietary). |

### Back end

| Concern | Status | Choice | License · governance | Notes |
| --- | --- | --- | --- | --- |
| Runtime | In use | .NET (LTS), ASP.NET Core | MIT · .NET Foundation |  |
| API style | In use | Minimal APIs, route groups, `TypedResults` | MIT · .NET Foundation | `TypedResults` puts responses in the OpenAPI document. A JSON number can't also be a string, as the web defaults allow, so each schema has one type. |
| Request validation | In use | Loosely typed request records, parsed into domain types with `TryParse`, and refused through `FieldProblems.Of` | — | Every request field is nullable, so each mistake becomes a field error with a code, rather than a request that can't be read. The domain types hold the invariants. Minimal API validation (`AddValidation`) isn't used, since its problems carry no `errorCodes`. |
| Errors | In use | RFC 9457 problem details (`AddProblemDetails`) | Open standard | Shaped as [Errors](#errors) says. Never with exception details, even in Development. |
| OpenAPI generation | In use; oasdiff planned (epic 10) | `Microsoft.AspNetCore.OpenApi`, generated at build time by `Microsoft.Extensions.ApiDescription.Server` | MIT · .NET Foundation | Two documents, `public` and `internal`, one per route group. Committed, and checked against each build. **oasdiff** (Apache-2.0) is planned to flag breaking changes to the `public` document (epic 10). |
| API reference | Planned (epic 18) | Scalar, rendered in the public website | MIT · Scalar Inc. | Includes a try-it console. Marked unstable, per the vision. |
| Data access | In use | EF Core and Npgsql | MIT; PostgreSQL License | Npgsql is community-governed. |
| Migrations | In use | EF Core migrations, applied by the DB migrator | MIT · .NET Foundation | Applied before each rollout, with expand-and-contract schema changes. A one-off worker task, rather than a migration bundle or migrating at startup, so one program runs locally and deployed, instances don't race, and hosts need no schema permissions. Credentials come from `PGUSER` and `PGPASSWORD`, so ECS can inject them from RDS's secret. |
| Seed data | In use | The DB seeder, with named data sets (such as `demo`) defined in C# | MIT · .NET Foundation | Built with the domain types, so seeds obey its invariants, and a model change that breaks one fails the build. Idempotent upserts by stable keys. Production never seeds. |
| Identity | In use; MFA planned (epic 11), passkeys (after the MVP) | ASP.NET Core Identity and OpenIddict | MIT; Apache-2.0 · single maintainer | Identity covers TOTP, recovery codes, passkeys, and external logins. OpenIddict issues OIDC tokens to the BFFs, and later to third-party apps. See [Identity host](#identity-host). |
| Social login | Planned (epic 11) | `Microsoft.AspNetCore.Authentication.Google` | MIT · .NET Foundation | Other providers plug in the same way. An account is linked only after the existing user confirms by email (plus MFA, if enrolled). |
| BFF | In use | ASP.NET Core cookie and OpenID Connect handlers, YARP, antiforgery | MIT · .NET Foundation | Tokens never reach the page. Duende BFF is commercial. See [BFF](#bff). |
| Authorization | In use; OpenFGA planned (after the MVP) | ASP.NET Core authorization policies behind one policy check | MIT · .NET Foundation | Every operation requires a signed-in caller unless marked `AllowAnonymous`. A product operation also requires a caller who has joined and accepted the current terms (`403`, `joinRequired`), and names its permission as a resource-shaped scope, such as `team:read`. Tests enforce both. One check, `PolicyCheck`, decides every permission through `IAuthorizationService`. Roles are levels, viewer < member < owner, each granting the scopes whose minimum it meets (`403`, `permissionDenied`). **OpenFGA** (Apache-2.0, CNCF) joins behind the same check when sharing arrives. |
| Terms and privacy policy | In use | Versions in the API's `appsettings.json`, accepted by users, and shown by the public website | — | Each acceptance of each version is kept. The web client asks a user to accept any current version they haven't. The public website reads the same file at build, so the two can't drift. The file also holds the minimum age that joining asks people to attest to, which is recorded with the user. |
| Feature flags | Planned (epic 14) | OpenFeature SDKs (.NET and React), with a PostgreSQL-backed provider in this repository | Apache-2.0 · CNCF | Global and per-user flags, overrides from environment variables, and audited staff toggles. Swapping to flagd or Unleash changes only the provider. |
| Events and audit | Planned (epic 12) | Outbox table written in the change's transaction; immutable audit table | — | Grants deny `UPDATE` and `DELETE` on the audit table. Revisit **Wolverine** (MIT) if delivery needs grow. |
| Background work | Planned (epic 12) | Hosted services in the worker, with PostgreSQL queues (`FOR UPDATE SKIP LOCKED`) | MIT · .NET Foundation | No extra infrastructure. **Quartz.NET** (Apache-2.0) if scheduling grows. |
| Caching | Planned (no epic) | `HybridCache`, in memory | MIT · .NET Foundation | Add **Valkey** (BSD-3-Clause, Linux Foundation) as a second level only when needed. |
| Rate limiting | In use in the identity host; the API's planned (epic 16); WAF dormant (epic 21) | Built-in rate limiter, partitioned by user and by IP; an AWS WAF rate-based rule per IP on unauthenticated paths | MIT; proprietary | The in-process limiter is per instance, so approximate. Back it with Valkey when limits must be exact. The identity host limits sign-in emails per IP in process, and per address by counting sends in its database, so across instances. |
| Database roles | In use | The DB migrator's master user owns the schema. The API connects as `b2c_starter_api`, the identity host as `b2c_starter_identity`. | PostgreSQL License | Row-level security doesn't apply to a superuser or a table's owner, so tenancy needs a role that's neither. Each role reaches only its own host's database, and can't change the schema. The DB migrator sets their passwords on every run, so a new one takes effect with the next rollout. RDS IAM authentication would avoid passwords, but tie the API to AWS. |
| Data protection keys | In use in the identity host; the web client's planned (epic 9) | Persisted to PostgreSQL (`PersistKeysToDbContext`) | MIT · .NET Foundation | So that cookies work across instances. |
| Email | In use, with Mailpit; SES planned (epic 21), sending from the worker (epic 12), marketing mail (epic 15) | MailKit over SMTP: Amazon SES in deployed environments, Mailpit locally | MIT · single maintainer | Behind `IEmailSender`, with Razor templates and `.resx` copy. STARTTLS is required by default, so a server without it fails the send instead of sending in the clear. A failed send answers `503` (`emailNotSent`), and isn't retried until the worker sends email. Marketing mail uses a separate SES configuration set and sender subdomain, with one-click unsubscribe (RFC 8058). |
| Server-side text | In use; Weblate planned (epic 19) | `IStringLocalizer` and `.resx` files, managed in Weblate | MIT · .NET Foundation | Covers email copy. |
| Disposable email | Planned (epic 21) | `disposable-email-domains` list | CC0 · community | Refreshed by Renovate. Blocking is configurable. |
| Clock | In use | `TimeProvider` | MIT · .NET Foundation | Injected, never read directly, as an analyzer enforces. |
| Logging | In use | `Microsoft.Extensions.Logging`, with the `[LoggerMessage]` source generator | MIT · .NET Foundation | Each message has a stable `EventId`. Exported through OpenTelemetry. |

#### Identity host

- **Email sign-in is its own.** Identity's token providers need an existing identity, and track neither single use, superseding, nor wrong codes. An identity is created only once its email is proven. Asking for any email does the same work, so the response doesn't reveal whether it has an identity.
- **Sign-in links** point to the configured URL, never the request's `Host` header, which anyone can set.
- **Access tokens** are signed JWTs for the API that last five minutes, so a leaked one is soon worthless. They aren't encrypted, so the API validates them with published keys and shares no secret.
- **Its own database,** `b2c_starter_identity`, keeps credentials out of the product's database. Users refer to an identity by its `sub`, with no foreign key.
- **Only the authorization code flow, with PKCE `S256`,** plus refresh tokens and end-session. Every client is first-party and confidential, so no one is asked to consent.
- **Signing and encryption certificates** are required outside Development, so every instance's tokens are accepted by the others.

#### BFF

- **Tokens live in the session cookie,** encrypted by data protection, rather than in a server-side store, which would need its own database, or lose sessions on restart.
- **The session cookie** is `SameSite=Lax`, so a link from another site arrives signed in. It lasts until 14 days pass unused.
- **Signing out** needs the session's random ID, which only the BFF's own pages can read, so another site can't sign anyone out.
- **Refreshing** goes through the OpenID Connect handler's backchannel, rather than Duende's single-vendor token management library. The new ID token's email updates the session, so a change of email in another browser arrives within an access token's lifetime.
- **Content Security Policy:** only the page's own scripts and styles, with a style nonce per response for React Aria, rather than allowing inline styles.
- **Forwarding** covers every path of the API, under `/api`, except its health checks, so a new resource needs no change to the BFF. The API's own authorization decides what a call may do. A call that changes state needs an antiforgery token.

### Content and localization

The vision's three homes for content, each with its own tool:

| Home | Status | Choice | License · governance | Notes |
| --- | --- | --- | --- | --- |
| Marketing pages, help center | Astro in use, for placeholder pages; Starlight and Pagefind planned (epic 18) | Astro and Starlight, with Pagefind for search | MIT · Cloudflare | Static output, with no JavaScript by default. Built-in i18n, RTL, and accessible defaults. React islands can reuse `ui` components. |
| Editor for repository content | Planned (epic 18) | Sveltia CMS | MIT · single maintainer | A git-based editor for content editors, with strong multilingual support. Its configuration is Decap-compatible, so Decap CMS is the exit path. |
| UI text | Planned (epic 19) | Weblate, self-hosted | GPL-3.0 · Weblate s.r.o. | Libre and established. Review before publishing, ICU placeholder checks, and history with rollback. The BFFs serve approved overrides at runtime, falling back to the bundled English. |
| Announcements and banners | Planned (after the MVP) | The staff console | — | Stored in this repository's own data. |

### Testing

| Level | Status | Choice | License · governance |
| --- | --- | --- | --- |
| .NET unit and component tests | In use, though no test needs NSubstitute yet | xUnit (`xunit.v3`) on Microsoft.Testing.Platform, with built-in `Assert`; NSubstitute for mocks | Apache-2.0 · .NET Foundation; BSD-3-Clause |
| .NET tests with real PostgreSQL or Mailpit, or of an image | In use | `WebApplicationFactory` and Testcontainers, in projects of their own, so `mise verify` starts no container | MIT · .NET Foundation; MIT · Docker Inc. |
| Cross-host tests | In use | `Aspire.Hosting.Testing` | MIT · Microsoft |
| JS unit and component tests | In use | Vitest, with browser mode (Playwright provider) and `vitest-browser-react` for components | MIT · VoidZero |
| Component catalog | In use | Storybook, with `addon-a11y`, and `addon-vitest` to run stories as tests that fail on an accessibility violation | MIT · Chromatic |
| End-to-end tests | In use | Playwright and `@axe-core/playwright` | Apache-2.0 · Microsoft; MPL-2.0 · Deque |
| Visual regression | Planned (epic 10) | Vitest browser-mode screenshots | MIT · VoidZero |

axe-core checks accessibility in stories, component tests, and end-to-end tests.

End-to-end tests start the AppHost, or reuse a running one. They run alone, since starting the AppHost through the Aspire CLI stops its other instances.

Astro pages and components are tested in Vitest through Astro's container API. It's experimental, so an Astro upgrade may break those tests, but nothing else depends on it.

Image tests run a deployable's image with Podman, and check what it serves over HTTP, such as its security headers.

### Static analysis and formatting

| Scope | Status | Choice |
| --- | --- | --- |
| TypeScript | In use | Strict `tsc`, typescript-eslint `strictTypeChecked`, Prettier, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`'s strict rules, and `@tanstack/eslint-plugin-query`. |
| C# | In use | `Nullable`, `AnalysisLevel` set to `latest-recommended`, and `EnforceCodeStyleInBuild`, with warnings as errors in `mise verify` and CI. **CSharpier** (MIT, single maintainer) formats on commit. It's fast enough for a hook, unlike `dotnet format`, its exit path. `Microsoft.CodeAnalysis.BannedApiAnalyzers` (MIT, .NET Foundation) bans the APIs in `BannedSymbols.txt`. |
| Astro | In use | `astro check` typechecks `.astro` files. Prettier formats them through `prettier-plugin-astro`, pinned exactly like Prettier, since it decides formatting too. |
| OpenTofu | In use | `tofu fmt`, `tofu validate`, `tofu test` against a mocked AWS provider, and TFLint (MPL-2.0) with its AWS ruleset. mise installs OpenTofu for every contributor, since the commit hook formats with it. TFLint runs from its pinned upstream image with Podman, so contributors who never touch infrastructure needn't install it. |
| Markdown | In use | `remark-validate-links` (MIT) fails on a broken link to a local file or heading. It works offline, so external links can't make a build flaky. `package.json` overrides the `glob` and `minimatch` under it, and the `glob` under Storybook's docgen plugin, with patched versions their parents don't accept yet. |
| Hooks | In use | husky and lint-staged. Formatters only; slower checks run in CI. |

### Containers and local environment

| Concern | Status | Choice | Notes |
| --- | --- | --- | --- |
| .NET images | In use | .NET SDK container publishing (`dotnet publish -t:PublishContainer`) on the chiseled `aspnet` runtime image, including the DB migrator, since the service defaults need ASP.NET Core | No daemon and no Dockerfile. Chiseled images are minimal and run as non-root. Pinned by tag and digest. A host runs without ICU, in invariant globalization mode, until it needs culture data. Then it moves to the `-extra` variant (see [Text](#text)). The BFF images include their SPA's build. |
| Public website image | In use | A `Containerfile` built on `nginx-unprivileged` | Builds with any OCI builder. It copies in the site that Nx built. nginx's mainline on Alpine, with Alpine's packages upgraded at build time, so a published fix doesn't wait for nginx's image. nginx sets the security headers, including the Content Security Policy. |
| Local runtime | In use | Any OCI runtime that Aspire and Testcontainers support. **Podman** (Apache-2.0) is recommended. | Docker Engine also works. Docker Desktop requires a paid subscription for larger organizations. |
| Local orchestration | In use | Aspire AppHost (MIT, Microsoft), run by `mise start` | Starts PostgreSQL, Mailpit, every host, and the dev servers, then migrates and seeds the database. Its dashboard shows logs, traces, and metrics. Development only. Aspire, rather than `nx run-many`, starts the hosts, because it also runs their containers and wires their connections. |

### Infrastructure and delivery

| Concern | Status | Choice | Notes |
| --- | --- | --- | --- |
| Infrastructure as code | Dormant (epic 21) | OpenTofu (MPL-2.0, Linux Foundation) | S3 state backend with native locking. State is encrypted client-side with a passphrase that operators keep, so no KMS key has to exist, or be paid for, first. Each environment is split by lifecycle into [configurations](how-tos/infrastructure.md#the-configurations), each with its own state. Operators apply them; CI only checks. Anything other repositories may share, such as an account's GitHub OIDC provider, is made by hand and looked up, so this repository never becomes their dependency. So is the state bucket, which OpenTofu needs before it can run (see [bootstrap](how-tos/bootstrap.md)). The trade-off is that nothing reports drift in them. |
| Hosting | Dormant (epic 21); SES planned (epic 21) | AWS: ECS on Fargate, ECR, ALB, RDS for PostgreSQL, Secrets Manager, SES, ACM, Route 53, WAF | The accepted compromise, with a portable exit path: OCI images, PostgreSQL's wire protocol, OTLP, SMTP, and OIDC. Tasks run in private subnets behind one NAT gateway, not one per availability zone, to keep the fixed cost down. The API is reachable only through an internal ALB, whose health check gates each rollout. ECS Service Connect would save that ALB, but a chiseled image can't run a container health check, so nothing would gate the rollout. Production's resilience is decided with [launch readiness](../upcoming-epics.md#epic-22-launch-readiness). |
| Environments | Dormant (epic 21) | One AWS account per environment, each with its own OpenTofu state and base domain | Self-contained, so each can live in its own account without restructuring the others. Accounts are in an AWS Organization. Operators sign in through IAM Identity Center, with MFA and short-lived credentials. |
| DNS | Dormant (epic 21) | Route 53, with one hosted zone for each environment's base domain | A parent domain hosted elsewhere delegates only the base domain, so its other subdomains stay free. One ACM certificate and one wildcard record cover every host, so a new host needs only a listener rule. |
| Images | Dormant (epic 21) | ECR, with immutable tags set to the full commit SHA | Promotion reuses images and never rebuilds them. Each account has a repository per deployable, such as `b2c-starter-public-website`. |
| Deployment | Dormant (epic 21) | AWS CLI (Apache-2.0) | Each rollout step is an idempotent Nx target, run by a workflow when CI passes on `main`. The DB migrator runs first, and its failure stops the rollout, so new code never runs against an old schema. It requires TLS but doesn't verify the signer. That would need RDS's certificate bundle in the image, and the connection stays inside the VPC. OpenTofu owns each service and its task definition's shape. A rollout changes only the image. ECS's circuit breaker rolls back a rollout whose tasks keep failing. |
| Secrets | Options validation in use; Secrets Manager and SOPS dormant (epic 21) | Secrets Manager, injected as environment variables by ECS | Passwords that OpenTofu generates are ephemeral and write-only, so they're in neither the state nor a plan. Code and tools read secrets only from environment variables. On workstations, they're kept in files encrypted with **SOPS** (MPL-2.0, CNCF), as [Secrets](how-tos/deploying.md#secrets) describes. Options are validated at startup. |
| Cost alerts | Dormant (epic 21) | AWS Budgets, for a daily budget | It emails when a day's costs pass the budget, and counts costs by the `Project` cost allocation tag. |
| CI | Dormant (epic 9) | GitHub Actions | A proprietary service, accepted. Workflows only call `nx` targets, so they port to Forgejo Actions or Woodpecker. Actions are pinned by commit SHA, since tags can be moved, as in the March 2026 Trivy action compromise. AWS access uses OIDC federation, with no long-lived keys. |
| Dependency updates | Planned (epic 10) | Renovate (AGPL-3.0, Mend) | One tool covers npm, NuGet, images, OpenTofu providers, and actions. |
| Vulnerability scanning | In use | OSV-Scanner (Apache-2.0, Google, with OpenSSF data) | Scans lockfiles and images. Runs from its pinned upstream image with Podman, the same way locally and in CI. |
| Secret scanning | gitleaks in use; push protection planned (no epic) | gitleaks (MIT) in CI, plus GitHub push protection | Scans every commit, not only the working tree. Runs from its pinned upstream image with Podman. |

### Observability and analytics

| Concern | Status | Choice | Notes |
| --- | --- | --- | --- |
| Instrumentation | In use; metrics from business events planned (epic 12) | OpenTelemetry (CNCF), configured in `service-defaults` | Logs, traces, and metrics over OTLP. A host refuses to start without `OTEL_SERVICE_NAME`, so its telemetry is never `unknown_service`. Business events become metrics through the outbox. |
| Collection | Planned (epic 21); CloudWatch Logs dormant (epic 21) | OpenTelemetry Collector (contrib build) as an ECS sidecar | Swapping the backend changes only the collector's configuration. Until the Grafana stack runs, each task's output goes to CloudWatch Logs for 7 days, so a failed rollout can be diagnosed. |
| Backend | Planned (epic 21) | Grafana stack, self-hosted: Loki, Tempo, Mimir, and Grafana (AGPL-3.0, Grafana Labs) | Monolithic mode at MVP scale. Neutrally governed alternative: Jaeger and Prometheus (CNCF). |
| Health | In use | ASP.NET Core health checks (`/health`, `/alive`) | `/alive` checks the process. `/health` adds its dependencies, such as the database. Both answer only a status, so they're served in every environment, and left out of traces. |
| Product analytics | Planned (epic 20) | PostHog (MIT core, open-core), behind an `IProductAnalytics` port | Loaded only after consent. Identifies users by ID only, with no personal data. |
| Error tracking | Planned (after the MVP) | Deferred (not in the MVP) | Candidates: GlitchTip (MIT), Grafana Faro. Not Sentry (see [Avoided tools](#avoided-tools)). |

## Conventions at one-way doors

Decisions that are expensive to reverse (see [One-Way Doors](engineering-principles.md#one-way-doors)). They're in use, except that [Hostnames](#hostnames) wait for the first deployment (epic 9), and [API keys](#api-keys) are planned (epic 16). Each lists its rules, then the reasons that they don't give themselves.

### Names

- The product is **B2C Starter**.
- The .NET root namespace is `B2cStarter`, such as `B2cStarter.Api`.
- `b2c-starter` prefixes images, cloud resources, and AWS profiles and accounts.
- Nx projects take the deployable's or library's name alone, such as `api` and `web-client`.
- npm packages are under `@workspace/`, such as `@workspace/ui`. They're never published, so the scope names no owner or product, and a product built on this foundation keeps it.

**Why:** the namespace capitalizes only the first letter of "B2C", as .NET's [capitalization conventions](https://learn.microsoft.com/dotnet/standard/design-guidelines/capitalization-conventions) do for acronyms of three or more letters.

### Hostnames

- Each environment has one base domain, `baseDomain` in its `live-config.yaml`.
- The public website is at the apex.
- Other hosts are subdomains: `app.` (web client), `auth.` (identity), `api.` (API), `staff.` (staff console), and each self-hosted service by name, such as `grafana.`.
- One ALB routes by host.

**Why:** hosts end up in OIDC redirect URIs, cookies, and the published API's base URL.

### Identifier formats

- An identifier is a UUIDv7, stored as `uuid`, and generated by `Guid.CreateVersion7()` or PostgreSQL's `uuidv7()`.
- It's exposed in canonical string form.
- It reveals creation time, which is accepted.

### API paths

- A path starts with its resource: plural, lowercase, with hyphens between words, such as `/business-items`.
- It names one entity by its `id`, such as `/business-items/{id}`.
- An identifier that users choose, such as a canonical ID, is a list filter, such as `?canonicalId=…`, not a path.
- Internal operations are under `/internal`.
- A path has no version segment.

**Why:** an `id` never changes, so links survive if changing a canonical ID arrives. The product vision leaves versioning out of scope.

### Web client paths

- An entity's page is named by its canonical ID, such as `/business-items/aurora-lamp`.
- Its resource's other pages are under `~`, such as `/business-items/~/new`.
- A canonical ID starts with a letter or a digit, and none is reserved for a page.
- A path, once given, stays.

**Why:** users keep links. A canonical ID is never `~`, given how it starts, so the two can't collide. `~` is unreserved in URLs (RFC 3986), so it needs no encoding.

### Time

- The database stores `timestamptz`, always UTC.
- The API uses RFC 3339.
- Time zones affect display only.

### Database names

- A name is lowercase with underscores, such as `team_id`.
- Both databases' contexts name their tables explicitly, in the domain's terms, such as `identities`.
- They name their columns, keys, foreign keys, and indexes through **EFCore.NamingConventions** (Apache-2.0).

**Why:** queries needn't quote such names.

### Text

- Text is UTF-8, normalized to NFC at the boundary.
- A host that takes text runs on the chiseled `-extra` image, and refuses to start without ICU.
- Case-insensitive columns, such as canonical IDs, use the ICU nondeterministic collation `case_insensitive`.

**Why:** normalizing needs ICU. With the collation, comparisons and unique indexes ignore case.

### Decimals

- A decimal is PostgreSQL's `numeric`, and .NET's `decimal`.
- In JSON, it's a string.

**Why:** strings survive JavaScript losslessly.

### Errors

- An error is RFC 9457 problem details, with a stable `code` and a `traceId`.
- Codes are camelCase, such as `notFound`.
- A problem with no more specific cause takes its status's code.
- Field problems are in `errors`, each with a stable code in `errorCodes`, such as `taken`, which the client words in its user's language.

**Why:** a client can use a camelCase code as a message key's last segment, such as `errors.notFound`.

### Concurrency

- An integer `version` column starts from 1, and each update increments it. It's EF's concurrency token.
- It's exposed as a strong `ETag`, such as `"3"`, and as `version` in the body.
- Requests send `If-Match`. A stale version gets `412` and changes nothing. None, or `*`, gets `428`. Both come before field errors.
- A user's own details, such as their display name, have no `version`: the last save wins.

**Why:** with a concurrency token, the database decides concurrent saves. The body has the version too, since a list can't carry an `ETag` per item. Only the user changes their own details.

### Paging

- A list pages by opaque keyset cursors in base64url, which hold the last item's sort values and a fingerprint of the sort and filters. They're unsigned.
- Another list's cursor is refused.
- A page has 25 items by default, and up to 100 through `limit`.
- A page answers `nextCursor`, or `null` on the last.
- `sort` is comma-separated fields, with a hyphen for descending, such as `-start,name`. The ID breaks ties.
- Empty values sort last, and so first when descending.
- A range filter includes its start and excludes its end, such as `startFrom` and `startBefore`.

**Why:** the fingerprint tells another list's cursor apart. A cursor needs no signature, since it only says where to resume within the caller's own team. PostgreSQL's indexes order nulls the same way as empty values sort, so one index serves both directions.

### Tenancy

- `team_id` is on every team-owned record. A team is its own tenant, so `teams` compares its own ID.
- Team-independent tables, such as `users`, are on an explicit allowlist, `Tenancy.TeamIndependentTables`.
- EF Core's named query filter, `team`, limits each query to the context's team. Turning it off names it, in `IgnoreQueryFilters`.
- PostgreSQL row-level security admits the API's role only to the team set for the transaction, with `set_config(…, true)`, the parameterized `SET LOCAL`. With no team set, it admits nothing.
- Each product operation runs in one transaction.
- Memberships also admit the user's own, in every team.

**Why:** row-level security is the defense in depth. Since the team is set for the transaction, no setting outlives it on a pooled connection. The user's own memberships let the API find the team they act in before setting it.

### API keys

- An API key is an opaque, high-entropy secret with a recognizable prefix, configurable per product.
- Only its SHA-256 hash is stored.

### Localized text keys

- Localized text is ICU MessageFormat messages with stable, dotted keys, such as `businessItems.list.empty`.

## Avoided tools

| Tool | Reason | Instead |
| --- | --- | --- |
| Umbraco |  | Astro, Sveltia CMS, Weblate |
| Moq | SponsorLink incident (2023) | NSubstitute |
| FluentAssertions | Commercial license since version 8 | xUnit `Assert` |
| MediatR, AutoMapper | Commercial license since MediatR 13 and AutoMapper 15 | Plain handlers, explicit mapping |
| MassTransit | Commercial license since version 9 | Outbox and worker; Wolverine |
| Duende IdentityServer, Duende BFF | Commercial license | OpenIddict, YARP |
| Swashbuckle | Removed from the ASP.NET Core templates | `Microsoft.AspNetCore.OpenApi` |
| StyleCop.Analyzers | No stable release since 2019, and its layout rules conflict with CSharpier | Built-in .NET analyzers and `.editorconfig` rules |
| Serilog | Adds little once the OpenTelemetry Collector routes logs | `Microsoft.Extensions.Logging` with the OpenTelemetry exporter |
| `@axa-fr/react-oidc` | Keeps tokens in the browser, which the BFF rules out | The BFFs' server-side OIDC handlers |
| Terraform | BSL license | OpenTofu |
| Redis | License changed twice | Valkey |
| Sentry (self-hosted) | FSL license isn't OSI-approved | GlitchTip |
| Docker Desktop | Paid subscription for larger organizations | Podman, Docker Engine |
| Nx Cloud, Chromatic | Commercial SaaS | Local Nx cache; Vitest screenshots |

## Accepted risks

Single-vendor projects, single-maintainer projects, and proprietary services, each with an exit path.

| Tool | Risk | Exit path |
| --- | --- | --- |
| AWS | Proprietary hosting | Portable protocols and OCI images; OpenTofu modules per service |
| Hetzner | Proprietary hosting, for `dev` | Any Linux host that runs OCI images |
| Tailscale | Proprietary coordination server, between contributors, CI, and `dev` | Headscale, with the same clients |
| GitHub Actions | Proprietary CI | Workflows only call `nx` targets |
| Nx | Single vendor. Briefly paywalled self-hosted caching. Malicious versions were published to npm in August 2025. | Targets wrap plain `npm` and `dotnet` commands |
| Tailwind CSS | Single vendor, with reported engineering layoffs in 2026 | Tokens are CSS custom properties; plain CSS |
| Astro and Starlight | Owned by Cloudflare (still MIT-licensed) | Content is Markdown and MDX |
| React Aria, React | Single vendors (Adobe, Meta), both with long track records | Base UI (shadcn's default base) |
| OpenIddict | Single primary maintainer | Keycloak (CNCF). The BFFs and API speak only standard OIDC. |
| Scalar | Young company | Swagger UI or Redoc, from the same OpenAPI document |
| Grafana stack | Single vendor; relicensed to AGPL in 2021 | OTLP into any backend, such as Jaeger and Prometheus |
| PostHog | Open-core | Behind the `IProductAnalytics` port |
| Testcontainers | Owned by Docker Inc. | A PostgreSQL service container in CI |
| Sveltia CMS | Single maintainer | Decap CMS (compatible configuration) |
| CSharpier | Single maintainer | `dotnet format` |
| mise | Effectively a single maintainer | Each tool's own installer, at the versions in `mise.toml`, and `actions/setup-*` in CI |
| EFCore.NamingConventions | Maintained by Npgsql's maintainer, with releases that follow EF Core's | Name each column, key, foreign key, and index in `ProductDbContext` and `IdentityStoreDbContext` |
| `cn`, CVA | Single maintainers. Both shape shadcn/ui's classes, not its behavior. | `clsx` and `tailwind-merge`; tailwind-variants |
| jsx-a11y | Last released in 2024, and declares support only up to ESLint 9 | axe-core's checks, in stories, component tests, and end-to-end tests |
| vanilla-cookieconsent | Single maintainer | Klaro |
| FormatJS | Small maintainer team | ICU messages work with i18next-icu or Lingui |
| Zod | Single maintainer | Valibot, through Standard Schema |
| ALTCHA | Small vendor | Turnstile or hCaptcha, behind `IBotChallenge` |
| MailKit, Mailpit | Single maintainers. Mailpit runs in development only. | Any SMTP client; any SMTP sink |
