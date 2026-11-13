# Upcoming epics

A roadmap-like sequence of the epics that build B2C Starter's MVP, drawn from the [product vision](product/product-vision.md) and the [technical spec](engineering/technical-spec.md). The immediate epics are planned in detail. Later epics are only sketched: they're expected to change as earlier epics teach us things, and their order is loose.

- [How to read this document](#how-to-read-this-document)
- [The sequence](#the-sequence)
- [Walking skeleton](#walking-skeleton)
  - [Goal](#goal)
  - [Outcomes](#outcomes)
  - [Scope](#scope)
  - [Out of scope](#out-of-scope)
  - [Suggested changesets](#suggested-changesets)
  - [Done when](#done-when)
- [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local)
  - [Goal](#goal-1)
  - [Outcomes](#outcomes-1)
  - [Decisions](#decisions)
  - [Out of scope](#out-of-scope-1)
  - [Done when](#done-when-1)
- [The BusinessItem exemplar (local)](#the-businessitem-exemplar-local)
  - [Goal](#goal-2)
  - [Outcomes](#outcomes-2)
  - [Decisions](#decisions-1)
  - [Out of scope](#out-of-scope-2)
  - [Done when](#done-when-2)
- [Later epics](#later-epics)
  - [Sign-up and BusinessItems (live)](#sign-up-and-businessitems-live)
  - [Walking skeleton fast-follow](#walking-skeleton-fast-follow)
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
  - `just start` runs everything. A new host is registered in the Aspire AppHost in the same changeset that adds it.
  - Once seeding exists, a new entity gets demo data in the same changeset that adds it.
- Only the immediate epics are planned in detail. When they're nearly done, plan the next one in detail here, and trim each finished one down to a short summary.
- The sequence follows four rules:
  - **Data-shaped one-way doors first.** Anything that must be written correctly from the first row, such as `team_id` or signup attestations, lands before data accumulates. See [One-Way Doors](engineering/engineering-principles.md#one-way-doors).
  - **Outside-in.** Each epic is driven by an outcome a user, staff member, or contributor can see, and builds only the backend that outcome needs.
  - **Dependencies, then value.** An epic that others depend on comes first. Otherwise, order by value.
  - **Local, then live.** The product's core is built and tried under `just start` before it's deployed, so that its design settles before it carries the cost of new hosts, email delivery, and their secrets. Its live epic then takes it to `dev` all at once.

## The sequence

1. [Walking skeleton](#walking-skeleton) — immediate
2. [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local) — immediate
3. [The BusinessItem exemplar (local)](#the-businessitem-exemplar-local) — immediate
4. [Sign-up and BusinessItems (live)](#sign-up-and-businessitems-live)
5. [Walking skeleton fast-follow](#walking-skeleton-fast-follow)
6. [Account security](#account-security)
7. [Events, audit, and background work](#events-audit-and-background-work)
8. [Staff console](#staff-console)
9. [Feature flags, entitlements, and the billing seam](#feature-flags-entitlements-and-the-billing-seam)
10. [Notifications](#notifications)
11. [Personal API keys](#personal-api-keys)
12. [Data export and account deletion](#data-export-and-account-deletion)
13. [Public website and help center](#public-website-and-help-center)
14. [Localization](#localization)
15. [Consent and product analytics](#consent-and-product-analytics)
16. [Launch readiness](#launch-readiness)

The first five are firm. From the sixth on, the order is a suggestion, limited only by the dependencies noted under each epic.

## Walking skeleton

### Goal

A thin slice through every layer of the stack, running locally under `just start`, with the homepage, the API, and its migrations built and deployed by CI on every merge to `main`, and the homepage live at `b2cstarter.drenner.tech`. It ships no product features. Its job is to make the first feature's pull request about the feature, not about plumbing.

Why first:

- The vision promises that "the first commit deploys" (see [Build and quality tooling](product/product-vision.md#build-and-quality-tooling)). Every later epic needs the workspace, the hosts, the test harnesses, the pipeline, and the infrastructure, and they're cheapest to set up while nothing depends on them yet.
- It tests the riskiest technical choices early, while they're still cheap to reverse. An example is the young `@nx/dotnet` plugin (see [Workspace and build](engineering/technical-spec.md#workspace-and-build)).

Why visible early: the first deployment ships the simplest deployable, a placeholder homepage for the public website. It needs no database and no .NET host, so the pipeline, DNS, and infrastructure are proven before the API and web client depend on them. The homepage belongs at the apex domain anyway (see [Hostnames](engineering/technical-spec.md#conventions-at-one-way-doors)).

Why it stops short of publishing the web client: sign-up is the product's first real feature, and its epics need the web client running locally, not deployed. Publishing the web client moves to [sign-up and BusinessItems (live)](#sign-up-and-businessitems-live), and observability and the rest of the supply chain to the [fast-follow](#walking-skeleton-fast-follow), so that sign-up starts sooner.

### Outcomes

What each consumer can do once the epic is done.

Contributors, human or agent:

- After cloning, follow the one-time setup in [CONTRIBUTING.md](../CONTRIBUTING.md), then run `just start` to start everything locally: PostgreSQL, the DB migrator, the API, the web client's BFF and its Vite dev server, the public website's Astro dev server, and the Aspire dashboard.
- Open the web client's placeholder page, which the SPA fills with content from the API, through the BFF, using the generated API client.
- Run the quick checks with `just verify`, and all checks with `CI=true just verify`. Both go through Nx, the same way locally and in CI.
- Debug each host and each test suite, and run a single focused test, from VS Code.
- Copy a working example of each test level when writing new tests, other than end to end, which arrives with sign-in.
- Find the product and engineering docs from an agent instruction file that points to them (see [Agent-readiness](product/product-vision.md#agent-readiness)).

Operators:

- A merge to `main` builds one image per deployed deployable, tagged with the commit's full SHA. It runs migrations, and rolls out the homepage and the API to the `dev` environment, with no manual steps.
- The infrastructure is defined in OpenTofu, and can be rebuilt from a documented bootstrap.

Visitors:

- `b2cstarter.drenner.tech` shows a placeholder homepage.

### Scope

Workspace and build (see [Workspace and build](engineering/technical-spec.md#workspace-and-build) and [Static analysis and formatting](engineering/technical-spec.md#static-analysis-and-formatting)):

- A `.slnx` solution with Central Package Management, NuGet lock files, and `Directory.Build.props` setting compiler strictness: `Nullable`, `AnalysisLevel` set to `latest-recommended`, `EnforceCodeStyleInBuild`, and warnings as errors in CI.
- Nx with the `@nx/dotnet` plugin, over npm workspaces. `just verify` delegates to Nx targets, and `just start` runs the Aspire AppHost.
- Projects named per the [naming convention](engineering/technical-spec.md#conventions-at-one-way-doors), such as the `B2cStarter.Api` namespace.
- CSharpier added to lint-staged. The ESLint plugins for React hooks, JSX accessibility, and TanStack Query.
- VS Code launch and task configurations for each host, each test suite, and the focused test.

Hosts and libraries (see [Deployables](engineering/technical-spec.md#deployables)):

- The **public website**, as a placeholder: one Astro page with the product's name, served from the unprivileged nginx image.
- `service-defaults`: OpenTelemetry, health checks (`/health` and `/alive`), HTTP resilience, problem details with a stable `code` and a `traceId`, an injected `TimeProvider`, options validated at startup, and restrictive security headers.
- The **API**: Minimal APIs with route groups and `TypedResults`. The `public` and `internal` OpenAPI documents are generated at build time and committed. One placeholder internal operation gives the web client something to call; the authenticated landing view replaces it. The health check covers the database.
- The **DB migrator**: a .NET worker that applies EF Core migrations, then exits. Its first migration adds the data protection key table (`PersistKeysToDbContext`), which every cookie-issuing host needs once it runs as more than one instance.
- The **web client**, locally: the ASP.NET Core BFF, serving the SPA's production build and forwarding API calls with YARP, with antiforgery in place. The SPA uses React with React Compiler, Vite, TanStack Router and Query, Tailwind CSS, and FormatJS messages with English `defaultMessage`s.
- `ui`: design tokens, one shadcn/ui component on the React Aria base, and Storybook.
- `api-client`: generated from the internal OpenAPI document, so a change to the API's contract fails typechecking.

Local environment (see [Containers and local environment](engineering/technical-spec.md#containers-and-local-environment)):

- The Aspire AppHost, started by `just start`. Each changeset that adds a host registers it there.

Testing (see [Testing](engineering/technical-spec.md#testing)), with one working example at each level:

- .NET: a unit test, a component test with `WebApplicationFactory` and Testcontainers PostgreSQL, and a cross-host test with `Aspire.Hosting.Testing`. Coverage through coverlet.
- JavaScript: a Vitest unit test, a Vitest browser-mode component test, and a Storybook story run as a test with `addon-a11y`.

Delivery (see [Infrastructure and delivery](engineering/technical-spec.md#infrastructure-and-delivery)):

- GitHub Actions workflows that only call Nx targets, with actions pinned by commit SHA and AWS access through OIDC federation.
- On pull requests: the quick and slow checks, gitleaks, and OSV-Scanner.
- On `main`: build the images, push them to ECR with immutable tags, then deploy: register the task definitions, run the DB migrator, update the services, wait until they're stable, and request the homepage as a smoke test.

Infrastructure (OpenTofu):

- A bootstrap for the state backend (S3 with native locking and client-side state encryption) and for the GitHub OIDC role.
- DNS: a Route 53 hosted zone for `b2cstarter.drenner.tech`, delegated from Cloudflare, where `drenner.tech` lives. After the first apply creates the zone, add its four name servers as `NS` records for `b2cstarter` in Cloudflare. It's a one-time manual step, documented in the bootstrap. ACM certificates are then validated through Route 53.
- One deployed environment, `dev`, in its own AWS account: VPC, ECS on Fargate, ECR, ALB with host-based routing, RDS for PostgreSQL, Secrets Manager, and ACM. The base domain is an OpenTofu variable, so a product org substitutes its own. Later environments get their own accounts, state, and domains (see [Environments](engineering/technical-spec.md#infrastructure-and-delivery)).
- AWS WAF with a per-IP rate-based rule. It's `[mvp-non-deferrable]` in the vision (see [Abuse protection](product/product-vision.md#abuse-protection)), and cheapest to add with the load balancer.

Docs (see [Contributor docs](product/product-vision.md#contributor-docs)):

- `CONTRIBUTING.md` grows with each changeset: setup, commands, the deployables, the instances, and a codebase tour.
- An agent instruction file that points to the docs rather than duplicating them.

### Out of scope

| Left out                                                                 | Arrives with                                                                                                             |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| The identity host, sign-in, and authenticated routes                     | [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local)                                              |
| Tenancy: `team_id`, named query filters, row-level security              | [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local), with the first tenant-owned tables          |
| The DB seeder and demo data                                              | [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local). Until users exist, there's nothing to seed. |
| End-to-end tests with Playwright                                         | [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local), as the test of the sign-in journey          |
| Publishing the web client at `app.`, and the homepage's link to it       | [Sign-up and BusinessItems (live)](#sign-up-and-businessitems-live)                                                      |
| Observability in `dev`: the collector sidecar and the Grafana stack      | [Walking skeleton fast-follow](#walking-skeleton-fast-follow)                                                            |
| Renovate, and oasdiff's check of the `public` document                   | [Walking skeleton fast-follow](#walking-skeleton-fast-follow)                                                            |
| Proving the system from a fresh clone, and rebuilding `dev` from scratch | [Walking skeleton fast-follow](#walking-skeleton-fast-follow)                                                            |
| The worker                                                               | [Events, audit, and background work](#events-audit-and-background-work)                                                  |
| The staff console                                                        | [Staff console](#staff-console)                                                                                          |
| The public website's content: pages, legal text, help center             | [Public website and help center](#public-website-and-help-center)                                                        |
| Weblate                                                                  | [Localization](#localization)                                                                                            |
| Cookie consent and PostHog                                               | [Consent and product analytics](#consent-and-product-analytics)                                                          |
| A production environment                                                 | [Launch readiness](#launch-readiness)                                                                                    |
| Visual regression screenshots                                            | The first real UI                                                                                                        |
| Error tracking                                                           | After the MVP, per the technical spec                                                                                    |

### Suggested changesets

Each is atomic and verified, and leaves `main` deployable once deployment exists. `CONTRIBUTING.md` is updated in each one, rather than at the end. [Upcoming stories](upcoming-stories.md#walking-skeleton) breaks these into stories, and notes where it departs from them.

1. **Workspace and CI.** The .NET solution and its strictness settings, CSharpier, Nx targets behind `just verify` and `CI=true just verify`, and a CI workflow that runs them.
2. **Placeholder homepage and local orchestration.** The public website's placeholder page and its image, the Aspire AppHost, and `just start`.
3. **First deployment.** The infrastructure bootstrap, the Route 53 zone delegated from Cloudflare, the `dev` environment, and the deploy workflow. Ends with the placeholder homepage live at `b2cstarter.drenner.tech`.
4. **API and service defaults,** with unit, component, and cross-host tests, and the VS Code configurations.
5. **Database.** RDS, the DB migrator, and the data protection key migration, run before each rollout.
6. **Web client, locally.** The BFF, the SPA, `ui` with Storybook, and `api-client`, and the JavaScript test levels.
7. **Agent instruction file.**

### Done when

- `just start` serves the web client's placeholder page, filled with the API's content through the BFF, and the Aspire dashboard shows the page load as one trace across the BFF and the API.
- A merge to `main` migrates `dev`'s database and rolls out the homepage and the API, with no manual steps, and the smoke test passes.
- `b2cstarter.drenner.tech` serves the placeholder homepage over HTTPS.
- All checks pass in CI, with warnings treated as errors.

## Sign-up, sign-in, and tenancy (local)

### Goal

A person signs up at the locally running web client with an emailed link or code, gets a user, a hidden personal team, and an owner membership, and lands on an authenticated landing view. Every team's data is isolated twice: by the API's queries, and by the database. All of it runs under `just start`; it goes live with [sign-up and BusinessItems (live)](#sign-up-and-businessitems-live).

Why now:

- Signup attestations, terms acceptance, and `team_id` are data-shaped one-way doors: they can't be backfilled for users and records written without them.
- Every later epic needs a signed-in user, and most need a team.

[Upcoming stories](upcoming-stories.md#sign-up-sign-in-and-tenancy-local) breaks the epic into stories.

### Outcomes

People signing up, locally, with their email delivered to Mailpit:

- Continue with their email, and get an email with a link and a 6-digit code. Either one signs them in. The response is the same whether or not the email already has an account.
- On first sign-in, give a display name, attest that they're at least the minimum age, and accept the current terms and privacy policy. Then land on the authenticated landing view, which greets them by name.
- Stay signed in until 14 days pass without using the web client, and sign out.

Contributing developers, human or agent:

- Run the identity host and Mailpit under `just start`, and sign in as a seeded demo user through Mailpit. `just db-seed` reapplies the demo data, and `just db-reset` rebuilds the local database from scratch.
- Copy a working example of an authenticated operation, a permission decided by the one policy check, and a team-owned table, with tests that prove one team can't see another's data.
- Run a Playwright test of the sign-up journey, with accessibility checks, and copy it.

Operators:

- `main` stays deployable. Each merge still migrates `dev`'s databases and rolls out the homepage and the API. The identity host's image is built, tested, and scanned in CI, but not rolled out.

### Decisions

Each story records the decisions it implements in the [technical spec](engineering/technical-spec.md) or the [vision](product/product-vision.md).

- **Identity proves the email; the product provisions the user.** The identity host owns sign-in: proving the email, bot protection, disposable-email blocking, and OIDC. On first sign-in, the web client's join step collects the display name, the age attestation, and the terms acceptance, and the API then creates the user, their personal team, and their owner membership in one transaction, keyed by the OIDC `sub`.
  - Why: the identity host stays the boundary for swapping in an external identity provider, and the same step asks again whenever the terms change.
- **Identity's data has its own database,** on the same PostgreSQL server, with its own context in `libs/identity-database`, migrated by the same DB migrator. Product users refer to identities by `sub`, with no foreign key across the two. The product database holds no credentials.
- **Identity's UI is React,** per the spec, built from `ui`, and served by the identity host as the BFF serves the web client's SPA.
- **One flow for sign-up and sign-in.** A single "Continue with email" form, which responds the same way, and in the same time, whether or not the email is known.
- **The email holds a link and a 6-digit code.** Each is single-use, expires after 15 minutes, and is superseded by a newer email. Wrong codes are limited. The link signs in the browser that opens it; the code signs in the browser where it's typed.
- **The session slides over 14 days.** The BFF holds the tokens, and the browser holds only an HttpOnly cookie (see [Sessions](product/product-vision.md#sessions)). The API validates short-lived access tokens, which the BFF refreshes.
- **Tenancy is enforced in this epic,** on teams and memberships, so that BusinessItem only applies the pattern: named query filters, plus row-level security set per transaction, against the API's own database role, `b2c_starter_api`.
- **Team-independent tables have no `team_id` column.** A test fails for any table that has neither `team_id` nor a place on an explicit team-independent allowlist. This settles the vision's [open question](product/product-vision.md#core-entities).
- **The team is implicit in API paths,** such as `/business-items`. A session acts in its selected team, which is the personal team until team switching exists. A personal API key will act in its membership's team.
- **Email is sent from the request that triggers it,** until the worker takes it over with [events, audit, and background work](#events-audit-and-background-work).

### Out of scope

| Left out                                                                      | Arrives with                                                            |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Deploying the identity host and the web client, and sending email through SES | [Sign-up and BusinessItems (live)](#sign-up-and-businessitems-live)     |
| MFA, Google sign-in, changing the verified email, and the new-device email    | [Account security](#account-security)                                   |
| Account settings, starting with changing the display name                     | [Account security](#account-security)                                   |
| Sending email through the outbox, and auditing signups                        | [Events, audit, and background work](#events-audit-and-background-work) |
| Purging identities that never finished joining                                | [Events, audit, and background work](#events-audit-and-background-work) |
| Hold and ban, and the message a held or banned user sees on sign-in           | [Staff console](#staff-console)                                         |
| Per-user rate limits                                                          | [Personal API keys](#personal-api-keys)                                 |
| The real terms and privacy policy                                             | [Public website and help center](#public-website-and-help-center)       |
| Email copy in other languages                                                 | [Localization](#localization)                                           |
| Shared teams, team switching, and invitations                                 | [After the MVP](#after-the-mvp)                                         |

### Done when

- After `just start`, a person signs up at the web client with a new email, using either the link or the code from Mailpit, joins, and sees the landing view greet them by name. They sign out, sign in again, and aren't asked to join again.
- Each signup has its age attestation and its terms and privacy acceptance recorded, with their versions.
- The isolation tests pass: one team's user can't read another team's rows, even with the API's query filters turned off.
- A bot without a solved challenge, and an address on the disposable-email list, get no email.
- After `just db-reset`, each demo user can sign in through Mailpit.
- The Playwright test of the sign-up journey passes in `CI=true just verify` and in CI.
- Each merge to `main` along the way rolled out to `dev`.

## The BusinessItem exemplar (local)

### Goal

A signed-in user manages BusinessItems in their personal team at the locally running web client, and the codebase gains its reference implementation of a business entity (see [The BusinessItem exemplar](product/product-vision.md#the-businessitem-exemplar)). Its operations are the first in the `public` OpenAPI document.

Why now: every later business entity copies it, and it exercises tenancy, validation, concurrency, paging, and soft delete end to end, before more features depend on them.

[Upcoming stories](upcoming-stories.md#the-businessitem-exemplar-local) breaks the epic into stories.

### Outcomes

Users:

- Add, view, edit, and delete BusinessItems, with each validation error shown by its field, and save a draft that skips the required-field rules.
- List their BusinessItems, sorted by any column, filtered by tier, draft, and start date, and load more, with the view kept in the URL.
- On saving over a newer version, see where and when the item changed, such as "Changed on iPhone · Safari at 3:42", and choose **Reload**, which keeps their unsaved edits visible, or **Overwrite**.
- Find deleted items in the trash, and restore them.

Contributing developers, human or agent:

- Follow a recipe to add a business entity, including its demo data and its tests at each level.
- Sign in as a demo user who already has BusinessItems, including drafts and trashed items.

### Decisions

- **Separate pages,** rather than dialogs: the list at `/items`, a new item at `/items/new`, an item at `/items/{canonicalId}`, and the trash at `/items/trash`. Each is linkable, and works on a phone.
- **The list's GUI sorts, filters, and pages,** keeping each in the URL's search params, so that it exercises everything the API offers.
- **Canonical IDs are slug-like:** 1 to 64 letters, digits, `.`, `_`, and `-`, starting with a letter or digit. They're unique within a team, ignoring case, and can't be changed. Generated canonical IDs, and changing one, wait until after the MVP, as the vision leaves them untagged.
- **Each write records a coarse device label,** such as "iPhone · Safari", with who wrote it and when, for the conflict message. It's derived from the request's `User-Agent`, and recorded from the first row, since it can't be backfilled.

### Out of scope

| Left out                                           | Arrives with                                                            |
| -------------------------------------------------- | ----------------------------------------------------------------------- |
| Deploying BusinessItems                            | [Sign-up and BusinessItems (live)](#sign-up-and-businessitems-live)     |
| oasdiff's check of the `public` document           | [Walking skeleton fast-follow](#walking-skeleton-fast-follow)           |
| Purging the trash, and its retention setting       | [Events, audit, and background work](#events-audit-and-background-work) |
| Business events and an audit entry for each change | [Events, audit, and background work](#events-audit-and-background-work) |
| Idempotency keys, and per-user rate limits         | [Personal API keys](#personal-api-keys)                                 |
| BusinessItems in the personal data export          | [Data export and account deletion](#data-export-and-account-deletion)   |
| The API reference and its try-it console           | [Public website and help center](#public-website-and-help-center)       |
| "By whom" in the conflict message                  | Shared teams, [after the MVP](#after-the-mvp)                           |
| Tags and archive                                   | [After the MVP](#after-the-mvp)                                         |

### Done when

- A demo user adds, lists, edits, deletes, and restores BusinessItems at the locally started web client, and meets every `[mvp]` validation rule in the vision as an error by its field.
- Two browsers editing the same item produce the conflict message, and both of its choices work.
- The BusinessItem operations are in the committed `public` OpenAPI document, marked unstable, and the web client calls them through `api-client`.
- Someone who didn't write the recipe adds a throwaway entity by following it.
- The Playwright journey covers BusinessItems, and passes in `CI=true just verify` and in CI.

## Later epics

Sketches only. Each will be planned in detail when it's next.

### Sign-up and BusinessItems (live)

People sign up, sign in, and manage BusinessItems at `app.b2cstarter.drenner.tech`. Everything the two local epics built reaches `dev`, and each rollout is proven by the end-to-end test.

- **Publish the web client.**
  - The BFF's image includes the SPA's production build. The deploy workflow rolls it out, and the ALB routes `app.` to it. Its infrastructure goes in its own configuration, beside its code (see [Adding a deployable](engineering/how-tos/infrastructure.md#adding-a-deployable)). With four deployables, consider extracting what they repeat into a module.
  - It runs as two tasks. An antiforgery token or session cookie issued by one is accepted by the other, because the data protection keys are shared through PostgreSQL. The BFF connects as a role of its own, created as [`DatabaseRole`](../apps/db-migrator/DatabaseRole.cs) creates the API's and the identity host's, with only what it needs.
  - It honors the load balancer's `X-Forwarded-Proto`, since TLS ends there. Without it, the BFF sees plain HTTP, and antiforgery, whose cookie is `Secure` outside Development, refuses every call that changes state.
  - It calls the API through the internal load balancer, at the URL in `Api__Url`. Narrow that load balancer's ingress from the whole VPC to the web client's security group, with the rule in the web client's configuration, so that it goes when the web client does.
  - The homepage links to the web client. Its image is built once for every environment, so nginx fills in the link's host at startup from an environment variable, using its templates feature.
- **Publish the identity host** at `auth.`, as two tasks, connecting as `b2c_starter_identity`, whose secret `infra/database` already holds, to the identity database that each rollout's DB migrator already creates and migrates.
  - Its signing and encryption certificates come from Secrets Manager, as `OidcCertificates__Signing` and `OidcCertificates__Encryption`, which it refuses to start without outside Development. Decide how they're made and rotated: OpenIddict publishes every valid signing key, so a new one can be added before the old one is retired.
  - It honors the load balancer's `X-Forwarded-Proto`, as the BFF does. OpenIddict otherwise refuses every OIDC request as plain HTTP, and its discovery document names `http://` endpoints. It honors `X-Forwarded-For` too, trusting only the load balancer, since its per-IP limit on sign-in emails otherwise counts every visitor as the load balancer.
  - `SignIn__PublicUrl`, which sign-in links point to, is `https://auth.` and the base domain, and `Email__SenderAddress` an address at the base domain that SES has verified.
  - The web client is registered as its OIDC client through `OidcClients__web-client__…` settings, with redirect URIs derived from the base domain, and its secret in Secrets Manager.
  - Its task definition sets `initProcessEnabled`, as the other hosts' then do too (see [debt](engineering/debt.md)).
- **Send email through SES:** a domain identity for the base domain, with DKIM, SPF, and DMARC records in Route 53, and SMTP credentials in Secrets Manager. Leaving SES's sandbox is a request to AWS that can take days, so file it at the start of the epic. The email library's [`EmailOptions`](../libs/email/EmailOptions.cs) takes no credentials yet, since Mailpit needs none, so add a username and password, which it authenticates with when both are set, and leave `SmtpSecurity` at its default, `StartTls`.
- **Check the edge's limits** against the identity host's unauthenticated endpoints, and tighten them for `auth.` if the per-IP rule alone lets the email form be abused.
- **Prove each rollout end to end.** The Playwright test runs against `dev` after each rollout, replacing the plain HTTP check, and covers signing up and BusinessItems. A failure fails the workflow.
- `[question]` How the smoke test receives its email in `dev`. Candidates: SES receiving mail for a test subdomain into S3, or a dedicated test mailbox.
- `[question]` Whether `dev` seeds demo data. Tenancy hides it from everyone but the demo users, so showing it to visitors would mean publishing a demo user's sign-in.

Depends on both local epics.

### Walking skeleton fast-follow

The walking skeleton's remaining work. Nothing in the epics before it depends on it, so it can also run alongside them.

- **Run the Grafana stack in `dev`.**
  - Loki, Tempo, and Mimir run in monolithic mode on the ECS cluster from their upstream images, storing their data in S3, behind an OpenTelemetry Collector gateway that receives OTLP. Retention is set, and S3 lifecycle rules match it.
  - `grafana.b2cstarter.drenner.tech` accepts Grafana's built-in admin login, with the password from Secrets Manager, until the [staff console](#staff-console) switches it to staff sign-in. Grafana's database is on the RDS instance, and its data sources are provisioned, not clicked together.
  - It's built from upstream images, with no project in this repository to live in, so it belongs in `infra/`.
- **Follow a request across hosts in Grafana.**
  - Each host's task runs an OpenTelemetry Collector sidecar, which forwards the host's OTLP to the gateway. Until then, deployed hosts export nothing.
  - A request for the landing view can be looked up in Grafana as one trace across the BFF and the API, with its logs linked by trace ID, and each host's request and runtime metrics appear.
  - Telemetry carries no cookies, authorization headers, or other secrets.
- **Flag breaking changes to the public API.** On each pull request, oasdiff compares the `public` document with the base branch's, and fails the check, naming the break. A deliberate break is accepted through a documented, visible override, such as a pull request label. The `internal` document isn't checked, since its producer and consumers deploy together. The comparison is an Nx target, so it runs locally too.
- **Keep dependencies current.**
  - Renovate covers npm, NuGet, container images, OpenTofu providers, GitHub Actions (updating their pinned SHAs), and the `disposable-email-domains` list. Images include the scanners', pinned by tag and digest in the root `project.json`, and OpenTofu's and TFLint's, pinned the same way in `nx.json`, which need a custom manager.
  - Updates are grouped per ecosystem, majors arrive in dedicated pull requests, and Prettier updates arrive alone, since each needs the reformat described in `CONTRIBUTING.md`. The [version constraints](engineering/technical-spec.md#version-policy) hold. CI validates Renovate's configuration.
- **Prove the system from a fresh clone.** Someone who didn't write the docs follows `CONTRIBUTING.md` on a clean machine to a running local system, and every gap they find is fixed. `dev` is destroyed and rebuilt from the documented bootstrap, while it holds nothing worth keeping.
- `[question]` **Renaming after duplicating.** How a product org replaces the names (namespaces, image prefixes, the base domain) after duplicating the repository: documented steps, or a script. Not blocking.

### Account security

The `[mvp-non-deferrable]` sign-in protections, plus social login (see [Sign-in methods](product/product-vision.md#sign-in-methods) and [User-owned identity](product/product-vision.md#user-owned-identity)).

- Account settings, starting with viewing and changing the display name.
- MFA with recovery codes, and the rule that email alone can't recover an MFA-enrolled user.
- Google social login, linked to an existing user only after confirmation by email (and MFA, if enrolled).
- Changing the verified email, and the new-device sign-in email.

Comes before the staff console, which requires MFA.

### Events, audit, and background work

The shared event stream and the worker (see [Events, audit, and notifications](product/product-vision.md#events-audit-and-notifications)).

- An outbox written in the same transaction as each change, and an immutable audit table.
- The worker: outbox dispatch, email sending, and purges after retention periods, starting with the BusinessItem trash, identities that never finished joining, the identity host's pending sign-ins once they've expired, since each holds an email that may belong to no identity, and OpenIddict's expired tokens and authorizations, which nothing prunes until then.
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
- Idempotency keys on the `public` document's creating operations, so that automation can retry safely.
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

- Homepage, about, and contact pages, and the terms and privacy policy, replacing their placeholders.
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
