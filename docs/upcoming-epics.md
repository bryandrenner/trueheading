# Upcoming epics

A roadmap-like sequence of the epics that build B2C Starter's MVP, drawn from the [product vision](product/product-vision.md) and the [technical spec](engineering/technical-spec.md). The immediate epics are planned in detail, and end with a demo of the product's core, running on a contributor's workstation. Later epics are only sketched: they're expected to change as earlier epics teach us things, and their order is loose.

- [How to read this document](#how-to-read-this-document)
- [The sequence](#the-sequence)
- [1. Walking skeleton](#1-walking-skeleton)
- [2. Sign-up, sign-in, and tenancy (local)](#2-sign-up-sign-in-and-tenancy-local)
- [3. The BusinessItem exemplar (local)](#3-the-businessitem-exemplar-local)
- [4. Web client polish (local)](#4-web-client-polish-local)
  - [Goal](#goal)
  - [Outcomes](#outcomes)
  - [Decisions](#decisions)
  - [Out of scope](#out-of-scope)
  - [Done when](#done-when)
- [5. Account settings (local)](#5-account-settings-local)
  - [Goal](#goal-1)
  - [Outcomes](#outcomes-1)
  - [Decisions](#decisions-1)
  - [Out of scope](#out-of-scope-1)
  - [Done when](#done-when-1)
- [6. Drafts, the trash, and uniqueness (local)](#6-drafts-the-trash-and-uniqueness-local)
  - [Goal](#goal-2)
  - [Outcomes](#outcomes-2)
  - [Decisions](#decisions-2)
  - [Out of scope](#out-of-scope-2)
  - [Done when](#done-when-2)
- [7. Subitems (local)](#7-subitems-local)
  - [Goal](#goal-3)
  - [Outcomes](#outcomes-3)
  - [Decisions](#decisions-3)
  - [Out of scope](#out-of-scope-3)
  - [Done when](#done-when-3)
- [8. The local demo](#8-the-local-demo)
  - [Goal](#goal-4)
  - [Outcomes](#outcomes-4)
  - [Decisions](#decisions-4)
  - [Out of scope](#out-of-scope-4)
  - [Done when](#done-when-4)
- [Later epics](#later-epics)
  - [9. Sign-up and BusinessItems (live)](#9-sign-up-and-businessitems-live)
  - [10. Walking skeleton fast-follow](#10-walking-skeleton-fast-follow)
  - [11. Account security](#11-account-security)
  - [12. Events, audit, and background work](#12-events-audit-and-background-work)
  - [13. Staff console](#13-staff-console)
  - [14. Feature flags, entitlements, and the billing seam](#14-feature-flags-entitlements-and-the-billing-seam)
  - [15. Notifications](#15-notifications)
  - [16. Personal API keys](#16-personal-api-keys)
  - [17. Data export and account deletion](#17-data-export-and-account-deletion)
  - [18. Public website and help center](#18-public-website-and-help-center)
  - [19. Localization](#19-localization)
  - [20. Consent and product analytics](#20-consent-and-product-analytics)
  - [21. Production on AWS](#21-production-on-aws)
  - [22. Launch readiness](#22-launch-readiness)
- [After the MVP](#after-the-mvp)

## How to read this document

- The vision's tags decide what's in the MVP. Each epic delivers the `[mvp]`, `[mvp-non-deferrable]`, `[mvp-seam]`, and `[mvp-restraint]` items in its area. Untagged items wait until [after the MVP](#after-the-mvp).
- Each epic lands as a series of small, working, end-to-end slices (see [Lean](engineering/engineering-principles.md#lean)). `main` keeps working throughout: every check passes, and `mise start` runs everything. Once rollouts resume, with [sign-up and BusinessItems (live)](#9-sign-up-and-businessitems-live), `main` stays deployable too, and unfinished user-facing work stays behind a feature flag. Until the [feature flag epic](#14-feature-flags-entitlements-and-the-billing-seam) lands, flags are environment variables.
- Every epic keeps two promises from the walking skeleton on:
  - `mise start` runs everything. A new host is registered in the Aspire AppHost in the same changeset that adds it.
  - Once seeding exists, a new entity gets demo data in the same changeset that adds it.
- Each epic's number is its ID, and suggests where the epic falls in the order. An epic keeps its number when the order changes, so the order of the sections, here and in [the sequence](#the-sequence), is the order of the work. A new epic takes the next unused number.
- Only the immediate epics are planned in detail. When they're nearly done, plan the next one in detail here, and trim each finished one down to a short summary.
- The sequence follows four rules:
  - **Data-shaped one-way doors first.** Anything that must be written correctly from the first row, such as `team_id` or signup attestations, lands before data accumulates. See [One-Way Doors](engineering/engineering-principles.md#one-way-doors).
  - **Outside-in.** Each epic is driven by an outcome a user, staff member, or contributor can see, and builds only the backend that outcome needs.
  - **Dependencies, then value.** An epic that others depend on comes first. Otherwise, order by value.
  - **Local first, then live.** The product's core, through [the local demo](#8-the-local-demo), is built, tried, and demoed on a workstation, under `mise start`, before any more of it is deployed. Its design settles before it carries the cost of new hosts, email delivery, and their secrets, and a demo needs no cloud account. Until then, no story needs `dev`, AWS, or any other cloud service to be done, and none adds infrastructure. The live epic then takes everything to `dev` at once.
    - While the local epics run, nothing is deployed: `dev` is torn down, and the deploy workflow is turned off. The live epic deploys to `dev` again, on Hetzner-based infrastructure that an external repository provides. Bringing it back sooner would take infrastructure work that the live epic does properly, since the API depends on the identity host, which isn't deployed.

## The sequence

- [1. Walking skeleton](#1-walking-skeleton) — done
- [2. Sign-up, sign-in, and tenancy (local)](#2-sign-up-sign-in-and-tenancy-local) — done
- [3. The BusinessItem exemplar (local)](#3-the-businessitem-exemplar-local) — done
- [4. Web client polish (local)](#4-web-client-polish-local) — immediate
- [5. Account settings (local)](#5-account-settings-local) — immediate
- [6. Drafts, the trash, and uniqueness (local)](#6-drafts-the-trash-and-uniqueness-local) — immediate
- [7. Subitems (local)](#7-subitems-local) — immediate
- [8. The local demo](#8-the-local-demo) — immediate, ending with the demo
- [9. Sign-up and BusinessItems (live)](#9-sign-up-and-businessitems-live) — the first cloud work since the walking skeleton
- [10. Walking skeleton fast-follow](#10-walking-skeleton-fast-follow)
- [11. Account security](#11-account-security)
- [12. Events, audit, and background work](#12-events-audit-and-background-work)
- [13. Staff console](#13-staff-console)
- [14. Feature flags, entitlements, and the billing seam](#14-feature-flags-entitlements-and-the-billing-seam)
- [15. Notifications](#15-notifications)
- [16. Personal API keys](#16-personal-api-keys)
- [17. Data export and account deletion](#17-data-export-and-account-deletion)
- [18. Public website and help center](#18-public-website-and-help-center)
- [19. Localization](#19-localization)
- [20. Consent and product analytics](#20-consent-and-product-analytics)
- [21. Production on AWS](#21-production-on-aws)
- [22. Launch readiness](#22-launch-readiness)

Epics 1 to 10 are firm, in this order, and nothing that needs a cloud account comes before epic 9. From epic 11 on, the order is a suggestion, limited only by the dependencies noted under each epic.

The immediate epics come quickest first, except that drafts, the trash, and uniqueness come before subitems, whose first migration follows its rules.

## 1. Walking skeleton

✅ Done: a thin slice through every layer of the stack, with no product features, so that the first feature's pull request is about the feature, not about plumbing.

- `mise start` runs every host on a workstation, under the Aspire AppHost: PostgreSQL, the DB migrator, the API, the web client's BFF and SPA, and the public website. The Aspire dashboard shows a page load as one trace across the BFF and the API.
- `mise verify` and `CI=true mise verify` run every check through Nx, the same way locally and in CI, including scans for leaked secrets and vulnerable dependencies. Each test level but end to end has a working example to copy.
- The [bootstrap](engineering/how-tos/bootstrap.md), the OpenTofu configurations, and the deploy workflow stand up an environment on AWS, serve its placeholder homepage, and migrate and roll out the API from `main`. They're kept for [`prod`](#21-production-on-aws).

The [codebase tour](../CONTRIBUTING.md#codebase-tour) and the [technical spec](engineering/technical-spec.md) describe what it built. Its remaining work is in the [fast-follow](#10-walking-skeleton-fast-follow).

## 2. Sign-up, sign-in, and tenancy (local)

✅ Done: a person signs up at the locally running web client with an emailed link or code, joins, and lands on the landing view, which greets them by name. They get a user, a hidden personal team, and an owner membership, and every team's data is isolated twice: by the API's queries, and by the database.

- The identity host proves an email with a link or a 6-digit code, which Mailpit receives, keeps identities in a database of its own, and issues OIDC tokens to the web client's BFF.
- The BFF keeps the session in an HttpOnly cookie, which lasts until 14 days pass without use, and calls the API with the user's short-lived access token, refreshing it as it expires.
- On first sign-in, the join step records a display name, an attestation of the minimum age, and acceptance of the current terms and privacy policy, and the API creates the user, their personal team, and their owner membership in one transaction.
- Each product operation names a resource-shaped scope, which the one policy check decides, and each team-owned table has a named query filter and a row-level security policy.
- The DB seeder seeds three demo users. `mise db-seed` reapplies the demo data, and `mise db-reset` rebuilds the local database. A Playwright journey covers signing up, joining, and signing in.

The [codebase tour](../CONTRIBUTING.md#codebase-tour) and the [technical spec](engineering/technical-spec.md) describe what it built.

## 3. The BusinessItem exemplar (local)

✅ Done: a signed-in user manages BusinessItems in their personal team at the locally running web client, and the codebase has its reference implementation of a business entity (see [The BusinessItem exemplar](product/product-vision.md#the-businessitem-exemplar)). Its operations are the first in the `public` OpenAPI document, marked unstable, and the web client calls them through `api-client`.

- One domain type checks each field, for the API and the DB seeder alike, and each mistake is answered by its field, with a stable code, which the web client words. A draft skips the required-field rules.
- The list sorts by any column, filters by tier, draft, and start date, and loads more through keyset cursors, keeping its view in the URL.
- Each write records who, when, and on what device. A save over a newer version is refused, and the web client says where and when the item changed, with **Reload** and **Overwrite**.
- Deleting moves an item to the trash, with **Undo**, and the trash restores it.
- Each demo user's team has 30 items, including drafts, and two in the trash. A Playwright journey covers each of the above.

Its demo, and its recipe for adding an entity, moved to [the local demo](#8-the-local-demo), so that they cover the epics before it. The [codebase tour](../CONTRIBUTING.md#codebase-tour) and the [technical spec](engineering/technical-spec.md) describe what it built.

## 4. Web client polish (local)

### Goal

The web client's signed-in pages feel finished. Each action appears once, in the form that says what it does. The navigation collapses to its icons, rather than hiding. Every signed-in page ends with a standard footer. Business items live at `/business-items`, and each page below the list leads back to it. A form with unsaved edits asks before it's left. All of it is in the web client and `ui`, under `mise start`.

Why now:

- Each is a quick, visible fix to what a user sees on every visit.
- The epics after it build on it. Subitems' pages nest under `/business-items`, and lead back the same way, and account settings and subitems reuse the unsaved-edits guard and the `ui` components that it adds.

[Upcoming stories](upcoming-stories.md#4-web-client-polish-local) breaks the epic into stories.

### Outcomes

Users:

- See Home greet them, without a button that seems to do nothing, or links that the navigation already has.
- Find business items at `/business-items`, and each of their pages other than an item's under `/business-items/~/`, such as `/business-items/~/new`.
- Tell links from buttons: **Trash** is a link to a page, while a button changes something. Each page below the list links back to it, and none repeats the navigation.
- Collapse the navigation to a rail of icons, each named by a tooltip, and find it as they left it.
- Find a footer on every signed-in page, with the copyright, and links to the terms, the privacy policy, and the product's homepage.
- Be asked before leaving a form with unsaved edits.

Contributing developers, human or agent:

- Copy `ui`'s new tooltip, text link, and confirmation dialog, each with a story.
- Guard a form against losing unsaved edits with one hook.

### Decisions

- **The greeting's refresh button goes.** It fetched `/internal/me` again, which answers the same until something changes the display name, so it showed nothing. The greeting itself still shows the round trip to the API.
- **`~` is the control root of the web client's entity paths.** An entity's page is named by its canonical ID, such as `/business-items/aurora-lamp`, and each other page of its resource is under `~`, such as `/business-items/~/new` and `/business-items/~/trash`. Later epics put drafts and trashed items there by their database ID, such as `/business-items/~/drafts/{id}`, and subitems repeat the pattern under their business item's page.
  - Why: a canonical ID starts with a letter or a digit, so it can never be `~`, and no canonical ID needs reserving for a page, as `new` and `trash` were. `~` is unreserved in URLs (RFC 3986), so it needs no encoding. GitLab's `/-/` does the same job, as in `/group/project/-/issues`.
- **No redirect from `/items`.** Nothing is deployed, so no one outside a workstation has a link to it.
- **Links go to pages, and buttons change things.** A secondary link to another page, such as **Trash**, is a text link. A page's main action stays button-styled, even when it opens a page, such as **Add a business item**.
- **A back link names where it goes,** such as "‹ Business items", above the page's heading, and goes to the parent page, whichever way the user arrived, as a breadcrumb of one step does, rather than repeating the browser's back button. To the list, it brings back the sort and the filters that the user last chose in the tab. Subitems' pages will lead back to their business item the same way.
- **The navigation collapses to a rail of icons** on a wide screen, with a tooltip for each, on hover and on keyboard focus, and keeps its sheet on a phone. The browser keeps the choice, as it does now.
- **The footer** reads "© {year} {holder}", and links to the terms, the privacy policy, and the product's homepage. Its URLs come from the join status, `GET /internal/join`, which already names the terms' and the privacy policy's URLs, and which the join gate fetches around every page in the shell.
  - Why: they differ by environment, so they come from settings at runtime, rather than from the SPA's build, which is the same in every environment. And the technical spec lets a caller who hasn't joined use only the operations that join, while the join step shows the footer too.
- **One guard keeps unsaved edits,** inside the form. Leaving them within the web client asks in a dialog. Reloading, closing the tab, or signing out gets the browser's own prompt, whose words the browser decides. Saving never asks, and neither does **Cancel**, which says that it discards them.

### Out of scope

| Left out                                                                   | Arrives with                                                                                                               |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A footer on the sign-in pages, the signed-out page, and the public website | [Public website and help center](#18-public-website-and-help-center)                                                       |
| Keeping the navigation's state with the user, across browsers and devices  | The other user preferences, with [localization](#19-localization), as the colour scheme's [debt](engineering/debt.md) says |

### Done when

- After `mise start`, a demo user sees each of the users' outcomes above.
- `ui`'s new components each have a story, which passes in light and in dark.
- The end-to-end journeys use the new paths, and cover the collapsed navigation, the footer's links, the back link, and the unsaved-edits dialog.

## 5. Account settings (local)

### Goal

A signed-in user changes their display name and their verified email in account settings, at the locally running web client, and proves the new email with a link or a code, as signing in does, through Mailpit. It's brought forward from [account security](#11-account-security), which keeps MFA, Google sign-in, and the new-device email.

Why now: the vision marks updating a user's details, and changing their verified email, `[mvp]` (see [Web client](product/product-vision.md#web-client)). Account settings already shows both, read-only, and neither needs a cloud service.

Its stories are planned once web client polish is nearly done.

### Outcomes

Users:

- Press the pencil beside their display name, change it in place, and save it, and see the greeting and their menu use it at once.
- Press **Change** beside their email, give a new address on the identity host's page, and prove it with the link or the code from the email sent there. Then return to account settings, which says that their email is now the new address, and shows it.
- Sign in with the new address afterwards, and no longer with the old one, which gets an email saying that the change was made.

Contributing developers, human or agent:

- Copy an operation that changes the signed-in user's own details.
- Copy a flow that proves an address for an identity that's already signed in.

### Decisions

- **The display name is edited in place,** behind a pencil icon button, named "Edit display name", which turns it into a text field, with **Save** and **Cancel**, as an item's page edits in place. It keeps joining's rules, through `DisplayName`, and the unsaved-edits guard.
- **The display name's last save wins.** `users` gets no `version`, and saving takes no `If-Match`, which the story records in the technical spec as an exception to its concurrency convention.
  - Why: only its user changes it, so a stale tab can replace only their own name, which they see at once.
- **Changing it needs a scope of its own,** for the user's own details, granted to viewers and up, since it changes the user, not the team's data.
- **Changing the email is an action at the identity host,** as Keycloak's application-initiated actions are. **Change** goes to a new BFF endpoint, which starts an authorization request that asks the identity host for the change, through a parameter that the OpenID Connect handler's `OnRedirectToIdentityProvider` adds. The identity host turns to its change-email page before it signs the request in, in [OidcEndpoints](../apps/identity/OidcEndpoints.cs), then completes it without the parameter, so that it doesn't ask again. The callback replaces the session with fresh tokens, whose email comes from the identity store. If the identity host's own session has ended, the user proves their current email first.
  - Why: the identity host owns the email, and stays replaceable by an external identity provider, and the session learns the new email at once. `/bff/sign-in` can't start it, since it returns at once for a browser that's already signed in.
- **A token refresh updates the session's email,** so that the user's other sessions show the new address within an access token's lifetime. Today, a refresh keeps the cookie's first claims, though the new access token carries the new email.
- **The new address is proven as a sign-in is:** an email with a link and a 6-digit code, each single-use, for 15 minutes, superseded by a newer email, with at most 5 wrong codes, under the same per-address and per-IP limits. The link's page asks the user to confirm, so that an email scanner can't use it up. Opened in another browser, it makes the change there, and says so, and the tab that asked continues to the web client once it sees the change made.
- **Pending changes have a table of their own,** `pending_email_changes`, in the identity store, holding the identity's ID and the new address. Sharing `pending_sign_ins` would mix their limits, and each would supersede the other's emails.
- **An address that another identity has is refused only once it's proven,** so that asking to change to it says nothing about whether it has an account.
- **The identity store keeps the email as the username too,** so a change updates both, with their normalized forms, and the username's unique index decides a race for an address.
- **The old address is told** of the change, by email.

### Out of scope

| Left out                                                                     | Arrives with                                                               |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| MFA, and asking for it to change the email                                   | [Account security](#11-account-security)                                   |
| An undo link in the email to the old address                                 | [Account security](#11-account-security)                                   |
| Sending these emails through the outbox, and purging expired pending changes | [Events, audit, and background work](#12-events-audit-and-background-work) |
| Time zone and language                                                       | [Localization](#19-localization)                                           |

### Done when

- A demo user changes their display name, and sees it in the greeting and in their menu.
- Through Mailpit, a demo user changes their email, with the link, in the same browser, in one case, and with the code in the other, signs out, and signs in with the new address, and the old address has its notice.
- Changing to another demo user's email is refused, once it's proven.
- The end-to-end journey covers both changes.

## 6. Drafts, the trash, and uniqueness (local)

### Goal

Drafts and the trash stop holding values that finished items need. Only a team's finished items outside the trash must have unique canonical IDs and ranks. Drafts and trashed items have addresses of their own, by their database ID, and drafts have their own list. A draft's canonical ID can change, or be left out, and restoring a trashed item whose values another item now has brings it back as a draft.

Why now:

- A trashed item keeps its canonical ID and rank until it's purged, and nothing purges the trash until the worker arrives, so today it holds them for good.
- Subitems follow the same rules, so the rules settle before subitems' first migration.

Its stories are planned once account settings is nearly done.

### Outcomes

Users:

- Give a new or a finished item the canonical ID or the rank of one in the trash.
- Save drafts that share a canonical ID or a rank with each other, or with a finished item, and change a draft's canonical ID, or leave it out. Finishing a draft checks that its canonical ID and its rank are unique, by field.
- Find their drafts at `/business-items/~/drafts`, beside the trash, and only finished items in the list of business items.
- Open each draft at `/business-items/~/drafts/{id}`, and each trashed item at `/business-items/~/trash/{id}`, however many share its canonical ID.
- Restore a trashed item whose canonical ID or rank another item now has, by choosing to restore it as a draft.

Contributing developers, human or agent:

- Copy the pattern: unique indexes that cover only finished items outside the trash, and a restore that offers a draft when the item can't come back as it was.

### Decisions

- **Drafts and the trash hold nothing unique.** Each unique index on `business_items` becomes partial, `WHERE NOT is_draft AND deleted_at IS NULL`, so that the database still decides concurrent saves of finished items.
- **One table holds drafts, finished items, and the trash,** as now, rather than a table for each.
  - Why: a subitem keeps one foreign key to its business item, whatever its state, so finishing, trashing, and restoring move no rows. WordPress keeps drafts, published posts, and trashed posts in one table too, and needs unique slugs only among published posts.
- **Addresses:** a finished item is at `/business-items/{canonicalId}`, a draft at `/business-items/~/drafts/{id}`, and a trashed item at `/business-items/~/trash/{id}`, by its database ID. Finishing a draft, or turning a finished item back into one, moves its page to its new address. The web client finds a draft or a trashed item by its ID, through `getBusinessItem`, rather than looking its canonical ID up in the list, then in the trash. The API's paths don't change, since they already name an item by its ID.
- **A draft's canonical ID is optional, and can change,** while a finished item's can't. A draft's page no longer needs it, so the vision's rule that a draft skips what's required covers it too. `updateBusinessItem` takes `canonicalId` for an item that's a draft before the update, so that finishing a draft can set it.
- **An item is restored as it was, or as a draft.** `restoreBusinessItem` refuses a finished item whose canonical ID or rank a finished item outside the trash now has, with a `409` problem, such as `restoreConflict`, naming each field, and restores it as a draft when asked to, such as with `asDraft`. The same item comes back, with its ID and its history, and, once they exist, its subitems. A trashed draft always comes back as it was. WordPress, since 5.6, restores every trashed post as a draft.
- **`takenInTrash` retires,** since the trash holds nothing that another item can take, and with it the race that the debt list recorded. This reverses `CONTRIBUTING.md`'s convention that an entity in the trash keeps its unique values, and the comment on the indexes in [ProductDbContext](../libs/database/ProductDbContext.cs), which its stories update.
- **Drafts get their own list,** which sorts and pages as the trash does, and the list of business items loses its draft filter.
- **The demo data** gains a draft that shares a finished item's canonical ID, and a trashed item whose rank a finished item now has, so that a demo can restore it as a draft.

### Out of scope

| Left out                                                 | Arrives with                                                               |
| -------------------------------------------------------- | -------------------------------------------------------------------------- |
| Purging the trash, and its retention setting             | [Events, audit, and background work](#12-events-audit-and-background-work) |
| Generating canonical IDs, and changing a finished item's | [After the MVP](#after-the-mvp), as the vision leaves them untagged        |

### Done when

- A demo user gives a new item a trashed item's canonical ID, saves two drafts with the same canonical ID, changes one's and finishes it, and restores a trashed item whose rank is taken, as a draft.
- A database test shows the partial index deciding two saves that finish drafts with the same canonical ID at once.
- The end-to-end journey covers each of the above.

## 7. Subitems (local)

### Goal

A user manages each business item's subitems on its page, at the locally running web client, and the codebase gains its example of a child entity, which belongs to one business item (see [The BusinessItem exemplar](product/product-vision.md#the-businessitem-exemplar)). Its operations join BusinessItem's in the `public` document.

Why now: a second entity, and the first child entity, tries the exemplar's patterns before [the recipe](#8-the-local-demo) writes them down, and shows what two entities repeat.

Its stories are planned once drafts, the trash, and uniqueness is nearly done.

### Outcomes

Users:

- See a business item's subitems on its page, by month, and add, edit, save as a draft, trash, and restore them, with each validation error by its field.
- Open a subitem at `/business-items/{canonicalId}/subitems/{subitemCanonicalId}`, with a link back to its business item, and find a business item's subitem drafts and trash at `…/subitems/~/drafts` and `…/subitems/~/trash`.
- Give each finished subitem a month that no other finished subitem of its business item has, outside the trash, and restore a trashed subitem whose month another now has, as a draft.
- Resolve an edit conflict on a subitem, as on a business item.
- Trash a business item, and still see its subitems, unchanged and read-only, on its page in the trash, then restore it, and find them all back.

Contributing developers, human or agent:

- Copy a child entity's table, operations, pages, demo data, and tests.

### Decisions

- **A subitem has** a generated ID, a canonical ID, a name, which can change, a month, which is a year and a month, such as `2027-03`, as ISO 8601 writes it, a draft flag, a version, who created and last updated it, when, and on what device, and when it was trashed. Its canonical ID, name, and month are required, except in a draft.
- **Uniqueness follows drafts, the trash, and uniqueness:** a subitem's canonical ID and month are unique among its business item's finished subitems outside the trash. A canonical ID is unique within its business item, rather than its team, since its address is under its business item's.
- **`subitems` is team-owned,** with row-level security. A composite foreign key, from `(team_id, business_item_id)` to `business_items (team_id, id)`, keeps each subitem in its business item's team, and needs a unique key on `business_items (team_id, id)`. It deletes a business item's subitems with it, through `ON DELETE CASCADE`, which a database test proves, until the worker's purge arrives.
- **The API's paths** are `/business-items/{businessItemId}/subitems` and `/business-items/{businessItemId}/subitems/{id}`, each naming an entity by its ID, as the [technical spec](engineering/technical-spec.md#conventions-at-one-way-doors) says, with the scopes `subitems:read` and `subitems:write`. The BFF forwards them already, under `/api/business-items/`.
- **The web client's paths** follow the `~` control root under the business item's page, whichever of its three addresses that is: `…/subitems/{canonicalId}`, `…/subitems/~/new`, `…/subitems/~/drafts` and `…/subitems/~/drafts/{id}`, and `…/subitems/~/trash` and `…/subitems/~/trash/{id}`, as in `/business-items/~/drafts/{id}/subitems/~/new`. `…/subitems` itself has no page, since the business item's page lists them.
- **Trashing a business item leaves its subitems as they are.** While it's in the trash, its subitems can't be added, changed, trashed, or restored, and restoring it brings them back as they were.
- **What the two entities repeat isn't abstracted yet** (see [DRY with the Rule of Three](engineering/engineering-principles.md#dry-with-the-rule-of-three)). The recipe names it.
- **The demo data** gives demo users' business items subitems, including a draft, one in the trash, one in the trash whose month another now has, and some under `hazel-crate`, which is itself in the trash.

### Out of scope

| Left out                                  | Arrives with                                                               |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| Purging subitems from the trash           | [Events, audit, and background work](#12-events-audit-and-background-work) |
| Subitems in the personal data export      | [Data export and account deletion](#17-data-export-and-account-deletion)   |
| Moving a subitem to another business item | [After the MVP](#after-the-mvp), if a product needs it                     |

### Done when

- A demo user adds, edits, drafts, trashes, and restores subitems, restores one whose month is taken as a draft, and trashes and restores a business item with its subitems.
- The isolation tests cover `subitems`, and a database test shows that deleting a business item deletes its subitems.
- The subitem operations are in the committed `public` OpenAPI document, marked unstable, and the web client calls them through `api-client`.
- The end-to-end journey covers subitems.

## 8. The local demo

### Goal

From a fresh clone, on a workstation set up without the tools that only deploying needs, someone follows `CONTRIBUTING.md` to `mise start`, signs in as a demo user through Mailpit, and shows each of the local epics' user outcomes. That's good enough to demo: nothing is deployed, email never leaves the workstation, and nothing turns bots away, since those wait for the [live epic](#9-sign-up-and-businessitems-live) and [production on AWS](#21-production-on-aws). A recipe then lets a contributor add an entity of their own.

Why last: the demo and the recipe cover what each epic before them changes, so each is proven once, rather than again after every epic.

[Upcoming stories](upcoming-stories.md#8-the-local-demo) breaks the epic into stories.

### Outcomes

Contributing developers, human or agent:

- Go from a fresh clone to the demo on their own workstation by following `CONTRIBUTING.md`, and return to the demo data afterwards with `mise db-reset`.
- Sign in as a demo user who already has business items, including drafts and trashed items, and subitems.
- Follow a recipe to add a business entity, or a child of one, including its demo data and its tests at each level.

### Decisions

- **The walkthrough is in `CONTRIBUTING.md`,** beside the setup it follows. It says which demo user to sign in as, and how to show each outcome, such as a conflict, from two tabs.
- **The recipe is a how-to in `docs/engineering/how-tos/`,** with BusinessItem as its example of an entity, and Subitem as its example of a child.

### Out of scope

| Left out                             | Arrives with                                                          |
| ------------------------------------ | --------------------------------------------------------------------- |
| Deploying what the local epics built | [Sign-up and BusinessItems (live)](#9-sign-up-and-businessitems-live) |

### Done when

- Someone who didn't write `CONTRIBUTING.md` follows it from a fresh clone, on a clean workstation, to the demo, and shows each of the local epics' user outcomes.
- Someone who didn't write the recipe adds a throwaway entity by following it.
- The Playwright journeys pass in `CI=true mise verify`.

## Later epics

Sketches only. Each will be planned in detail when it's next.

### 9. Sign-up and BusinessItems (live)

People sign up, sign in, and manage BusinessItems in `dev`, which runs on cheaper, Hetzner-based infrastructure that an external repository provides, reachable only over Tailscale. Since no one outside the tailnet can reach it, abuse protection waits for `prod`. Everything the local epics built reaches `dev`, and each rollout is proven by the end-to-end test. What's specific to AWS waits for [production on AWS](#21-production-on-aws).

Plan it in detail from the external repository's interface: how it takes images, configuration, secrets, and databases, how hosts are reached and where TLS ends, and what it offers for email and telemetry.

- **Deploy to `dev` on Hetzner.** Each commit on `main` whose checks pass rolls out to `dev`, through what the external repository offers. The DB migrator runs first, and its failure stops the rollout. The first rollout creates `dev`'s databases.
  - CI reaches `dev` over the tailnet, joining it for the length of a job as a tagged, ephemeral node, such as through Tailscale's GitHub Action.
  - Each image is still built once per commit, tagged with its full SHA, and scanned. Choose a registry that `dev` pulls from, such as GHCR, and from which `prod` can later copy the same images into ECR, unchanged, rather than rebuilding them (see [Build once, deploy many](engineering/engineering-principles.md#build-once-deploy-many)).
  - `envs/dev/`, each OpenTofu configuration's `dev.tfvars`, and the deploy workflow hold `dev`'s AWS settings. Move them to `prod`, so that `dev`'s settings describe Hetzner: `git mv envs/dev envs/prod`, and rename each `dev.tfvars` to `prod.tfvars`. Nothing runs on AWS, so the rename destroys nothing. The workflow's `--environment`, role ARN, and smoke test URL change when [production on AWS](#21-production-on-aws) bootstraps `prod`'s account.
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

Depends on the local epics.

### 10. Walking skeleton fast-follow

The walking skeleton's remaining work. Nothing before it depends on it, and the local demo needs none of it, so it comes after the demo. It can run alongside the live epic.

- **Follow a request across hosts in Grafana, in `dev`,** through what `dev`'s infrastructure provides for telemetry. A request for the landing view can be looked up as one trace across the BFF and the API, with its logs linked by trace ID, and each host's request and runtime metrics appear. Telemetry carries no cookies, authorization headers, or other secrets.
- **Flag breaking changes to the public API.** On each pull request, oasdiff compares the `public` document with the base branch's, and fails the check, naming the break. A deliberate break is accepted through a documented, visible override, such as a pull request label. The `internal` document isn't checked, since its producer and consumers deploy together. The comparison is an Nx target, so it runs locally too.
- **Keep dependencies current.**
  - Renovate covers npm, NuGet, container images, OpenTofu providers, GitHub Actions (updating their pinned SHAs), and, once it arrives, the `disposable-email-domains` list. Images include the scanners', pinned by tag and digest in the root `project.json`, and OpenTofu's and TFLint's, pinned the same way in `nx.json`, which need a custom manager.
  - Updates are grouped per ecosystem, majors arrive in dedicated pull requests, and Prettier updates arrive alone, since each needs the reformat described in `CONTRIBUTING.md`. The [version constraints](engineering/technical-spec.md#version-policy) hold. CI validates Renovate's configuration.
- **Catch visual regressions** with Vitest browser-mode screenshots of the UI that the local epics built (see [Testing](engineering/technical-spec.md#testing)).
- `[question]` **Renaming after duplicating.** How a product org replaces the names (namespaces, image prefixes, the base domain) after duplicating the repository: documented steps, or a script. Not blocking.

### 11. Account security

The `[mvp-non-deferrable]` sign-in protections, plus social login (see [Sign-in methods](product/product-vision.md#sign-in-methods) and [User-owned identity](product/product-vision.md#user-owned-identity)).

- MFA with recovery codes, and the rule that email alone can't recover an MFA-enrolled user. Once a user has MFA, changing their email, which [account settings](#5-account-settings-local) brings, asks for it too, as recovery does.
- Google social login, linked to an existing user only after confirmation by email (and MFA, if enrolled).
- The new-device sign-in email, and an undo link in the email that tells the old address of an email change.

Comes before the staff console, which requires MFA.

### 12. Events, audit, and background work

The shared event stream and the worker (see [Events, audit, and notifications](product/product-vision.md#events-audit-and-notifications)).

- An outbox written in the same transaction as each change, and an immutable audit table, with an entry for each signup, and each change to a business item or a subitem.
- The worker: outbox dispatch, email sending, and purges after retention periods, starting with the trash of business items and of subitems, where purging a business item takes its subitems with it, identities that never finished joining, the identity host's pending sign-ins and pending email changes once they've expired, since each holds an email that may belong to no identity, and OpenIddict's expired tokens and authorizations, which nothing prunes until then.
- Business events exported as metrics.

### 13. Staff console

Customer ops can find a user and hold, ban, or restore them (see [Staff console](product/product-vision.md#staff-console) and [Staff identity](product/product-vision.md#staff-identity)).

- The staff team and staff users. The first staff admin is created from the command line.
- The staff console host, behind one access check: staff-team membership and an MFA session.
- User lookup, and hold, ban, and restore, including the message a held or banned user sees on sign-in.
- An audit entry for every staff action.
- Grafana switches from its admin login to staff sign-in over OIDC.

Depends on account security and on events and audit.

### 14. Feature flags, entitlements, and the billing seam

Staff can turn a feature on for one user, and feature checks read entitlements rather than plans (see [Feature flags and entitlements](product/product-vision.md#feature-flags-and-entitlements) and [Billing and plans](product/product-vision.md#billing-and-plans)).

- OpenFeature with the PostgreSQL-backed provider: global and per-user flags, environment variable overrides, and one evaluation point for later experiments.
- Per-user flag toggles in the staff console, audited.
- Plans that define entitlements, and a provider-neutral subscription state per team. No payment provider.

Depends on the staff console.

### 15. Notifications

Users get in-product notifications and control which ones they receive (see [Notifications](product/product-vision.md#notifications)).

- In-product notifications in the web client, and per-category preferences for email and in-product notifications.
- Marketing email as a separate stream, with one-click unsubscribe.
- Notification channels behind an interface.

### 16. Personal API keys

A user automates their own data with a personal key (see [API keys](product/product-vision.md#api-keys) and [Rate limiting](product/product-vision.md#rate-limiting)).

- Create, view, and revoke keys in account settings, with the vision's `[mvp-non-deferrable]` key rules.
- Read-only and full levels as resource-shaped scopes, capped by the member's role on every request.
- Per-user rate limits for sessions and keys alike.
- Idempotency keys on the `public` document's creating operations, so that automation can retry safely.
- The API's own host, `api.`, for callers using keys.

### 17. Data export and account deletion

Self-serve privacy (see [Data rights and privacy](product/product-vision.md#data-rights-and-privacy) and [User lifecycle and deletion](product/product-vision.md#user-lifecycle-and-deletion)).

- Export of the user and their personal team.
- Account deletion with a grace period, cancelled by signing in, then purged by the worker.
- Configurable grace and retention periods.
- Settles the open question of how a ban survives deletion.

Depends on the worker.

### 18. Public website and help center

The skeleton's placeholder homepage grows into the product's unauthenticated face (see [Public website](product/product-vision.md#public-website)).

- Homepage, about, and contact pages, and the terms and privacy policy, replacing their placeholders.
- A help center skeleton, with search, editable through Sveltia CMS.
- The API reference, with a try-it console, marked unstable.

### 19. Localization

Content editors change UI text without code, and users set their language and time zone (see [Content and localization](product/product-vision.md#content-and-localization) and [CMS](product/product-vision.md#cms)).

- Language and time zone preferences, falling back to the browser.
- Self-hosted Weblate, with approved overrides served at runtime and bundled English as the fallback.
- Server-side text and email copy, with English only.

### 20. Consent and product analytics

Behavioral product analytics, only with consent (see [Business analytics](product/product-vision.md#business-analytics)).

- Cookie consent on the public website and the web client, changeable later in account settings.
- PostHog, loaded only after consent and identifying users by ID only.

### 21. Production on AWS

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
  - Grafana, at `grafana.` and the base domain, accepts its built-in admin login, with the password from Secrets Manager, until the [staff console](#13-staff-console) switches it to staff sign-in. Its database is on the RDS instance, and its data sources are provisioned, not clicked together.
  - Each host's task runs an OpenTelemetry Collector sidecar, which forwards the host's OTLP to the gateway.
  - It's built from upstream images, with no project in this repository to live in, so it belongs in `infra/`.

Depends on the live epic.

### 22. Launch readiness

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
