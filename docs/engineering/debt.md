# Debt

Deferred decisions, caveats, and known gaps that aren't yet part of an epic. When one is planned, move it into the epic or story that addresses it, in [upcoming-epics.md](../upcoming-epics.md) or [upcoming-stories.md](../upcoming-stories.md), and remove it here. Each is under what it affects most. Add a new one at the end of its group.

## Security and privacy

### Identity's passkeys aren't in the identity store

`IdentityStoreDbContext` derives from Identity's `IdentityUserContext` with two type arguments, which leaves out the passkey table that .NET 10's schema version 3 adds. Supporting passkeys means moving to the base class that takes a passkey type, and adding a migration. No epic plans passkeys yet.

### Sign-in limits are approximate

The per-address limit counts the address's emails, then adds one, without a lock, so requests at once can each pass it, and each leave a pending sign-in working, rather than the newer superseding the older. Email changes are counted the same way, apart from sign-ins. The per-IP limits are counted by each instance of the identity host on its own.

- **Effect:** a burst of simultaneous requests can send an address a few more emails than its limit, each with a working code. Five wrong codes a sign-in, or an email change, still bound guessing.
- **Fix, if it matters:** take a PostgreSQL advisory lock on the normalized address for the request's transaction, and back the per-IP limiter with Valkey, as the [technical spec](technical-spec.md#back-end) foresees.

### A mistyped address's owner can take an account with the email change's link

The email change's link changes the email in any browser, once its owner confirms, as the [epic decided](../upcoming-epics.md#epic-5-account-settings-local). A user who mistypes their new address sends the link to whoever has that address, who can confirm it, and then sign in as the user. The code, which works only in the browser that asked, can't be used that way.

