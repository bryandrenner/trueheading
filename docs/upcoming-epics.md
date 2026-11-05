# Upcoming epics

A roadmap-like sequence of the epics that build B2C Starter's MVP, drawn from the [product vision](product/product-vision.md) and the [technical spec](engineering/technical-spec.md). The immediate epic is planned in detail. Later epics are only sketched: they're expected to change as earlier epics teach us things, and their order is loose.

- [How to read this document](#how-to-read-this-document)
- [The sequence](#the-sequence)
- [Walking skeleton (immediate)](#walking-skeleton-immediate)
  - [Goal](#goal)
  - [Outcomes](#outcomes)
  - [Scope](#scope)
  - [Out of scope](#out-of-scope)
  - [Suggested changesets](#suggested-changesets)
  - [Done when](#done-when)
  - [Open questions](#open-questions)
- [Later epics](#later-epics)
  - [Sign-up, sign-in, and tenancy](#sign-up-sign-in-and-tenancy)
  - [The BusinessItem exemplar](#the-businessitem-exemplar)
  - [Account security](#account-security)
  - [Events, audit, and background work](#events-audit-and-background-work)
  - [Staff console](#staff-console)
  - [Feature flags, entitlements, and the billing seam](#feature-flags-entitlements-and-the-billing-seam)
  - [Notifications](#notifications)
  - [Personal API keys](#personal-api-keys)
  - [Data export and account deletion](#data-export-and-account-deletion)
  - [Public website and help center](#public-website-and-help-center)
  - [Localization](#localization)
  - [Consent and product analytics](#consent-and-product-analytics)
  - [Launch readiness](#launch-readiness)
- [After the MVP](#after-the-mvp)

## How to read this document

- The vision's tags decide what's in the MVP. Each epic delivers the `[mvp]`, `[mvp-non-deferrable]`, `[mvp-seam]`, and `[mvp-restraint]` items in its area. Untagged items wait until [after the MVP](#after-the-mvp).
- Each epic lands as a series of small, working, end-to-end slices (see [Lean](engineering/engineering-principles.md#lean)). `main` stays deployable throughout, and unfinished user-facing work stays behind a feature flag. Until the [feature flag epic](#feature-flags-entitlements-and-the-billing-seam) lands, flags are environment variables.
- Every epic keeps two promises from the walking skeleton on:
  - `just run` runs everything. A new host is registered in the Aspire AppHost in the same changeset that adds it.
  - Once seeding exists, a new entity gets demo data in the same changeset that adds it.
- Only the immediate epic is planned in detail. When an epic is nearly done, plan the next one in detail here, and trim the finished one down to a short summary.
- The sequence follows three rules:
  - **Data-shaped one-way doors first.** Anything that must be written correctly from the first row, such as `team_id` or signup attestations, lands before data accumulates. See [One-Way Doors](engineering/engineering-principles.md#one-way-doors).
  - **Outside-in.** Each epic is driven by an outcome a user, staff member, or contributor can see, and builds only the backend that outcome needs.
  - **Dependencies, then value.** An epic that others depend on comes first. Otherwise, order by value.

## The sequence

1. [Walking skeleton](#walking-skeleton-immediate) — immediate
2. [Sign-up, sign-in, and tenancy](#sign-up-sign-in-and-tenancy)
3. [The BusinessItem exemplar](#the-businessitem-exemplar)
4. [Account security](#account-security)
5. [Events, audit, and background work](#events-audit-and-background-work)
6. [Staff console](#staff-console)
7. [Feature flags, entitlements, and the billing seam](#feature-flags-entitlements-and-the-billing-seam)
8. [Notifications](#notifications)
9. [Personal API keys](#personal-api-keys)
10. [Data export and account deletion](#data-export-and-account-deletion)
11. [Public website and help center](#public-website-and-help-center)
12. [Localization](#localization)
13. [Consent and product analytics](#consent-and-product-analytics)
14. [Launch readiness](#launch-readiness)

The first three are firm. From the fourth on, the order is a suggestion, limited only by the dependencies noted under each epic.

## Walking skeleton (immediate)

### Goal

A thin slice through every layer of the stack, built and deployed by CI on every merge to `main`, observable once deployed, and live at `b2cstarter.drenner.tech` as early in the epic as possible. It ships no product features. Its job is to make the first feature's pull request about the feature, not about plumbing.

Why first:

- The vision promises that "the first commit deploys" (see [Build and quality tooling](product/product-vision.md#build-and-quality-tooling)). Every later epic needs the workspace, the hosts, the test harnesses, the pipeline, and the infrastructure, and they're cheapest to set up while nothing depends on them yet.
- It tests the riskiest technical choices early, while they're still cheap to reverse. An example is the young `@nx/dotnet` plugin (see [Workspace and build](engineering/technical-spec.md#workspace-and-build)).

Why visible early: the first deployment ships the simplest deployable, a placeholder homepage for the public website. It needs no database and no .NET host, so the pipeline, DNS, and infrastructure are proven before the API and web client depend on them. The homepage belongs at the apex domain anyway (see [Hostnames](engineering/technical-spec.md#conventions-at-one-way-doors)).

### Outcomes

What each consumer can do once the epic is done.

Contributors, human or agent:

- After cloning, follow the one-time setup in [CONTRIBUTING.md](../CONTRIBUTING.md), then run `just run` to start everything locally: PostgreSQL, the API, the web client's BFF and its Vite dev server, the public website's Astro dev server, and the Aspire dashboard.
- Run the quick checks with `just verify`, and all checks with `CI=true just verify`. Both go through Nx, the same way locally and in CI.
- Debug each host and each test suite, and run a single focused test, from VS Code.
- Copy a working example of each test level when writing new tests.
- Find the product and engineering docs from an agent instruction file that points to them (see [Agent-readiness](product/product-vision.md#agent-readiness)).

Operators:

- A merge to `main` builds one image per deployable, tagged with the commit's full SHA. It runs migrations and rolls out to the `dev` environment, with no manual steps.
- Logs, traces, and metrics from the deployed hosts appear in Grafana at `grafana.b2cstarter.drenner.tech`.
- The infrastructure is defined in OpenTofu, and can be rebuilt from a documented bootstrap.

Visitors:

- `b2cstarter.drenner.tech` shows a placeholder homepage, linking to the web client.
- `app.b2cstarter.drenner.tech` shows an accessible placeholder page. The SPA fetches its content from the API through the BFF, using the generated API client.

### Scope

Workspace and build (see [Workspace and build](engineering/technical-spec.md#workspace-and-build) and [Static analysis and formatting](engineering/technical-spec.md#static-analysis-and-formatting)):

- A `.slnx` solution with Central Package Management, NuGet lock files, and `Directory.Build.props` setting compiler strictness: `Nullable`, `AnalysisLevel` set to `latest-recommended`, `EnforceCodeStyleInBuild`, and warnings as errors in CI.
- Nx with the `@nx/dotnet` plugin, over npm workspaces. `just verify` delegates to Nx targets, and `just run` runs the Aspire AppHost.
- Projects named per the [naming convention](engineering/technical-spec.md#conventions-at-one-way-doors), such as the `B2cStarter.Api` namespace.
- CSharpier added to lint-staged. The ESLint plugins for React hooks, JSX accessibility, and TanStack Query.
- VS Code launch and task configurations for each host, each test suite, and the focused test.

Hosts and libraries (see [Deployables](engineering/technical-spec.md#deployables)):

- The **public website**, as a placeholder: one Astro page with the product's name and a link to the web client, served from the unprivileged nginx image.
- `service-defaults`: OpenTelemetry, health checks (`/health` and `/alive`), HTTP resilience, problem details with a stable `code` and a `traceId`, an injected `TimeProvider`, options validated at startup, and restrictive security headers.
- The **API**: Minimal APIs with route groups and `TypedResults`. The `public` and `internal` OpenAPI documents are generated at build time and committed. One placeholder internal operation gives the web client something to call; the authenticated landing view replaces it. The health check covers the database.
- The **DB migrator**: a .NET worker that applies EF Core migrations, then exits. Its first migration adds the data protection key table (`PersistKeysToDbContext`), which every cookie-issuing host needs once it runs as more than one instance.
- The **web client**: the ASP.NET Core BFF, serving the SPA's production build and forwarding API calls with YARP, with antiforgery in place. The SPA uses React with React Compiler, Vite, TanStack Router and Query, Tailwind CSS, and FormatJS messages with English `defaultMessage`s.
- `ui`: design tokens, one shadcn/ui component on the React Aria base, and Storybook.
- `api-client`: generated from the internal OpenAPI document, so a change to the API's contract fails typechecking.

Local environment (see [Containers and local environment](engineering/technical-spec.md#containers-and-local-environment)):

- The Aspire AppHost, started by `just run`. Each changeset that adds a host registers it there.

Testing (see [Testing](engineering/technical-spec.md#testing)), with one working example at each level:

- .NET: a unit test, a component test with `WebApplicationFactory` and Testcontainers PostgreSQL, and a cross-host test with `Aspire.Hosting.Testing`. Coverage through coverlet.
- JavaScript: a Vitest unit test, a Vitest browser-mode component test, and a Storybook story run as a test with `addon-a11y`.
- End to end: a Playwright test with axe checks. It runs locally, and runs against the deployed environment as a smoke test after each rollout.

Delivery (see [Infrastructure and delivery](engineering/technical-spec.md#infrastructure-and-delivery)):

- GitHub Actions workflows that only call Nx targets, with actions pinned by commit SHA and AWS access through OIDC federation.
- On pull requests: the quick and slow checks, oasdiff against the committed `public` document, gitleaks, and OSV-Scanner.
- On `main`: build the images, push them to ECR with immutable tags, then deploy: register the task definitions, run the DB migrator, update the services, wait until they're stable, and run the smoke test.
- Renovate, with updates grouped per ecosystem.

Infrastructure (OpenTofu):

- A bootstrap for the state backend (S3 with native locking and client-side state encryption) and for the GitHub OIDC role.
- DNS: a Route 53 hosted zone for `b2cstarter.drenner.tech`, delegated from Cloudflare, where `drenner.tech` lives. After the first apply creates the zone, add its four name servers as `NS` records for `b2cstarter` in Cloudflare. It's a one-time manual step, documented in the bootstrap. ACM certificates are then validated through Route 53.
- One deployed environment, `dev`, in its own AWS account: VPC, ECS on Fargate, ECR, ALB with host-based routing, RDS for PostgreSQL, Secrets Manager, and ACM. The base domain is an OpenTofu variable, so a product org substitutes its own. Later environments get their own accounts, state, and domains (see [Environments](engineering/technical-spec.md#infrastructure-and-delivery)).
- AWS WAF with a per-IP rate-based rule. It's `[mvp-non-deferrable]` in the vision (see [Abuse protection](product/product-vision.md#abuse-protection)), and cheapest to add with the load balancer.
- The OpenTelemetry Collector as an ECS sidecar, and the self-hosted observability service: Loki, Tempo, Mimir, and Grafana, in monolithic mode (see [Observability and analytics](engineering/technical-spec.md#observability-and-analytics)). Grafana uses its built-in admin login, with the password in Secrets Manager, until the [staff console](#staff-console) epic switches it to staff sign-in.

Docs (see [Contributor docs](product/product-vision.md#contributor-docs)):

- `CONTRIBUTING.md` grows with each changeset: setup, commands, the deployables, the instances, and a codebase tour.
- An agent instruction file that points to the docs rather than duplicating them.

### Out of scope

| Left out                                                     | Arrives with                                                                                               |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| The identity host, sign-in, and authenticated routes         | [Sign-up, sign-in, and tenancy](#sign-up-sign-in-and-tenancy)                                              |
| Tenancy: `team_id`, named query filters, row-level security  | [Sign-up, sign-in, and tenancy](#sign-up-sign-in-and-tenancy), with the first tenant-owned table           |
| The DB seeder and demo data                                  | [Sign-up, sign-in, and tenancy](#sign-up-sign-in-and-tenancy). Until users exist, there's nothing to seed. |
| The worker                                                   | [Events, audit, and background work](#events-audit-and-background-work)                                    |
| The staff console                                            | [Staff console](#staff-console)                                                                            |
| The public website's content: pages, legal text, help center | [Public website and help center](#public-website-and-help-center)                                          |
| Weblate                                                      | [Localization](#localization)                                                                              |
| Cookie consent and PostHog                                   | [Consent and product analytics](#consent-and-product-analytics)                                            |
| A production environment                                     | [Launch readiness](#launch-readiness)                                                                      |
| Visual regression screenshots                                | The first real UI                                                                                          |
| Error tracking                                               | After the MVP, per the technical spec                                                                      |

### Suggested changesets

Each is atomic and verified, and leaves `main` deployable once deployment exists. `CONTRIBUTING.md` is updated in each one, rather than at the end. [Upcoming stories](upcoming-stories.md) breaks these into stories, and notes where it departs from them.

1. **Workspace and CI.** The .NET solution and its strictness settings, CSharpier, Nx targets behind `just verify` and `CI=true just verify`, and a CI workflow that runs them.
2. **Placeholder homepage and local orchestration.** The public website's placeholder page and its image, the Aspire AppHost, and `just run`.
3. **First deployment.** The infrastructure bootstrap, the Route 53 zone delegated from Cloudflare, the `dev` environment, and the deploy workflow. Ends with the placeholder homepage live at `b2cstarter.drenner.tech`.
4. **API and service defaults,** with unit, component, and cross-host tests, and the VS Code configurations.
5. **Database.** RDS, the DB migrator, and the data protection key migration, run before each rollout.
6. **Web client** at `app.b2cstarter.drenner.tech`. The BFF, the SPA, `ui` with Storybook, and `api-client`; the JavaScript test levels; and the Playwright test, locally and as the post-deploy smoke test. The homepage gains its link to the web client.
7. **Observability.** The collector sidecar and the Grafana stack, at `grafana.b2cstarter.drenner.tech`.
8. **Supply chain.** Renovate, OSV-Scanner, gitleaks, and oasdiff.
9. **Agent instruction file.**

### Done when

- A fresh clone reaches a running local system by following `CONTRIBUTING.md` and running `just run`.
- A merge to `main` reaches `dev` with no manual steps, and the smoke test passes there.
- `b2cstarter.drenner.tech` and `app.b2cstarter.drenner.tech` serve their placeholder pages over HTTPS.
- A request for the web client's placeholder page can be followed in Grafana as one trace across the BFF and the API, alongside its logs.
- All checks pass in CI, with warnings treated as errors.

### Open questions

- `[question]` **Renaming after duplicating.** How a product org replaces the names (namespaces, image prefixes, the base domain) after duplicating the repository: documented steps, or a script. Not blocking.

## Later epics

Sketches only. Each will be planned in detail when it's next.

### Sign-up, sign-in, and tenancy

A person signs up with a magic link, gets a user and a hidden personal team, and signs in to an authenticated landing view.

- The identity host, with its sign-in and registration UI, and magic links. Transactional email through MailKit: Mailpit locally, SES when deployed.
- Users, personal teams, and owner memberships. `team_id` on every record, enforced by named query filters and row-level security (see [Core entities](product/product-vision.md#core-entities)).
- The one policy check, and the team resolved per request (see [Sessions](product/product-vision.md#sessions)).
- The BFF's OIDC sign-in and HttpOnly cookie session.
- The age attestation and versioned terms acceptance, recorded at signup. Why now: they can't be backfilled for users who signed up without them.
- Bot protection and disposable-email blocking on signup and sign-in.
- The DB seeder, with a `demo` data set of users and their personal teams, run by `just run` after migrating (see [Seed data](engineering/technical-spec.md#back-end)). `just db seed` reapplies it, and `just db reset` rebuilds the local database from scratch.
  - `[question]` Whether `dev` seeds demo data too. Tenancy hides it from everyone but the demo users, so showing it to visitors would mean publishing a demo user's sign-in.

### The BusinessItem exemplar

A user manages BusinessItems in their personal team, and the codebase gains its reference implementation of a business entity (see [The BusinessItem exemplar](product/product-vision.md#the-businessitem-exemplar)).

- Create, list, update, and delete, with the vision's validation rules, including drafts and rank uniqueness.
- Soft delete and the trash view. Purging comes with the worker.
- Version-checked updates and deletes, and the web client's conflict message.
- Sorting, filtering, and cursor paging. The first operations in the `public` OpenAPI document.
- An "add a business entity" recipe in the contributor docs, including its demo data.

### Account security

The `[mvp-non-deferrable]` sign-in protections, plus social login (see [Sign-in methods](product/product-vision.md#sign-in-methods) and [User-owned identity](product/product-vision.md#user-owned-identity)).

- MFA with recovery codes, and the rule that email alone can't recover an MFA-enrolled user.
- Google social login, linked to an existing user only after confirmation by email (and MFA, if enrolled).
- Changing the verified email, and the new-device sign-in email.

Comes before the staff console, which requires MFA.

### Events, audit, and background work

The shared event stream and the worker (see [Events, audit, and notifications](product/product-vision.md#events-audit-and-notifications)).

- An outbox written in the same transaction as each change, and an immutable audit table.
- The worker: outbox dispatch, email sending, and purges after retention periods, starting with the BusinessItem trash.
- Business events exported as metrics.

### Staff console

Customer ops can find a user and hold, ban, or restore them (see [Staff console](product/product-vision.md#staff-console) and [Staff identity](product/product-vision.md#staff-identity)).

- The staff team and staff users. The first staff admin is created from the command line.
- The staff console host, behind one access check: staff-team membership and an MFA session.
- User lookup, and hold, ban, and restore, including the message a held or banned user sees on sign-in.
- An audit entry for every staff action.
- Grafana switches from its admin login to staff sign-in over OIDC.

Depends on account security and on events and audit.

### Feature flags, entitlements, and the billing seam

Staff can turn a feature on for one user, and feature checks read entitlements rather than plans (see [Feature flags and entitlements](product/product-vision.md#feature-flags-and-entitlements) and [Billing and plans](product/product-vision.md#billing-and-plans)).

- OpenFeature with the PostgreSQL-backed provider: global and per-user flags, environment variable overrides, and one evaluation point for later experiments.
- Per-user flag toggles in the staff console, audited.
- Plans that define entitlements, and a provider-neutral subscription state per team. No payment provider.

Depends on the staff console.

### Notifications

Users get in-product notifications and control which ones they receive (see [Notifications](product/product-vision.md#notifications)).

- In-product notifications in the web client, and per-category preferences for email and in-product notifications.
- Marketing email as a separate stream, with one-click unsubscribe.
- Notification channels behind an interface.

### Personal API keys

A user automates their own data with a personal key (see [API keys](product/product-vision.md#api-keys) and [Rate limiting](product/product-vision.md#rate-limiting)).

- Create, view, and revoke keys in account settings, with the vision's `[mvp-non-deferrable]` key rules.
- Read-only and full levels as resource-shaped scopes, capped by the member's role on every request.
- Per-user rate limits for sessions and keys alike.
- The API's own host, `api.`, for callers using keys.

### Data export and account deletion

Self-serve privacy (see [Data rights and privacy](product/product-vision.md#data-rights-and-privacy) and [User lifecycle and deletion](product/product-vision.md#user-lifecycle-and-deletion)).

- Export of the user and their personal team.
- Account deletion with a grace period, cancelled by signing in, then purged by the worker.
- Configurable grace and retention periods.
- Settles the open question of how a ban survives deletion.

Depends on the worker.

### Public website and help center

The skeleton's placeholder homepage grows into the product's unauthenticated face (see [Public website](product/product-vision.md#public-website)).

- Homepage, about, and contact pages, and the terms and privacy policy.
- A help center skeleton, with search, editable through Sveltia CMS.
- The API reference, with a try-it console, marked unstable.

### Localization

Content editors change UI text without code, and users set their language and time zone (see [Content and localization](product/product-vision.md#content-and-localization) and [CMS](product/product-vision.md#cms)).

- Language and time zone preferences, falling back to the browser.
- Self-hosted Weblate, with approved overrides served at runtime and bundled English as the fallback.
- Server-side text and email copy, with English only.

### Consent and product analytics

Behavioral product analytics, only with consent (see [Business analytics](product/product-vision.md#business-analytics)).

- Cookie consent on the public website and the web client, changeable later in account settings.
- PostHog, loaded only after consent and identifying users by ID only.

### Launch readiness

The MVP is safe to put real customers on.

- A production environment, in its own AWS account and on its own domain, promoted to by reusing the images already built for `main`. That needs the images reachable across accounts, such as through cross-account ECR access.
- Backups, and a restore that has actually been tested.
- An accessibility audit of every GUI (see [Accessibility](product/product-vision.md#accessibility)).
- A review of security headers, WAF rules, and secrets.

## After the MVP

Not planned here. The vision describes each; pick them up as the product needs them. Examples:

- Shared teams and invitations
- Passkeys and passwords
- Billing's machinery, once a payment provider is chosen
- The security activity view
- The support queue, announcement banners, and staff-assisted recovery
- Error tracking
- A progressive web app
- Third-party apps
- Business event notifications and metric exposures
- BusinessItem tags and archive
