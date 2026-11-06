# Upcoming stories

The stories that deliver the immediate epics, in the order they should land: the rest of the [walking skeleton](upcoming-epics.md#walking-skeleton), then [sign-up, sign-in, and tenancy](upcoming-epics.md#sign-up-sign-in-and-tenancy-local) and [the BusinessItem exemplar](upcoming-epics.md#the-businessitem-exemplar-local), both locally. The epics say what each delivers and why it comes when it does. This document says how to get there in small, verifiable steps.

- [How to read this document](#how-to-read-this-document)
  - [Changes from the walking skeleton's suggested changesets](#changes-from-the-walking-skeletons-suggested-changesets)
- [Every story](#every-story)
- [The sequence](#the-sequence)
- [Walking skeleton](#walking-skeleton)
- [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local)
- [The BusinessItem exemplar (local)](#the-businessitem-exemplar-local)
- [Open questions](#open-questions)

## How to read this document

- Each story is one changeset: atomic, verified, and leaving `main` deployable.
- Each story names who it's for, what they can do once it lands, and the scenarios that show it's done. The consumers are contributing developers (human or agent), operators, visitors, and, from [story 27](#27-sign-in-to-the-web-client) on, users: people signed in to the web client. Until [sign-up and BusinessItems go live](upcoming-epics.md#sign-up-and-businessitems-live), visitors and users reach the web client only as `just start` runs it.
- Stories are grouped by epic, and within the walking skeleton by its [suggested changesets](upcoming-epics.md#suggested-changesets). They're numbered in the recommended order. A story can start once the stories it depends on have landed, so some can run in parallel. For example, bot protection ([story 33](#33-block-bots-and-disposable-email-before-sending-any)) doesn't wait for joining (story 30).
- Acceptance scenarios describe outcomes, not implementation. Notes record decisions, gotchas, and pointers.
- The plan changes as stories teach us things. When a story lands, mark it "✅ Done" in [the sequence](#the-sequence), and trim its section to one "✅ Done" line that summarizes what landed. When an epic is done, remove its stories, and add the next epic's.

### Changes from the walking skeleton's suggested changesets

- **The agent instruction file comes first,** not last. Agents will implement much of the walking skeleton, and the file is cheap. It points to `CONTRIBUTING.md`, so it grows as that does.
- **A spike comes before the workspace.** It tests `@nx/dotnet`, the riskiest choice, before anything depends on it.
- **Secret and vulnerability scanning moves to changeset 1,** ahead of the rest of the supply chain. Infrastructure work brings real credentials near the repository from story 9 on.
- **The AppHost and `just start` move to changeset 1,** from changeset 2, so the .NET solution's first project does something.
- **The API reaches `dev` before the web client,** so each later changeset adds one thing to a working deployment.
- **The database is provisioned before any code uses it,** and the API's database health check lands after the migrator, so no rollout fails for want of a database.

## Every story

Besides its own acceptance scenarios, each story:

- Updates tests for what it changes, and passes all checks, with warnings treated as errors in CI. Once deployment exists ([story 12](#12-publish-the-homepage-on-every-merge)), what's deployed reaches `dev` on merge.
- Updates `CONTRIBUTING.md` wherever it changes setup, commands, deployables, instances, the codebase tour, or gotchas.
- Updates the [technical spec](engineering/technical-spec.md) if it changes a decision recorded there, and the [vision](product/product-vision.md) if it settles one of its open questions.
- Registers each new host in the Aspire AppHost, and adds VS Code configurations to debug the host and to run it without debugging.
- Makes each new test suite runnable through Nx, with VS Code configurations to debug the suite and a focused test.
- Puts each check in the right command. `just verify` runs static analysis and the tests that start no container or browser. `CI=true just verify` runs everything.
- Tags each new image with the full commit SHA, and scans it with OSV-Scanner. Until [sign-up and BusinessItems go live](upcoming-epics.md#sign-up-and-businessitems-live), a new deployable's image is built, tested, and scanned in CI, but not rolled out.
- Keeps each migration safe to apply to `dev`'s database on merge, since every merge still migrates it.
- Defines infrastructure only in OpenTofu, other than what the [bootstrap](engineering/how-tos/bootstrap.md) creates by hand, so that applying twice changes nothing the second time.
- Keeps secrets out of the repository. Locally, they live in each contributor's SOPS-encrypted `envs/<environment>/workstation-secrets.enc.yaml`, which is git-ignored (see [Secrets](../CONTRIBUTING.md#secrets)); in `dev`, in Secrets Manager.
- Until `dev` has its own AWS account, follows the [account split plan's rules](engineering/proposals/account-split-plan.md#rules-until-the-split), so that `dev`'s footprint in the management account stays easy to remove.

From sign-up on, once the story that sets each one up has landed, each story also:

- Words each piece of user-facing text as a FormatJS message, with a stable, dotted key and an English `defaultMessage`, and checks each new or changed screen with axe in its component tests.
- Extends the end-to-end journey ([story 28](#28-test-the-sign-in-journey-end-to-end)) to cover what it adds for visitors or users.
- Gives each new table a `team_id` and a row-level security policy, or a place on the team-independent allowlist ([story 32](#32-isolate-each-teams-data-in-the-database)).
- Decides each new operation's access through the one policy check, and allows anonymous callers only where the operation says so ([story 31](#31-decide-every-permission-through-one-policy-check)).
- Gives each new entity demo data ([story 34](#34-seed-demo-users)).

## The sequence

The walking skeleton:

| #   | Story                                                                                                                  | For                                | Depends on |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------- |
| 1   | ✅ Done: [Point agents to the docs](#1-point-agents-to-the-docs)                                                       | Contributing agents                | —          |
| 2   | ✅ Done: [Spike the Nx .NET plugin](#2-spike-the-nx-net-plugin)                                                        | Contributing developers            | —          |
| 3   | ✅ Done: [Run the checks through Nx](#3-run-the-checks-through-nx)                                                     | Contributing developers            | 2          |
| 4   | ✅ Done: [Verify every pull request in CI](#4-verify-every-pull-request-in-ci)                                         | Contributing developers            | 3          |
| 5   | ✅ Done: [Scan for leaked secrets and vulnerable dependencies](#5-scan-for-leaked-secrets-and-vulnerable-dependencies) | Operators                          | 4          |
| 6   | ✅ Done: [Build .NET strictly and start it with one command](#6-build-net-strictly-and-start-it-with-one-command)      | Contributing developers            | 2, 4       |
| 7   | ✅ Done: [Run the placeholder homepage locally](#7-run-the-placeholder-homepage-locally)                               | Contributing developers            | 6          |
| 8   | ✅ Done: [Package the homepage as an image](#8-package-the-homepage-as-an-image)                                       | Operators                          | 5, 7       |
| 9   | ✅ Done: [Bootstrap the infrastructure](#9-bootstrap-the-infrastructure)                                               | Operators                          | —          |
| 10  | ✅ Done: [Delegate the base domain to Route 53](#10-delegate-the-base-domain-to-route-53)                              | Operators                          | 9          |
| 11  | ✅ Done: [Stand up the dev environment](#11-stand-up-the-dev-environment)                                              | Operators                          | 10         |
| 12  | ✅ Done: [Publish the homepage on every merge](#12-publish-the-homepage-on-every-merge)                                | Visitors, operators                | 8, 11      |
| 13  | ✅ Done: [Rate-limit each IP at the edge](#13-rate-limit-each-ip-at-the-edge)                                          | Operators                          | 11         |
| 14  | ✅ Done: [Run the API locally on service defaults](#14-run-the-api-locally-on-service-defaults)                        | Contributing developers            | 6          |
| 15  | ✅ Done: [Publish the API's contract](#15-publish-the-apis-contract)                                                   | Contributing developers            | 14         |
| 16  | ✅ Done: [Test across hosts](#16-test-across-hosts)                                                                    | Contributing developers            | 14         |
| 17  | ✅ Done: [Roll out the API to dev](#17-roll-out-the-api-to-dev)                                                        | Operators                          | 12, 14     |
| 18  | ✅ Done: [Provision the dev database](#18-provision-the-dev-database)                                                  | Operators                          | 11         |
| 19  | ✅ Done: [Migrate before every start and rollout](#19-migrate-before-every-start-and-rollout)                          | Contributing developers, operators | 17, 18     |
| 20  | ✅ Done: [Cover the database in the API's health](#20-cover-the-database-in-the-apis-health)                           | Operators                          | 19         |
| 21  | ✅ Done: [Share accessible UI components](#21-share-accessible-ui-components)                                          | Contributing developers            | 3          |
| 22  | ✅ Done: [Serve the web client locally](#22-serve-the-web-client-locally)                                              | Contributing developers            | 14, 21     |
| 23  | ✅ Done: [Show API content through the BFF](#23-show-api-content-through-the-bff)                                      | Visitors                           | 15, 22     |

Sign-up, sign-in, and tenancy, locally:

| #   | Story                                                                                                        | For                                | Depends on |
| --- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ---------- |
| 24  | ✅ Done: [Run the identity host locally](#24-run-the-identity-host-locally)                                  | Contributing developers            | 19         |
| 25  | ✅ Done: [Send email locally through Mailpit](#25-send-email-locally-through-mailpit)                        | Contributing developers            | 14         |
| 26a | ✅ Done: [Serve the identity host's sign-in UI](#26a-serve-the-identity-hosts-sign-in-ui)                    | Contributing developers            | 21, 24     |
| 26b | [Prove an email with a link or a code](#26b-prove-an-email-with-a-link-or-a-code)                            | Visitors                           | 25, 26a    |
| 27  | [Sign in to the web client](#27-sign-in-to-the-web-client)                                                   | Visitors                           | 23, 26b    |
| 28  | [Test the sign-in journey end to end](#28-test-the-sign-in-journey-end-to-end)                               | Contributing developers            | 27         |
| 29  | [Call the API as the signed-in user](#29-call-the-api-as-the-signed-in-user)                                 | Users                              | 27         |
| 30  | [Join with a name, an age attestation, and the terms](#30-join-with-a-name-an-age-attestation-and-the-terms) | Visitors                           | 29         |
| 31  | [Decide every permission through one policy check](#31-decide-every-permission-through-one-policy-check)     | Contributing developers            | 30         |
| 32  | [Isolate each team's data in the database](#32-isolate-each-teams-data-in-the-database)                      | Contributing developers, operators | 30         |
| 33  | [Block bots and disposable email before sending any](#33-block-bots-and-disposable-email-before-sending-any) | Operators                          | 26b        |
| 34  | [Seed demo users](#34-seed-demo-users)                                                                       | Contributing developers            | 30         |

The BusinessItem exemplar, locally:

| #   | Story                                                                                                          | For                     | Depends on     |
| --- | -------------------------------------------------------------------------------------------------------------- | ----------------------- | -------------- |
| 35  | [Add a BusinessItem](#35-add-a-businessitem)                                                                   | Users                   | 31, 32, 34     |
| 36  | [Save a BusinessItem as a draft](#36-save-a-businessitem-as-a-draft)                                           | Users                   | 35             |
| 37  | [Find BusinessItems by sorting, filtering, and paging](#37-find-businessitems-by-sorting-filtering-and-paging) | Users                   | 35             |
| 38  | [Edit a BusinessItem](#38-edit-a-businessitem)                                                                 | Users                   | 35             |
| 39  | [Resolve an edit conflict](#39-resolve-an-edit-conflict)                                                       | Users                   | 38             |
| 40  | [Trash and restore a BusinessItem](#40-trash-and-restore-a-businessitem)                                       | Users                   | 38             |
| 41  | [Write the recipe for adding a business entity](#41-write-the-recipe-for-adding-a-business-entity)             | Contributing developers | 36, 37, 39, 40 |

## Walking skeleton

The walking skeleton ends with story 23. Publishing the web client goes [live with sign-up and BusinessItems](upcoming-epics.md#sign-up-and-businessitems-live), and observability, the rest of the supply chain, and the fresh-clone proof are in its [fast-follow](upcoming-epics.md#walking-skeleton-fast-follow).

### Workspace and CI

#### 1. Point agents to the docs

✅ Done: [`AGENTS.md`](../AGENTS.md) points agents to the docs, and `CLAUDE.md` imports it.

#### 2. Spike the Nx .NET plugin

✅ Done: the plugin is kept, with workarounds that stories 3 and 6 apply (see [Nx and .NET](engineering/technical-spec.md#nx-and-net)).

#### 3. Run the checks through Nx

✅ Done: `just verify` and `CI=true just verify` run Nx targets on a root `workspace` project, and unchanged checks replay from the local cache. markdownlint-cli2 was dropped from the plan.

#### 4. Verify every pull request in CI

✅ Done: the [CI workflow](../.github/workflows/ci.yml) runs `CI=true just verify` on each pull request and each commit to `main`. Requiring its **Verify** check is a manual step, in [`CONTRIBUTING.md`](../CONTRIBUTING.md#one-time-repository-setup).

#### 5. Scan for leaked secrets and vulnerable dependencies

✅ Done: gitleaks and OSV-Scanner run as Nx targets in `CI=true just verify`, from upstream images pinned by digest, with Podman. Turning on push protection is a manual step, in [`CONTRIBUTING.md`](../CONTRIBUTING.md#one-time-repository-setup).

#### 6. Build .NET strictly and start it with one command

✅ Done: `just run` runs the Aspire AppHost, the .NET build fails on warnings in CI and `CI=true just verify`, and CSharpier formats on commit. The directory layout, `apps/`, `libs/`, and `infra/`, is in the [codebase tour](../CONTRIBUTING.md#codebase-tour).

### Placeholder homepage

#### 7. Run the placeholder homepage locally

✅ Done: `just run` runs the public website's Astro dev server, in [`apps/public-website`](../apps/public-website), and a Vitest test checks the page's semantic HTML. When Astro detects an AI agent, `astro dev` runs in the background unless given `--ignore-lock` (see [`CONTRIBUTING.md`](../CONTRIBUTING.md#uncommon-tasks)).

#### 8. Package the homepage as an image

✅ Done: the `image`, `image-test`, and `scan-image` targets build the homepage's image on `nginx-unprivileged`, run it to test its non-root user and security headers, and scan it with OSV-Scanner, in `CI=true just verify`. The build upgrades Alpine's packages and removes curl, so the scan passes without waiting for nginx to republish its image.

### First deployment

#### 9. Bootstrap the infrastructure

✅ Done: [`infra/bootstrap`](../infra/bootstrap) creates an environment's deploy role, that only `main` may assume through GitHub's OIDC provider. An operator adds the provider by hand, and the state bucket, with native locking and client-side encryption. [`docs/engineering/how-tos/bootstrap.md`](engineering/how-tos/bootstrap.md) walks through it, and `CI=true just verify` checks it with `tofu test` and TFLint. `dev` lives temporarily in the management account (see the [account split plan](engineering/proposals/account-split-plan.md)).

#### 10. Delegate the base domain to Route 53

✅ Done: [`infra/dns`](../infra/dns) creates the Route 53 zone for the base domain, a variable, and outputs its name servers, and an ACM certificate for the base domain and its subdomains, validated through a record in the zone. [`docs/engineering/how-tos/infrastructure.md`](engineering/how-tos/infrastructure.md) walks through delegating the base domain from Cloudflare, and sets out the environment's configurations by lifecycle, in the order they're applied: `dns`, then `network`, `platform`, and `database`.

#### 11. Stand up the dev environment

✅ Done: [`infra/network`](../infra/network) creates a VPC across two availability zones, with public and private subnets, one NAT gateway, and a free S3 gateway endpoint for ECR's layers. [`infra/platform`](../infra/platform) creates the ECS cluster on Fargate, an ECR repository with immutable tags for each deployable, named for its image, and an ALB that redirects HTTP to HTTPS and answers an unknown host with a `404`. It also points the base domain and a wildcard for its subdomains at the ALB. `CONTRIBUTING.md` lists the instances, and [`docs/engineering/how-tos/infrastructure.md`](engineering/how-tos/infrastructure.md) walks through applying and checking both.

#### 12. Publish the homepage on every merge

✅ Done: the [deploy workflow](../.github/workflows/deploy.yml) runs when CI passes on `main`, or by hand. It runs the `push-image`, `roll-out`, and `smoke-test` Nx targets, which build, test, scan, and push the image, roll it out with the AWS CLI, and request the homepage. [`infra/platform`](../infra/platform) owns the public website's service and its task definition's shape, and a rollout registers a revision with only the image changed. ECS's circuit breaker rolls back a failing rollout, and a rerun for the same commit changes nothing. [`infra/bootstrap`](../infra/bootstrap) grants the deploy role only what those steps need. Tasks log to CloudWatch for 7 days, until the Grafana stack arrives.

#### 13. Rate-limit each IP at the edge

✅ Done: [`infra/platform`](../infra/platform)'s WAF web ACL, on the load balancer, answers an IP address with a `429` while it's over `rate_limit_per_ip` requests in 5 minutes, 3,000 by default, across every host. Blocked requests show in WAF's own metrics. [`docs/engineering/how-tos/infrastructure.md`](engineering/how-tos/infrastructure.md#checking-the-per-ip-rate-limit) walks through checking it against `dev` with a lowered limit.

### API and service defaults

#### 14. Run the API locally on service defaults

✅ Done: `just run` runs the API, in [`apps/api`](../apps/api), on [`libs/service-defaults`](../libs/service-defaults): OpenTelemetry, `/health` and `/alive`, HTTP resilience, problem details with a stable camelCase `code` and a `traceId`, restrictive security headers, an injected `TimeProvider`, and `AddValidatedOptions`. A host refuses to start without `OTEL_SERVICE_NAME`. The build bans the static clocks, through `BannedSymbols.txt`. A unit test, of the problem codes, and `WebApplicationFactory` component tests, of the API, run in `just verify`, and `CI=true just verify` writes their coverage through `coverlet.MTP`.

#### 15. Publish the API's contract

✅ Done: each build of the API writes its `public` and `internal` OpenAPI documents to [`apps/api/openapi`](../apps/api/openapi), and `CI=true just verify`'s `check-openapi` target fails if they differ from what git has. An operation joins a document by its route group's `WithGroupName`. The placeholder internal operation, `GET /internal/greeting`, returns the server's current time in RFC 3339, with no text, since the web client words and localizes the greeting. The generator starts the host, so `AddValidatedOptions` skips validating at startup while it runs.

#### 16. Test across hosts

✅ Done: [`apps/app-host-tests`](../apps/app-host-tests) starts the AppHost with `Aspire.Hosting.Testing`, through a shared `AppHostFixture`, and checks the API's `/health`. Its `cross-host-test` target, uncached, runs in `CI=true just verify` but not `just verify`, through a second `@nx/dotnet` plugin entry that renames its `test` target. Tests and the AppHost's health checks call each host's `http` endpoint, since the HTTPS development certificate isn't trusted on Linux, and a `dev-cert` target creates it where it's missing, such as on CI's runners. It grows to go through the BFF when the [web client calls the API](#23-show-api-content-through-the-bff).

#### 17. Roll out the API to dev

✅ Done: the API's `image` target publishes it with the .NET SDK, on the chiseled `aspnet` image, pinned by digest, in invariant globalization mode, and running as non-root. [`apps/api-image-tests`](../apps/api-image-tests) runs it with Podman, in its `image-test` target. The deploy workflow rolls it out as it does the homepage. [`infra/platform`](../infra/platform) serves it through an internal ALB, in the private subnets, reachable only from inside the VPC, whose target group checks `/health`, so each rollout waits until the API reports healthy. It has no smoke test, since nothing outside the VPC can reach it. The `scan-image` target moved to Nx's `targetDefaults`.

### Database

#### 18. Provision the dev database

✅ Done: [`infra/database`](../infra/database) creates an RDS for PostgreSQL instance, at major 18, in the private subnets, with encrypted storage and 7 days of automated backups. RDS generates its master credentials, and keeps them in Secrets Manager. Its security group admits nothing by itself, so [the API's configuration](../apps/api/infra) adds the rule that lets its tasks in. `just env-down` leaves it up, so its data survives, and with it [`infra/network`](../infra/network), which it keeps in use. So the NAT gateway moved to [`infra/egress`](../infra/egress), which `just env-down` destroys. Restoring from backup gets tested in [launch readiness](upcoming-epics.md#launch-readiness). [`docs/engineering/how-tos/infrastructure.md`](engineering/how-tos/infrastructure.md#6-confirm-that-the-database-is-private-encrypted-and-backed-up) walks through checking it.

#### 19. Migrate before every start and rollout

✅ Done: [`libs/database`](../libs/database) holds `ProductDbContext` and the migrations, the first of which adds the data protection key table. [`apps/db-migrator`](../apps/db-migrator) is a worker on the service defaults, rather than the migration bundle first planned, so that the same program runs locally and when deployed (see [Back end](engineering/technical-spec.md#back-end)). `just run` starts PostgreSQL in a container, with its data in a named volume, runs the migrator, and starts the API only once it succeeds. [Its image tests](../apps/db-migrator-image-tests) run it against PostgreSQL with TLS and a required password. The deploy workflow's `migrate-database` target runs it as a one-off task before any service rolls out, and stops the rollout if it fails. ECS injects RDS's master credentials into each task as `PGUSER` and `PGPASSWORD`, from [its configuration](../apps/db-migrator/infra). [`CONTRIBUTING.md`](../CONTRIBUTING.md#uncommon-tasks) documents adding a migration and discarding the local database.

#### 20. Cover the database in the API's health

✅ Done: the API reads `ConnectionStrings__database`, validated at startup, and `/health` covers the database, through EF Core's `AddDbContextCheck`, while `/alive` doesn't. It connects as `b2c_starter_api`, which the DB migrator creates and brings up to date on each run, so that the next epic's row-level security applies to it. That role has the same rights locally, and when deployed its credentials are in a Secrets Manager secret in [`infra/database`](../infra/database), whose password is generated with no copy in OpenTofu's state. [`apps/api-database-tests`](../apps/api-database-tests) has the working example of a test against a real database, through Testcontainers, in its `database-test` target, which runs in `CI=true just verify` but not `just verify`.

### Web client

#### 21. Share accessible UI components

✅ Done: [`libs/ui`](../libs/ui) has design tokens, as CSS custom properties used through Tailwind CSS, in `src/styles/globals.css`, and shadcn/ui's button on its React Aria base, in the registry's `aria-vega` style. `npx nx storybook ui` starts Storybook. The `story-test` target runs each story as a test in a real browser, in `CI=true just verify` but not `just verify`, and an accessibility violation fails it, which [a test](../libs/ui/test/accessibility-gate.test.tsx) holds in place. ESLint gained `eslint-plugin-react-hooks` and `eslint-plugin-jsx-a11y`. Visual regression screenshots wait for the first real UI.

#### 22. Serve the web client locally

✅ Done: `just start` runs the BFF, in [`apps/web-client`](../apps/web-client), in front of the SPA's Vite dev server, in [`apps/web-client-spa`](../apps/web-client-spa), forwarding to it with YARP, hot reload's WebSocket included, so the browser talks only to the BFF. The placeholder page uses file-based TanStack Router, `ui`'s button, and FormatJS messages, with React Compiler on, and ESLint gained `@tanstack/eslint-plugin-query`. Outside Development, the BFF serves the production build, any path that isn't a file gets the SPA's page, and a per-response style nonce keeps inline styles out of the Content Security Policy, though React Aria adds `style` elements (see [Back end](engineering/technical-spec.md#back-end)). A `component-test` target runs the SPA's browser tests, with axe, in `CI=true just verify` but not `just verify`. The image is built, tested, and scanned in CI, but not rolled out.

#### 23. Show API content through the BFF

✅ Done: the placeholder page's greeting comes from the API, through TanStack Query and [`libs/api-client`](../libs/api-client), whose types `openapi-typescript` generates from the committed `internal` document, so that a change to the API's contract fails typechecking where the SPA uses it. They're committed, and `CI=true just verify`'s `check-generated` target fails if they're stale. The BFF forwards `/api/internal/{**path}` to the API with YARP, without the browser's cookies, so `/health` and `/alive` stay out of the browser's reach, and a call shows in the Aspire dashboard as one trace across both hosts. A call that changes state needs a token from `/bff/antiforgery-token`, in its `X-XSRF-TOKEN` header, or the BFF answers with a `400` problem, whose `code` is `invalidAntiforgeryToken`, and forwards nothing. If the API is unavailable, the page shows an alert. The SPA has no state-changing call yet, so it doesn't send the token until [joining](#30-join-with-a-name-an-age-attestation-and-the-terms).

## Sign-up, sign-in, and tenancy (local)

The epic's [decisions](upcoming-epics.md#decisions) apply to each of its stories.

### Identity and email

#### 24. Run the identity host locally

✅ Done: `just start` runs the identity host, in [`apps/identity`](../apps/identity), on the service defaults, once the DB migrator has succeeded, connecting as `b2c_starter_identity`, and its `/health` covers its database. The identity database, `b2c_starter_identity`, has its context and migrations in [`libs/identity-store`](../libs/identity-store), renamed from the planned `libs/identity-database`, whose tests' Nx name would have clashed with the identity host's database tests'. The DB migrator creates it if it's missing, migrates it, and creates the identity host's role as it does the API's, through [`DatabaseRole`](../apps/db-migrator/DatabaseRole.cs). Each role can use only its own host's database. OpenIddict publishes discovery and the signing keys, and offers only the authorization code flow, with PKCE and only `S256`, and refresh tokens. OIDC clients are registered from `OidcClients__…` settings as the identity host starts, and the AppHost registers none yet. Outside Development, the identity host refuses to start without its signing and encryption certificates, from `OidcCertificates__…` settings. In `dev`, the DB migrator's task creates and migrates the identity database too, with the identity role's secret in [`infra/database`](../infra/database). The image is built, tested, and scanned in CI, but not rolled out. Its image tests found that a .NET host that fails at startup never exits as PID 1, which the API's image shares (see [debt](engineering/debt.md)).

#### 25. Send email locally through Mailpit

✅ Done: `just start` runs Mailpit, and the Aspire dashboard links to its inbox. The [email library](../libs/email) sends email with MailKit, through `IEmailSender`, which `AddEmail` registers, with the SMTP server, its encryption, the sender, and a timeout from `Email__…` settings, validated at startup. Encryption requires STARTTLS unless set otherwise, so a host that sends to Mailpit, which offers no TLS, sets it to `None`. Each email is a Razor component deriving from `EmailTemplate<TModel>`, with its copy in a `.resx` beside it, rendered with `HtmlRenderer` inside `EmailLayout`, which declares its language and direction on the document and on the body's container, since some clients drop the `html` element. The template's `Subject` and `PlainText` are abstract, so leaving either out fails the build. If the server refuses the email, can't be reached, or doesn't answer within the timeout, the sender logs a warning with a stable `EventId`, and returns `EmailSendResult.NotSent`, holding a `503` problem whose `code` is `emailNotSent`. Its fast tests drive those failures with a stand-in server, on the loopback interface, and a fake clock. The SMTP tests, in [`libs/email-smtp-tests`](../libs/email-smtp-tests), send an email to Mailpit in a container, and read it back through its API, in a new `smtp-test` target that runs only in `CI=true just verify`. No host sends email yet.

### Sign-in

#### 26a. Serve the identity host's sign-in UI

✅ Done: the identity host serves its sign-in UI, a React SPA in [`apps/identity-spa`](../apps/identity-spa), built from `ui`, with FormatJS messages and React Compiler on, through [`libs/spa-hosting`](../libs/spa-hosting), which a prerequisite change extracted from the web client's BFF. `just start` runs its Vite dev server, which the identity host forwards to, hot reload included, and outside Development it serves the production build, with the same restrictive Content Security Policy as the web client. For now, `/sign-in` shows a placeholder. Every path outside the OIDC endpoints' goes to the UI, while an unknown path under `/connect/` or `/.well-known/` stays a `404`. In Development, only what comes from a Vite dev server gets a page's relaxed policy, so that each host's own endpoints keep the restrictive one. The image holds the UI's build, and is built, tested, and scanned in CI, but not rolled out.

#### 26b. Prove an email with a link or a code

As a visitor, I want to continue with my email and prove I own it with a link or a code, so that I can sign up or sign in without a password.

Acceptance:

- Given I enter an email and continue, then I'm told to check my email. The response is the same, and takes the same time, whether or not the email has an identity.
- Mailpit receives an email with a link and a 6-digit code. The link opens a page that signs in the browser that opened it once I confirm. The code signs in the browser where I type it, and only the browser that asked for it.
- Each link and code works once, expires after 15 minutes, and stops working when a newer email is requested.
- Given I type a wrong code 5 times, then that code stops working, and I'm told to ask for a new email.
- Emails to one address, and requests from one IP, are limited, so that the form can't flood an inbox.
- An identity is created only once its email is proven, and emails are compared ignoring case, after trimming and NFC normalization.
- Once proven, I'm signed in to the identity host, with its own cookie.

Notes:

- Keep each pending sign-in in a table of its own in the identity database, rather than on Identity's token providers, which need an existing identity to issue a token, and track neither single use, superseding, nor wrong codes. It holds hashes of a random link token, of the code, and of the browser's binding cookie, with when it expires, how many wrong codes it's had, and when it was used. Doing the same work for a known and an unknown email keeps the response the same, and its time even. Identity's `UserManager` comes in only once the email is proven. Update the [technical spec's](engineering/technical-spec.md#back-end) Identity row, which says the link and the code are built on Identity's token providers.
- The link's page asks me to confirm with a button, such as "Sign in as you@example.com", rather than signing in as it loads, so that an email security scanner that opens the link first, such as Microsoft Defender's Safe Links, doesn't use it up.
- Binding the code to the browser that asked, through a cookie set when it asked, makes a code worthless to anyone who reads it over my shoulder without that browser.
- Without a client asking it to sign someone in, the identity host shows a plain "You're signed in" page. The web client becomes that client in the next story.
- The form needs a text field, which `ui` doesn't have yet. Add shadcn/ui's, from the registry's `aria-vega` style, with a story.
- The identity host is the first to send email. Register it with `AddEmail`, and have the AppHost give it Mailpit's `smtp` endpoint, with `Email__SmtpHost`, `Email__SmtpPort`, and `Email__SmtpSecurity=None`, and a sender, as [SendingTests](../libs/email-smtp-tests/SendingTests.cs) configures one. Its component, database, and image tests then need those settings too, since it stops at startup without them.
- A signed-out authorization request is already sent to the placeholder at `/sign-in`, with the request to return to in `ReturnUrl`, by [`IdentityStoreExtensions.SignInPath`](../apps/identity/IdentityStoreExtensions.cs). Return only to a local URL. Until this story, the identity host's database tests stand in for signing in with [`TestSignIn`](../apps/identity-database-tests/TestSignIn.cs), which the real sign-in can then replace in the tests that use it.

#### 27. Sign in to the web client

As a visitor, I want the web client to send me to sign in and bring me back signed in, so that I can use it, and no script on its pages can steal my session.

Acceptance:

- Given I'm signed out, when I open a web client route that needs sign-in, then I'm sent to the identity host, and once I've proven my email, I'm back at the route I asked for.
- The BFF signs in with the authorization code flow and PKCE, as a confidential client, and keeps the tokens on the server. The browser holds only an HttpOnly, `Secure`, `SameSite` cookie, and a component test shows no token reaches the page.
- The session ends after 14 days without use. Each use extends it.
- The authenticated landing view replaces the placeholder page, and shows my email.
- Signing out ends both the web client's session and the identity host's, and lands on a signed-out page.
- The SPA learns who's signed in from the BFF, never from a token.
- The [cross-host test](#16-test-across-hosts) shows a signed-out request for a route that needs sign-in being sent to the identity host.

Notes:

- The AppHost registers the web client as an OIDC client through the identity host's `OidcClients__web-client__…` settings, with a generated secret, which it gives the BFF too (see [OidcClientOptions.cs](../apps/identity/OidcClientOptions.cs)).

#### 28. Test the sign-in journey end to end

As a contributing developer, I want a Playwright test, with accessibility checks, of signing in to the web client, so that I have an end-to-end example to copy, and a break anywhere in the path fails CI.

Acceptance:

- A Playwright test opens the homepage, then the web client, continues with a new email, reads the link from Mailpit's API, follows it, and sees the landing view. A second case signs in with the code. `@axe-core/playwright` reports no violations on any page it visits.
- It runs against the locally started system in `CI=true just verify` and in CI.
- Its base URLs, and how it reads email, are configurable, so the same test can later run against a deployed environment.

#### 29. Call the API as the signed-in user

As a user, I want the web client's calls to the API to act as me, so that the API can serve my data, and no one else's.

Acceptance:

- The BFF forwards each call to the API with my access token, attached on the server. The browser never sees it.
- Given my access token has expired, then the BFF refreshes it, and the call succeeds.
- The API accepts only access tokens that the identity host issued for it, checking the issuer, the audience, the signature, and the lifetime. It answers a protected operation's other callers with a `401` problem.
- Every operation requires a signed-in caller unless it's explicitly marked anonymous, and a test fails for an operation that's neither.
- An internal operation returns who I am, from my token, replacing the placeholder greeting, and the landing view uses it.
- Component tests sign their own access tokens with a test key, so they don't need the identity host.

Notes:

- Access tokens are signed JWTs, valid for minutes, and validated through OpenIddict's validation and the identity host's discovery. Turning off OpenIddict's access token encryption lets the API validate them with the public keys alone.

### Joining and tenancy

#### 30. Join with a name, an age attestation, and the terms

As a visitor signing up, I want to give my name, confirm my age, and accept the terms once, then get straight in. As a product org, I want each attestation and acceptance recorded from the first user, since neither can be backfilled.

Acceptance:

- Given I've signed in for the first time, then the web client asks for my display name, my attestation that I'm at least N years old, and my acceptance of the terms and privacy policy, each linked. N is configurable, and defaults to 18 (see [Minimum age](product/product-vision.md#minimum-age)).
- When I submit, then the API creates my user, my personal team, and my owner membership in one transaction, keyed by my OIDC `sub`, and records the attestation and the acceptance, with their versions and when. Submitting again creates nothing more.
- Given I don't attest my age, then I can't join, and nothing is stored about me beyond my identity.
- Until I've joined, the API answers product operations with a `joinRequired` problem, and the web client shows the join step.
- Given the terms or the privacy policy has a newer version than I accepted, then the web client asks me to accept it, and only that, before I continue. Earlier acceptances are kept.
- The landing view greets me by my display name.
- The public website gains placeholder terms and privacy pages, each showing the version the API's configuration names as current.

Notes:

- The personal team is hidden: no screen shows or names it.
- Submitting is the SPA's first call that changes state, so this story gets a token from `/bff/antiforgery-token`, and sends it in the `X-XSRF-TOKEN` header, through the API client, asking for a new one on an `invalidAntiforgeryToken` problem (see [BFF](engineering/technical-spec.md#back-end)).
- Users, attestations, and acceptances are team-independent, so they have no `team_id`.
- An identity that never joins stays, with no user, until the worker can purge it.

#### 31. Decide every permission through one policy check

As a contributing developer, I want each request's team resolved in one place, and each permission decided by one policy check, so that roles, sharing, and per-resource permissions can later change in one place.

Acceptance:

- Each signed-in request resolves the team it acts in, and the caller's membership in it, in one place. Until team switching exists, that's the personal team.
- Each operation names the permission it needs, as a resource-shaped scope, such as `business-items:write`, and one policy check decides it from the membership's role.
- Roles are levels, viewer < member < owner, compared by pure functions, with unit tests.
- Given the check refuses, then the API answers with a `403` problem, with a stable `code`.
- The "who am I" operation also returns the resolved team and role, as the working example.

#### 32. Isolate each team's data in the database

As an operator, I want each team's data isolated twice, by the API's queries and by the database, so that one missed filter can't leak another team's data.

Acceptance:

- Each team-owned table has a non-null `team_id`, which each insert takes from the resolved team, never from the request.
- EF Core named query filters limit each query on a team-owned entity to the resolved team. Turning one off takes an explicit call, easy to find in review.
- Row-level security on each team-owned table admits the API's role only to rows of the team set for the transaction, with `SET LOCAL`. Given a query with the filters off, the database still returns only that team's rows, and a test with two teams shows it.
- Given no team is set for the transaction, then the API's role sees no team-owned rows.
- A test fails for a table that has neither `team_id` nor a place on the team-independent allowlist, and for a team-owned table without a policy.
- The vision's open question about team-independent records records the decision: they have no `team_id` column.

Notes:

- Teams and memberships are the first team-owned tables. A team is its own tenant, so its policy compares its own ID.
- Joining ([story 30](#30-join-with-a-name-an-age-attestation-and-the-terms)) creates the team that its own transaction then sets.
- The DB migrator and the seeder connect as the tables' owner, so row-level security doesn't apply to them.

### Abuse protection and demo data

#### 33. Block bots and disposable email before sending any

As an operator, I want bots and disposable addresses turned away before the identity host sends an email, so that signup spam costs neither our deliverability nor fake users (see [Abuse protection](product/product-vision.md#abuse-protection)).

Acceptance:

- The email form carries an ALTCHA proof-of-work challenge, behind `IBotChallenge`, which the server verifies before it sends any email. It shows no puzzle, makes no third-party request, and works with a keyboard and a screen reader.
- Given an address on the `disposable-email-domains` list, when blocking is on, then the form says the address can't be used, and no email is sent. Blocking is on by default, and configurable.
- The challenge's difficulty and the blocking are options, validated at startup.
- Component tests cover a missing challenge, a wrong one, and a blocked domain. The end-to-end journey solves the challenge as a browser would.

Notes:

- Tests lower the challenge's difficulty, rather than turning it off, so the real path stays tested.

#### 34. Seed demo users

As a contributing developer, I want demo users to sign in as, right after `just start`, so that I can try the product without signing up each time.

Acceptance:

- The DB seeder, in `apps/db-seeder`, applies named data sets, defined in C# with the domain types. Its `demo` set has a few users at `example.test` addresses, each with an identity, a personal team, an owner membership, an age attestation, and the current terms' acceptance.
- `just start` runs it after the DB migrator, and before the hosts that use the database.
- Running it again changes nothing, since each record has a stable key and is upserted.
- `just db-seed` reapplies the demo data, and `just db-reset` drops, migrates, and seeds the local databases (see [Database targets](engineering/proposals/repo-terminal-commands.md#database-targets)).
- `CONTRIBUTING.md` lists the demo users, and how to sign in as one through Mailpit.
- A model change that breaks a seed fails the build.

Notes:

- It seeds only locally. Whether `dev` seeds is an [open question](upcoming-epics.md#sign-up-and-businessitems-live) for the live epic.

## The BusinessItem exemplar (local)

The epic's [decisions](upcoming-epics.md#decisions-1) apply to each of its stories, and each story keeps to the vision's [BusinessItem rules](product/product-vision.md#the-businessitem-exemplar).

### Adding and finding

#### 35. Add a BusinessItem

As a user, I want to add a BusinessItem and see it again, with each mistake explained by its field, so that what I save is always valid.

Acceptance:

- From the landing view, I can open `/items/new`, fill in the canonical ID, name, start, end, measure, rank, tier, and notes, save, and see the item at `/items/{canonicalId}`.
- Every field but notes is required. An end before the start, a measure that isn't a decimal, a rank that isn't an integer, a tier other than A, B, or C, and a malformed canonical ID are each an error by its field. The client's Zod schema shows them as I type, and the API's problem `errors` show the same way when the client's check is bypassed.
- A canonical ID or a rank already used by another item in my team is an error by its field, and other items don't shift. That holds under concurrent saves, since the database's unique constraints enforce it.
- The canonical ID can't be changed once the item is saved.
- The item records who created it and when, who last updated it and when, and a coarse label of the device that did, such as "iPhone · Safari".
- The create and read operations are in the `public` OpenAPI document, marked unstable, and `api-client` is generated from both documents.
- Given a user of another team asks for my item, then the API answers `404`, not `403`.
- The demo users have BusinessItems.

Notes:

- Request validation checks shape only; the rules are the domain type's, parsed one step in (see [Back end](engineering/technical-spec.md#back-end)).
- The measure is `numeric` and `decimal`, serialized as a string. Its precision and scale are data-shaped, so choose them deliberately.
- The start and end are shown in the browser's time zone until users can set their own.

#### 36. Save a BusinessItem as a draft

As a user, I want to save an unfinished BusinessItem as a draft, so that I can come back to it without losing what I've entered.

Acceptance:

- Given I mark an item as a draft, then I can save it with required fields empty. Types, formats, uniqueness, and the cross-field rules still apply to what I've filled in.
- Drafts are marked as drafts, in text and not by color alone, wherever items are shown.
- Given I clear the draft flag on an item that's missing required fields, then each is an error by its field.
- The demo data includes drafts.

Notes:

- An empty rank doesn't collide with another draft's.

#### 37. Find BusinessItems by sorting, filtering, and paging

As a user, I want to sort and filter my BusinessItems and page through them, so that I can find an item however many I have.

Acceptance:

- `/items` lists my team's items in an accessible table, with an empty state that links to adding one.
- I can sort by any column, filter by tier, draft, and a range of start dates, and load more with an opaque cursor, in base64url. The API sorts by one or more fields.
- The sort and filters are in the URL's search params, through TanStack Router, so reloading or sharing the URL keeps the view.
- Given items are added while I page, then no page repeats or skips an item, and a test shows it.
- Given a cursor from a different sort or filter, then the API answers with a problem, rather than a wrong page.
- The list operation is in the `public` OpenAPI document.

Notes:

- Keyset cursors need an index for each sort. Choose a default page size, and a maximum, deliberately: they become part of the contract.

### Changing and deleting

#### 38. Edit a BusinessItem

As a user, I want to edit a BusinessItem, so that it stays correct as things change.

Acceptance:

- At `/items/{canonicalId}`, I can edit every field but the canonical ID, with the same validation as adding one, and save.
- Each response carries the item's version as an `ETag`, and each update sends it back as `If-Match`. Given a stale version, then the API answers `412` and changes nothing. Given no `If-Match`, then it answers `428`.
- Each update increments the version, and records who, when, and the device's label.
- The update operation is in the `public` OpenAPI document.

#### 39. Resolve an edit conflict

As a user editing on two devices, I want to see what changed when my save conflicts, and choose what wins, so that I never lose an edit without knowing.

Acceptance:

- Given I save over a newer version, then I see where and when the item changed, such as "Changed on iPhone · Safari at 3:42", in my locale's format.
- **Reload** shows the newer item, keeping my unsaved edits visible beside it.
- **Overwrite** saves my edits over the newer version.
- The message is announced to assistive technology, and focus moves to it.
- The end-to-end journey produces a conflict from two browser contexts, and tries both choices.

Notes:

- "By whom" waits for shared teams, though who changed the item is already recorded.

#### 40. Trash and restore a BusinessItem

As a user, I want a deleted BusinessItem to go to a trash I can restore it from, so that deleting by mistake costs nothing (see [Soft delete and archive](product/product-vision.md#soft-delete-and-archive)).

Acceptance:

- Deleting an item, with `If-Match`, moves it to the trash. It leaves the list, and can't be edited.
- `/items/trash` lists trashed items, with when each was deleted, and restoring one brings it back as it was.
- While an item is in the trash, its canonical ID and rank stay reserved. Adding an item that uses either is an error that says the trashed item holds it.
- The delete and restore operations are in the `public` OpenAPI document.
- The demo data includes trashed items.

Notes:

- Since the trash makes deleting reversible, prefer offering an undo to asking for confirmation.
- Nothing purges the trash until the worker arrives, so the trash view promises no date.

### The recipe

#### 41. Write the recipe for adding a business entity

As a contributing developer, human or agent, I want a recipe for adding a business entity, so that each entity after BusinessItem gets tenancy, validation, concurrency, paging, soft delete, demo data, and tests right the first time.

Acceptance:

- A how-to in `docs/engineering/how-tos/` walks through each layer, pointing to BusinessItem's code as the example: the domain type, the table and its migration, the operations and their OpenAPI document, `api-client`, the web client's pages, the demo data, and the tests at each level.
- [`AGENTS.md`](../AGENTS.md) points to it.
- Someone who didn't write it follows it to add a throwaway entity, on a branch that's never merged, and every gap they find is fixed.

Notes:

- With one entity, what the layers repeat isn't abstracted yet (see [DRY with the Rule of Three](engineering/engineering-principles.md#dry-with-the-rule-of-three)). The recipe says which repetitions to watch for.

## Open questions

- `[question]` **How an API path names a BusinessItem** (story 35). Recommended: its `id`, which never changes, with the web client finding an item for its `/items/{canonicalId}` route through the list's canonical ID filter. The alternative is the canonical ID itself, as the vision allows, which saves that lookup, but would break links if changing a canonical ID ever arrives.