- **Effect:** a typo, rather than an attack, is needed, and the link's page names only the new address, but the user loses their account until support restores it. The email to the old address lets them notice.
- **Fix:** with [account security](../upcoming-epics.md#epic-11-account-security), ask for MFA, or for the old address's proof, before the link changes the email, or add the undo link to the old address's email.

### The old address's notice can be lost

`EmailChange` sends the notice to the old address from the request, once the change has committed. If the SMTP server refuses it, or doesn't answer in time, it's never sent again, and only a warning says so. If the identity host stops between the commit and the send, nothing says so.

- **Effect:** the old address's owner may not notice a change that they didn't make.
- **Fix:** with [events, audit, and background work](../upcoming-epics.md#epic-12-events-audit-and-background-work), write the notice to the outbox in the change's transaction, for the worker to send, and retry.

### The API has no convention for service-only operations

The BFF forwards every path of the API except its health checks, with the signed-in user's token, and the API is to have a public host of its own. So an operation meant only for another of our services would be within a browser's reach. `/internal` doesn't mark such an operation: it holds those for the product's own clients, which call them through their BFFs.

- **Effect:** none yet, since no operation is service-only, and no epic plans one.
- **Fix, with the first one:** map it under a root of its own, such as `/service`, in a route group that accepts only a service's token, never a user's, and have the BFF's [ApiForwarder.cs](../../apps/web-client/ApiForwarder.cs) answer that root with a `404`, as it does the health checks. The token is what protects the operation, since the BFF's `404` doesn't cover the API's public host. The identity host issues no service tokens yet, only users', through the authorization code flow. Record the convention in [conventions.md](conventions.md#api-operations).

### `dev`'s AWS settings point at the management account

`dev` was bootstrapped in the AWS organization's management account, then torn down, so nothing of it is left there. [envs/dev/live-config.yaml](../../envs/dev/live-config.yaml) still names that account and its state bucket, and the `b2c-starter-dev` AWS CLI profile may still use an `AdministratorAccess` assignment on that account, in IAM Identity Center.

- **Effect:** nothing acts on the account while `dev` is torn down, but an `AdministratorAccess` assignment on the management account grants far more than this repository needs.
- **Fix:** remove that assignment, if it's still there. If you administer the organization from the CLI, keep an assignment under a separate profile, such as `management`. [Epic 9](../upcoming-epics.md#epic-9-sign-up-and-businessitems-live) moves `envs/dev/`'s AWS settings to `envs/prod/`, and [epic 21](../upcoming-epics.md#epic-21-production-on-aws) replaces them with those of `prod`'s own account.

### No scan sees the .NET runtime's vulnerabilities

The .NET runtime, which the SDK runs the tests on and the chiseled base images ship, isn't a package in any lockfile, and OSV-Scanner reads only the base images' Ubuntu packages. So neither `scan-dependencies`, `scan-image`, nor NuGet's audit reports a runtime vulnerability. .NET 10.0.15 and 10.0.16 fixed about 40 CVEs that none of them reported, and only the packages that ship with the runtime, such as ASP.NET Core Identity's, showed that 10.0.14 was behind.

- **Effect:** a .NET host can run on a vulnerable runtime with every scan passing, until someone notices a newer patch, such as through `mise upgrade-deps`, which names a held package's newer version.
- **Fix, if it bites:** a check that reads .NET's [release metadata](https://builds.dotnet.microsoft.com/dotnet/release-metadata/10.0/releases.json), and fails when a patch newer than the base images' fixes a CVE.

### `scan-secrets` passes without scanning anything in a Git worktree

A worktree's `.git` is a file that names the main checkout's `.git` folder, which isn't mounted in gitleaks' container. So gitleaks logs that it isn't a Git repository, scans 0 commits, and exits `0`.

- **Effect:** `CI=true mise verify` in a worktree reports no secrets, having looked for none. The main checkout, and CI, scan every commit.
- **Fix:** mount the folder that `git rev-parse --git-common-dir` names too, or fail if it's outside the repository, in [tools/gitleaks.sh](../../tools/gitleaks.sh).

## Product behaviour

### A sign-in request holds a transaction while it sends the email

`EmailSignIn.RequestAsync` supersedes the address's earlier sign-ins, and adds the new one, in a transaction that it commits only once the SMTP server accepts the email, so that an email that wasn't sent changes nothing. `EmailChange.RequestAsync` does the same with the identity's earlier email changes. Until then, which `Email__Timeout` bounds at 10 seconds by default, it holds a connection, and locks the address's earlier rows.

- **Effect:** under load, slow SMTP ties up the identity host's database connections. Each address's requests are rate-limited, so one address can't hold many, and an email change needs a signed-in identity.
- **Fix:** when the worker sends email through the outbox, with [events, audit, and background work](../upcoming-epics.md#epic-12-events-audit-and-background-work), write the email to the outbox in the same transaction, and commit at once.

### The web client's data protection keys aren't shared

The web client's BFF keeps each session's tokens in a cookie that data protection encrypts, with keys that stay where ASP.NET Core keeps them by default: in the user's profile, on the machine the process runs on, which no other instance shares, and which a new container doesn't keep.

- **Effect:** once deployed, a restart or a new instance of the BFF can't read the sessions that another issued, so everyone signed in is signed out. Under `mise start`, sessions survive restarts.
- **Fix:** when the live epic deploys the web client, persist its keys where every instance shares them, as the identity host does in its database, and protect them at rest.

### A deep page of BusinessItems reads past the pages before it

A list's condition on its cursor is an `OR` of the sorted fields, since an empty field comes after every value, and each field has its own direction. PostgreSQL reads the sort's index in order, so it sorts nothing, but it can't seek to the cursor, so it filters out the team's items that come before it. Seen with `EXPLAIN`, on 20,000 items in one team: the page at 15,000 read and discarded about 15,000 index rows.

- **Effect:** the deeper a page, the slower, within one team's items. A personal team has few.
- **Fix, if a team grows large:** add a bound on the first field, such as `starts_at >= @start`, that the index can seek to, with the empty fields' rows as a query of their own.

### The drafts' and the trash's sorts by canonical ID and rank have no index

The unique indexes on a BusinessItem's canonical ID and rank leave out drafts and the trash, so that neither holds anything unique. The list of finished items still sorts by them, but the drafts or the trash, sorted by either, are sorted in memory.

- **Effect:** none that shows, since the drafts are listed by when each changed, and the trash by when each item was deleted, unless asked otherwise, and each holds few items.
- **Fix, if a team's drafts or trash grow large:** add an index on each, with its ID, `WHERE is_draft OR deleted_at IS NOT NULL`, as their other sorts would need too.

A subitem's month is the same: its unique index leaves out drafts, so a business item's subitem drafts, sorted by month, are sorted in memory, though the web client lists them by when each changed, which has an index.

### Overwriting a conflict replaces what only the other device changed

When a save conflicts, **Overwrite** sends every field in the form, so a field that only the other device changed goes back to what this device had. That's what the vision's "Overwrite" asks for, and the conflict message says the user's edits replace the newer version, but a user who edited the name on one device and the rank on another loses the rank.

- **Effect:** only when a user chooses Overwrite. **Reload** keeps both, with the user's edits listed beside the newer version.
- **Fix, if users trip over it:** send only the fields edited since the version the form was filled from, merged onto the newer version, as `editedFields` already finds them.

### A trashed BusinessItem doesn't say who deleted it

Trashing an item records who, when, and on what device as its last change, in `updated_by`, `updated_at`, and `updated_device`, and sets `deleted_at`, but has no `deleted_by` of its own. While it's in the trash, its last change is the deletion, so the trash can say who deleted it, but restoring it replaces that.

- **Effect:** none yet, since every team is personal, and nothing shows who deleted an item.
- **Fix, once shared teams show it:** add `deleted_by`, and `deleted_device` if it's shown, set by `Trash` and cleared by `Restore`, or record each in the audit log that the events epic adds.

### A user's colour scheme is chosen for one browser and one GUI

The web client's user menu saves a choice of light, dark, or the OS's scheme in the browser's storage, through [color-scheme.ts](../../libs/ui/src/lib/color-scheme.ts), for the web client's origin alone. The identity SPA and the public website, on origins of their own, still follow the OS, and another browser or device doesn't know the choice.

- **Effect:** a user who chose dark sees the sign-in page in light, if their OS prefers light, and chooses again on each device.
- **Fix, with the other user preferences that the localization and notifications epics bring:** save it with the user, through the API, and have each GUI read it, falling back to the browser's saved choice before sign-in.

### The colour-scheme script isn't hashed

`color-scheme.js` is served from each GUI's root under the same name in every build, with no cache header of its own, so after a change a browser may run its cached copy for a short while.

- **Fix, if it changes often:** give it a version in its URL, or move it under `/assets` with a hash, and name it from each page through the build.

### The tables' item links are link-styled buttons

The business items list and the trash link each row to its item with a `RouterLinkButton` whose variant is `link`, which underlines only on hover, while every other link to a page is now `ui`'s text link, `RouterLink`, which is always underlined, as story 45 made the pages' other links. A business item's list of subitems links each row with a `RouterLink` already.

- **Fix:** make them `RouterLink`s, as the subitems' table does, when the tables next change.

### Signing in and changing an email repeat each other's steps

`EmailSignIn` and `EmailChange` each ask for an email, count what an address was sent, and redeem a link or a code once, over a table of their own, and so do their endpoints. They share their secrets, rules, limits, and problems, in [apps/identity/EmailProofs/](../../apps/identity/EmailProofs), but not those steps, since two flows don't yet show which parts every proof needs.

- **Effect:** a fix to one flow's steps, such as to [its limits](#sign-in-limits-are-approximate), must be made in the other too.
- **Fix:** when [account security](../upcoming-epics.md#epic-11-account-security) adds a third proof, extract the steps that all three share into one service.

### The SPAs each model the API's problems

The web client's [problem.ts](../../apps/web-client-spa/src/api/problem.ts) and the identity SPA's [json-api.ts](../../apps/identity-spa/src/json-api.ts) each have a `Problem` type, a `Result`, and a parser for problem details, with the same fallbacks, `networkError` and `serverError`. They differ in small ways: a success holds `data` in one and `value` in the other, and only the web client reads `errorCodes`, and only the identity SPA reads `attemptsLeft`.

- **Effect:** a change to how problems are read must be made in both. Two copies don't yet justify sharing them, but the staff console would add a third.
- **Fix:** when the [staff console](../upcoming-epics.md#epic-13-staff-console) adds a third SPA, export one `Problem`, `Result<T>`, and parser from [api-client](../../libs/api-client), since the API and the identity host answer with the same [error shape](technical-spec.md#errors). Each SPA keeps its own wording.

### A subitem's year is typed, rather than picked

A subitem's month is a month of the year, picked from a list, and a year, typed in a text field, which is checked as it's typed. React Aria's `NumberField` would refuse anything but a number, but it commits its value on blur without flushing it, so the form's native check, which `ApiForm` runs on submit, misses a year typed just before **Save**.

- **Effect:** a user can mistype the year, though the form then explains the mistake by its field.
- **Fix, if it matters:** add a `NumberField` to `ui` whose validity is current when the form submits, such as by validating on each keystroke, and use it for the year.

### A subitem page whose business item moved goes to the business item

A subitem's page under `/business-items/~/drafts/{id}` or `/business-items/~/trash/{id}` goes, when its business item is no longer at that address, to the business item's own page, as story 59's parent routes do for every page under them, rather than to the subitem's page at the business item's new address.

- **Effect:** a user who opens an old link to a draft's or a trashed item's subitem lands on its business item, and must open the subitem again.
- **Fix:** let the parent route's answer take the path under it, and add it to the business item's address.

### The subitem trash restores from each subitem's page, rather than its row

The business items' trash has a **Restore** button in each row, and offers **Restore as a draft** above the table when one is refused. A business item's subitem trash only links each row to the subitem's page in the trash, which restores it, as story 64 asks.

- **Effect:** restoring a subitem takes one more click than restoring a business item, and the two trashes look alike but don't work alike.
- **Fix:** give the subitem trash's rows the business items' trash's **Restore**, and **Restore as a draft**, which every entity's trash has, as the [conventions](conventions.md#spas) say.

### A business item trashed elsewhere shows as it was, back from its subitem

A subitem write that's refused because its business item is in the trash, as someone else moved it there, says so, and marks what the web client knows of the business item as wrong, without fetching it again, so that the refused page doesn't give way to the business item's not being found. The parent route under the business item's address doesn't load it again while the user stays under that address, so its page, through the subitem's back link, shows it as it was, with **Edit** and **Delete**, until the page loads again, such as from the list.

- **Effect:** the user sees a business item outside the trash, whose edit or delete then says that it's in the trash.
- **Fix, if it matters:** have the parent route load the item again when its query is invalidated, such as through the router's `shouldReload`, or go to the business item's own address once the refusal is shown.

### A list's drafts and trash are links, rather than tabs

The business items list, and an item's subitems, link to their drafts and their trash beside their heading. Each is a page of its own, with its own heading, its own columns, and a back link to the list. Many products show a collection's other views as tabs above it instead, such as **All**, **Drafts**, and **Trash**, which say that the three are one collection, and switch between them in place.

- **Effect:** the user leaves the list for its drafts or its trash, and comes back by the back link, rather than switching between them.
- **Fix, if an entity gains more views:** make them tabs above the list, and drop those pages' back links. Each view can keep its own columns.

### A table's row opens its item by script, rather than as a link

Clicking anywhere in a row of a business items or subitems table, or pressing Enter on it, opens its item, through the row's `onAction`, which navigates with the router. React Aria can make the row a link itself, through its `href`, but only once its `RouterProvider` is wired to TanStack Router, with string paths, which gives up the typed `to` and `params` that the links check.

- **Effect:** a middle-click, or Cmd-click, on a row's other cells opens the item in the same tab, rather than a new one. The link in its first cell still opens a new tab.
- **Fix, if users expect it of the whole row:** wire React Aria's `RouterProvider` to the router, with `useHref` from `router.buildLocation`, and give each row an `href` built from its address.

### A table's columns are chosen for one browser

Each business items or subitems table saves the columns a user shows or hides, and their widths, in the browser's storage, through [use-table-columns.ts](../../libs/ui/src/hooks/use-table-columns.ts), under a key of its own. The subitems' tables share their keys across business items. Another browser or device starts from the defaults.

- **Effect:** a user who tailors a table does it again on each device.
- **Fix, with the other user preferences that the localization and notifications epics bring:** save them with the user, through the API, as [a colour scheme should be](#a-users-colour-scheme-is-chosen-for-one-browser-and-one-gui).

### A refused field shows no error when it changed last

When the API refuses a field that the user changed last before **Save**, the form doesn't show that field's error, though it shows each other refused field's. Changing a business item's rank last, to a rank that's taken, shows only the canonical ID's error, in `new-business-item-page.test.tsx`'s test of what the API refused. Its tests pass only because they change the tier and the notes after the rank. It's likely in how [api-form.tsx](../../apps/web-client-spa/src/api-form.tsx) holds `validationErrors`, or in React Aria clearing a field's server error as its change commits.

- **Effect:** a user who changes a unique field last, such as a canonical ID, isn't told why the save was refused.
- **Fix:** find and fix it in `ApiForm`, and test a refusal of the field changed last, in each entity's form tests.

### BusinessItem and Subitem repeat each layer

The two entities copy each other's domain type, mapping, operations, list query, web client modules, demo data, and tests, rather than sharing them, since two entities don't yet show which parts every entity needs. [What the two entities repeat](how-tos/business-entities.md#what-the-two-entities-repeat) lists them.

- **Effect:** a fix to one entity's copy, such as to how a lost race is answered, must be made in the other too.
- **Fix:** when the third entity is added, extract what all three share, a layer at a time.

## Accessibility

### A table's column headers are named by script

A column header in `ui`'s [table.tsx](../../libs/ui/src/components/table.tsx) holds its label, its options button, and its resizer, so its accessible name would be all three, such as "Name Name column options Resize column Name", which a screen reader reads as it moves through the column's cells. React Aria's `Column` passes neither `aria-label` nor `aria-labelledby` through, so `TableHead`'s ref callback sets the header's `aria-labelledby` to its label, and points the resizer's at the label too.

- **Effect:** none for users. A React Aria upgrade that renames the resizer's input, or names the header itself, can undo it, which the stories' and the web client's tests, which find headers by their exact names, would catch.
- **Fix, once React Aria lets a column be named:** pass the name as a prop, and drop the ref callback.

### The web client's component tests check contrast only in light

`ui`'s stories run in both colour schemes, and the end-to-end tests check a page of each GUI in dark. The web client's own component tests, whose axe checks cover its pages' states, run only in light.

- **Fix, if a page's own classes start to affect colour:** run them in dark too, as `ui`'s `storybook-dark` project does.

### A rail link's tooltip repeats its name to screen readers

React Aria's tooltip describes its trigger, through `aria-describedby`, while it's shown, and a keyboard's focus shows it at once. So a screen reader announces a rail link in the app shell's collapsed navigation by its name, then by its tooltip, which says the same, as shadcn/ui's sidebar does.

- **Effect:** a little noise for screen reader users who collapse the navigation, with nothing missing.
- **Fix:** if users of screen readers find it noisy, keep the tooltip from describing its trigger, such as by hiding it from assistive technology, and check that the link's name still comes from its hidden label.

### A shown tooltip is outside every landmark

React Aria puts a shown tooltip in a container at the end of the body, which axe's `region` rule, a best practice, reports as content outside every landmark. So the end-to-end journeys check a page with axe only while no tooltip is shown, and `ui`'s stories, whose checks leave out the `region` rule, as Storybook's do, cover the tooltip's own contrast and roles.

- **Effect:** none for users, since the tooltip only repeats its trigger's name, and its trigger is in a landmark. A journey that checked a page with a tooltip shown would fail.
- **Fix:** if a journey needs to, render tooltips into a container inside the page's landmarks, through React Aria's `UNSTABLE_PortalProvider`, or leave the `region` rule out of the check for tooltips' containers.

## Tooling and operations

### A .NET host that fails at startup never exits in a container

Found with the identity host's image tests, and reproduced with the API's image. A .NET host runs as PID 1 in its container. When it throws an unhandled exception, such as an `OptionsValidationException` for a missing setting, the runtime aborts with `SIGABRT`, which the kernel ignores for PID 1, so the process hangs, and the container keeps running.

- **Effect on AWS:** an API task that fails at startup stays running, unhealthy, until its load balancer's health check gives up on it, rather than stopping at once, so a failed rollout takes longer to roll back, and its tasks' status doesn't say why.
- **Fix:** set `initProcessEnabled` in each host's task definition, under `linuxParameters`, so that an init process is PID 1, as `podman run --init` makes it, and test it in each host's image tests. The identity host's image tests already run with `--init`, and the live epic's identity host bullet requires it.

### A DB migrator image test hides why its first run failed

`DbMigratorImageTests.SecondRun_AppliesNothing` ignores the exit code of the migrator's first run. Under the load of `CI=true mise verify`, which runs every image's tests at once, that run has been seen to fail, and the test then reports only that `__EFMigrationsHistory` doesn't exist. It passed on rerunning, so the cause wasn't found.

- **Fix:** assert that the first run exits `0`, with its output in the message, as the second run's assertion does, so that the next failure says why.

### A pending email change's link token hash is nullable

`pending_email_changes.link_token_hash` was added as nullable, so that the identity host's previous version, which doesn't set it, could still ask for changes during a rollout. Every change asked for since has one, and a link finds only those, so a change without one works only by its code.

- **Fix:** once every running version sets it, add a migration that deletes the rows without one, which have long expired, and makes the column `NOT NULL`, and make `PendingEmailChange.LinkTokenHash` required.

### `mise tasks` doesn't list the tasks by stage

mise has no field that groups tasks, as just's `[group]` did, and `mise tasks` lists them in alphabetical order, not the order of `mise.toml`. The standard's names start with their verb, such as `prep-deps` and `prep-session`, so they group by verb, not by stage.

- **Effect:** a newcomer reading `mise tasks` doesn't see the order that work happens in. [CONTRIBUTING.md](../../CONTRIBUTING.md) and `mise.toml` still show it.
- **Fix, if mise adds one:** group the tasks by stage. Tags don't help, since `mise tasks` doesn't group by them.

### A failing task adds mise's own error line

When a task exits nonzero, mise prints `[<task>] ERROR task failed` after the task's own output, which neither `quiet` nor `silent` suppresses. A task's own message, such as a check's, already says what failed, as just's `[no-exit-message]` left it.

- **Effect:** one redundant line at the end of each failure's output.
- **Fix, if mise adds a setting for it:** turn the line off in `mise.toml`.

### `check-deploy-env` checks more than the standard's

The dev handbook's Dev commands standard has `check-deploy-env` check only that a deploy environment is selected, and that the repository defines it. This repository's also checks the environment's files, the AWS CLI and SOPS, and the AWS sign-in, since every command that acts on a deploy environment needs them all, and runs only this check first.

- **Effect:** it fails where the standard's would pass, such as when you're signed out, and it repeats some of what `check-configs` and `check-secrets` check, through the same functions.
- **Fix, if it confuses:** have the commands that act on a deploy environment run `check-configs`, `check-secrets`, and a check of the sign-in, and narrow `check-deploy-env` to the standard's.

### `tofu-check` runs OpenTofu's tests

The standard's `check` is static analysis, and its tests are `test` targets. `tofu-check` runs `tofu test` too, after `tofu validate`.

- **Effect:** `CI=true mise verify` runs the OpenTofu tests as a check, and there's no way to run them alone, by the standard's names.
- **Fix, if they grow slow:** move `tofu test` into a `test` target of each configuration.

### Nothing checks which install of a tool the `PATH` finds

mise installs every pinned tool before a task runs, and a task runs mise's own. But an Nx target run directly, such as `nx test api-tests`, runs whatever the `PATH` finds first, which is mise's only where mise is activated, and nothing else that has the same tools comes ahead of it, such as a Node from nvm.

- **Effect:** in a misconfigured shell, a target can run an unpinned version, and fail in a way that doesn't name the cause. npm's `engine-strict` still stops npm commands on an incompatible Node, and `global.json` pins the .NET SDK.
- **Fix, if it bites:** a check that compares what the `PATH` finds with `mise bin-paths`, in the checks that the affected targets already depend on.

### In Development, a request that can't be read gets a 500

ASP.NET Core throws for a request that it can't bind, such as `?limit=many`, or a body that isn't JSON, only in Development, where `RouteHandlerOptions.ThrowOnBadRequest` is on by default, and the exception handler answers `500`. Outside Development, it answers `400` itself.

- **Effect:** a contributor sees an unexpected error, in the API's logs too, for a client's mistake, and a test that hosts the API in Development can't show the `400`.
- **Fix:** turn `ThrowOnBadRequest` off in the [service defaults](../../libs/service-defaults), or have the exception handler answer a `BadHttpRequestException` with its own status.

### Reapplying the demo data sets an edited item back to its first version

The DB seeder's `UpsertAsync` sets every value of a demo BusinessItem, including its `version`, so a demo item that someone edited goes back to version 1 as `mise start`, or `mise seed-db`, reapplies the data. A client that still holds the item's first version, such as a form left open, can then save over it without a conflict.

- **Effect:** only locally, on demo items, where reapplying the data discards edits anyway.
- **Fix, if it confuses a demo:** increment the stored version, rather than setting it, when the seeder changes an item.

### The product's name is in many places

Each SPA has a `product.ts` of its own, and the public website, the identity SPA's `index.html`, the identity host's emails, the AppHost, and the API's OpenAPI documents name it themselves, as [reskinning](how-tos/reskinning.md#the-display-name) lists.

- **Fix, when a product renames it:** move the constant into a library that every GUI uses, such as `ui`, and have the emails and their sender default to it.

### The workstation setup assumes Zsh

The dev handbook's guides, which [CONTRIBUTING.md](../../CONTRIBUTING.md#workstation-prerequisites) links to for setting up mise and SOPS, assume macOS and Zsh, and VS Code's tasks and debug sessions run in a Zsh login shell, through `terminal.integrated.automationProfile.osx` in [.vscode/settings.json](../../.vscode/settings.json). The repository's own commands don't depend on the shell.

- **Effect:** a contributor who uses Bash, or Linux, adapts the handbook's steps themselves, and on Linux, VS Code's tasks and debug sessions find mise's tools only if VS Code was started from a shell where mise is activated.
- **Fix, if a contributor needs it:** add Bash and Linux variants to the handbook's guides, and an `automationProfile.linux` beside the macOS one.

### The dev handbook that the setup links to is private

CONTRIBUTING.md links to the [dev handbook](https://github.com/bryandrenner/dev-handbook)'s guides for setting up mise and SOPS, and the handbook's repository is private, as this one is for now.

- **Effect:** once this repository is public, or duplicated by a product org, anyone without access to the handbook can't follow those steps.
- **Fix:** make the handbook public before this repository is, and check that each link from CONTRIBUTING.md still resolves.

### Pointing `DOCKER_HOST` at Podman's socket fails the Testcontainers suites

If Testcontainers can't find a Docker endpoint, [CONTRIBUTING.md](../../CONTRIBUTING.md#workstation-prerequisites) suggests running `podman-mac-helper`, or pointing `DOCKER_HOST` at the socket that `podman machine inspect` gives. On a Mac that has the helper's `/var/run/docker.sock`, setting `DOCKER_HOST` that way failed all four suites that used Testcontainers at the time, and unsetting it fixed them. The .NET image tests use it now too.

- **Effect:** every database, SMTP, and .NET image test fails with `DockerContainerNotFoundException`, as the resource reaper, the container that Testcontainers starts first, is gone before it's ready. Nothing in the error names `DOCKER_HOST`.
- **Likely cause, unconfirmed:** Testcontainers mounts the socket at `DOCKER_HOST`'s path into the reaper, and that path exists on the Mac, but not in Podman's machine.
- **Fix:** confirm the cause, then either drop the suggestion for macOS, or add the `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE` that makes it work.

### Some workstation setup isn't specific to this repository

[CONTRIBUTING.md](../../CONTRIBUTING.md) still describes setup that any repository using the same tools would repeat: Podman's machine and Testcontainers' socket, and pointing C# Dev Kit at mise's .NET.

- **Fix:** when the dev handbook has guides for Podman and for .NET with mise, link to them, and keep here only what's specific to this repository, such as the Podman machine's memory.

### On macOS, signing in hangs until the keychain allows the identity host's keys

In Development, the identity host signs and encrypts its tokens with OpenIddict's development certificates, whose keys are in the current user's certificate store, which on macOS is the login keychain. Since the .NET 10.0.16 runtime, using them shows a dialog asking to allow `B2cStarter.Identity` to use the key, and the host waits for it. So signing in stops at `/connect/authorize`, with the CPU idle, once the authorization code is created, and the end-to-end tests time out. **Always Allow** doesn't stop the dialog from coming back, likely because each build gives the host's executable a new signature. Linux, as in CI, has no keychain, and the tests below end to end use certificates of their own.

- **Effect:** on a Mac, local sign-in, `mise start`, and `nx e2e-test web-client-e2e` hang until someone answers each dialog.
- **Fix:** in Development, create the signing and encryption certificates once, as PKCS #12 files under the identity host's `.local/` folder, and load them with `X509CertificateLoader`, as outside Development, so that their keys never touch the keychain.

### The cross-host tests failed once in a full verify

`app-host-tests:cross-host-test` failed once in `CI=true mise verify`, and passed in the run before it and when it ran alone. The full run's output didn't keep the test's error.

- **Fix, if it recurs:** rerun it with `--output-style=static` to keep the failing test's message, then look for a startup or timing race between the hosts that the AppHost starts.

### Clones side by side share the browser's cookies

Each clone's hosts are at `localhost`, on ports of its own, and a browser keeps `localhost`'s cookies whatever the port. So in one browser profile, signing in to one clone's web client signs out of another's. [Run another clone beside this one](../../CONTRIBUTING.md#run-another-clone-beside-this-one) says to open each clone in its own profile.

- **Effect:** only on a workstation that runs two clones at once, in one browser profile.
- **Fix, if it trips people up:** name the hosts' cookies for the clone's slot, as the AppHost sets them, or serve each slot at a host name of its own, under `dev.localhost`, which the HTTPS development certificate covers.

### A host run alone uses the first clone's ports

`nx start <host>`, and VS Code's configuration for one host, run it with its launch profile, whose ports are those of slot 0, whatever the clone's slot. So in a later clone, a host run alone clashes with the first clone's `mise start`, and doesn't match its own clone's ports.

- **Effect:** only when running one host alone, in a clone other than the first, while the first runs.
- **Fix:** have each host's `start` target move its launch profile's ports to the clone's slot, as the AppHost does.

### A deleted clone leaves its databases' volume

A clone's slot is freed once its folder is gone, but its PostgreSQL volume, `b2c-starter-<slot>-postgres-data`, stays, and the next clone in that slot starts with its data.

- **Effect:** a clone that takes a deleted clone's slot starts with that clone's data, and the volume takes disk space until then.
- **Fix:** run `mise drop-db` before deleting a clone, or have `mise prep-host` drop the volume of a slot that it frees.

### Nothing checks that an alert keeps its marker on its own line

Prettier's `proseWrap: "never"`, in [prettier.config.ts](../../prettier.config.ts), joins a paragraph's lines. An alert written in GitHub's usual form, `> [!NOTE]` with its text on the next line, is joined into one line on commit, and GitHub then shows a plain quote that starts with `[!NOTE]`. [Docs](../../CONTRIBUTING.md#docs), in CONTRIBUTING.md, says to put a blank `>` line after the marker, but nothing enforces it.

- **Fix:** fail the Markdown check on a line that starts with an alert's marker and goes on with text, with a message that names the blank `>` line. Drop the check if Prettier learns to keep an alert's marker on its own line.

### In a worktree, `nx` can run against another checkout

Nx trusts `NX_WORKSPACE_ROOT_PATH` over its working directory, and a shell that an Nx process or an editor started can inherit it, with that checkout's `node_modules/.bin` first on its `PATH`. Only `mise clean`, in [mise.toml](../../mise.toml), sets its own.

- **Effect:** in a Git worktree, `mise verify` can check, and write its output to, the main checkout, without saying so. It happened to both of the agents that last worked in one.
- **Workaround:** `unset NX_WORKSPACE_ROOT_PATH`, and put the worktree's `node_modules/.bin` first on the `PATH`.
- **Fix:** set the variable to mise's `config_root` for every task, in mise.toml's `[env]`, if that doesn't stop Nx from finding its root elsewhere.

### The dormant AWS layer is still checked

The AWS layer is [frozen](how-tos/deploying.md#whats-deployed), rather than deleted, since [epic 21](../upcoming-epics.md#epic-21-production-on-aws) builds `prod` from it. Its 10 OpenTofu configurations each keep their `tofu-check` and `tflint`, and the scripts that deploy keep their tests.

- **Effect:** `CI=true mise verify` runs 20 tasks for code that nothing uses, and an upgrade can need a change to it. Nor does `mise prep` ready anyone to deploy, so nothing shows whether [Get operator access](how-tos/deploying.md#get-operator-access) still works.
- **Fix:** when [epic 9](../upcoming-epics.md#epic-9-sign-up-and-businessitems-live) starts, if epic 21 doesn't follow it, tag the commit, and delete the layer, so that epic 21 can start from the tag. Otherwise, follow Get operator access, and fix what `mise check-deploy-env` misses.

### The deploy scripts have their own YAML reader and schema validator

[environment-files.ts](../../tools/commands/src/environment-files.ts) reads a subset of YAML, and [json-schema.ts](../../tools/commands/src/json-schema.ts) validates a subset of JSON Schema, from when no script could import a package. Only the deploy layer uses them, and nothing is deployed for now.

- **Effect:** an environment's files can hold only `key: value` lines, and each new need widens hand-written parsing.
- **Fix, when the deploy layer is next used:** replace them with the `yaml` package and Zod.

### The code and inherited docs still say B2C Starter

Trueheading merges from B2C Starter, so its code keeps the foundation's names and display name, and its inherited docs still mention B2C Starter's epics and stories, whose links the link check skips. Renaming them now would conflict on most merges, and break silently where a new upstream file names a namespace that no longer exists.

- **Effect:** users see "B2C Starter", and contributors meet two names. The `b2c_starter`, `b2c-starter`, and `b2cstarter` identifiers can't be renamed without moving data once an environment is deployed.
- **Fix:** follow [Divorce from B2C Starter](proposals/b2c-starter-divorce.md): rename the one-way identifiers before Trueheading's first deployment, and do the rest once merges from B2C Starter stop.
