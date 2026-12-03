# Upcoming stories

The stories that deliver the immediate epics, in the order they should land, all on a workstation, under `mise start`: [web client polish](upcoming-epics.md#4-web-client-polish-local), [account settings](upcoming-epics.md#5-account-settings-local), [drafts, the trash, and uniqueness](upcoming-epics.md#6-drafts-the-trash-and-uniqueness-local), [subitems](upcoming-epics.md#7-subitems-local), and [the local demo](upcoming-epics.md#8-the-local-demo), which [story 41](#41-prove-the-local-demo-from-a-fresh-clone) proves. The epics say what each delivers and why it comes when it does. This document says how to get there in small, verifiable steps.

So far, only the first epic and the last have their stories. Each epic between them gets its stories here once the one before it is nearly done.

- [How to read this document](#how-to-read-this-document)
- [Every story](#every-story)
- [The sequence](#the-sequence)
- [4. Web client polish (local)](#4-web-client-polish-local)
- [8. The local demo](#8-the-local-demo)

## How to read this document

- Each story is one changeset: atomic, verified, and leaving `main` working, with every check passing and `mise start` running everything.
- Each story names who it's for, what they can do once it lands, and the scenarios that show it's done. The consumers are contributing developers (human or agent), operators, visitors, and users: people signed in to the web client. Until [sign-up and BusinessItems go live](upcoming-epics.md#9-sign-up-and-businessitems-live), visitors and users reach the web client only as `mise start` runs it.
- Stories are grouped by epic, and numbered in the recommended order. A story can start once the stories it depends on have landed, so some can run in parallel. For example, collapsing the navigation ([story 46](#46-collapse-the-navigation-to-icons)) doesn't wait for the business items pages' changes (stories 44 and 45). Stories 41 and 42 keep the numbers they had when they ended the BusinessItem exemplar, though they now land last.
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
- Words each piece of user-facing text as a FormatJS message, with a stable, dotted key and an English `defaultMessage`, and checks each new or changed screen with axe in its component tests.
- Extends the end-to-end journeys, in [apps/web-client-e2e](../apps/web-client-e2e), to cover what it adds for visitors or users.
- Gives each new table in the product's database a `team_id` and a row-level security policy, or a place on the team-independent allowlist, `Tenancy.TeamIndependentTables`.
- Decides each new operation's access through the one policy check, and allows anonymous callers only where the operation says so.
- Gives each new entity demo data, in the DB seeder's `demo` data set.

The conventions that follow `CONTRIBUTING.md`'s [codebase tour](../CONTRIBUTING.md#codebase-tour) say how to do each.

## The sequence

Web client polish, locally:

| #   | Story                                                                                                       | For   | Depends on |
| --- | ----------------------------------------------------------------------------------------------------------- | ----- | ---------- |
| 43  | [Greet on Home, without what the navigation repeats](#43-greet-on-home-without-what-the-navigation-repeats) | Users | —          |
| 44  | [Move business items to `/business-items`](#44-move-business-items-to-business-items)                       | Users | 43         |
| 45  | [Tidy the business items pages' links](#45-tidy-the-business-items-pages-links)                             | Users | 44         |
| 46  | [Collapse the navigation to icons](#46-collapse-the-navigation-to-icons)                                    | Users | —          |
| 47  | [End each page with a footer](#47-end-each-page-with-a-footer)                                              | Users | 46         |
| 48  | [Ask before leaving unsaved edits](#48-ask-before-leaving-unsaved-edits)                                    | Users | 45         |

[Account settings](upcoming-epics.md#5-account-settings-local), [drafts, the trash, and uniqueness](upcoming-epics.md#6-drafts-the-trash-and-uniqueness-local), and [subitems](upcoming-epics.md#7-subitems-local) each get their stories when they're next.

The local demo:

| #   | Story                                                                                              | For                     | Depends on                        |
| --- | -------------------------------------------------------------------------------------------------- | ----------------------- | --------------------------------- |
| 41  | [Prove the local demo from a fresh clone](#41-prove-the-local-demo-from-a-fresh-clone)             | Contributing developers | Each story of the epics before it |
| 42  | [Write the recipe for adding a business entity](#42-write-the-recipe-for-adding-a-business-entity) | Contributing developers | Each story of the epics before it |

## 4. Web client polish (local)

The epic's [decisions](upcoming-epics.md#decisions) apply to each of its stories.

### Pages and paths

#### 43. Greet on Home, without what the navigation repeats

As a user, I want Home to greet me without a button that seems to do nothing, or links that the navigation already has, so that what's there means something.

Acceptance:

- Home shows the product's name, and greets the user by their display name, for the part of the day, as it does now.
- It has no **Refresh the greeting** button, and no **Business items** or **Add a business item** links.
- When the greeting can't be loaded, Home says so, with **Try again**, as account settings does.

Notes:

- The button fetched `/internal/me` again, which answers the same until something changes the display name, and showed nothing while it did, so it seemed to do nothing. Its tests, in [landing-page.test.tsx](../apps/web-client-spa/test/landing-page.test.tsx), which recover from a failed load, move to **Try again**.
- The end-to-end journeys that press Home's **Add a business item** after signing up, in [business-items.test.ts](../apps/web-client-e2e/src/business-items.test.ts), go through the navigation and the list's button instead.

#### 44. Move business items to `/business-items`

As a user, I want the business items pages at paths named for them, with every page but an item's under `~`, such as `/business-items/~/new`, so that a link says what it opens, and no canonical ID is off limits because a page has it.

Acceptance:

- The pages move, and work as before:
  - The list moves to `/business-items`.
  - A new item moves to `/business-items/~/new`.
  - The trash moves to `/business-items/~/trash`.
  - Each item, a trashed one too, moves to `/business-items/{canonicalId}`, until [drafts, the trash, and uniqueness](upcoming-epics.md#6-drafts-the-trash-and-uniqueness-local) gives drafts and trashed items addresses of their own.
- Every link, the navigation's included, the toast's **Open the trash**, and each move after saving or deleting, goes to the new paths.
- `/items`, and every path under it, is not found, like any other unknown path.
- A signed-in user sees the not-found page in the app shell, and a signed-out visitor goes to sign in first.
- A user can give an item the canonical ID `new` or `trash`, and open it at `/business-items/new` or `/business-items/trash`.

Notes:

- `~` can't be a canonical ID, which starts with a letter or a digit, so the reserved canonical IDs retire: `ReservedCanonicalIds` and its `reserved` code, in [BusinessItemContent.cs](../libs/database/BusinessItemContent.cs), `RESERVED_CANONICAL_IDS`, in [business-item-form.ts](../apps/web-client-spa/src/business-item-form.ts), their tests, and what `CONTRIBUTING.md` and the technical spec say of them.
- Record the convention in the technical spec's [conventions at one-way doors](engineering/technical-spec.md#conventions-at-one-way-doors): an entity's page is named by its canonical ID, and every other page of its resource is under `~`. The links that users keep make it a one-way door.
- Rename the four `_signed-in.items.*.tsx` routes, putting the new item's and the trash's under a `~` segment, and commit the regenerated `routeTree.gen.ts`. Check that TanStack Router's file-based routing, the Vite dev server, and the BFF's fallback to the SPA each pass `~` on as a plain segment. TanStack Router escapes a segment in brackets, if it needs to.
- The paths appear in [web-client-shell.tsx](../apps/web-client-spa/src/web-client-shell.tsx), the SPA's pages, [business-item-trash.ts](../apps/web-client-spa/src/business-item-trash.ts), a comment in [business-item-query.ts](../apps/web-client-spa/src/business-item-query.ts), the component and end-to-end tests, `CONTRIBUTING.md`, and comments in `BusinessItemContent.cs`, `BusinessItemContentTests.cs`, and [BusinessItemEndpoints.cs](../apps/api/BusinessItems/BusinessItemEndpoints.cs). The BFF's and `spa-hosting`'s tests use `/items` only as an example of a SPA's path, so they can keep it.
- The API's paths don't change. The BFF forwards only what's under `/api/`, so `/business-items` is the SPA's.
- The not-found page moves into the shell through a catch-all route under `_signed-in`, which sends a signed-out visitor to sign in first, as each route under it does.

#### 45. Tidy the business items pages' links

As a user, I want each business items page to offer each action once, in the form that says what it does, and a way back to the list, so that I don't take a link for a button that deletes, or lose my place.

Acceptance:

- On the list, **Trash** is a text link, with its icon, rather than a button. **Add a business item** stays a button, as the page's main action.
- An item's page has no **Add another business item** or **Business items** links, and a trashed item's page has no **Trash** button.
- The new item's page, each item's page, while editing too, and the trash each have a back link above their heading: "‹ Business items", or "‹ Trash" on a trashed item's page. It goes there whichever way the user arrived.
- The back link to the list brings it back as the user last sorted and filtered it in that tab.
- The trash's **Business items** button gives way to its back link.
- The new item's **Cancel** goes back to the list, rather than Home.

Notes:

- `ui` gains a text link, `Link`, composing React Aria's `Link`, styled as the join step's links are, with a story, and [icons.tsx](../libs/ui/src/components/icons.tsx) gains a back icon.
- Each page makes its own `createLink(LinkButton)` today. Move it into one module, with the router's version of the text link beside it, and point `CONTRIBUTING.md`'s convention, which names [not-found-page.tsx](../apps/web-client-spa/src/pages/not-found-page.tsx) as the example, at it.
- The editor renders its own `<main>`, in [business-item-editor.tsx](../apps/web-client-spa/src/business-item-editor.tsx), so it has its own back link.
- The list's last search can be kept for the tab in `sessionStorage`, in the form that [business-item-list.ts](../apps/web-client-spa/src/business-item-list.ts) reads.

### The app shell

#### 46. Collapse the navigation to icons

As a user, I want to shrink the navigation to its icons, rather than hide it, so that it takes little room, and stays one click away.

Acceptance:

- On a wide screen, the navigation's toggle, named "Collapse navigation" or "Expand navigation", collapses the side panel to a rail of icons, and expands it again.
- Each icon in the rail shows its link's name in a tooltip, on hover and on keyboard focus, and each link keeps its accessible name.
- The rail marks the current page's link, as the panel does.
- The browser keeps the choice, and the navigation opens as the user left it.
- On a phone, the toggle opens the navigation in a sheet, as it does now.

Notes:

- `ui` gains a tooltip, from the registry's `aria-vega` style, if it has one, or composing React Aria's `TooltipTrigger` and `Tooltip`, with a story. shadcn/ui's sidebar collapses to its icons in the same way.
- `AppNavLink` takes its icon and its label apart, rather than as children, and learns from `AppShell`, through a context, whether the navigation is collapsed, so that it can hide its label from sight but not from screen readers, and show it in a tooltip.
- [app-shell.tsx](../libs/ui/src/components/app-shell.tsx) keeps the choice under `appShell.sidebarHidden`. Rename it for what it now means. A browser that had hidden the panel sees it expanded once.
- The app shell's story, and [web-client-shell.test.tsx](../apps/web-client-spa/test/web-client-shell.test.tsx), at a desktop's viewport, cover both states, and the [reskinning how-to](engineering/how-tos/reskinning.md#the-app-shell) describes the rail.

#### 47. End each page with a footer

As a user, I want each page to end with the product's copyright, and links to its terms, its privacy policy, and its homepage, so that I can find them from anywhere, as on other sites.

Acceptance:

- Every page in the app shell, the join step and the not-found page included, ends with a footer: "© {year} {holder}", and links to **Terms**, **Privacy**, and the product's homepage, which go to the public website that `mise start` runs.
- The links open in a new tab, as the join step's do.
- The year is the current one, in the browser's time zone.
- On a short page, the footer sits at the bottom of the window.
- The holder's name is set in one place, beside the product's name, in [product.ts](../apps/web-client-spa/src/product.ts).

Notes:

- The join status, from `GET /internal/join`, which already names the terms' and the privacy policy's URLs, gains the homepage's, from a new setting beside theirs in [JoinOptions](../apps/api/Joining/JoinOptions.cs), which the AppHost sets from the public website's endpoint, as it sets theirs, as does the API's `launchSettings.json`.
- The footer reads the join gate's query, which is around every page in the shell, so no page makes a new call, and the component tests that count a page's calls still hold.
- `ui`'s app shell gains a `footer`, which the web client fills, since `ui` knows nothing of the API.
- The [reskinning how-to](engineering/how-tos/reskinning.md) lists the holder's name with what a product renames.

### Forms

#### 48. Ask before leaving unsaved edits

As a user, I want to be asked before I leave a form with edits I haven't saved, so that a stray click doesn't lose them.

Acceptance:

- With unsaved edits in the new item's form, or in an item's editor, following a link, the navigation, or a back link, or pressing the browser's back button, opens a dialog that asks whether to leave without saving. **Keep editing**, which has the focus, and which Escape chooses, stays, and **Leave** goes, discarding the edits.
- Reloading, closing the tab, or signing out, with unsaved edits, gets the browser's own prompt, whose words the browser decides.
- A form without edits never asks, and neither does saving, nor **Cancel**, which says that it discards them.

Notes:

- The guard is in [BusinessItemForm](../apps/web-client-spa/src/business-item-form-view.tsx), which compares its `values` with its `initialValues`, over every field, and starts again when the editor remounts it by its `key`.
- It's one hook, such as `useUnsavedEditsGuard`, over TanStack Router's `useBlocker`, with `shouldBlockFn` and `withResolver`, so that account settings and subitems can reuse it.
- Set `enableBeforeUnload` to whether there are edits. The router's `beforeunload` handler doesn't ask `shouldBlockFn`, so it would otherwise prompt for a form without any.
- The move to the item after a save, in [new-business-item-page.tsx](../apps/web-client-spa/src/pages/new-business-item-page.tsx), and the new item's **Cancel**, which is a link, pass `ignoreBlocker`, since the form still holds its values when they run.
- `ui` gains a confirmation dialog, whose role is `alertdialog`, composing React Aria's `ModalOverlay`, `Modal`, and `Dialog`, as its sheet does, or from the registry's `aria-vega` style, if it has one, with a story.
- Signing out leaves through `leavePage`, which sets the browser's location, so the browser's prompt covers it.

## 8. The local demo

The epic's [decisions](upcoming-epics.md#decisions-4) apply to each of its stories.

### The demo and the recipe

#### 41. Prove the local demo from a fresh clone

As a contributing developer, I want to get from a fresh clone to a demo of the product on my own workstation by following `CONTRIBUTING.md`, so that the demo works on any contributor's machine, not only on the one it was built on.

Acceptance:

- Someone who didn't write `CONTRIBUTING.md` follows it on a clean workstation, from cloning to `mise start`, without the tools that only deploying needs, and every gap they find is fixed.
- They sign in as a demo user through Mailpit, and show each of the local epics' user outcomes, from [web client polish](upcoming-epics.md#outcomes) to [subitems](upcoming-epics.md#outcomes-3): adding, finding, editing, and saving drafts of business items and subitems, resolving a conflict, trashing and restoring them, restoring one as a draft, and changing their display name and their email.
- `CONTRIBUTING.md` has a short demo walkthrough: which demo user to sign in as, and how to show each outcome, such as a conflict, from two tabs, and an email change, through Mailpit.
- After a demo, `mise db-reset` returns the local system to its demo data.

Notes:

- The setup is tuned for macOS, so prove it there first. A gap found on Linux is fixed too, or listed in `CONTRIBUTING.md` as a rough edge.

#### 42. Write the recipe for adding a business entity

As a contributing developer, human or agent, I want a recipe for adding a business entity, or a child of one, so that each entity after BusinessItem and Subitem gets tenancy, validation, concurrency, paging, drafts, the trash, demo data, and tests right the first time.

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
