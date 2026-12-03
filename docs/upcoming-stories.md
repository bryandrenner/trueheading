# Upcoming stories

The stories that deliver the immediate epics, in the order they should land: [sign-up, sign-in, and tenancy](upcoming-epics.md#sign-up-sign-in-and-tenancy-local), then [the BusinessItem exemplar](upcoming-epics.md#the-businessitem-exemplar-local), both on a workstation, under `mise start`. They reach a demo of the product's core with [story 41](#41-prove-the-local-demo-from-a-fresh-clone). The epics say what each delivers and why it comes when it does. This document says how to get there in small, verifiable steps.

- [How to read this document](#how-to-read-this-document)
- [Every story](#every-story)
- [The sequence](#the-sequence)
- [Sign-up, sign-in, and tenancy (local)](#sign-up-sign-in-and-tenancy-local)
- [The BusinessItem exemplar (local)](#the-businessitem-exemplar-local)

## How to read this document

- Each story is one changeset: atomic, verified, and leaving `main` working, with every check passing and `mise start` running everything.
- Each story names who it's for, what they can do once it lands, and the scenarios that show it's done. The consumers are contributing developers (human or agent), operators, visitors, and, from [story 27](#27-sign-in-to-the-web-client) on, users: people signed in to the web client. Until [sign-up and BusinessItems go live](upcoming-epics.md#sign-up-and-businessitems-live), visitors and users reach the web client only as `mise start` runs it.
- Stories are grouped by epic, and numbered in the recommended order. A story can start once the stories it depends on have landed, so some can run in parallel. For example, the end-to-end test ([story 28](#28-test-the-sign-in-journey-end-to-end)) doesn't hold up calling the API as the signed-in user (story 29).
- Acceptance scenarios describe outcomes, not implementation. Notes record decisions, gotchas, and pointers.
- The plan changes as stories teach us things. When a story lands, mark it "✅ Done" in [the sequence](#the-sequence), and trim its section to one "✅ Done" line that summarizes what landed. When an epic is done, remove its stories, and add the next epic's.

## Every story

Besides its own acceptance scenarios, each story:

- Updates tests for what it changes, and passes all checks, in `CI=true mise verify`, and in CI while it's on, with warnings treated as errors in both.
- Updates `CONTRIBUTING.md` wherever it changes setup, commands, deployables, instances, the codebase tour, or gotchas.
- Updates the [technical spec](engineering/technical-spec.md) if it changes a decision recorded there, and the [vision](product/product-vision.md) if it settles one of its open questions.
- Registers each new host in the Aspire AppHost, and adds VS Code configurations to debug the host and to run it without debugging.
- Makes each new test suite runnable through Nx, with VS Code configurations to debug the suite and a focused test.
- Puts each check in the right command. `mise verify` runs static analysis and the tests that start no container or browser. `CI=true mise verify` runs everything.
- Needs no cloud service, and adds no infrastructure (see [Local first, then live](upcoming-epics.md#how-to-read-this-document)). A new host runs under `mise start`, with no image, until a later epic deploys it. Each existing image still builds, and passes its tests and scan, in `CI=true mise verify`, with stand-ins for any setting that only a deployment would supply, as the identity host's image tests do for its certificates.
- Adds a new migration, rather than changing one that has landed on `main`, since contributors' databases already have it.
- Keeps secrets out of the repository. Under `mise start`, the AppHost generates any that a host needs, as it does each database role's password.

From sign-up on, once the story that sets each one up has landed, each story also:

- Words each piece of user-facing text as a FormatJS message, with a stable, dotted key and an English `defaultMessage`, and checks each new or changed screen with axe in its component tests.
- Extends the end-to-end journey ([story 28](#28-test-the-sign-in-journey-end-to-end)) to cover what it adds for visitors or users.
- Gives each new table a `team_id` and a row-level security policy, or a place on the team-independent allowlist ([story 32](#32-isolate-each-teams-data-in-the-database)).
- Decides each new operation's access through the one policy check, and allows anonymous callers only where the operation says so ([story 31](#31-decide-every-permission-through-one-policy-check)).
- Gives each new entity demo data ([story 34](#34-seed-demo-users)).

## The sequence

Sign-up, sign-in, and tenancy, locally:

| #   | Story                                                                                                                 | For                                | Depends on |
| --- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------- |
| 24  | ✅ Done: [Run the identity host locally](#24-run-the-identity-host-locally)                                           | Contributing developers            | —          |
| 25  | ✅ Done: [Send email locally through Mailpit](#25-send-email-locally-through-mailpit)                                 | Contributing developers            | —          |
| 26a | ✅ Done: [Serve the identity host's sign-in UI](#26a-serve-the-identity-hosts-sign-in-ui)                             | Contributing developers            | 24         |
| 26b | ✅ Done: [Prove an email with a link or a code](#26b-prove-an-email-with-a-link-or-a-code)                            | Visitors                           | 25, 26a    |
| 27  | ✅ Done: [Sign in to the web client](#27-sign-in-to-the-web-client)                                                   | Visitors                           | 26b        |
| 28  | ✅ Done: [Test the sign-in journey end to end](#28-test-the-sign-in-journey-end-to-end)                               | Contributing developers            | 27         |
| 29  | ✅ Done: [Call the API as the signed-in user](#29-call-the-api-as-the-signed-in-user)                                 | Users                              | 27         |
| 30  | ✅ Done: [Join with a name, an age attestation, and the terms](#30-join-with-a-name-an-age-attestation-and-the-terms) | Visitors                           | 29         |
| 31  | ✅ Done: [Decide every permission through one policy check](#31-decide-every-permission-through-one-policy-check)     | Contributing developers            | 30         |
| 32  | ✅ Done: [Isolate each team's data in the database](#32-isolate-each-teams-data-in-the-database)                      | Contributing developers, operators | 30         |
| 34  | ✅ Done: [Seed demo users](#34-seed-demo-users)                                                                       | Contributing developers            | 30         |

The BusinessItem exemplar, locally:

| #   | Story                                                                                                                   | For                     | Depends on     |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------- | -------------- |
| 35  | ✅ Done: [Add a BusinessItem](#35-add-a-businessitem)                                                                   | Users                   | 31, 32, 34     |
| 36  | ✅ Done: [Save a BusinessItem as a draft](#36-save-a-businessitem-as-a-draft)                                           | Users                   | 35             |
| 37  | ✅ Done: [Find BusinessItems by sorting, filtering, and paging](#37-find-businessitems-by-sorting-filtering-and-paging) | Users                   | 35             |
| 38  | ✅ Done: [Edit a BusinessItem](#38-edit-a-businessitem)                                                                 | Users                   | 35             |
| 39  | ✅ Done: [Resolve an edit conflict](#39-resolve-an-edit-conflict)                                                       | Users                   | 38             |
| 40  | [Trash and restore a BusinessItem](#40-trash-and-restore-a-businessitem)                                                | Users                   | 38             |
| 41  | [Prove the local demo from a fresh clone](#41-prove-the-local-demo-from-a-fresh-clone)                                  | Contributing developers | 36, 37, 39, 40 |
| 42  | [Write the recipe for adding a business entity](#42-write-the-recipe-for-adding-a-business-entity)                      | Contributing developers | 36, 37, 39, 40 |

Story 41 is the local demo, but the product can be shown before it: signing in once story 27 lands, signing up and joining once story 30 does, demo users once story 34 does, and BusinessItems a feature at a time from story 35 on.

## Sign-up, sign-in, and tenancy (local)

The epic's [decisions](upcoming-epics.md#decisions) apply to each of its stories.

### Identity and email

#### 24. Run the identity host locally

✅ Done: `mise start` runs the identity host, in [`apps/identity`](../apps/identity), on the service defaults, once the DB migrator has succeeded, connecting as `b2c_starter_identity`, and its `/health` covers its database. The identity database, `b2c_starter_identity`, has its context and migrations in [`libs/identity-store`](../libs/identity-store), renamed from the planned `libs/identity-database`, whose tests' Nx name would have clashed with the identity host's database tests'. The DB migrator creates it if it's missing, migrates it, and creates the identity host's role as it does the API's, through [`DatabaseRole`](../apps/db-migrator/DatabaseRole.cs). Each role can use only its own host's database. OpenIddict publishes discovery and the signing keys, and offers only the authorization code flow, with PKCE and only `S256`, and refresh tokens. OIDC clients are registered from `OidcClients__…` settings as the identity host starts, and the AppHost registers none yet. Outside Development, the identity host refuses to start without its signing and encryption certificates, from `OidcCertificates__…` settings. In `dev`, the DB migrator's task creates and migrates the identity database too, with the identity role's secret in [`infra/database`](../infra/database). The image is built, tested, and scanned in CI, but not rolled out. Its image tests found that a .NET host that fails at startup never exits as PID 1, which the API's image shares (see [debt](engineering/debt.md)).

#### 25. Send email locally through Mailpit

✅ Done: `mise start` runs Mailpit, and the Aspire dashboard links to its inbox. The [email library](../libs/email) sends email with MailKit, through `IEmailSender`, which `AddEmail` registers, with the SMTP server, its encryption, the sender, and a timeout from `Email__…` settings, validated at startup. Encryption requires STARTTLS unless set otherwise, so a host that sends to Mailpit, which offers no TLS, sets it to `None`. Each email is a Razor component deriving from `EmailTemplate<TModel>`, with its copy in a `.resx` beside it, rendered with `HtmlRenderer` inside `EmailLayout`, which declares its language and direction on the document and on the body's container, since some clients drop the `html` element. The template's `Subject` and `PlainText` are abstract, so leaving either out fails the build. If the server refuses the email, can't be reached, or doesn't answer within the timeout, the sender logs a warning with a stable `EventId`, and returns `EmailSendResult.NotSent`, holding a `503` problem whose `code` is `emailNotSent`. Its fast tests drive those failures with a stand-in server, on the loopback interface, and a fake clock. The SMTP tests, in [`libs/email-smtp-tests`](../libs/email-smtp-tests), send an email to Mailpit in a container, and read it back through its API, in a new `smtp-test` target that runs only in `CI=true mise verify`. No host sends email yet.

### Sign-in

#### 26a. Serve the identity host's sign-in UI

✅ Done: the identity host serves its sign-in UI, a React SPA in [`apps/identity-spa`](../apps/identity-spa), built from `ui`, with FormatJS messages and React Compiler on, through [`libs/spa-hosting`](../libs/spa-hosting), which a prerequisite change extracted from the web client's BFF. `mise start` runs its Vite dev server, which the identity host forwards to, hot reload included, and outside Development it serves the production build, with the same restrictive Content Security Policy as the web client. For now, `/sign-in` shows a placeholder. Every path outside the OIDC endpoints' goes to the UI, while an unknown path under `/connect/` or `/.well-known/` stays a `404`. In Development, only what comes from a Vite dev server gets a page's relaxed policy, so that each host's own endpoints keep the restrictive one. The image holds the UI's build, and is built, tested, and scanned in CI, but not rolled out.

#### 26b. Prove an email with a link or a code

✅ Done: at `/sign-in`, a visitor continues with their email, and Mailpit receives an email with a link and a 6-digit code, from [`EmailSignIn`](../apps/identity/SignIn/EmailSignIn.cs), through [`EmailSignInEndpoints`](../apps/identity/SignIn/EmailSignInEndpoints.cs), under `/api/sign-in/`, which take JSON only, so that no form on another site can call them. Each request is a row of [`pending_sign_ins`](../libs/identity-store/PendingSignIn.cs), with hashes of its secrets, and the response is the same whether or not the email has an identity, since the request never looks one up. The link, with its token in the URL's fragment, opens `/sign-in/link`, which signs in the browser that opened it once its owner confirms with "Sign in as …". The code signs in only the browser that asked, through an HttpOnly, `SameSite=Strict` cookie, by whose value the code's hash is keyed. Each works once, for 15 minutes, until a newer email supersedes it, and a code stops working after 5 wrong tries. One address is sent at most 10 emails a day, counted in the database, and one IP may ask for 20 an hour, in process, both set by `SignIn__…` options. An identity is created only once its email is proven, comparing emails after trimming and NFC normalization, ignoring case, which needs ICU, so the identity host moved to the chiseled `-extra` image, and refuses to start without it. Once proven, the browser is signed in with Identity's cookie, and goes to the `ReturnUrl` it came with, if local, or to a "You're signed in" page. Links point to `SignIn__PublicUrl`, never to a request's `Host`. The AppHost points the identity host at Mailpit. `ui` gained a text field, composing the registry's `aria-vega` `input` and `label` in React Aria's `TextField`. In the identity host's database tests, [`IdentityDatabaseFixture`](../apps/identity-database-tests/IdentityDatabaseFixture.cs) signs in as a visitor does, in place of `TestSignIn`.

#### 27. Sign in to the web client

✅ Done: the web client's BFF signs in through the identity host, in [`UserSession`](../apps/web-client/UserSession.cs), with ASP.NET Core's OpenID Connect handler, as the confidential `web-client` client, which the AppHost registers at both of the BFF's endpoints, with a secret it generates. It keeps the tokens in its session cookie, encrypted by data protection, rather than in a server-side store, which would have needed a database for the BFF, and the cookie is HttpOnly, `Secure` outside Development, and `SameSite=Lax`, so that no script can read them, which a component test checks against [a stand-in identity host](../apps/web-client-tests/StandInIdentityProvider.cs). The session lasts until 14 days pass without use, and a request renews its cookie once it's an hour old. The SPA learns who's signed in from `/bff/user`, and each route under its `_signed-in` layout sends a signed-out browser to `/bff/sign-in`, and so to the identity host, which brings it back to the route. The SPA decides, since the BFF serves every route the same page, so the cross-host test follows a signed-out sign-in from the BFF to the identity host's request for an email. The landing view replaces the placeholder page, showing the email and the API's greeting, which story 29 replaces. Signing out goes to `/bff/sign-out`, naming the session's ID, so that another site can't sign anyone out, then to the identity host's new end-session endpoint, which signs its own session out only for an ID token of the identity that's signed in, and lands on `/signed-out`. A callback that fails, as when a sign-in link is opened in another browser, starts signing in again, once, then lands on `/signed-out?signInFailed=true`. The BFF's data protection keys aren't shared yet (see [debt](engineering/debt.md)).

#### 28. Test the sign-in journey end to end

✅ Done: [`apps/web-client-e2e`](../apps/web-client-e2e) holds Playwright tests, run by `npx nx e2e web-client`, in `CI=true mise verify`, and in CI. [`sign-in.test.ts`](../apps/web-client-e2e/src/sign-in.test.ts) opens the homepage, then the web client, continues with a new email, reads the email through Mailpit's API, and signs in with its link in one case, and its code in the other, checking each page with `@axe-core/playwright`, which skips the elements that React Aria leaves in its live region for 7 seconds after announcing, labelled by a button that may be gone. Playwright's `webServer` reuses the system that `mise start` is running, or starts the AppHost, and the AppHost now fixes the homepage's port, 4321, and Mailpit's, 8025, as it does the hosts'. Starting the AppHost through the Aspire CLI stops each other instance, including the cross-host tests', so the end-to-end tests run alone. CI now runs `mise repo-wire` first, as a workstation does, so that .NET trusts the HTTPS development certificate, since story 27's cross-host test of signing in failed in CI, with the BFF refusing the identity host's certificate. CI's job may take 25 minutes.

#### 29. Call the API as the signed-in user

✅ Done: the BFF forwards each call to the API with the user's access token, from the session's cookie, through [`ApiAccessToken`](../apps/web-client/ApiAccessToken.cs), in place of any `Authorization` header from the browser. The identity host's access tokens are now JWTs for the `api` audience, signed but not encrypted, and last five minutes, so once one is within 30 seconds of expiring, the BFF redeems the refresh token through its OIDC backchannel, and reissues the cookie with the new tokens. A refused refresh token ends the session, and the call goes on without a token, while an unreachable identity host gets a `502` problem, and keeps it. The API accepts only those tokens, through OpenIddict's validation and the identity host's discovery, in [`AccessTokens`](../apps/api/AccessTokens.cs), and answers other callers with a `401` problem. Every operation requires a signed-in caller, through `RequireAuthorization`, unless it's marked `AllowAnonymous`, as the service defaults' health endpoints now are, and a test fails for an operation that's neither, while a fallback policy covers every other path, so a signed-out caller gets a `401`, rather than a `404`, for a route that doesn't exist. `/internal/me`, in [`Callers`](../apps/api/Callers.cs), replaces the placeholder greeting, saying who's calling from their token, and the landing view greets them as it says, for the part of the day in the browser's time zone. The API's component tests sign their own access tokens, with [`TestTokens`](../apps/api-tests/TestTokens.cs), and the AppHost starts the API once the identity host is healthy, pointing it at the identity host's `https` endpoint.

### Joining and tenancy

#### 30. Join with a name, an age attestation, and the terms

✅ Done: once signed in for the first time, the web client's join step, behind [`JoinGate`](../apps/web-client-spa/src/join-gate.tsx), asks for a display name, an attestation that the person is at least the minimum age, and acceptance of the terms and of the privacy policy, each linked, in a new tab, to the public website's placeholder `/terms` and `/privacy`, which show the versions in the API's `appsettings.json`, as `Join__…` settings, with the minimum age, 18. The API's [`JoinEndpoints`](../apps/api/Joining/JoinEndpoints.cs) answer `GET /internal/join` with what joining asks, and `POST /internal/join` creates the user, keyed by the OIDC `sub`, their personal team, and their owner membership, with the attestation and both acceptances, in one transaction, or answers a second time with the existing user, creating nothing. Without the attestation, it stores nothing. Accepting a version that's no longer current gets a `409` problem whose `code` is `legalDocumentsChanged`, and a newer version is accepted alone through `POST /internal/legal-acceptances`, keeping earlier acceptances. Until the user has joined and accepted the current versions, each product operation, through `RequireJoined`, answers with a `403` `joinRequired` problem, and a test fails for an operation that doesn't say whether it needs a joined caller. `/internal/me` adds the display name, which the landing view greets by. The tables are `users`, `teams`, `memberships`, and `legal_acceptances`, in [`libs/database`](../libs/database). Display names are trimmed and normalized to NFC, so the API moved to the chiseled `-extra` image, and refuses to start without ICU. The SPA's API client sends each call that changes state with the BFF's antiforgery token, asking for a new one, once, on an `invalidAntiforgeryToken` problem, and `ui` gained a checkbox, composing React Aria's `CheckboxField` and `CheckboxButton`, since the registry's draws its label inside its box. The API's database tests now migrate their database, and sign their own access tokens, as its component tests do. The end-to-end journey joins, signs out, and signs in again without joining, and opens both documents.

#### 31. Decide every permission through one policy check

✅ Done: `RequireJoined`, now in [`ProductAccess`](../apps/api/Access/ProductAccess.cs), resolves the team that each product operation acts in, and the caller's membership in it, through [`Members`](../apps/api/Access/Members.cs), as the team of the user's first membership, which is their personal team until team switching exists, and gives both to the operation as `CurrentMember`, which replaces `CurrentUser`. Each product operation names its permission as a resource-shaped scope from [`ProductScopes`](../apps/api/Access/Scope.cs), each with the lowest role it's granted to, through `RequirePermission`, and a test fails for one that doesn't. The one policy check, [`PolicyCheck`](../apps/api/Access/PolicyCheck.cs), decides through ASP.NET Core's `IAuthorizationService`, with the membership as the resource, so that OpenFGA can join as another handler. A refusal gets a `403` problem whose `code` is `permissionDenied`, naming the scope in `permission`. [`TeamRoles`](../apps/api/Access/TeamRoles.cs) compares roles by explicit levels, rather than the enum's values. `/internal/me`, which needs `team:read`, granted to viewers, and joining's response add the team's ID and the caller's role. The API now writes each enum as a camelCase string, and its OpenAPI documents describe each as one.

#### 32. Isolate each team's data in the database

✅ Done: each team's data is isolated twice. A team-owned entity implements [`ITeamOwned`](../libs/database/Tenancy.cs), with a non-null `team_id`, and [`ProductDbContext`](../libs/database/ProductDbContext.cs) gives each its named query filter, `team`, which limits each query to the team that the context acts in, or finds nothing with none, and a team is its own tenant, filtered by its own ID. Turning the filter off takes `IgnoreQueryFilters([Tenancy.TeamFilter])`. The [`IsolateTeams`](../libs/database/Migrations/20261117144806_IsolateTeams.cs) migration enables row-level security on `teams` and `memberships`, whose policies admit the API's role only to the rows of the team set for the transaction, through `acting_team_id()`, and memberships also to the user's own, in every team, through `acting_user_id()`, so that [`Members`](../apps/api/Access/Members.cs) can find the team before setting it. `ProductDbContext.ActAsync` sets both with `set_config(…, true)`, the parameterized `SET LOCAL`, and refuses to without a transaction, so `RequireJoined` runs each product operation in one, and joining runs in one too, acting in the new team to create it. Each insert takes `team_id` from the resolved team. The team-independent tables, such as `users`, have no `team_id`, and are listed, with why, in `Tenancy.TeamIndependentTables`, which settles the vision's open question. A model test fails for an entity that's neither team-owned nor listed, or a team-owned one without the filter, and a database test does the same for a table, or for a team-owned table without row-level security and a policy. [`ApiDatabaseFixture`](../apps/api-database-tests/ApiDatabaseFixture.cs) now connects the API as its own role, made by the DB migrator's [`DatabaseRole`](../apps/db-migrator/DatabaseRole.cs), and [`TeamIsolationTests`](../apps/api-database-tests/TeamIsolationTests.cs) show, with two teams, that the role sees only the set team's rows with the filters off, none with no team set or once the transaction ends, and can't write another team's.

### Demo data

#### 34. Seed demo users

✅ Done: the DB seeder, in [`apps/db-seeder`](../apps/db-seeder), applies the data sets that `Seed__DataSets` names, each an [`IDataSet`](../apps/db-seeder/DataSets/IDataSet.cs), built with the domain's types, in one transaction for each database. Its `demo` set, [`DemoDataSet`](../apps/db-seeder/DataSets/DemoDataSet.cs), seeds three users at `example.test`, each with an identity whose email is proven, a personal team, an owner membership, an age attestation, and acceptances of the current terms and privacy policy, read from the API's `appsettings.json`, which the seeder's build copies beside it. Each record has a fixed UUIDv7, dated when the demo data is, and each acceptance is keyed by its version, so [`UpsertAsync`](../apps/db-seeder/Upserts.cs) writes only what differs, and a database test shows, by each row's `xmin`, that seeding again writes nothing. It refuses, naming `mise db-reset`, when another identity has a demo user's email. The AppHost runs it as the master user once the DB migrator finishes, and the identity host and the API wait for it. `mise db-seed` runs it again through the Aspire CLI, at the AppHost SDK's version, with `--apphost` and `--non-interactive`, without which the CLI waits for an answer, and waits for a run that started after it asked. `mise db-reset` deletes PostgreSQL's volume once `mise start` has stopped, then starts everything, which creates, migrates, and seeds the databases, rather than dropping them under running hosts, which cache, such as the identity host's OIDC clients. Both are in [`local-database.ts`](../tools/commands/src/local-database.ts). The end-to-end journey signs in as a demo user, and lands on the landing view without joining. `CONTRIBUTING.md` lists the demo users. It seeds only locally, and has no image.

## The BusinessItem exemplar (local)

The epic's [decisions](upcoming-epics.md#decisions-1) apply to each of its stories, and each story keeps to the vision's [BusinessItem rules](product/product-vision.md#the-businessitem-exemplar).

### Adding and finding

#### 35. Add a BusinessItem

✅ Done: from the landing view, a user adds a BusinessItem at `/items/new`, in [`NewBusinessItemPage`](../apps/web-client-spa/src/pages/new-business-item-page.tsx), and sees it at `/items/{canonicalId}`. The `public` document gains `createBusinessItem`, `getBusinessItem`, and `listBusinessItems`, in [`BusinessItemEndpoints`](../apps/api/BusinessItems/BusinessItemEndpoints.cs), needing `business-items:write`, granted to members, and `business-items:read`, to viewers. A path names an item by its `id`, which settles the open question, so the web client finds the item at its route through the list's `canonicalId` filter, which ignores case, and is required until story 37. [`BusinessItemContent`](../libs/database/BusinessItemContent.cs) checks each field, for the API and the DB seeder alike, and each mistake is answered by its field, in a validation problem's `errors`, with a stable code for each in `errorCodes`, through [`FieldProblems`](../apps/api/FieldProblems.cs), which the web client words through FormatJS, as it does its Zod schema's, in [`business-item-form.ts`](../apps/web-client-spa/src/business-item-form.ts), as the user types. A canonical ID ignores case, through an ICU nondeterministic collation, `case_insensitive`, and `new` and `trash` are reserved, since they name the web client's pages. Unique indexes keep each canonical ID and rank to one item in a team, deciding concurrent saves, and a refused save names its field by its index. The measure is `numeric(18, 4)`, answered as text without trailing zeros, and the rank is a whole number from 1, taken as any JSON number, so that a fraction is its field's error, rather than an unreadable request. Each write records who, when, and a coarse device label from the `User-Agent`, through [`DeviceLabels`](../apps/api/BusinessItems/DeviceLabels.cs), which the BFF forwards. `business_items` has its row-level security policy, and check constraints on its tier and its period. The BFF now forwards each public resource's root, which `ApiForwarder` lists, besides `/api/internal/`, and `api-client` generates `public.gen.ts` too. `ui` gained a radio group, a date-time field, composing React Aria's `DateField`, and a multiline text field. Each demo user's team has four BusinessItems. The end-to-end journey adds an item, then is refused its canonical ID and rank for another, and opens a demo user's item.

#### 36. Save a BusinessItem as a draft

✅ Done: at `/items/new`, a user checks **Save as a draft**, and saves an item with only its canonical ID, which a draft still needs, since it names the item's page, and can't be changed. [`BusinessItemContent`](../libs/database/BusinessItemContent.cs) leaves a draft's empty fields out, rather than requiring them, and checks what it has as it checks any item, so types, formats, uniqueness, and the end's rule still apply, and the web client's schema does the same, in [`business-item-form.ts`](../apps/web-client-spa/src/business-item-form.ts). Clearing the flag shows each empty field that's required at once. `createBusinessItem` takes `draft`, which is false when left out, and the API answers each field that a draft leaves out as `null`. The [`AddBusinessItemDrafts`](../libs/database/Migrations/20261202043527_AddBusinessItemDrafts.cs) migration adds `is_draft`, makes the other fields nullable, and adds `ck_business_items_complete`, which keeps every item that isn't a draft complete. Ranks are compared only when given, so drafts without one don't collide, as the unique index's nulls don't. An item's page names a draft "Draft", in text, beside its heading, which falls back to the canonical ID, and shows each field it leaves out as "Not set". A nullable enum no longer puts `null` among the values of its shared OpenAPI schema. Each demo user's team has two drafts, `elm-planter` and `fern-mister`. The end-to-end journey saves a draft, clears the flag to see the required fields, and opens a demo user's draft.

#### 37. Find BusinessItems by sorting, filtering, and paging

✅ Done: at `/items`, which the landing view links to, a user sorts their BusinessItems by any column, filters them by tier, draft, and a range of start dates, and loads more, in [`BusinessItemsPage`](../apps/web-client-spa/src/pages/business-items-page.tsx). The URL's search params keep the sort and the filters, as [`business-item-list.ts`](../apps/web-client-spa/src/business-item-list.ts) reads them, leaving out what it can't. Sorting by one column, then another, keeps the first to break ties, and the filters apply together, once the user says so. The dates are whole days, in the browser's time zone. `listBusinessItems` no longer requires its `canonicalId` filter, and gains `tier`, `draft`, `startFrom`, `startBefore`, `sort`, `limit`, and `cursor`, checked by [`BusinessItemListQuery`](../apps/api/BusinessItems/BusinessItemListQuery.cs), and answers `nextCursor`, as the [technical spec](engineering/technical-spec.md#conventions-at-one-way-doors) says. A page holds 25 items by default, and at most 100. [`BusinessItemCursor`](../apps/api/BusinessItems/BusinessItemCursor.cs) holds the last item's sorted values, rather than a position, so that adding items makes no page repeat or skip one, and a cursor from another sort or filter is refused, with the code `mismatched`. The [`AddBusinessItemSortIndexes`](../libs/database/Migrations/20261202161445_AddBusinessItemSortIndexes.cs) migration adds an index for each field that can be sorted by and didn't have one. `ui` gained a table, from the registry's `aria-vega` style. Each demo user's team now has 30 BusinessItems, so that the list has a second page. The end-to-end journey sorts, filters, and reloads the list, and loads more of a demo user's.

### Changing and deleting

#### 38. Edit a BusinessItem

✅ Done: at `/items/{canonicalId}`, a user presses **Edit**, changes any field but the canonical ID, in place, and saves, then sees the item again, in [`BusinessItemEditor`](../apps/web-client-spa/src/business-item-editor.tsx). It's the form that adds an item, extracted to [`BusinessItemForm`](../apps/web-client-spa/src/business-item-form-view.tsx), with the same validation, and it can set or clear the draft flag. It saves over only the version that editing started from, whatever has been fetched since, and a time that isn't edited is sent as it was. `updateBusinessItem`, `PUT /business-items/{id}`, in the `public` document, replaces every field but the canonical ID, which its body doesn't have. [`BusinessItem.Update`](../libs/database/BusinessItem.cs) increments the version, and records who, when, and the device's label, and the [`AddBusinessItemVersions`](../libs/database/Migrations/20261202170714_AddBusinessItemVersions.cs) migration adds `version`, which is EF's concurrency token, so that the database decides concurrent saves. Adding, reading, and updating an item carry its version as an `ETag`, through [`EntityVersions`](../apps/api/EntityVersions.cs), and each item has its `version` in its body, since the web client finds it through the list. A stale `If-Match` gets a `412`, and none, or `*`, gets a `428`, whose `code` is the new `preconditionRequired`. Until story 39, the web client says that the item changed, keeping what the user entered, and cancelling shows the newer version. The end-to-end journey edits a draft until it's finished.

#### 39. Resolve an edit conflict

✅ Done: when a save is refused as stale, [`BusinessItemEditor`](../apps/web-client-spa/src/business-item-editor.tsx) fetches the newer version through `getBusinessItem`, and [`EditConflict`](../apps/web-client-spa/src/edit-conflict.tsx) says where and when it changed, such as "changed on iPhone · Safari at 3:42 PM", with the time alone when it was today, in the browser's time zone, and the date too otherwise. The message is an alert, and takes the focus. **Reload** fills the form from the newer version, which saving then names, and lists what the user entered in each field they edited, from `editedFields`, in [`UnsavedEdits`](../apps/web-client-spa/src/unsaved-edits.tsx), above the form. **Overwrite** saves what's in the form over the newer version, through the form's `saveWith` handle, so that a field the API refuses still shows by its field. When the newer version can't be fetched, the form says only that the item changed. The API didn't change, and "by whom" waits for shared teams. Overwriting replaces what only the other device changed (see [debt](engineering/debt.md)). The end-to-end journey signs in as the same user in a second browser context, with an iPhone's user agent, and resolves a conflict each way.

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

### The demo and the recipe

#### 41. Prove the local demo from a fresh clone

As a contributing developer, I want to get from a fresh clone to a demo of the product on my own workstation by following `CONTRIBUTING.md`, so that the demo works on any contributor's machine, not only on the one it was built on.

Acceptance:

- Someone who didn't write `CONTRIBUTING.md` follows it on a clean workstation, from cloning to `mise start`, without the tools that only deploying needs, and every gap they find is fixed.
- They sign in as a demo user through Mailpit, and show each of the epic's [user outcomes](upcoming-epics.md#outcomes-1): adding, saving a draft, finding, editing, resolving a conflict, trashing, and restoring.
- `CONTRIBUTING.md` has a short demo walkthrough: which demo user to sign in as, and how to show each outcome, such as a conflict, from two tabs.
- After a demo, `mise db-reset` returns the local system to its demo data.

Notes:

- The setup is tuned for macOS, so prove it there first. A gap found on Linux is fixed too, or listed in `CONTRIBUTING.md` as a rough edge.

#### 42. Write the recipe for adding a business entity

As a contributing developer, human or agent, I want a recipe for adding a business entity, so that each entity after BusinessItem gets tenancy, validation, concurrency, paging, soft delete, demo data, and tests right the first time.

Acceptance:

- A how-to in `docs/engineering/how-tos/` walks through each layer, pointing to BusinessItem's code as the example: the domain type, the table and its migration, the operations and their OpenAPI document, `api-client`, the web client's pages, the demo data, and the tests at each level.
- [`AGENTS.md`](../AGENTS.md) points to it.
- Someone who didn't write it follows it to add a throwaway entity, on a branch that's never merged, and every gap they find is fixed.

Notes:

- With one entity, what the layers repeat isn't abstracted yet (see [DRY with the Rule of Three](engineering/engineering-principles.md#dry-with-the-rule-of-three)). The recipe says which repetitions to watch for.
