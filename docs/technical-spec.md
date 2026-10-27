# Technical spec

The tools, technologies, and libraries this repository uses, and why. This document records decisions; it doesn't restate the [product vision](product-vision.md) or the [engineering principles](engineering-principles.md), which it applies.

- [Version policy](#version-policy)
- [Deployables](#deployables)
- [Decisions](#decisions)
  - [Workspace and build](#workspace-and-build)
  - [Front end](#front-end)
  - [Back end](#back-end)
  - [Content and localization](#content-and-localization)
  - [Testing](#testing)
  - [Static analysis and formatting](#static-analysis-and-formatting)
  - [Containers and local environment](#containers-and-local-environment)
  - [Infrastructure and delivery](#infrastructure-and-delivery)
  - [Observability and analytics](#observability-and-analytics)
- [Conventions at one-way doors](#conventions-at-one-way-doors)
- [Avoided tools](#avoided-tools)
- [Accepted risks](#accepted-risks)

## Version policy

- **The latest stable release of every tool**, except for the constraints below. Where a project offers LTS lines (Node.js, .NET), use the latest LTS.
- **Pinned by lockfile.** `package-lock.json` and NuGet lock files (`RestorePackagesWithLockFile`). Prettier is pinned exactly.
- **Kept current by Renovate**, with updates grouped per ecosystem. Majors land in dedicated PRs.

Constraints, where the latest release would cause a problem:

| Tool       | Constraint                             | Why                                                                                                             |
| ---------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| TypeScript | 6.x                                    | TypeScript 7 has no stable programmatic API yet (expected in 7.1), and typescript-eslint can't run without one. |
| PostgreSQL | The latest major that RDS offers in GA | RDS offers new majors as previews first.                                                                        |
| xUnit      | The `xunit.v3` packages                | The `xunit` package ID belongs to the older v2 line, so updating it never reaches the current major.            |

## Deployables

Every deployable is an OCI image, built once per commit and tagged with the full commit SHA.

| Deployable         | Implementation                                                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API**            | ASP.NET Core Minimal APIs. Publishes the `public` and `internal` OpenAPI documents.                                                                                                                                                                 |
| **Identity**       | ASP.NET Core Identity and OpenIddict (OIDC provider). Serves the sign-in and registration UI (React). A separate host, so it's the boundary for swapping in an external identity provider, and so credential handling stays out of the other hosts. |
| **Web client**     | ASP.NET Core BFF serving the React SPA's production build; forwards to the API with YARP.                                                                                                                                                           |
| **Staff console**  | Same shape as the web client, as a separate host with a separate OIDC client that requires MFA.                                                                                                                                                     |
| **Worker**         | .NET Worker Service: outbox dispatch, email sending, purges after retention and grace periods.                                                                                                                                                      |
| **Public website** | Astro and Starlight, built to static files and served from an unprivileged nginx image.                                                                                                                                                             |
| **DB migrator**    | EF Core migration bundle, run as a one-off task before each rollout.                                                                                                                                                                                |
| **DB seeder**      | .NET console app that applies [seed data](#back-end) sets. Runs after the DB migrator locally, and as a one-off task in deployed environments that opt in.                                                                                          |

Self-hosted services run the upstream projects' images on the same ECS cluster, defined in OpenTofu. They aren't built from this repository. Staff sign in to them as staff users through the identity host over OIDC, so MFA applies.

Until staff users exist, Grafana uses its built-in admin login, with the password in Secrets Manager. Switching to staff sign-in is configuration only: Grafana's generic OAuth settings and disabling its login form, set as environment variables on its task definition.

| Service           | Runs                                                             | Backing stores                                                               |
| ----------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Weblate**       | Weblate's official image: the web app and its Celery workers     | Its own database on the RDS instance; Valkey for its cache and task queue    |
| **Observability** | OpenTelemetry Collector gateway, Loki, Tempo, Mimir, and Grafana | S3 for logs, traces, and metrics; Grafana's own database on the RDS instance |

Shared libraries:

- `ui`: React components and design tokens, with Storybook.
- `api-client`: a TypeScript client generated from the OpenAPI documents.
- `service-defaults`: telemetry, health checks, and resilience setup for every .NET host.
- The domain and application libraries.

## Decisions

### Workspace and build

| Concern                | Choice                                                       | License · governance  | Notes                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Monorepo orchestration | Nx, using the official `@nx/dotnet` plugin                   | MIT · Nrwl            | Polyglot task graph with caching. The `@nx/dotnet` plugin is young (October 2025), so it was [spiked](#nx-and-net) before adoption. Local cache only; no Nx Cloud. |
| JS packages            | npm workspaces                                               | Artistic-2.0 · GitHub | Already in place. Vanilla.                                                                                                                                         |
| .NET solution          | `.slnx`, Central Package Management, `Directory.Build.props` | MIT · .NET Foundation | One place for package versions and compiler strictness.                                                                                                            |
| Bundler / dev server   | Vite                                                         | MIT · VoidZero        | Used by the SPAs, Storybook, and Vitest.                                                                                                                           |

#### Nx and .NET

A spike (October 2026, Nx and `@nx/dotnet` 24.0.2, .NET SDK 10.0.201) kept the plugin. Over npm workspaces, with a `.slnx` solution using Central Package Management and NuGet lock files, it inferred build and test targets, replayed unchanged work from the local cache, rebuilt only affected projects, ordered a JavaScript target after a .NET one, and ran the Aspire AppHost as a long-running target, shutting it down cleanly on Ctrl+C. It needs these workarounds:

- **Restore before build.** The plugin's `build` targets pass `--no-restore`, so a fresh clone fails to build. Turn on the plugin's opt-in `restore` target, uncached so it can never replay without its files, and make `build` depend on it, through the plugin's options in `nx.json`.
- **Declare test projects without a restore.** The plugin infers `test` targets from MSBuild's `IsTestProject`, which the test packages set only after a restore. On a fresh clone, `nx run-many -t test` otherwise finds no tests, and succeeds. `Directory.Build.props` sets `IsTestProject` for every project whose name ends in `.Tests`.
- **Name projects by convention.** The plugin names a project after its `.csproj` file, such as `StarterRepository.Api`. A `project.json` beside it, holding only `name`, gives the Nx project name, such as `api`.
- **Run the AppHost continuously.** The inferred `run` target isn't continuous, so `app-host`'s `project.json` marks it `continuous: true`.
- **Make generated clients affected by their source.** A JavaScript target that depends on a .NET target, such as `api-client`'s generation after `api`'s build, needs `implicitDependencies` as well as `dependsOn`. Without it, `nx affected` misses the JavaScript project when only the .NET project changes.
- **Create `nx.json` before `nx add @nx/dotnet`.** The plugin's init generator fails in a workspace without one.

The plugin declares the API's generated OpenAPI documents as outputs of its `build` target, so they cache and restore with the build.

Not caused by the plugin, but found by the spike: on the .NET 10 SDK, `dotnet test` runs xUnit v3 on Microsoft.Testing.Platform only when `global.json` opts in (`"test": { "runner": "Microsoft.Testing.Platform" }`).

Found when adding the AppHost: by default, the Aspire AppHost SDK references the orchestrator (DCP) and dashboard packages for the build machine's platform, so its NuGet lock file differs between macOS and Linux, and CI's locked restore fails. The AppHost sets `AspireUseCliBundle`, and takes both from the Aspire CLI's bundle instead. With `AspireCliInvocationMode` set to `DnxPinned`, the build fetches the CLI version that matches the SDK through `dnx`, so the CLI needn't be installed.

### Front end

| Concern              | Choice                                     | License · governance       | Notes                                                                                                                                                 |
| -------------------- | ------------------------------------------ | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI framework         | React, using React Compiler                | MIT · Meta                 |                                                                                                                                                       |
| Component primitives | shadcn/ui on the React Aria base           | MIT; Apache-2.0 · Adobe    | Copy-in components in `ui`. Accessibility and i18n come from React Aria.                                                                              |
| Styling              | Tailwind CSS                               | MIT · Tailwind Labs        | Tokens are CSS custom properties, shared by the SPAs and the public website.                                                                          |
| Routing              | TanStack Router                            | MIT · TanStack (community) | Type-safe routes and search params give compile-time checks. Alternative: React Router.                                                               |
| Server state         | TanStack Query                             | MIT · TanStack (community) | The de facto standard.                                                                                                                                |
| API client           | openapi-typescript and openapi-fetch       | MIT · community            | Generated from the committed OpenAPI documents. A change to the API's contract fails typechecking.                                                    |
| Forms and validation | React Aria Components forms and Zod        | MIT · community            | The server's problem-details `errors` map onto fields through `validationErrors`. Client schemas give quick feedback; the server stays authoritative. |
| Messages (i18n)      | FormatJS (`react-intl`)                    | MIT · community            | ICU MessageFormat (a Unicode standard), with `defaultMessage` in code and CLI extraction.                                                             |
| Dates and numbers    | `Intl` and `@internationalized/date`       | Apache-2.0 · Adobe         | Comes with React Aria. Stored values are UTC; the time zone affects display only.                                                                     |
| Cookie consent       | vanilla-cookieconsent                      | MIT · single maintainer    | Gates analytics. Wrapped so it can be replaced.                                                                                                       |
| Bot protection       | ALTCHA, behind a `IBotChallenge` interface | MIT · ALTCHA               | Self-hosted proof of work: no puzzles, no third-party tracking. Alternative: Cloudflare Turnstile (proprietary).                                      |

### Back end

| Concern              | Choice                                                                                                                   | License · governance                | Notes                                                                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime              | .NET (LTS), ASP.NET Core                                                                                                 | MIT · .NET Foundation               |                                                                                                                                                                                                                              |
| API style            | Minimal APIs, route groups, `TypedResults`                                                                               | MIT · .NET Foundation               | `TypedResults` makes responses part of the OpenAPI document.                                                                                                                                                                 |
| Request validation   | Built-in Minimal API validation (`AddValidation`)                                                                        | MIT · .NET Foundation               | Checks request shape only. Domain invariants live in domain types, parsed one step in.                                                                                                                                       |
| Errors               | RFC 9457 problem details (`AddProblemDetails`)                                                                           | Open standard                       | Extended with a stable `code`, `traceId`, and per-field `errors`.                                                                                                                                                            |
| OpenAPI generation   | `Microsoft.AspNetCore.OpenApi`, generated at build time by `Microsoft.Extensions.ApiDescription.Server`                  | MIT · .NET Foundation               | Two documents, `public` and `internal`, committed to the repository. CI runs **oasdiff** (Apache-2.0) to flag breaking changes. Swashbuckle is no longer in the templates.                                                   |
| API reference        | Scalar, rendered in the public website                                                                                   | MIT · Scalar Inc.                   | Includes a try-it console. Marked unstable, per the vision.                                                                                                                                                                  |
| Data access          | EF Core and Npgsql                                                                                                       | MIT; PostgreSQL License             | Npgsql is community-governed.                                                                                                                                                                                                |
| Migrations           | EF Core migrations, shipped as a migration bundle                                                                        | MIT · .NET Foundation               | Applied automatically by the DB migrator before rollout. Schema changes use expand-and-contract.                                                                                                                             |
| Seed data            | The DB seeder, with named data sets (such as `demo`) defined in C#                                                       | MIT · .NET Foundation               | Seeds are built with the domain types, so they obey the domain's invariants, and a model change that breaks a seed fails the build. Idempotent: each seeded record has a stable key and is upserted. Production never seeds. |
| Identity             | ASP.NET Core Identity and OpenIddict                                                                                     | MIT; Apache-2.0 · single maintainer | Identity covers TOTP, recovery codes, passkeys, and external logins. Magic links are built on Identity's token providers. OpenIddict issues OIDC tokens to the BFFs, and later to third-party apps.                          |
| Social login         | `Microsoft.AspNetCore.Authentication.Google`                                                                             | MIT · .NET Foundation               | Other providers plug in the same way. An account is linked only after the existing user confirms by email (plus MFA, if enrolled).                                                                                           |
| BFF                  | ASP.NET Core cookie and OpenID Connect handlers, YARP, antiforgery                                                       | MIT · .NET Foundation               | Tokens stay on the server; the browser holds only an HttpOnly cookie. Duende BFF is commercial.                                                                                                                              |
| Authorization        | ASP.NET Core authorization policies behind one policy check                                                              | MIT · .NET Foundation               | Role comparisons are pure functions. **OpenFGA** (Apache-2.0, CNCF) joins behind the same check when sharing arrives.                                                                                                        |
| Feature flags        | OpenFeature SDKs (.NET and React), using a PostgreSQL-backed provider in this repository                                 | Apache-2.0 · CNCF                   | Supports global and per-user flags, overrides from environment variables, and staff toggles with audit. Can swap to flagd or Unleash by changing the provider.                                                               |
| Events and audit     | Outbox table written in the same transaction as the change; immutable audit table                                        | —                                   | Grants deny `UPDATE` and `DELETE` on the audit table. Revisit **Wolverine** (MIT) if delivery needs grow.                                                                                                                    |
| Background work      | Hosted services in the worker, with PostgreSQL queues (`FOR UPDATE SKIP LOCKED`)                                         | MIT · .NET Foundation               | No extra infrastructure. **Quartz.NET** (Apache-2.0) if scheduling grows.                                                                                                                                                    |
| Caching              | `HybridCache`, in memory                                                                                                 | MIT · .NET Foundation               | Add **Valkey** (BSD-3-Clause, Linux Foundation) as a second-level cache only when needed. Redis has changed its license twice.                                                                                               |
| Rate limiting        | Built-in rate limiter, partitioned by user and by IP; AWS WAF rate-based rule for per-IP limits on unauthenticated paths | MIT; proprietary                    | The in-process limiter applies per instance, so limits are approximate at MVP scale. Back it with Valkey when limits must be exact.                                                                                          |
| Data protection keys | Persisted to PostgreSQL (`PersistKeysToDbContext`)                                                                       | MIT · .NET Foundation               | Required so that cookies work across instances.                                                                                                                                                                              |
| Email                | MailKit over SMTP: Amazon SES in deployed environments, Mailpit locally                                                  | MIT · single maintainer             | Templates are Razor components rendered with `HtmlRenderer`. Marketing mail uses a separate SES configuration set and sender subdomain, with one-click unsubscribe (RFC 8058).                                               |
| Server-side text     | `IStringLocalizer` and `.resx` files, managed in Weblate                                                                 | MIT · .NET Foundation               | Covers email copy.                                                                                                                                                                                                           |
| Disposable email     | `disposable-email-domains` list                                                                                          | CC0 · community                     | Refreshed by Renovate. Blocking is configurable.                                                                                                                                                                             |
| Clock                | `TimeProvider`                                                                                                           | MIT · .NET Foundation               | Injected, never read directly.                                                                                                                                                                                               |
| Logging              | `Microsoft.Extensions.Logging`, using the `[LoggerMessage]` source generator                                             | MIT · .NET Foundation               | Each message gets a stable `EventId`. Exported through OpenTelemetry. No Serilog.                                                                                                                                            |

### Content and localization

The vision's three homes for content, each with its own tool:

| Home                          | Choice                                        | License · governance                  | Notes                                                                                                                                                                                                                |
| ----------------------------- | --------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Marketing pages, help center  | Astro and Starlight, with Pagefind for search | MIT · Cloudflare (since January 2026) | Static output with no JavaScript by default. Built-in i18n and RTL support, plus accessible defaults. React islands can reuse `ui` components.                                                                       |
| Editor for repository content | Sveltia CMS                                   | MIT · single maintainer               | A git-based editor for content editors, with strong multilingual support. Its configuration is Decap-compatible, so Decap CMS is the exit path.                                                                      |
| UI text                       | Weblate, self-hosted                          | GPL-3.0 · Weblate s.r.o.              | Libre, established since 2012. Supports review before publishing, placeholder checks for ICU, and history with rollback. The BFFs serve approved overrides at runtime, falling back to the bundled English defaults. |
| Announcements and banners     | The staff console                             | —                                     | Stored in this repository's own data.                                                                                                                                                                                |

### Testing

| Level                           | Choice                                                                                                                         | License · governance                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| .NET unit and component tests   | xUnit (`xunit.v3`) on Microsoft.Testing.Platform, with built-in `Assert`; NSubstitute for mocks                                | Apache-2.0 · .NET Foundation; BSD-3-Clause      |
| .NET tests with real PostgreSQL | `WebApplicationFactory` and Testcontainers                                                                                     | MIT · .NET Foundation; MIT · Docker Inc.        |
| Cross-host tests                | `Aspire.Hosting.Testing`                                                                                                       | MIT · Microsoft                                 |
| .NET coverage                   | coverlet                                                                                                                       | MIT · .NET Foundation                           |
| JS unit and component tests     | Vitest, with browser mode for components (Playwright provider) and `vitest-browser-react` for rendering and role-based queries | MIT · VoidZero                                  |
| Component catalog               | Storybook, with `addon-vitest` (stories run as tests) and `addon-a11y`                                                         | MIT · Chromatic                                 |
| End-to-end tests                | Playwright and `@axe-core/playwright`                                                                                          | Apache-2.0 · Microsoft; MPL-2.0 · Deque         |
| Visual regression               | Vitest browser-mode screenshots                                                                                                | MIT. Not Chromatic, which is a commercial SaaS. |

axe-core accessibility checks run at three levels: in stories, in component tests, and in end-to-end tests.

Astro pages and components are tested in Vitest by rendering them to HTML with Astro's container API, and querying the result with jsdom. The container API is still marked experimental, so an Astro upgrade may change it; only tests depend on it.

A deployable's image is tested by running it with the Podman CLI, from Vitest, and checking what it serves over HTTP, such as its security headers.

### Static analysis and formatting

| Scope      | Choice                                                                                                                                                                                                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript | Already configured: strict `tsc`, typescript-eslint `strictTypeChecked`, and Prettier. Add `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`, and `@tanstack/eslint-plugin-query`.                                                                               |
| C#         | `Nullable` enabled, `AnalysisLevel` set to `latest-recommended`, and `EnforceCodeStyleInBuild`. Warnings become errors in CI. **CSharpier** (MIT, single maintainer) formats on commit; it's fast enough for a hook, unlike `dotnet format`, which is the exit path. |
| Astro      | `astro check` typechecks `.astro` files. Prettier formats them through `prettier-plugin-astro`, pinned exactly like Prettier, since it decides formatting too.                                                                                                       |
| OpenTofu   | `tofu fmt`, `tofu validate`, and TFLint (MPL-2.0).                                                                                                                                                                                                                   |
| Hooks      | husky and lint-staged (already configured). Formatters only; slower checks run in CI.                                                                                                                                                                                |

### Containers and local environment

| Concern              | Choice                                                                                                      | Notes                                                                                                                                                                                                                                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| .NET images          | .NET SDK container publishing (`dotnet publish -t:PublishContainer`) on the chiseled `aspnet` runtime image | No daemon and no Dockerfile. Chiseled images are minimal and run as non-root. The BFF images include their SPA's build output.                                                                                                                                                                                                                                  |
| Public website image | A `Containerfile` built on `nginx-unprivileged`                                                             | Builds with any OCI builder (Buildah, BuildKit). Copies in the site that Nx has already built, rather than building it in the image. nginx's mainline line, on Alpine, with Alpine's packages upgraded at build time, so a published fix doesn't wait for nginx to republish its image. nginx sets the security headers, including the Content Security Policy. |
| Local runtime        | Any OCI runtime that Aspire and Testcontainers support. **Podman** (Apache-2.0) is recommended.             | Docker Engine also works. Docker Desktop requires a paid subscription for larger organizations.                                                                                                                                                                                                                                                                 |
| Local orchestration  | Aspire AppHost (MIT, Microsoft), run by `npm start` through Nx                                              | Starts PostgreSQL, Mailpit, every host, and the Vite and Astro dev servers, then migrates and seeds the database. The Aspire dashboard shows logs, traces, and metrics locally. Used for development only. Aspire starts the hosts rather than `nx run-many`, because it also runs their containers and wires their connection strings and service discovery.   |

### Infrastructure and delivery

| Concern                | Choice                                                                                      | Notes                                                                                                                                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Infrastructure as code | OpenTofu (MPL-2.0, Linux Foundation)                                                        | S3 state backend with native locking, plus OpenTofu's client-side state encryption.                                                                                                                                                                                                 |
| Hosting                | AWS: ECS on Fargate, ECR, ALB, RDS for PostgreSQL, Secrets Manager, SES, ACM, Route 53, WAF | The accepted compromise. The exit path is portable: OCI images, PostgreSQL's wire protocol, OTLP, SMTP, and OIDC.                                                                                                                                                                   |
| Environments           | One AWS account per environment, each with its own OpenTofu state and base domain           | For now, only `dev` exists. Keeping each environment self-contained lets a later one, such as production, live in its own account without restructuring the others.                                                                                                                 |
| DNS                    | Route 53, with one hosted zone for each environment's base domain                           | When the parent domain is hosted elsewhere (such as Cloudflare), it delegates the base domain to Route 53 with NS records: a one-time manual step. ACM certificates are validated through DNS in the same zone.                                                                     |
| Images                 | ECR with immutable tags set to the full commit SHA                                          | Promotion between environments reuses images and never rebuilds them.                                                                                                                                                                                                               |
| Deployment             | AWS CLI (Apache-2.0)                                                                        | Steps: register the task definition, run the DB migrator task, update the service, and wait until it's stable. Each step is idempotent.                                                                                                                                             |
| Secrets                | Secrets Manager, injected as environment variables by ECS                                   | Locally, .NET user secrets or a git-ignored `.env` file. Options are validated at startup (`ValidateOnStart`).                                                                                                                                                                      |
| CI                     | GitHub Actions                                                                              | A proprietary service, accepted. Workflows only call `nx` targets, so they port to Forgejo Actions or Woodpecker. Actions are pinned by commit SHA (after the March 2026 Trivy action compromise, tags can't be trusted). AWS access uses OIDC federation, with no long-lived keys. |
| Dependency updates     | Renovate (AGPL-3.0, Mend)                                                                   | One tool covers npm, NuGet, images, OpenTofu providers, and actions.                                                                                                                                                                                                                |
| Vulnerability scanning | OSV-Scanner (Apache-2.0, Google, using OpenSSF data)                                        | Scans lockfiles and images. Runs from its upstream image, pinned by digest, with Podman, so it runs the same way locally and in CI.                                                                                                                                                 |
| Secret scanning        | gitleaks (MIT) in CI, plus GitHub push protection                                           | Scans every commit, not only the working tree. Runs from its upstream image, pinned by digest, with Podman.                                                                                                                                                                         |

### Observability and analytics

| Concern           | Choice                                                                               | Notes                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Instrumentation   | OpenTelemetry (CNCF), configured in `service-defaults`                               | Logs, traces, and metrics over OTLP. Business events become metrics through the outbox.                        |
| Collection        | OpenTelemetry Collector (contrib build) as an ECS sidecar                            | Swapping the backend changes only the collector's configuration.                                               |
| Backend           | Grafana stack, self-hosted: Loki, Tempo, Mimir, and Grafana (AGPL-3.0, Grafana Labs) | Monolithic mode for each component at MVP scale. Neutrally governed alternative: Jaeger and Prometheus (CNCF). |
| Health            | ASP.NET Core health checks (`/health`, `/alive`)                                     |                                                                                                                |
| Product analytics | PostHog (MIT core, open-core), behind an `IProductAnalytics` port                    | Loaded only after consent. Identifies users by ID only, with no personal data.                                 |
| Error tracking    | Deferred (not in the MVP)                                                            | Candidates: GlitchTip (MIT), Grafana Faro. Not Sentry, whose FSL license isn't OSI-approved.                   |

## Conventions at one-way doors

| Door                | Decision                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Names               | The product is the **B2C Starter Repository**, or the **Starter Repository** where B2C is evident. Identifiers drop "B2C": `StarterRepository` as the .NET root namespace (such as `StarterRepository.Api`), and `starter-repository` as the prefix for images and cloud resources. Nx projects are named for their deployable or library alone (such as `api` and `web-client`).           |
| Hostnames           | Each environment has one base domain, set by an OpenTofu variable. The public website is served at the apex. Other hosts are subdomains: `app.` (web client), `auth.` (identity), `api.` (API), `staff.` (staff console), and each self-hosted service by name (such as `grafana.`). One ALB routes by host. Hosts end up in OIDC redirect URIs, cookies, and the published API's base URL. |
| Identifier formats  | UUIDv7, stored as `uuid` and generated by `Guid.CreateVersion7()` or PostgreSQL's `uuidv7()`. Exposed in the API in canonical string form. UUIDv7 reveals creation time, which is accepted.                                                                                                                                                                                                 |
| Time                | `timestamptz`, always UTC; RFC 3339 in the API. Time zones affect display only.                                                                                                                                                                                                                                                                                                             |
| Text                | UTF-8, normalized to NFC at the boundary. Case-insensitive columns (such as tags) use an ICU nondeterministic collation.                                                                                                                                                                                                                                                                    |
| Decimals            | PostgreSQL `numeric` and .NET `decimal`. Serialized in JSON as strings so they survive JavaScript losslessly.                                                                                                                                                                                                                                                                               |
| Errors              | RFC 9457 problem details, with a stable `code` and a `traceId`.                                                                                                                                                                                                                                                                                                                             |
| Concurrency         | An integer `version` column, exposed as an `ETag`. Requests send `If-Match`; a stale version gets `412`.                                                                                                                                                                                                                                                                                    |
| Paging              | Opaque keyset cursors, encoded in base64url.                                                                                                                                                                                                                                                                                                                                                |
| Tenancy             | `team_id` on every record. EF Core named query filters enforce isolation, with PostgreSQL row-level security as defense in depth (`SET LOCAL` per transaction).                                                                                                                                                                                                                             |
| API keys            | An opaque, high-entropy secret with a recognizable prefix (configurable per product). Only a SHA-256 hash is stored.                                                                                                                                                                                                                                                                        |
| Localized text keys | ICU MessageFormat messages with stable, dotted keys, such as `businessItems.list.empty`.                                                                                                                                                                                                                                                                                                    |

## Avoided tools

| Tool                              | Reason                                                                     | Instead                                                        |
| --------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Umbraco                           | See [Changes to the initial wish list](#changes-to-the-initial-wish-list)  | Astro, Sveltia CMS, Weblate                                    |
| Moq                               | SponsorLink incident (2023)                                                | NSubstitute                                                    |
| FluentAssertions                  | Commercial license since version 8 (2025)                                  | xUnit `Assert`                                                 |
| MediatR, AutoMapper               | Commercial license since MediatR 13 and AutoMapper 15 (2025)               | Plain handlers, explicit mapping                               |
| MassTransit                       | Commercial license since version 9                                         | Outbox and worker; Wolverine                                   |
| Duende IdentityServer, Duende BFF | Commercial license                                                         | OpenIddict, YARP                                               |
| Swashbuckle                       | Removed from the ASP.NET Core templates                                    | `Microsoft.AspNetCore.OpenApi`                                 |
| StyleCop.Analyzers                | No stable release since 2019, and its layout rules conflict with CSharpier | Built-in .NET analyzers and `.editorconfig` code-style rules   |
| Serilog                           | Adds little once the OpenTelemetry Collector routes logs                   | `Microsoft.Extensions.Logging` with the OpenTelemetry exporter |
| `@axa-fr/react-oidc`              | Keeps tokens in the browser, which the BFF requirement rules out           | The BFFs' server-side OIDC handlers                            |
| Terraform                         | BSL license                                                                | OpenTofu                                                       |
| Redis                             | License changed twice (2024, 2025)                                         | Valkey                                                         |
| Sentry (self-hosted)              | FSL license isn't OSI-approved                                             | GlitchTip                                                      |
| Docker Desktop                    | Paid subscription for larger organizations                                 | Podman, Docker Engine                                          |
| Nx Cloud, Chromatic               | Commercial SaaS                                                            | Local Nx cache; Vitest screenshots                             |

## Accepted risks

Single-vendor projects, single-maintainer projects, and proprietary services, each with an exit path.

| Tool                  | Risk                                                                                                                            | Exit path                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| AWS                   | Proprietary hosting                                                                                                             | Portable protocols and OCI images; OpenTofu modules per service |
| GitHub Actions        | Proprietary CI                                                                                                                  | Workflows only call `nx` targets                                |
| Nx                    | Single vendor. Briefly paywalled self-hosted caching (since reversed). Malicious versions were published to npm in August 2025. | Targets wrap plain `npm` and `dotnet` commands                  |
| Tailwind CSS          | Single vendor, with reported engineering layoffs in 2026                                                                        | Tokens are CSS custom properties; fall back to plain CSS        |
| Astro and Starlight   | Owned by Cloudflare since January 2026 (still MIT-licensed)                                                                     | Content is Markdown and MDX                                     |
| React Aria, React     | Single vendors (Adobe, Meta), both with long track records                                                                      | Base UI (shadcn's default base)                                 |
| OpenIddict            | Single primary maintainer                                                                                                       | Keycloak (CNCF). The BFFs and API speak only standard OIDC.     |
| Scalar                | Young company                                                                                                                   | Swagger UI or Redoc, using the same OpenAPI document            |
| Grafana stack         | Single vendor; relicensed to AGPL in 2021                                                                                       | OTLP into any backend, such as Jaeger and Prometheus            |
| PostHog               | Open-core                                                                                                                       | Behind the `IProductAnalytics` port                             |
| Testcontainers        | Owned by Docker Inc.                                                                                                            | A PostgreSQL service container in CI                            |
| Sveltia CMS           | Single maintainer                                                                                                               | Decap CMS (compatible configuration)                            |
| CSharpier             | Single maintainer                                                                                                               | `dotnet format`                                                 |
| vanilla-cookieconsent | Single maintainer                                                                                                               | Klaro                                                           |
| FormatJS              | Small maintainer team                                                                                                           | ICU messages work with i18next-icu or Lingui                    |
| Zod                   | Single maintainer                                                                                                               | Valibot, through Standard Schema                                |
| ALTCHA                | Small vendor                                                                                                                    | Turnstile or hCaptcha, behind `IBotChallenge`                   |
| MailKit, Mailpit      | Single maintainers. Mailpit runs in development only.                                                                           | Any SMTP client; any SMTP sink                                  |
