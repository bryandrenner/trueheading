# Upcoming stories

The stories that deliver the [immediate epics](upcoming-epics.md), in the order they should land, all on a workstation, under `mise start`. The epics say what each delivers and why it comes when it does. This document says how to get there in small, verifiable steps.

So far, only the first epic and the last have their stories. Each epic between them gets its stories here once the one before it is nearly done, starting with [drafts, the trash, and uniqueness](upcoming-epics.md#epic-6-drafts-the-trash-and-uniqueness-local).

## How to read this document

- Each story is one changeset: atomic, verified, and leaving `main` working, with every check passing and `mise start` running everything.
- Each story names who it's for, what they can do once it lands, and the scenarios that show it's done. The consumers are contributing developers (human or agent), operators, visitors, and users: people signed in to the web client. Until [sign-up and BusinessItems go live](upcoming-epics.md#epic-9-sign-up-and-businessitems-live), visitors and users reach the web client only as `mise start` runs it.
- Stories are grouped by epic, and listed in the order they should land. Each names the stories it depends on, and can start once they've landed, so some can run in parallel. Stories 41 and 42 keep the numbers they had when they ended the BusinessItem exemplar, though they now land last.
- Acceptance scenarios describe outcomes, not implementation. Notes record decisions, gotchas, and pointers.
- The plan changes as stories teach us things. When a story lands, move it to [Done](#done), keeping its heading, with a line that summarizes what landed, if its title doesn't. When an epic is done, remove its stories from Done, since the epic's own summary records them, and add the next epic's.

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
- Words each piece of user-facing text as a FormatJS message, with a stable, dotted key and an English `defaultMessage`, and checks each new or changed screen with axe in its component tests.
- Extends the end-to-end journeys, in [apps/web-client-e2e](../apps/web-client-e2e), to cover what it adds for visitors or users.
- Gives each new table in the product's database a `team_id` and a row-level security policy, or a place on the team-independent allowlist, `Tenancy.TeamIndependentTables`.
- Decides each new operation's access through the one policy check, and allows anonymous callers only where the operation says so.
- Gives each new entity demo data, in the DB seeder's `demo` data set.

The conventions that follow `CONTRIBUTING.md`'s [codebase tour](../CONTRIBUTING.md#codebase-tour) say how to do each.

## Epic 5: Account settings (local)

The epic's [decisions](upcoming-epics.md#decisions) apply to each of its stories. Stories 49 and 50 can run in parallel.

### The display name

#### Story 49: Change the display name in place

As a user, I want to change my display name where account settings shows it, so that the product greets me as I want to be called.

Acceptance:

- A pencil button named "Edit display name", beside the name, turns it into a text field that holds the name and has the focus, with **Save** and **Cancel**.
- **Save** stores the name, trimmed, shows it in place, and returns the focus to the pencil. Home's greeting and the user menu use it at once, without a reload.
- A blank name, or one on more than one line, is refused by its field, with joining's message, and nothing changes. The field takes at most 100 characters.
- **Cancel** puts back the saved name.
- With unsaved edits, leaving asks first, and reloading gets the browser's own prompt, as an item's form does.
- An owner, a member, and a viewer can each change their own name, and only their own.
- When two tabs save different names, the last save wins, with no conflict.
- A save that fails says so, and keeps the edit.

Notes:

- The operation joins `getMe` in the `internal` document, in the `RequireJoined` group in the API's [Program.cs](../apps/api/Program.cs), such as `PUT /internal/me/display-name`.
  - It needs a scope of its own in [ProductScopes](../apps/api/Access/Scope.cs), granted to viewers, such as `user:write`. Not `account:…`, since [the README](../README.md#disambiguating-concepts) keeps "account" for UI language.
  - It answers with the caller, as `getMe` does, through `Callers.Describe`, so that the SPA can set `meQuery`'s data. Home, the user menu, in [web-client-shell.tsx](../apps/web-client-spa/src/web-client-shell.tsx), and account settings each read it.
- It parses the name with [DisplayName](../apps/api/Joining/DisplayName.cs), and refuses it by its field with a stable code, such as `invalid`, through `FieldProblems.Of`. Joining's refusal, in [JoinRules.cs](../apps/api/Joining/JoinRules.cs), has no code, so the join page words it whatever's wrong.
- `CurrentMember.User` isn't tracked, since `JoinedUsers.FindJoinedAsync` reads it with `AsNoTracking`, so the update can be an `ExecuteUpdateAsync`, filtered by the user's ID. `users` has no row-level security, so that filter alone keeps a caller to their own row, which an API database test proves.
- Record the last save winning in the [technical spec](engineering/technical-spec.md#conventions-at-one-way-doors)'s concurrency convention, as its exception.
- [icons.tsx](../libs/ui/src/components/icons.tsx)'s `EditIcon` sits before a label, so the `IconButton` needs a standalone pencil, as `NavigationIcon` is. Account settings edits in place, rather than swapping the page for an editor, as an item's page does, and reuses `UnsavedEditsGuard`.
- The DB seeder puts each demo user's display name back on each `mise start` and `mise db-seed`, which suits a demo.

### The email

#### Story 50: Change the email with a code

As a user, I want to change my email to a new address, once I've proven it's mine, so that I sign in, and hear from the product, at the address I use now.

Acceptance:

- **Change**, beside the email in account settings, goes to the identity host's change-email page, which names the current address, and asks for the new one. **Cancel** there goes back to account settings, unchanged.
- The new address gets an email with a 6-digit code. Entering it changes the email, and goes back to account settings, which says that the email is now the new address, and shows it.
- The code is single-use, for 15 minutes, superseded by a newer email, with at most 5 wrong codes, under the same per-address and per-IP limits as signing in.
- An address that another identity has is refused only once it's proven, and nothing changes, so that asking for it says nothing about whether it has an account. The current address is refused at once.
- The user then signs in with the new address. The old address no longer reaches them: proving it starts joining, as any new address does.
- If the identity host's own session has ended, the user proves their current email first.

Notes:

- The BFF's new endpoint, such as `/bff/change-email`, is for a signed-in browser. It challenges with an item in its `AuthenticationProperties`, which a new `OnRedirectToIdentityProvider`, in [UserSession.cs](../apps/web-client/UserSession.cs), turns into a parameter of the authorization request. The callback's `StartSession` gives the session a new `session_id`, so the SPA loads the user again, for a sign-out URL that names it.
- In [OidcEndpoints](../apps/identity/OidcEndpoints.cs)' `AuthorizeAsync`, before it signs the identity in, the parameter turns the browser to the identity SPA's change-email page, whose return URL is the same request without the parameter. The tokens it then issues already carry the store's email.
- `pending_email_changes`, in a new migration, follows [PendingSignIn](../libs/identity-store/PendingSignIn.cs) and its configuration in `IdentityStoreDbContext`, with the identity's ID. Its endpoints follow [EmailSignInEndpoints](../apps/identity/SignIn/EmailSignInEndpoints.cs): JSON only, a cookie that binds the browser, a per-IP rate limiter policy, and secrets from `SignInSecrets`. Its email is a Razor template with a `.resx`, as `SignInEmail` is.
- Changing the email and the username, and their normalized forms, through `UserManager`, renews the identity's security stamp, so refresh the identity host's own sign-in, or it ends at the next validation.
- The [debt](engineering/debt.md#a-sign-in-request-holds-a-transaction-while-it-sends-the-email) of a sign-in request that holds a transaction while it sends its email applies to a change too, if it's built the same way. Extend that entry.
- Reseeding puts a demo identity's email back, and refuses to run if another identity has the demo address by then, which `mise db-reset` fixes.
- The end-to-end support's [mailpit.ts](../apps/web-client-e2e/src/support/mailpit.ts) reads only sign-in emails, so it reads a change email too.

#### Story 51: Change the email with a link

As a user, I want to prove my new email by opening the link in the email, so that I needn't copy a code.

Depends on [story 50](#story-50-change-the-email-with-a-code).

Acceptance:

- The change email has a link too. Its page asks the user to confirm the change to the new address before making it, so that an email scanner can't use the link up.
- Confirming, in the browser that asked, changes the email, and goes back to account settings, as the code does.
- Confirming, in another browser, makes the change there, and says so. The tab that asked goes back to account settings once it sees the change made.
- A link that's been used, has expired, or has been superseded says so.

Notes:

- Its page follows [sign-in-link-page.tsx](../apps/identity-spa/src/pages/sign-in-link-page.tsx), with the token in the URL's fragment.
- Nothing polls today. The tab that asked can check the change's status every few seconds, through the cookie that binds the browser.

#### Story 52: Tell the old address of an email change

As a user, I want my old address told when my email changes, so that I notice a change that I didn't make.

Depends on [story 50](#story-50-change-the-email-with-a-code).

Acceptance:

- Once the email changes, the old address gets an email saying that it changed, to which address, and when.
- If that email can't be sent, the change stands, and a warning is logged.

Notes:

- Its undo link waits for [account security](upcoming-epics.md#epic-11-account-security), and sending it through the outbox for [events, audit, and background work](upcoming-epics.md#epic-12-events-audit-and-background-work).

#### Story 53: Show a changed email in every session

As a user signed in on several devices, I want each to show my new email, so that none shows an address I've left.

Depends on [story 50](#story-50-change-the-email-with-a-code).

Acceptance:

- After a change in one browser, account settings in another shows the new address within an access token's lifetime, without signing in again.

Notes:

- `ApiAccessToken.AttachAsync`, in [ApiAccessToken.cs](../apps/web-client/ApiAccessToken.cs), signs the session in again with its first claims. Take `email` from the refreshed ID token, once it's validated, and keep that ID token, so that signing out names the current one.
- The BFF's tests' `StandInIdentityProvider` sends the first ID token again on a refresh, so it issues a new one.
- Only an API call refreshes the tokens, so account settings loads the user after one, such as `getMe`.

## Epic 8: The local demo

The epic's [decisions](upcoming-epics.md#decisions-3) apply to each of its stories.

### The demo and the recipe

#### Story 41: Prove the local demo from a fresh clone

As a contributing developer, I want to get from a fresh clone to a demo of the product on my own workstation by following `CONTRIBUTING.md`, so that the demo works on any contributor's machine, not only on the one it was built on.

Depends on every story of the epics before it.

Acceptance:

- Someone who didn't write `CONTRIBUTING.md` follows it on a clean workstation, from cloning to `mise start`, without the tools that only deploying needs, and every gap they find is fixed.
- They sign in as a demo user through Mailpit, and show each of the local epics' user outcomes, from [web client polish](upcoming-epics.md#epic-4-web-client-polish-local) to [subitems](upcoming-epics.md#outcomes-2): adding, finding, editing, and saving drafts of business items and subitems, resolving a conflict, trashing and restoring them, restoring one as a draft, and changing their display name and their email.
- `CONTRIBUTING.md` has a short demo walkthrough: which demo user to sign in as, and how to show each outcome, such as a conflict, from two tabs, and an email change, through Mailpit.
- After a demo, `mise db-reset` returns the local system to its demo data.

Notes:

- The setup is tuned for macOS, so prove it there first. A gap found on Linux is fixed too, or listed in `CONTRIBUTING.md` as a rough edge.

#### Story 42: Write the recipe for adding a business entity

As a contributing developer, human or agent, I want a recipe for adding a business entity, or a child of one, so that each entity after BusinessItem and Subitem gets tenancy, validation, concurrency, paging, drafts, the trash, demo data, and tests right the first time.

Depends on every story of the epics before it.

Acceptance:

- A how-to in `docs/engineering/how-tos/` walks through each layer, pointing to BusinessItem's code as its example of an entity, and Subitem's as its example of a child:
  - The domain type.
  - The table and its migration, with its partial unique indexes, and, for a child, its composite foreign key and its cascade.
  - The operations and their OpenAPI document, and `api-client`.
  - The web client's pages, their paths under the `~` control root, and their link in the app shell's navigation, in [web-client-shell.tsx](../apps/web-client-spa/src/web-client-shell.tsx).
  - The demo data, and the tests at each level.
- [`AGENTS.md`](../AGENTS.md) points to it.
- Someone who didn't write it follows it to add a throwaway entity, on a branch that's never merged, and every gap they find is fixed.

Notes:

- With two entities, what the layers repeat isn't abstracted yet (see [DRY with the Rule of Three](engineering/engineering-principles.md#dry-with-the-rule-of-three)). The recipe names each repetition, so that the third entity can abstract it.

## Done

No story has landed since [web client polish](upcoming-epics.md#epic-4-web-client-polish-local) was done.
