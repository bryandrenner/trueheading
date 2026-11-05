# Upcoming stories

The stories that deliver the immediate epic, the [walking skeleton](upcoming-epics.md#walking-skeleton-immediate), in the order they should land. The epic says what the skeleton is and why it comes first. This document says how to get there in small, verifiable steps.

- [How to read this document](#how-to-read-this-document)
  - [Changes from the suggested changesets](#changes-from-the-suggested-changesets)
- [Every story](#every-story)
- [The sequence](#the-sequence)
- [Workspace and CI](#workspace-and-ci)
- [Placeholder homepage](#placeholder-homepage)
- [First deployment](#first-deployment)
- [API and service defaults](#api-and-service-defaults)
- [Database](#database)
- [Web client](#web-client)
- [Observability](#observability)
- [Supply chain](#supply-chain)
- [Close-out](#close-out)
- [Open questions](#open-questions)

## How to read this document

- Each story is one changeset: atomic, verified, and leaving `main` deployable.
- Each story names who it's for, what they can do once it lands, and the scenarios that show it's done. The consumers are the epic's: contributing developers (human or agent), operators, and visitors. No story needs a signed-in user; sign-in arrives with the [next epic](upcoming-epics.md#sign-up-sign-in-and-tenancy).
- Stories are grouped by the epic's [suggested changesets](upcoming-epics.md#suggested-changesets), and numbered in the recommended order. A story can start once the stories it depends on have landed, so some can run in parallel. For example, the infrastructure (stories 9 to 11) doesn't wait for the homepage (stories 7 and 8).
- Acceptance scenarios describe outcomes, not implementation. Notes record decisions, gotchas, and pointers.
- The plan changes as stories teach us things. When a story lands, mark it "✅ Done" in [the sequence](#the-sequence), and trim its section to one "✅ Done" line that summarizes what landed. When the epic is done, replace this document's stories with the next epic's.

### Changes from the suggested changesets

- **The agent instruction file comes first,** not last. Agents will implement much of this epic, and the file is cheap. It points to `CONTRIBUTING.md`, so it grows as that does.
- **A spike comes before the workspace.** It tests `@nx/dotnet`, the riskiest choice, before anything depends on it.
- **Secret and vulnerability scanning moves to changeset 1,** ahead of the rest of the supply chain. Infrastructure work brings real credentials near the repository from story 9 on.
- **The AppHost and `just run` move to changeset 1,** from changeset 2, so the .NET solution's first project does something.
- **The API reaches `dev` before the web client,** so each later changeset adds one thing to a working deployment.
- **The database is provisioned before any code uses it,** and the API's database health check lands after the migrator, so no rollout fails for want of a database.
- **A close-out story** checks the epic's [done when](upcoming-epics.md#done-when) list from a fresh clone.

## Every story

Besides its own acceptance scenarios, each story:

- Updates tests for what it changes, and passes all checks, with warnings treated as errors in CI. Once deployment exists ([story 12](#12-publish-the-homepage-on-every-merge)), it reaches `dev` on merge.
- Updates `CONTRIBUTING.md` wherever it changes setup, commands, deployables, instances, the codebase tour, or gotchas.
- Updates the [technical spec](engineering/technical-spec.md) if it changes a decision recorded there.
- Registers each new host in the Aspire AppHost, and adds VS Code configurations to debug the host and to run it without debugging.
- Makes each new test suite runnable through Nx, with VS Code configurations to debug the suite and a focused test.
- Puts each check in the right command. `just verify` runs static analysis and the tests that start no container or browser. `CI=true just verify` runs everything.
- Tags each new image with the full commit SHA, scans it with OSV-Scanner, and adds it to the deploy workflow once there is one.
- Defines infrastructure only in OpenTofu, other than what the [bootstrap](engineering/how-tos/bootstrap.md) creates by hand, so that applying twice changes nothing the second time.
- Keeps secrets out of the repository. Locally, they live in each contributor's SOPS-encrypted `envs/<environment>/workstation-secrets.enc.yaml`, which is git-ignored (see [Secrets](../CONTRIBUTING.md#secrets)); in `dev`, in Secrets Manager.
- Until `dev` has its own AWS account, follows the [account split plan's rules](engineering/proposals/account-split-plan.md#rules-until-the-split), so that `dev`'s footprint in the management account stays easy to remove.

## The sequence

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
| 19  | [Migrate before every start and rollout](#19-migrate-before-every-start-and-rollout)                                   | Contributing developers, operators | 17, 18     |
| 20  | [Cover the database in the API's health](#20-cover-the-database-in-the-apis-health)                                    | Operators                          | 19         |
| 21  | [Share accessible UI components](#21-share-accessible-ui-components)                                                   | Contributing developers            | 3          |
| 22  | [Serve the web client locally](#22-serve-the-web-client-locally)                                                       | Contributing developers            | 14, 21     |
| 23  | [Show API content through the BFF](#23-show-api-content-through-the-bff)                                               | Visitors                           | 15, 22     |
| 24  | [Test the journey end to end](#24-test-the-journey-end-to-end)                                                         | Contributing developers            | 23         |
| 25  | [Publish the web client](#25-publish-the-web-client)                                                                   | Visitors, operators                | 17, 19, 24 |
| 26  | [Run the Grafana stack in dev](#26-run-the-grafana-stack-in-dev)                                                       | Operators                          | 18         |
| 27  | [Follow a request across hosts in Grafana](#27-follow-a-request-across-hosts-in-grafana)                               | Operators                          | 25, 26     |
| 28  | [Flag breaking changes to the public API](#28-flag-breaking-changes-to-the-public-api)                                 | Contributing developers            | 4, 15      |
| 29  | [Keep dependencies current](#29-keep-dependencies-current)                                                             | Contributing developers            | 4          |
| 30  | [Prove the epic from a fresh clone](#30-prove-the-epic-from-a-fresh-clone)                                             | Contributing developers, operators | All        |

## Workspace and CI

### 1. Point agents to the docs

✅ Done: [`AGENTS.md`](../AGENTS.md) points agents to the docs, and `CLAUDE.md` imports it.

### 2. Spike the Nx .NET plugin

✅ Done: the plugin is kept, with workarounds that stories 3 and 6 apply (see [Nx and .NET](engineering/technical-spec.md#nx-and-net)).

### 3. Run the checks through Nx

✅ Done: `just verify` and `CI=true just verify` run Nx targets on a root `workspace` project, and unchanged checks replay from the local cache. markdownlint-cli2 was dropped from the plan.

### 4. Verify every pull request in CI

✅ Done: the [CI workflow](../.github/workflows/ci.yml) runs `CI=true just verify` on each pull request and each commit to `main`. Requiring its **Verify** check is a manual step, in [`CONTRIBUTING.md`](../CONTRIBUTING.md#one-time-repository-setup).

### 5. Scan for leaked secrets and vulnerable dependencies

✅ Done: gitleaks and OSV-Scanner run as Nx targets in `CI=true just verify`, from upstream images pinned by digest, with Podman. Turning on push protection is a manual step, in [`CONTRIBUTING.md`](../CONTRIBUTING.md#one-time-repository-setup).

### 6. Build .NET strictly and start it with one command

✅ Done: `just run` runs the Aspire AppHost, the .NET build fails on warnings in CI and `CI=true just verify`, and CSharpier formats on commit. The directory layout, `apps/`, `libs/`, and `infra/`, is in the [codebase tour](../CONTRIBUTING.md#codebase-tour).

## Placeholder homepage

### 7. Run the placeholder homepage locally

✅ Done: `just run` runs the public website's Astro dev server, in [`apps/public-website`](../apps/public-website), and a Vitest test checks the page's semantic HTML. When Astro detects an AI agent, `astro dev` runs in the background unless given `--ignore-lock` (see [`CONTRIBUTING.md`](../CONTRIBUTING.md#uncommon-tasks)).

### 8. Package the homepage as an image

✅ Done: the `image`, `image-test`, and `scan-image` targets build the homepage's image on `nginx-unprivileged`, run it to test its non-root user and security headers, and scan it with OSV-Scanner, in `CI=true just verify`. The build upgrades Alpine's packages and removes curl, so the scan passes without waiting for nginx to republish its image.

## First deployment

### 9. Bootstrap the infrastructure

✅ Done: [`infra/bootstrap`](../infra/bootstrap) creates an environment's deploy role, that only `main` may assume through GitHub's OIDC provider. An operator adds the provider by hand, and the state bucket, with native locking and client-side encryption. [`docs/engineering/how-tos/bootstrap.md`](engineering/how-tos/bootstrap.md) walks through it, and `CI=true just verify` checks it with `tofu test` and TFLint. `dev` lives temporarily in the management account (see the [account split plan](engineering/proposals/account-split-plan.md)).

### 10. Delegate the base domain to Route 53

✅ Done: [`infra/dns`](../infra/dns) creates the Route 53 zone for the base domain, a variable, and outputs its name servers, and an ACM certificate for the base domain and its subdomains, validated through a record in the zone. [`docs/engineering/how-tos/infrastructure.md`](engineering/how-tos/infrastructure.md) walks through delegating the base domain from Cloudflare, and sets out the environment's configurations by lifecycle, in the order they're applied: `dns`, then `network`, `platform`, and `database`.

### 11. Stand up the dev environment

✅ Done: [`infra/network`](../infra/network) creates a VPC across two availability zones, with public and private subnets, one NAT gateway, and a free S3 gateway endpoint for ECR's layers. [`infra/platform`](../infra/platform) creates the ECS cluster on Fargate, an ECR repository with immutable tags for each deployable, named for its image, and an ALB that redirects HTTP to HTTPS and answers an unknown host with a `404`. It also points the base domain and a wildcard for its subdomains at the ALB. `CONTRIBUTING.md` lists the instances, and [`docs/engineering/how-tos/infrastructure.md`](engineering/how-tos/infrastructure.md) walks through applying and checking both.

### 12. Publish the homepage on every merge

✅ Done: the [deploy workflow](../.github/workflows/deploy.yml) runs when CI passes on `main`, or by hand. It runs the `push-image`, `roll-out`, and `smoke-test` Nx targets, which build, test, scan, and push the image, roll it out with the AWS CLI, and request the homepage. [`infra/platform`](../infra/platform) owns the public website's service and its task definition's shape, and a rollout registers a revision with only the image changed. ECS's circuit breaker rolls back a failing rollout, and a rerun for the same commit changes nothing. [`infra/bootstrap`](../infra/bootstrap) grants the deploy role only what those steps need. Tasks log to CloudWatch for 7 days, until the Grafana stack arrives.

### 13. Rate-limit each IP at the edge

✅ Done: [`infra/platform`](../infra/platform)'s WAF web ACL, on the load balancer, answers an IP address with a `429` while it's over `rate_limit_per_ip` requests in 5 minutes, 3,000 by default, across every host. Blocked requests show in WAF's own metrics. [`docs/engineering/how-tos/infrastructure.md`](engineering/how-tos/infrastructure.md#checking-the-per-ip-rate-limit) walks through checking it against `dev` with a lowered limit.

## API and service defaults

### 14. Run the API locally on service defaults

✅ Done: `just run` runs the API, in [`apps/api`](../apps/api), on [`libs/service-defaults`](../libs/service-defaults): OpenTelemetry, `/health` and `/alive`, HTTP resilience, problem details with a stable camelCase `code` and a `traceId`, restrictive security headers, an injected `TimeProvider`, and `AddValidatedOptions`. A host refuses to start without `OTEL_SERVICE_NAME`. The build bans the static clocks, through `BannedSymbols.txt`. A unit test, of the problem codes, and `WebApplicationFactory` component tests, of the API, run in `just verify`, and `CI=true just verify` writes their coverage through `coverlet.MTP`.

### 15. Publish the API's contract

✅ Done: each build of the API writes its `public` and `internal` OpenAPI documents to [`apps/api/openapi`](../apps/api/openapi), and `CI=true just verify`'s `check-openapi` target fails if they differ from what git has. An operation joins a document by its route group's `WithGroupName`. The placeholder internal operation, `GET /internal/greeting`, returns the server's current time in RFC 3339, with no text, since the web client words and localizes the greeting. The generator starts the host, so `AddValidatedOptions` skips validating at startup while it runs.

### 16. Test across hosts

✅ Done: [`apps/app-host-tests`](../apps/app-host-tests) starts the AppHost with `Aspire.Hosting.Testing`, through a shared `AppHostFixture`, and checks the API's `/health`. Its `cross-host-test` target, uncached, runs in `CI=true just verify` but not `just verify`, through a second `@nx/dotnet` plugin entry that renames its `test` target. Tests and the AppHost's health checks call each host's `http` endpoint, since the HTTPS development certificate isn't trusted on Linux, and a `dev-cert` target creates it where it's missing, such as on CI's runners. It grows to go through the BFF when the [web client calls the API](#23-show-api-content-through-the-bff).

### 17. Roll out the API to dev

✅ Done: the API's `image` target publishes it with the .NET SDK, on the chiseled `aspnet` image, pinned by digest, in invariant globalization mode, and running as non-root. [`apps/api-image-tests`](../apps/api-image-tests) runs it with Podman, in its `image-test` target. The deploy workflow rolls it out as it does the homepage. [`infra/platform`](../infra/platform) serves it through an internal ALB, in the private subnets, reachable only from inside the VPC, whose target group checks `/health`, so each rollout waits until the API reports healthy. It has no smoke test, since nothing outside the VPC can reach it. The `scan-image` target moved to Nx's `targetDefaults`.

## Database

### 18. Provision the dev database

✅ Done: [`infra/database`](../infra/database) creates an RDS for PostgreSQL instance, at major 18, in the private subnets, with encrypted storage and 7 days of automated backups. RDS generates its master credentials, and keeps them in Secrets Manager. Its security group admits nothing by itself, so [the API's configuration](../apps/api/infra) adds the rule that lets its tasks in. `just env-down` leaves it up, so its data survives, and with it [`infra/network`](../infra/network), which it keeps in use. So the NAT gateway moved to [`infra/egress`](../infra/egress), which `just env-down` destroys. Restoring from backup gets tested in [launch readiness](upcoming-epics.md#launch-readiness). [`docs/engineering/how-tos/infrastructure.md`](engineering/how-tos/infrastructure.md#6-confirm-that-the-database-is-private-encrypted-and-backed-up) walks through checking it.

### 19. Migrate before every start and rollout

As a contributing developer, I want schema changes applied automatically, so that each migration ships with the code that needs it. As an operator, I want a failed migration to stop the rollout, so that new code never runs against an old schema.

Acceptance:

- When I run `just run`, then the AppHost starts PostgreSQL in a container, runs the DB migrator to completion, and only then starts the hosts that use the database.
- The first migration adds the data protection key table, for `PersistKeysToDbContext`.
- When a commit lands on `main`, then the deploy workflow runs the migrator as a one-off ECS task before updating any service.
- Given a migration fails, then the rollout stops, and the previous versions keep serving.
- When the migrator runs twice, then the second run applies nothing.
- `CONTRIBUTING.md` documents adding a migration, and discarding the local database.

Notes:

- Schema changes follow expand-and-contract, so old and new code can run side by side during a rollout (see [Backward compatibility by default](engineering/engineering-principles.md#backward-compatibility-by-default)).
- `just db reset` and seeding arrive with the [next epic](upcoming-epics.md#sign-up-sign-in-and-tenancy).
- The database's security group admits only what a deployable's configuration adds, so the migrator's task needs a rule of its own, as [the API's](../apps/api/infra/service.tf) has.
- RDS rotates the master password every 7 days by default, in the secret that the `master_user_secret_arn` output of [`infra/database`](../infra/database) names. A one-off task reads it fresh at each start. Don't hand it to a long-running host.
- RDS refuses connections without TLS, so the connection string needs to allow it.

### 20. Cover the database in the API's health

As an operator, I want the API's health check to cover the database, so that a rollout or an operator catches an API that can't reach its data.

Acceptance:

- Given the database is reachable, then `/health` reports healthy. Given it isn't, then `/health` reports unhealthy, while `/alive` stays healthy, so the process isn't restarted for a dependency's outage.
- The API reads its connection string from configuration (Secrets Manager in `dev`), validated at startup.
- A component test with `WebApplicationFactory` and Testcontainers PostgreSQL covers the health check, as a working example of a test against a real database.

Notes:

- The API should connect as a role that isn't the schema's owner, so that the next epic's row-level security applies to it (see [Open questions](#open-questions)).

## Web client

### 21. Share accessible UI components

As a contributing developer, I want a `ui` library with design tokens, a first component, and Storybook, so that every GUI is built from the same accessible parts.

Acceptance:

- Design tokens are CSS custom properties, used through Tailwind CSS.
- One shadcn/ui component on the React Aria base, such as a button, has a story.
- When I start Storybook through Nx, then it shows the component, and `addon-a11y` reports no violations.
- Stories run as tests through `addon-vitest`, and an accessibility violation fails them.
- ESLint gains `eslint-plugin-react-hooks` and `eslint-plugin-jsx-a11y`.

Notes:

- Visual regression screenshots wait for the first real UI.

### 22. Serve the web client locally

As a contributing developer, I want the web client's BFF and SPA running under `just run`, so that the web client's stack is in place before it calls anything.

Acceptance:

- When I run `just run`, then the AppHost starts the BFF and the Vite dev server, and the web client's placeholder page loads, with hot reloading.
- The page uses TanStack Router, a component from `ui`, and a FormatJS message with a stable, dotted key and an English `defaultMessage`.
- React Compiler is on. ESLint gains `@tanstack/eslint-plugin-query`.
- Outside development, the BFF serves the SPA's production build, and unknown client routes fall back to the SPA.
- Responses carry restrictive security headers, including a Content Security Policy. Any relaxation the Vite dev server needs applies in development only.
- A Vitest unit test and a Vitest browser-mode component test serve as working examples to copy.

### 23. Show API content through the BFF

As a visitor, I want the web client's placeholder page to show content from the API, so that the path from browser to BFF to API is proven before features depend on it.

Acceptance:

- The SPA fetches the placeholder operation through the BFF, using TanStack Query and the generated `api-client`. The BFF forwards the call to the API with YARP.
- `api-client` is generated from the committed `internal` document. Given a change to the operation's response, when typechecking runs, then it fails where the SPA uses what changed.
- Given a state-changing request without a valid antiforgery token, then the BFF rejects it, and a component test shows it.
- Given the API is unavailable, then the page shows an accessible error message, not a blank page.
- In the Aspire dashboard, a page load shows one trace spanning the BFF and the API.
- The [cross-host test](#16-test-across-hosts) now goes through the BFF.

### 24. Test the journey end to end

As a contributing developer, I want a Playwright test, with accessibility checks, of both placeholder pages, so that I have an end-to-end example to copy, and a break anywhere in the path fails CI.

Acceptance:

- A Playwright test opens the homepage, then opens the web client and sees the API's content. `@axe-core/playwright` reports no violations on either page.
- It runs against the locally started system in `CI=true just verify` and in CI.
- Its base URLs are configurable, so the same test can run against a deployed environment.

### 25. Publish the web client

As a visitor, I want the web client at `https://app.b2cstarter.drenner.tech`, linked from the homepage. As an operator, I want each rollout proven by the end-to-end test.

Acceptance:

- The BFF image includes the SPA's production build.
- When a commit lands on `main`, then the deploy workflow rolls out the web client, and the ALB routes `app.` to it.
- The homepage links to the web client.
- The web client runs as two tasks. An antiforgery token issued by one is accepted by the other, because the data protection keys are shared through PostgreSQL.
- After each rollout, the Playwright test runs against `dev` as the smoke test, replacing the plain HTTP check, and a failure fails the workflow.

Notes:

- The web client's infrastructure goes in its own configuration, in an `infra/` folder beside its code (see [Adding a deployable](engineering/how-tos/infrastructure.md#adding-a-deployable)). With three deployables, consider extracting what they repeat into a module.
- The BFF calls the API through the internal load balancer, at the `internal_load_balancer_dns_name` output of [the API's configuration](../apps/api/infra). Narrow the internal load balancer's ingress from the whole VPC to the web client's security group: remove the VPC rule from the API's configuration, and add a rule for the web client's security group to the web client's, so that it goes when the web client does.
- The homepage image is built once for every environment, so the link's host can't be baked into the build. nginx can fill it in at startup from an environment variable, using its templates feature.

## Observability

### 26. Run the Grafana stack in dev

As an operator, I want Loki, Tempo, Mimir, and Grafana running in `dev`, so that deployed telemetry has somewhere to go, and someone can look at it.

Acceptance:

- When OpenTofu applies, then Loki, Tempo, and Mimir run in monolithic mode on the ECS cluster from their upstream images, storing their data in S3, behind an OpenTelemetry Collector gateway that receives OTLP.
- `https://grafana.b2cstarter.drenner.tech` accepts Grafana's built-in admin login, with the password from Secrets Manager.
- Grafana's database is on the RDS instance, and its Loki, Tempo, and Mimir data sources are provisioned, not clicked together.
- Retention is set, and S3 lifecycle rules match it.

Notes:

- The [staff console epic](upcoming-epics.md#staff-console) switches Grafana to staff sign-in.

### 27. Follow a request across hosts in Grafana

As an operator, I want each deployed host's logs, traces, and metrics in Grafana, so that I can troubleshoot `dev` without redeploying.

Acceptance:

- Each host's task runs an OpenTelemetry Collector sidecar, which receives the host's OTLP and forwards it to the gateway.
- Given a request for the web client's placeholder page, when I look it up in Grafana, then one trace spans the BFF and the API, and its logs are linked by trace ID.
- Request and runtime metrics for each host appear in Grafana.
- Telemetry carries no cookies, authorization headers, or other secrets.

Notes:

- Until this story, deployed hosts have no OTLP endpoint configured, so they export nothing.

## Supply chain

### 28. Flag breaking changes to the public API

As a contributing developer, I want CI to flag breaking changes to the `public` OpenAPI document, so that every break is deliberate by the time outside consumers depend on it.

Acceptance:

- Given a pull request that removes or renames an operation or a field in the `public` document, when CI runs, then oasdiff compares it with the base branch's document, and fails the check, naming the break.
- A deliberate break is accepted through a documented, visible override, such as a pull request label.
- Changes to the `internal` document aren't checked, since its producer and consumers deploy together.
- The comparison is an Nx target, so a contributor can run it locally.

Notes:

- The `public` document has no operations until the [BusinessItem exemplar](upcoming-epics.md#the-businessitem-exemplar). Wiring the check now makes it routine before it matters.

### 29. Keep dependencies current

As a contributing developer, I want Renovate to open update pull requests, grouped per ecosystem, so that dependencies stay current without anyone tracking them by hand.

Acceptance:

- Renovate covers npm, NuGet, container images, OpenTofu providers, and GitHub Actions, updating the actions' pinned SHAs. Container images include the scanners' images, pinned by tag and digest in the root `project.json`, and the OpenTofu and TFLint images, pinned the same way in `nx.json`, which need a custom manager.
- Updates are grouped per ecosystem, and majors arrive in dedicated pull requests.
- The [version constraints](engineering/technical-spec.md#version-policy) hold: TypeScript stays on 6.x, PostgreSQL follows RDS's GA major, and xUnit stays on the `xunit.v3` packages.
- Prettier updates arrive alone, since each needs the reformat described in `CONTRIBUTING.md`.
- CI validates Renovate's configuration.

## Close-out

### 30. Prove the epic from a fresh clone

As a contributing developer new to the repository, I want to get from a fresh clone to a running system by following `CONTRIBUTING.md` alone. As an operator, I want the infrastructure proven rebuildable from its bootstrap.

Acceptance:

- Someone who didn't write the docs follows `CONTRIBUTING.md` on a clean machine, and `just run` reaches a running local system. Every gap they find is fixed in the docs.
- `dev` is destroyed and rebuilt from the documented bootstrap, while it holds nothing worth keeping.
- Each item in the epic's [done when](upcoming-epics.md#done-when) list is checked and holds.
- In `upcoming-epics.md`, the walking skeleton is trimmed to a short summary, and the [next epic](upcoming-epics.md#sign-up-sign-in-and-tenancy) is planned in detail. This document's stories are replaced with the next epic's.

## Open questions

- `[question]` **The API's database role** (story 20). Row-level security doesn't apply to a table's owner, so the API should connect as a separate, less privileged role than the migrator. It's cheapest to set up before the next epic adds tenancy. Recommended: the migrator creates the role idempotently, with its password in Secrets Manager. RDS IAM authentication would avoid the password, but ties the API to AWS.
- `[question]` **Renaming after duplicating**, carried over from the [epic's open questions](upcoming-epics.md#open-questions). Not blocking.
