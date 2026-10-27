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
- The plan changes as stories teach us things. When a story lands, trim its section to one line that links its pull request. When the epic is done, replace this document's stories with the next epic's.

### Changes from the suggested changesets

- **The agent instruction file comes first,** not last. Agents will implement much of this epic, and the file is cheap. It points to `CONTRIBUTING.md`, so it grows as that does.
- **A spike comes before the workspace.** It tests `@nx/dotnet`, the riskiest choice, before anything depends on it.
- **Secret and vulnerability scanning moves to changeset 1,** ahead of the rest of the supply chain. Infrastructure work brings real credentials near the repository from story 9 on.
- **The AppHost and `npm start` move to changeset 1,** from changeset 2, so the .NET solution's first project does something.
- **The API reaches `dev` before the web client,** so each later changeset adds one thing to a working deployment.
- **The database is provisioned before any code uses it,** and the API's database health check lands after the migrator, so no rollout fails for want of a database.
- **A close-out story** checks the epic's [done when](upcoming-epics.md#done-when) list from a fresh clone.

## Every story

Besides its own acceptance scenarios, each story:

- Updates tests for what it changes, and passes all checks, with warnings treated as errors in CI. Once deployment exists ([story 12](#12-publish-the-homepage-on-every-merge)), it reaches `dev` on merge.
- Updates `CONTRIBUTING.md` wherever it changes setup, commands, deployables, instances, the codebase tour, or gotchas.
- Updates the [technical spec](technical-spec.md) if it changes a decision recorded there.
- Registers each new host in the Aspire AppHost, and adds VS Code configurations to debug the host and to run it without debugging.
- Makes each new test suite runnable through Nx, with VS Code configurations to debug the suite and a focused test.
- Puts each check in the right command. `npm test` runs static analysis and the tests that start no container or browser. `npm run ci` runs everything.
- Tags each new image with the full commit SHA, scans it with OSV-Scanner, and adds it to the deploy workflow once there is one.
- Defines infrastructure only in OpenTofu, so that applying twice changes nothing the second time.
- Keeps secrets out of the repository. Locally, they live in .NET user secrets or a git-ignored `.env` file; in `dev`, in Secrets Manager.

## The sequence

| #   | Story                                                                                                         | For                                | Depends on |
| --- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------- |
| 1   | [Point agents to the docs](#1-point-agents-to-the-docs)                                                       | Contributing agents                | —          |
| 2   | [Spike the Nx .NET plugin](#2-spike-the-nx-net-plugin)                                                        | Contributing developers            | —          |
| 3   | [Run the checks through Nx](#3-run-the-checks-through-nx)                                                     | Contributing developers            | 2          |
| 4   | [Verify every pull request in CI](#4-verify-every-pull-request-in-ci)                                         | Contributing developers            | 3          |
| 5   | [Scan for leaked secrets and vulnerable dependencies](#5-scan-for-leaked-secrets-and-vulnerable-dependencies) | Operators                          | 4          |
| 6   | [Build .NET strictly and start it with one command](#6-build-net-strictly-and-start-it-with-one-command)      | Contributing developers            | 2, 4       |
| 7   | [Run the placeholder homepage locally](#7-run-the-placeholder-homepage-locally)                               | Contributing developers            | 6          |
| 8   | [Package the homepage as an image](#8-package-the-homepage-as-an-image)                                       | Operators                          | 5, 7       |
| 9   | [Bootstrap the infrastructure](#9-bootstrap-the-infrastructure)                                               | Operators                          | —          |
| 10  | [Delegate the base domain to Route 53](#10-delegate-the-base-domain-to-route-53)                              | Operators                          | 9          |
| 11  | [Stand up the dev environment](#11-stand-up-the-dev-environment)                                              | Operators                          | 10         |
| 12  | [Publish the homepage on every merge](#12-publish-the-homepage-on-every-merge)                                | Visitors, operators                | 8, 11      |
| 13  | [Rate-limit each IP at the edge](#13-rate-limit-each-ip-at-the-edge)                                          | Operators                          | 11         |
| 14  | [Run the API locally on service defaults](#14-run-the-api-locally-on-service-defaults)                        | Contributing developers            | 6          |
| 15  | [Publish the API's contract](#15-publish-the-apis-contract)                                                   | Contributing developers            | 14         |
| 16  | [Test across hosts](#16-test-across-hosts)                                                                    | Contributing developers            | 14         |
| 17  | [Roll out the API to dev](#17-roll-out-the-api-to-dev)                                                        | Operators                          | 12, 14     |
| 18  | [Provision the dev database](#18-provision-the-dev-database)                                                  | Operators                          | 11         |
| 19  | [Migrate before every start and rollout](#19-migrate-before-every-start-and-rollout)                          | Contributing developers, operators | 17, 18     |
| 20  | [Cover the database in the API's health](#20-cover-the-database-in-the-apis-health)                           | Operators                          | 19         |
| 21  | [Share accessible UI components](#21-share-accessible-ui-components)                                          | Contributing developers            | 3          |
| 22  | [Serve the web client locally](#22-serve-the-web-client-locally)                                              | Contributing developers            | 14, 21     |
| 23  | [Show API content through the BFF](#23-show-api-content-through-the-bff)                                      | Visitors                           | 15, 22     |
| 24  | [Test the journey end to end](#24-test-the-journey-end-to-end)                                                | Contributing developers            | 23         |
| 25  | [Publish the web client](#25-publish-the-web-client)                                                          | Visitors, operators                | 17, 19, 24 |
| 26  | [Run the Grafana stack in dev](#26-run-the-grafana-stack-in-dev)                                              | Operators                          | 18         |
| 27  | [Follow a request across hosts in Grafana](#27-follow-a-request-across-hosts-in-grafana)                      | Operators                          | 25, 26     |
| 28  | [Flag breaking changes to the public API](#28-flag-breaking-changes-to-the-public-api)                        | Contributing developers            | 4, 15      |
| 29  | [Keep dependencies current](#29-keep-dependencies-current)                                                    | Contributing developers            | 4          |
| 30  | [Prove the epic from a fresh clone](#30-prove-the-epic-from-a-fresh-clone)                                    | Contributing developers, operators | All        |

## Workspace and CI

### 1. Point agents to the docs

As a contributing agent, I want an instruction file that points me to the repository's docs and commands, so that I start from the same source as human contributors.

Acceptance:

- `AGENTS.md`, at the repository's root, points to `README.md`, `CONTRIBUTING.md`, and the documents in `docs/`, and says which to read for what. It names the commands rather than restating how they work.
- Tool-specific instruction files, such as `CLAUDE.md`, only import or point to `AGENTS.md`.
- Given a new agent session with no other context, when it's asked how to run the checks, then it answers from `CONTRIBUTING.md`, by way of `AGENTS.md`.

Notes:

- One source, with pointers (see [Agent-ready by default](engineering-principles.md#agent-ready-by-default)). Later stories update `CONTRIBUTING.md`, not this file, unless a new doc needs a pointer.

### 2. Spike the Nx .NET plugin

As a contributing developer, I want the young `@nx/dotnet` plugin tested against this repository's needs before anything depends on it, so that switching away stays cheap if it falls short.

Acceptance:

- A throwaway branch shows whether `@nx/dotnet`, over npm workspaces, can:
  - infer build and test targets for a `.slnx` solution that uses Central Package Management
  - cache those targets locally, and rerun only what a change affects
  - order a JavaScript target after a .NET one, as generating `api-client` will follow generating the API's OpenAPI documents
  - run the Aspire AppHost as a long-running target
- The finding is recorded in the technical spec: keep the plugin (noting any workarounds), or take the exit path, Nx targets that wrap the `dotnet` CLI (see [Accepted risks](technical-spec.md#accepted-risks)).

Notes:

- Time-box it. The spike's code is thrown away, and later stories rebuild what's kept, test-first (see [Test-driven development](engineering-principles.md#test-driven-development)).

### 3. Run the checks through Nx

As a contributing developer, I want `npm test` and `npm run ci` to run through Nx, so that the checks run the same way locally and in CI, and unchanged work replays from the cache.

Acceptance:

- When I run `npm test`, then Nx runs the quick checks: typechecking, ESLint, and markdownlint-cli2.
- When I run `npm run ci`, then Nx runs all checks, and ESLint fails on any warning.
- When I run either again with no changes, then the results replay from the local Nx cache.
- The existing docs pass markdownlint-cli2. Rules that conflict with Prettier, such as line length, are turned off, and any other disabled rule states its reason.

Notes:

- Local cache only; no Nx Cloud. Prettier keeps formatting on commit through lint-staged.

### 4. Verify every pull request in CI

As a contributing developer, I want every pull request and every commit on `main` checked automatically, so that `main` stays releasable without anyone remembering to run the checks.

Acceptance:

- When a pull request is opened or updated, then a GitHub Actions workflow runs `npm run ci` and reports the result on the pull request.
- When a commit lands on `main`, then the same workflow runs on it.
- The workflow uses the Node.js version from `.nvmrc`, installs from the lockfile with `npm ci`, and only calls npm scripts and Nx targets.
- Every action is pinned by commit SHA.
- `CONTRIBUTING.md` documents requiring the check in branch protection: a one-time, manual repository setting.

Notes:

- Keeping build logic out of the workflow keeps it portable to Forgejo Actions or Woodpecker (see [Infrastructure and delivery](technical-spec.md#infrastructure-and-delivery)).

### 5. Scan for leaked secrets and vulnerable dependencies

As an operator, I want each pull request scanned for secrets and for dependencies with known vulnerabilities, so that neither reaches `main`.

Acceptance:

- Given a pull request that adds something shaped like a secret, such as an AWS access key, when CI runs, then gitleaks fails the check and names the file and line.
- Given a lockfile with a known-vulnerable dependency, when CI runs, then OSV-Scanner fails the check and names the package and the advisory.
- Both scans are Nx targets, so a contributor can run them locally.
- `CONTRIBUTING.md` says how to handle a false positive: an allowlist entry with a stated reason, never a disabled scan.
- `CONTRIBUTING.md` documents turning on GitHub push protection: a one-time, manual repository setting.

Notes:

- Moved forward from the supply chain changeset, so scanning is in place before the [infrastructure bootstrap](#9-bootstrap-the-infrastructure).
- Images join the scan as they appear (see [Every story](#every-story)).

### 6. Build .NET strictly and start it with one command

As a contributing developer, I want the .NET solution's strictness and formatting in place before its first real code, and `npm start` to run the local system, so that every later host starts strict and starts the same way.

Acceptance:

- Given a fresh clone, with the prerequisites in `CONTRIBUTING.md` installed (the .NET SDK, and an OCI runtime such as Podman), when I run `npm start`, then the Aspire AppHost starts, and prints the Aspire dashboard's URL.
- The `.slnx` solution uses Central Package Management and NuGet lock files. `Directory.Build.props` sets `Nullable`, `AnalysisLevel` to `latest-recommended`, and `EnforceCodeStyleInBuild`.
- Given a change that introduces a compiler or analyzer warning, when CI runs, then the build fails. Locally, it stays a warning, so it doesn't block the inner loop.
- When I commit a C# file, then CSharpier formats it, through lint-staged.
- `npm test` and `npm run ci` build the solution through Nx, using whatever the [spike](#2-spike-the-nx-net-plugin) settled on.
- Names follow the [naming convention](technical-spec.md#conventions-at-one-way-doors): the `StarterRepository.AppHost` project, and the `app-host` Nx project.

Notes:

- The AppHost moves here from the homepage changeset, so the solution's first project does something.
- This story settles the directory layout and records it in the codebase tour (see [Open questions](#open-questions)).

## Placeholder homepage

### 7. Run the placeholder homepage locally

As a contributing developer, I want the public website's placeholder homepage running under `npm start`, so that the first deployable exists before there's anywhere to deploy it.

Acceptance:

- When I run `npm start`, then the AppHost starts the Astro dev server, and the homepage shows the product's name, the B2C Starter Repository.
- When I edit the page, then the browser reloads it.
- An Nx build target produces the static site, and `npm run ci` runs it.
- The page is semantic HTML: a `lang` attribute, a title, a `main` landmark, and one top-level heading.

Notes:

- One plain Astro page. Starlight arrives with the help center, in the [public website epic](upcoming-epics.md#public-website-and-help-center).
- Automated accessibility checks of this page arrive with the [end-to-end test](#24-test-the-journey-end-to-end).

### 8. Package the homepage as an image

As an operator, I want the homepage built into an OCI image that runs unprivileged, so that it can be deployed like every other deployable.

Acceptance:

- An Nx target builds the image from a `Containerfile` on `nginx-unprivileged`, with any OCI builder, and tags it with the full commit SHA.
- When the image runs, then nginx runs as a non-root user and serves the page with restrictive security headers, including a Content Security Policy.
- CI builds the image on every pull request, and OSV-Scanner scans it.

## First deployment

### 9. Bootstrap the infrastructure

As an operator, I want the OpenTofu state backend and CI's AWS access created by a documented bootstrap, so that the infrastructure can be rebuilt from nothing, and CI never holds long-lived keys.

Acceptance:

- Given an empty AWS account for `dev`, when I follow the bootstrap docs, then an S3 bucket holds OpenTofu state, with native locking and client-side state encryption.
- An IAM role trusts GitHub's OIDC provider for this repository only, deploys only from `main`, and grants only what deployment needs.
- When I run the bootstrap again, then nothing changes.
- `tofu fmt`, `tofu validate`, and TFLint run in `npm run ci`.

Notes:

- Creating the AWS account is a manual prerequisite, documented with the bootstrap.
- The bootstrap's own state starts local, then moves into the bucket it creates.
- The role's permissions grow with each story that needs more, rather than starting broad.

### 10. Delegate the base domain to Route 53

As an operator, I want `b2cstarter.drenner.tech` served from a Route 53 zone, with a validated certificate, so that every host can be reached over HTTPS under one base domain.

Acceptance:

- The base domain is an OpenTofu variable. No hostname is hard-coded.
- When OpenTofu applies, then a Route 53 hosted zone exists for the base domain, and its four name servers are an output.
- When I follow the documented manual step, adding those name servers as `NS` records for `b2cstarter` in Cloudflare, then `dig NS b2cstarter.drenner.tech` returns the Route 53 name servers.
- An ACM certificate covering the apex and its subdomains (`*.b2cstarter.drenner.tech`) is issued, validated through DNS records in the zone.

Notes:

- Do this early: delegation can take a while to propagate. The wildcard covers `app.` and `grafana.` now, and `auth.`, `api.`, and `staff.` later (see [Hostnames](technical-spec.md#conventions-at-one-way-doors)).

### 11. Stand up the dev environment

As an operator, I want the `dev` environment's network, cluster, registry, and load balancer defined in OpenTofu, so that deployables have somewhere to run.

Acceptance:

- When OpenTofu applies, then `dev` has a VPC with private subnets for tasks, an ECS cluster on Fargate, an ECR repository per deployable with immutable tags, and an ALB with an HTTPS listener using the certificate.
- HTTP redirects to HTTPS. A request for an unknown host gets a `404` from the ALB.
- Resource names use the `starter-repository` prefix.
- `CONTRIBUTING.md` gains an instances section, listing `dev`, its base URI, and how to apply infrastructure changes.

Notes:

- Tasks in private subnets reach ECR and Secrets Manager through one NAT gateway, rather than one per availability zone, to keep the fixed cost of `dev` down. Production's resilience is a question for [launch readiness](upcoming-epics.md#launch-readiness).

### 12. Publish the homepage on every merge

As a visitor, I want to see the placeholder homepage at `https://b2cstarter.drenner.tech`. As an operator, I want each merge to reach `dev` with no manual steps.

Acceptance:

- When a commit lands on `main` and its checks pass, then a deploy workflow builds the homepage image, pushes it to ECR tagged with the commit's full SHA, registers a task definition, updates the ECS service, and waits until the service is stable.
- Then `https://b2cstarter.drenner.tech` serves the placeholder homepage.
- After the rollout, a smoke check requests the homepage, and fails the workflow unless the page comes back.
- When a rollout doesn't stabilize, then ECS rolls back to the previous version, which keeps serving, and the workflow fails.
- When the workflow runs again for the same commit, then nothing changes.
- Each step is an Nx target using the AWS CLI, authenticated through the OIDC role.

Notes:

- This is the epic's "visible early" milestone.
- The smoke check is a plain HTTP request until the [web client is published](#25-publish-the-web-client), when the Playwright test replaces it.

### 13. Rate-limit each IP at the edge

As an operator, I want AWS WAF to limit requests per IP at the load balancer, so that a single source can't flood `dev` before any in-process limiter exists.

Acceptance:

- A web ACL with a per-IP rate-based rule is attached to the ALB, so it covers every host behind it.
- Given one IP exceeding the limit, then its requests get a `429` until its rate drops, while other IPs are unaffected.
- The limit is an OpenTofu variable, generous by default.
- Verified once against `dev` with a temporarily lowered limit, and the steps are documented.

Notes:

- `[mvp-non-deferrable]` in the vision (see [Abuse protection](product-vision.md#abuse-protection)). Until the Grafana stack exists, blocked requests show in WAF's own metrics.

## API and service defaults

### 14. Run the API locally on service defaults

As a contributing developer, I want the API running under `npm start` on shared service defaults, so that every later .NET host gets telemetry, health checks, consistent errors, and safe headers without setting them up again.

Acceptance:

- When I run `npm start`, then the AppHost starts the API, and its logs, traces, and metrics appear in the Aspire dashboard.
- `GET /alive` reports healthy while the process runs. `GET /health` reports healthy when the API's dependencies are (none yet).
- A request for an unknown route gets a `404` problem details response with a stable `code` and a `traceId`. An unhandled exception gets a `500` problem details response, with no exception message or stack trace.
- Given a required option is missing, when the API starts, then it fails at startup, naming the option.
- Every response carries restrictive security headers.
- Code reads the clock only through an injected `TimeProvider`.
- A unit test and a component test (with `WebApplicationFactory`) serve as working examples to copy. `npm run ci` reports coverage through coverlet.

Notes:

- Minimal APIs with route groups and `TypedResults`, and logs through `[LoggerMessage]` (see [Back end](technical-spec.md#back-end)).
- Coverage is reported, not enforced. It's a signal, not a target (see [Robust coverage per the Test Pyramid](engineering-principles.md#robust-coverage-per-the-test-pyramid)).

### 15. Publish the API's contract

As a contributing developer, I want the API's `public` and `internal` OpenAPI documents generated at build time and committed, so that every contract change shows up in review, and the web client has a contract to generate its client from.

Acceptance:

- A placeholder internal operation, such as a greeting with the server's current time in RFC 3339, appears in the `internal` document and not in `public`. The `public` document exists, with no operations yet.
- When I build, then both documents are regenerated in place.
- Given a change that alters the contract, when its regenerated documents aren't committed, then `npm run ci` fails.
- The placeholder operation has a unit test of its logic, using a fake `TimeProvider`, and a component test of its response.

Notes:

- The [next epic's](upcoming-epics.md#sign-up-sign-in-and-tenancy) authenticated landing view replaces the placeholder operation.

### 16. Test across hosts

As a contributing developer, I want a working cross-host test, so that I have one to copy when a behavior spans hosts.

Acceptance:

- A test using `Aspire.Hosting.Testing` starts the AppHost, calls the API's `/health`, and passes.
- It runs in `npm run ci` and in CI, but not in `npm test`.

Notes:

- It grows to go through the BFF when the [web client calls the API](#23-show-api-content-through-the-bff).

### 17. Roll out the API to dev

As an operator, I want each merge to roll out the API to `dev`, so that every deployable on `main` reaches `dev` the same way, before the web client depends on one.

Acceptance:

- The API image is built by .NET SDK container publishing, on the chiseled `aspnet` image, and runs as non-root.
- When a commit lands on `main`, then the deploy workflow rolls out the API with the same steps and rollback as the homepage.
- The API isn't reachable from the internet. It is reachable from inside `dev`, where the BFF will call it.
- The rollout waits until the API reports healthy.

Notes:

- The public `api.` host arrives with [personal API keys](upcoming-epics.md#personal-api-keys).
- Chiseled images have no shell, so an ECS container health check can't run `curl`. How the rollout learns the API is healthy depends on how the BFF reaches it (see [Open questions](#open-questions)).

## Database

### 18. Provision the dev database

As an operator, I want an RDS for PostgreSQL instance in `dev`, so that the database exists before any code depends on it.

Acceptance:

- When OpenTofu applies, then `dev` has an RDS for PostgreSQL instance, at the latest major that RDS offers in GA, in private subnets, and reachable only from the ECS tasks.
- Its master credentials are generated and kept in Secrets Manager by RDS, never in OpenTofu outputs or the repository.
- Storage is encrypted, and automated backups are on.

Notes:

- Restoring from backup gets tested in [launch readiness](upcoming-epics.md#launch-readiness).

### 19. Migrate before every start and rollout

As a contributing developer, I want schema changes applied automatically, so that each migration ships with the code that needs it. As an operator, I want a failed migration to stop the rollout, so that new code never runs against an old schema.

Acceptance:

- When I run `npm start`, then the AppHost starts PostgreSQL in a container, runs the DB migrator to completion, and only then starts the hosts that use the database.
- The first migration adds the data protection key table, for `PersistKeysToDbContext`.
- When a commit lands on `main`, then the deploy workflow runs the migrator as a one-off ECS task before updating any service.
- Given a migration fails, then the rollout stops, and the previous versions keep serving.
- When the migrator runs twice, then the second run applies nothing.
- `CONTRIBUTING.md` documents adding a migration, and discarding the local database.

Notes:

- Schema changes follow expand-and-contract, so old and new code can run side by side during a rollout (see [Backward compatibility by default](engineering-principles.md#backward-compatibility-by-default)).
- `npm run db:reset` and seeding arrive with the [next epic](upcoming-epics.md#sign-up-sign-in-and-tenancy).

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

As a contributing developer, I want the web client's BFF and SPA running under `npm start`, so that the web client's stack is in place before it calls anything.

Acceptance:

- When I run `npm start`, then the AppHost starts the BFF and the Vite dev server, and the web client's placeholder page loads, with hot reloading.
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
- It runs against the locally started system in `npm run ci` and in CI.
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

- Renovate covers npm, NuGet, container images, OpenTofu providers, and GitHub Actions, updating the actions' pinned SHAs.
- Updates are grouped per ecosystem, and majors arrive in dedicated pull requests.
- The [version constraints](technical-spec.md#version-policy) hold: TypeScript stays on 6.x, PostgreSQL follows RDS's GA major, and xUnit stays on the `xunit.v3` packages.
- Prettier updates arrive alone, since each needs the reformat described in `CONTRIBUTING.md`.
- CI validates Renovate's configuration.

## Close-out

### 30. Prove the epic from a fresh clone

As a contributing developer new to the repository, I want to get from a fresh clone to a running system by following `CONTRIBUTING.md` alone. As an operator, I want the infrastructure proven rebuildable from its bootstrap.

Acceptance:

- Someone who didn't write the docs follows `CONTRIBUTING.md` on a clean machine, and `npm start` reaches a running local system. Every gap they find is fixed in the docs.
- `dev` is destroyed and rebuilt from the documented bootstrap, while it holds nothing worth keeping.
- Each item in the epic's [done when](upcoming-epics.md#done-when) list is checked and holds.
- In `upcoming-epics.md`, the walking skeleton is trimmed to a short summary, and the [next epic](upcoming-epics.md#sign-up-sign-in-and-tenancy) is planned in detail. This document's stories are replaced with the next epic's.

## Open questions

- `[question]` **Directory layout** (story 6). Recommended: Nx's `apps/` and `libs/`, with each .NET test project beside the project it tests, and the OpenTofu code in `infra/`. Easy to change now; harder once paths spread through workflows and docs.
- `[question]` **How the BFF reaches the API in `dev`** (story 17). ECS Service Connect adds no load balancer, but the rollout needs another way to see the API's health, since a chiseled image can't run a `curl` health check. A private ALB target group gives a real `/health` check, at the cost of more routing. Recommended: Service Connect, with the rollout gated by the post-deploy smoke test.
- `[question]` **The API's database role** (story 20). Row-level security doesn't apply to a table's owner, so the API should connect as a separate, less privileged role than the migrator. It's cheapest to set up before the next epic adds tenancy. Recommended: the migrator creates the role idempotently, with its password in Secrets Manager. RDS IAM authentication would avoid the password, but ties the API to AWS.
- `[question]` **Who applies infrastructure changes** (story 9). Recommended for this epic: an operator, from the command line, following the docs, while CI checks formatting and validity. Planning on pull requests and applying on `main` can follow without a redesign (see [Leave the door open to automation](engineering-principles.md#leave-the-door-open-to-automation)).
- `[question]` **Renaming after duplicating**, carried over from the [epic's open questions](upcoming-epics.md#open-questions). Not blocking.
