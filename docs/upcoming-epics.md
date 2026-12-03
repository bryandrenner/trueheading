# Upcoming epics

A roadmap-like sequence of the epics that build B2C Starter's MVP, drawn from the [product vision](product/product-vision.md) and the [technical spec](engineering/technical-spec.md). The immediate epics are planned in detail, and end with a demo of the product's core, running on a contributor's workstation. Later epics are only sketched: they're expected to change as earlier epics teach us things, and their order is loose.

- [How to read this document](#how-to-read-this-document)
- [The sequence](#the-sequence)
- [Walking skeleton](#walking-skeleton)
- [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local)
  - [Goal](#goal)
  - [Outcomes](#outcomes)
  - [Decisions](#decisions)
  - [Out of scope](#out-of-scope)
  - [Done when](#done-when)
- [The BusinessItem exemplar (local)](#the-businessitem-exemplar-local)
  - [Goal](#goal-1)
  - [Outcomes](#outcomes-1)
  - [Decisions](#decisions-1)
  - [Out of scope](#out-of-scope-1)
  - [Done when](#done-when-1)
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
  - [Production on AWS](#production-on-aws)
  - [Launch readiness](#launch-readiness)
- [After the MVP](#after-the-mvp)

## How to read this document

- The vision's tags decide what's in the MVP. Each epic delivers the `[mvp]`, `[mvp-non-deferrable]`, `[mvp-seam]`, and `[mvp-restraint]` items in its area. Untagged items wait until [after the MVP](#after-the-mvp).
- Each epic lands as a series of small, working, end-to-end slices (see [Lean](engineering/engineering-principles.md#lean)). `main` keeps working throughout: every check passes, and `mise start` runs everything. Once rollouts resume, with [sign-up and BusinessItems (live)](#sign-up-and-businessitems-live), `main` stays deployable too, and unfinished user-facing work stays behind a feature flag. Until the [feature flag epic](#feature-flags-entitlements-and-the-billing-seam) lands, flags are environment variables.
- Every epic keeps two promises from the walking skeleton on:
  - `mise start` runs everything. A new host is registered in the Aspire AppHost in the same changeset that adds it.
  - Once seeding exists, a new entity gets demo data in the same changeset that adds it.
- Only the immediate epics are planned in detail. When they're nearly done, plan the next one in detail here, and trim each finished one down to a short summary.
- The sequence follows four rules:
  - **Data-shaped one-way doors first.** Anything that must be written correctly from the first row, such as `team_id` or signup attestations, lands before data accumulates. See [One-Way Doors](engineering/engineering-principles.md#one-way-doors).
  - **Outside-in.** Each epic is driven by an outcome a user, staff member, or contributor can see, and builds only the backend that outcome needs.
  - **Dependencies, then value.** An epic that others depend on comes first. Otherwise, order by value.
  - **Local first, then live.** The product's core, through [the BusinessItem exemplar](#the-businessitem-exemplar-local), is built, tried, and demoed on a workstation, under `mise start`, before any more of it is deployed. Its design settles before it carries the cost of new hosts, email delivery, and their secrets, and a demo needs no cloud account. Until then, no story needs `dev`, AWS, or any other cloud service to be done, and none adds infrastructure. The live epic then takes everything to `dev` at once.
    - While the local epics run, nothing is deployed: `dev` is torn down, and the deploy workflow is turned off. The live epic deploys to `dev` again, on Hetzner-based infrastructure that an external repository provides. Bringing it back sooner would take infrastructure work that the live epic does properly, since from [story 29](upcoming-stories.md#29-call-the-api-as-the-signed-in-user) on, the API depends on the identity host.

## The sequence

1. [Walking skeleton](#walking-skeleton) — done
2. [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local) — immediate
3. [The BusinessItem exemplar (local)](#the-businessitem-exemplar-local) — immediate, ending with the local demo
4. [Sign-up and BusinessItems (live)](#sign-up-and-businessitems-live) — the first cloud work since the walking skeleton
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
16. [Production on AWS](#production-on-aws)
17. [Launch readiness](#launch-readiness)

The first five are firm, and nothing that needs a cloud account comes before the fourth. From the sixth on, the order is a suggestion, limited only by the dependencies noted under each epic.

## Walking skeleton

✅ Done: a thin slice through every layer of the stack, with no product features, so that the first feature's pull request is about the feature, not about plumbing.

- `mise start` runs every host on a workstation, under the Aspire AppHost: PostgreSQL, the DB migrator, the API, the web client's BFF and SPA, and the public website. The Aspire dashboard shows a page load as one trace across the BFF and the API.
- `mise verify` and `CI=true mise verify` run every check through Nx, the same way locally and in CI, including scans for leaked secrets and vulnerable dependencies. Each test level but end to end has a working example to copy.
- The [bootstrap](engineering/how-tos/bootstrap.md), the OpenTofu configurations, and the deploy workflow stand up an environment on AWS, serve its placeholder homepage, and migrate and roll out the API from `main`. They're kept for [`prod`](#production-on-aws).

The [codebase tour](../CONTRIBUTING.md#codebase-tour) and the [technical spec](engineering/technical-spec.md) describe what it built. Its remaining work is in the [fast-follow](#walking-skeleton-fast-follow).

## Sign-up, sign-in, and tenancy (local)

### Goal

A person signs up at the locally running web client with an emailed link or code, gets a user, a hidden personal team, and an owner membership, and lands on an authenticated landing view. Every team's data is isolated twice: by the API's queries, and by the database. All of it runs under `mise start`; it goes live with [sign-up and BusinessItems (live)](#sign-up-and-businessitems-live).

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

- Run the identity host and Mailpit under `mise start`, and sign in as a seeded demo user through Mailpit. `mise db-seed` reapplies the demo data, and `mise db-reset` rebuilds the local database from scratch.
- Copy a working example of an authenticated operation, a permission decided by the one policy check, and a team-owned table, with tests that prove one team can't see another's data.
- Run a Playwright test of the sign-up journey, with accessibility checks, and copy it.

### Decisions

Each story records the decisions it implements in the [technical spec](engineering/technical-spec.md) or the [vision](product/product-vision.md).

- **Identity proves the email; the product provisions the user.** The identity host owns sign-in: proving the email, bot protection, disposable-email blocking, and OIDC. On first sign-in, the web client's join step collects the display name, the age attestation, and the terms acceptance, and the API then creates the user, their personal team, and their owner membership in one transaction, keyed by the OIDC `sub`.
  - Why: the identity host stays the boundary for swapping in an external identity provider, and the same step asks again whenever the terms change.
- **Identity's data has its own database,** on the same PostgreSQL server, with its own context in `libs/identity-store`, migrated by the same DB migrator. Product users refer to identities by `sub`, with no foreign key across the two. The product database holds no credentials.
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
| Bot protection and disposable-email blocking on the email form                | [Production on AWS](#production-on-aws)                                 |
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

- After `mise start`, a person signs up at the web client with a new email, using either the link or the code from Mailpit, joins, and sees the landing view greet them by name. They sign out, sign in again, and aren't asked to join again.
- Each signup has its age attestation and its terms and privacy acceptance recorded, with their versions.
- The isolation tests pass: one team's user can't read another team's rows, even with the API's query filters turned off.
- After `mise db-reset`, each demo user can sign in through Mailpit.
- The Playwright test of the sign-up journey passes in `CI=true mise verify` and in CI.

## The BusinessItem exemplar (local)

### Goal

A signed-in user manages BusinessItems in their personal team at the locally running web client, and the codebase gains its reference implementation of a business entity (see [The BusinessItem exemplar](product/product-vision.md#the-businessitem-exemplar)). Its operations are the first in the `public` OpenAPI document.

Why now: every later business entity copies it, and it exercises tenancy, validation, concurrency, paging, and soft delete end to end, before more features depend on them.

It ends with the local demo. From a fresh clone, on a workstation set up without the tools that only deploying needs, someone follows `CONTRIBUTING.md` to `mise start`, signs in as a demo user through Mailpit, and shows each of the users' outcomes below. That's good enough to demo: nothing is deployed, email never leaves the workstation, and nothing turns bots away, since those wait for the [live epic](#sign-up-and-businessitems-live) and [production on AWS](#production-on-aws).

[Upcoming stories](upcoming-stories.md#the-businessitem-exemplar-local) breaks the epic into stories.

### Outcomes

Users:

- Add, view, edit, and delete BusinessItems, with each validation error shown by its field, and save a draft that skips the required-field rules.
- List their BusinessItems, sorted by any column, filtered by tier, draft, and start date, and load more, with the view kept in the URL.
- On saving over a newer version, see where and when the item changed, such as "Changed on iPhone · Safari at 3:42", and choose **Reload**, which keeps their unsaved edits visible, or **Overwrite**.
- Find deleted items in the trash, and restore them.

Contributing developers, human or agent:

- Go from a fresh clone to the demo on their own workstation by following `CONTRIBUTING.md`, and return to the demo data afterwards with `mise db-reset`.
- Sign in as a demo user who already has BusinessItems, including drafts and trashed items.
- Follow a recipe to add a business entity, including its demo data and its tests at each level.

### Decisions

- **Separate pages,** rather than dialogs: the list at `/items`, a new item at `/items/new`, an item at `/items/{canonicalId}`, and the trash at `/items/trash`. Each is linkable, and works on a phone.
- **The list's GUI sorts, filters, and pages,** keeping each in the URL's search params, so that it exercises everything the API offers.
- **Canonical IDs are slug-like:** 1 to 64 letters, digits, `.`, `_`, and `-`, starting with a letter or digit, except `new` and `trash`, in any case, which name the web client's pages. They're unique within a team, ignoring case, and can't be changed. Generated canonical IDs, and changing one, wait until after the MVP, as the vision leaves them untagged.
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
- The Playwright journey covers BusinessItems, and passes in `CI=true mise verify` and in CI.
- Someone who didn't write `CONTRIBUTING.md` follows it from a fresh clone, on a clean workstation, to the demo.
- Someone who didn't write the recipe adds a throwaway entity by following it.

## Later epics

Sketches only. Each will be planned in detail when it's next.

### Sign-up and BusinessItems (live)

People sign up, sign in, and manage BusinessItems in `dev`, which runs on cheaper, Hetzner-based infrastructure that an external repository provides, reachable only over Tailscale. Since no one outside the tailnet can reach it, abuse protection waits for `prod`. Everything the two local epics built reaches `dev`, and each rollout is proven by the end-to-end test. What's specific to AWS waits for [production on AWS](#production-on-aws).

Plan it in detail from the external repository's interface: how it takes images, configuration, secrets, and databases, how hosts are reached and where TLS ends, and what it offers for email and telemetry.

- **Deploy to `dev` on Hetzner.** Each commit on `main` whose checks pass rolls out to `dev`, through what the external repository offers. The DB migrator runs first, and its failure stops the rollout. The first rollout creates `dev`'s databases.
  - CI reaches `dev` over the tailnet, joining it for the length of a job as a tagged, ephemeral node, such as through Tailscale's GitHub Action.
  - Each image is still built once per commit, tagged with its full SHA, and scanned. Choose a registry that `dev` pulls from, such as GHCR, and from which `prod` can later copy the same images into ECR, unchanged, rather than rebuilding them (see [Build once, deploy many](engineering/engineering-principles.md#build-once-deploy-many)).
  - `envs/dev/`, each OpenTofu configuration's `dev.tfvars`, and the deploy workflow hold `dev`'s AWS settings. Move them to `prod`, so that `dev`'s settings describe Hetzner: `git mv envs/dev envs/prod`, and rename each `dev.tfvars` to `prod.tfvars`. Nothing runs on AWS, so the rename destroys nothing. The workflow's `--environment`, role ARN, and smoke test URL change when [production on AWS](#production-on-aws) bootstraps `prod`'s account.
  - Secrets stay out of this repository, in what `dev`'s infrastructure provides for them. What `dev` needs from its infrastructure is asked of the external repository, rather than built here.
- **Publish the web client** at `app.`.
  - The BFF's image includes the SPA's production build.
  - The homepage links to the web client. Its image is built once for every environment, so nginx fills in the link's host at startup from an environment variable, using its templates feature.
  - An antiforgery token or session cookie issued by one instance is accepted by another, because the data protection keys are shared through PostgreSQL. The BFF connects as a role of its own, created as [`DatabaseRole`](../apps/db-migrator/DatabaseRole.cs) creates the API's and the identity host's, with only what it needs.
  - It honors `X-Forwarded-Proto` from the proxy where TLS ends. Without it, the BFF sees plain HTTP, and antiforgery, whose cookie is `Secure` outside Development, refuses every call that changes state.
  - It calls the API at the URL in `Api__Url`, which only hosts inside `dev` can reach.
- **Publish the identity host** at `auth.`, connecting as `b2c_starter_identity` to the identity database that each rollout's DB migrator creates and migrates.
  - Its signing and encryption certificates come from `dev`'s secrets, as `OidcCertificates__Signing` and `OidcCertificates__Encryption`, which it refuses to start without outside Development. Decide how they're made and rotated: OpenIddict publishes every valid signing key, so a new one can be added before the old one is retired.
  - It honors `X-Forwarded-Proto` from the proxy, as the BFF does. OpenIddict otherwise refuses every OIDC request as plain HTTP, and its discovery document names `http://` endpoints. It honors `X-Forwarded-For` too, trusting only that proxy, since its per-IP limit on sign-in emails otherwise counts every visitor as the proxy.
  - `SignIn__PublicUrl`, which sign-in links point to, is `https://auth.` and the base domain.
  - The web client is registered as its OIDC client through `OidcClients__web-client__…` settings, with redirect URIs derived from the base domain, and its secret in `dev`'s secrets.
- **Run each host with an init process** as PID 1, so that a host that fails at startup exits (see [debt](engineering/debt.md)).
- **Deliver sign-in email** to people on the tailnet, as the first question below decides. Real email goes through an SMTP service, from an `Email__SenderAddress` at a domain with DKIM, SPF, and DMARC records. The email library's [`EmailOptions`](../libs/email/EmailOptions.cs) takes no credentials yet, since Mailpit needs none, so add a username and password, which it authenticates with when both are set, and leave `SmtpSecurity` at its default, `StartTls`. If the service has a sandbox, as SES does, ask to leave it at the start of the epic, since that can take days.
- **Prove each rollout end to end.** The Playwright test's base URLs, and how it reads email, become configurable, so that the same test runs against the local system and against `dev`. It runs against `dev` after each rollout, replacing the plain HTTP check, and covers signing up and BusinessItems. A failure fails the workflow.
- `[question]` How the smoke test receives its email in `dev`. Candidates: Mailpit, reachable only over the tailnet, in place of real email, as `mise start` does; a dedicated test mailbox; or receiving mail for a test subdomain.
- `[question]` Whether `dev` seeds demo data. Tenancy hides it from everyone but the demo users, so showing it to visitors would mean publishing a demo user's sign-in.

Depends on both local epics.

### Walking skeleton fast-follow

The walking skeleton's remaining work. Nothing before it depends on it, and the local demo needs none of it, so it comes after the demo. It can run alongside the live epic.

- **Follow a request across hosts in Grafana, in `dev`,** through what `dev`'s infrastructure provides for telemetry. A request for the landing view can be looked up as one trace across the BFF and the API, with its logs linked by trace ID, and each host's request and runtime metrics appear. Telemetry carries no cookies, authorization headers, or other secrets.
- **Flag breaking changes to the public API.** On each pull request, oasdiff compares the `public` document with the base branch's, and fails the check, naming the break. A deliberate break is accepted through a documented, visible override, such as a pull request label. The `internal` document isn't checked, since its producer and consumers deploy together. The comparison is an Nx target, so it runs locally too.
- **Keep dependencies current.**
  - Renovate covers npm, NuGet, container images, OpenTofu providers, GitHub Actions (updating their pinned SHAs), and, once it arrives, the `disposable-email-domains` list. Images include the scanners', pinned by tag and digest in the root `project.json`, and OpenTofu's and TFLint's, pinned the same way in `nx.json`, which need a custom manager.
  - Updates are grouped per ecosystem, majors arrive in dedicated pull requests, and Prettier updates arrive alone, since each needs the reformat described in `CONTRIBUTING.md`. The [version constraints](engineering/technical-spec.md#version-policy) hold. CI validates Renovate's configuration.
- **Catch visual regressions** with Vitest browser-mode screenshots of the UI that the local epics built (see [Testing](engineering/technical-spec.md#testing)).
- `[question]` **Renaming after duplicating.** How a product org replaces the names (namespaces, image prefixes, the base domain) after duplicating the repository: documented steps, or a script. Not blocking.

### Account security

The `[mvp-non-deferrable]` sign-in protections, plus social login (see [Sign-in methods](product/product-vision.md#sign-in-methods) and [User-owned identity](product/product-vision.md#user-owned-identity)).

- Account settings, starting with changing the display name. The web client's [account settings page](../apps/web-client-spa/src/pages/account-settings-page.tsx), at `/account`, already shows it, and the email, read-only.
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

### Production on AWS

`prod` runs on AWS, in its own account, from the bootstrap and OpenTofu configurations that the walking skeleton built, and is promoted to by reusing the images that `dev` already ran. It's the first environment the public can reach, so it brings abuse protection.

- **Bootstrap `prod`'s account** by following [bootstrap.md](engineering/how-tos/bootstrap.md), with `envs/prod/` and each configuration's `prod.tfvars`, on its own base domain. Then remove the [account split plan](engineering/proposals/account-split-plan.md), and the notes that link to it.
- **Promote, never rebuild.** The AWS deploy workflow becomes `prod`'s. It copies the images of the commit it promotes into ECR, unchanged, then migrates the database, and rolls out.
- **Serve the web client and the identity host** at `app.` and `auth.`, through the ALB. Each host's infrastructure goes in its own configuration, beside its code (see [Adding a deployable](engineering/how-tos/infrastructure.md#adding-a-deployable)). With four deployables, consider extracting what they repeat into a module. Each runs as two tasks, and every host's task definition sets `initProcessEnabled`.
- **Narrow the API's reach.** The web client calls the API through the internal load balancer. Narrow that load balancer's ingress from the whole VPC to the web client's security group, with the rule in the web client's configuration, so that it goes when the web client does.
- **Keep secrets in Secrets Manager,** injected by ECS: the identity host's certificates, the web client's OIDC client secret, and the SMTP credentials.
- **Send email through SES:** a domain identity for the base domain, with DKIM, SPF, and DMARC records in Route 53. Leaving SES's sandbox is a request to AWS that can take days, so file it at the start of the epic.
- **Turn away bots and disposable email before sending any,** so that the public sign-in form costs neither deliverability nor fake users (see [Abuse protection](product/product-vision.md#abuse-protection)).
  - The email form carries an ALTCHA proof-of-work challenge, behind `IBotChallenge`, which the identity host verifies before it sends any email. It shows no puzzle, makes no third-party request, and works with a keyboard and a screen reader.
  - An address on the `disposable-email-domains` list can't be used, and gets no email. Blocking is on by default, and configurable. The challenge's difficulty and the blocking are options, validated at startup.
  - Check both in `EmailSignInEndpoints.RequestEmailAsync`, before `EmailSignIn.RequestAsync`, so that neither counts towards the address's limit. A blocked domain answers with a field error on `email`, which the sign-in page shows as it shows an invalid address.
  - Component tests cover a missing challenge, a wrong one, and a blocked domain. They lower the challenge's difficulty, rather than turning it off, so the real path stays tested, and the end-to-end journey solves it as a browser would.
- **Check WAF's limits** against the identity host's unauthenticated endpoints, and tighten them for `auth.` if the per-IP rule alone lets the email form be abused.
- **Run the Grafana stack.**
  - Loki, Tempo, and Mimir run in monolithic mode on the ECS cluster from their upstream images, storing their data in S3, behind an OpenTelemetry Collector gateway that receives OTLP. Retention is set, and S3 lifecycle rules match it.
  - Grafana, at `grafana.` and the base domain, accepts its built-in admin login, with the password from Secrets Manager, until the [staff console](#staff-console) switches it to staff sign-in. Its database is on the RDS instance, and its data sources are provisioned, not clicked together.
  - Each host's task runs an OpenTelemetry Collector sidecar, which forwards the host's OTLP to the gateway.
  - It's built from upstream images, with no project in this repository to live in, so it belongs in `infra/`.

Depends on the live epic.

### Launch readiness

The MVP is safe to put real customers on.

- Backups, and a restore that has actually been tested.
- An accessibility audit of every GUI (see [Accessibility](product/product-vision.md#accessibility)).
- A review of security headers, WAF rules, and secrets.

Depends on production on AWS.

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
