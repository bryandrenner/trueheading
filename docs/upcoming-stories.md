# Upcoming stories

The stories that deliver the [immediate epics](upcoming-epics.md), in the order they should land, all on a workstation, under `mise start`. The epics say what each delivers and why it comes when it does. This document says how to get there in small, verifiable steps.

Each immediate epic has its stories.

## How to read this document

- Each story is one changeset: atomic, verified, and leaving `main` working, with every check passing and `mise start` running everything.
- Each story names who it's for, what they can do once it lands, and the scenarios that show it's done. The consumers are contributing developers (human or agent), operators, visitors, and users: people signed in to the web client. Until [sign-up and BusinessItems go live](upcoming-epics.md#epic-9-sign-up-and-businessitems-live), visitors and users reach the web client only as `mise start` runs it.
- Stories are grouped by epic, and listed in the order they should land. Each names the stories it depends on, and can start once they've landed, so some can run in parallel. Stories 41 and 42 keep the numbers they had when they ended the BusinessItem exemplar, though they now land last.
- Acceptance scenarios describe outcomes, not implementation. Notes record decisions, gotchas, and pointers.
- The plan changes as stories teach us things. When a story lands, move it to [Done](#done), keeping its heading, with a line that summarizes what landed, if its title doesn't. When an epic is done, remove its stories from Done, since the epic's own summary records them, and add the next epic's.

## Every story

Besides its own acceptance scenarios, each story:

- Updates tests for what it changes, and passes all checks, in `CI=true mise verify`, and in CI while it's on. Each treats warnings as errors.
- Updates the docs where it changes how to set up, run, check, or deploy, or changes a [convention](engineering/conventions.md), as [Docs](../CONTRIBUTING.md#docs), in `CONTRIBUTING.md`, describes. It explains how its code works in the code itself, rather than in the docs.
- Updates the [technical spec](engineering/technical-spec.md) if it changes a decision recorded there, or its status, such as from planned to in use, and the [vision](product/product-vision.md) if it settles one of its open questions.
- Follows every convention in [conventions.md](engineering/conventions.md). A review looks for those that no check enforces, which it marks.
- Needs no cloud service, and adds no infrastructure (see [Local first, then live](upcoming-epics.md#how-to-read-this-document)). A new host runs under `mise start`, with no image, until a later epic deploys it. Each existing image still builds, and passes its tests and scan, in `CI=true mise verify`, with stand-ins for any setting that only a deployment would supply, as the identity host's image tests do for its certificates.

## Epic 7: Subitems

The epic's [decisions](upcoming-epics.md#decisions) apply to each of its stories, and each story keeps to the vision's [subitem rules](product/product-vision.md#the-businessitem-exemplar). Each story extends the end-to-end journey with what it adds. Story 62 can run in parallel with story 61.

### The business item's pages

#### Story 59: Load a business item once for the pages under it

As a contributing developer, I want each of a business item's three addresses to be a parent route, so that a subitem's pages can sit under whichever address its business item is at.

Acceptance:

- `/business-items/{canonicalId}`, `/business-items/~/drafts/{id}`, and `/business-items/~/trash/{id}` each load the business item in a parent route, whose index route shows its page.
- The parent route, rather than the page, decides whether the item is at the address that's opened, and goes to the item's own when it isn't, as each page does today, so that a page under it gets the same answer.
- Nothing that a user sees changes, and the component and end-to-end tests pass without changes to what they check.

Notes:

- In TanStack Router's flat files, `_signed-in.business-items.$canonicalId.tsx` becomes the parent, with the loader, and renders an `Outlet`, and `_signed-in.business-items.$canonicalId.index.tsx` renders the page. The same goes for the drafts' and the trash's `$id`.

### Adding, finding, and editing

#### Story 60: Add a subitem, and open it

As a user, I want to add a subitem to a business item, and open it at a page of its own, with each mistake explained by its field, so that what I save is always valid.

Depends on [story 59](#story-59-load-a-business-item-once-for-the-pages-under-it).

Acceptance:

- A business item's page, outside the trash, offers **Add a subitem**, at `…/subitems/~/new`, which takes a canonical ID, a name, and a month, and goes to the subitem's page, at `…/subitems/{canonicalId}`, once it's saved. The subitem's page shows each of its values, and links back to its business item.
- Each field is required. A malformed canonical ID, a name that isn't one line, and a month that isn't a year and a month are each an error by its field, which the form shows as I type, and which the API answers with too.
- A canonical ID or a month that another subitem of the same business item has is an error by its field, even when two saves take it at once. Another business item's subitems don't count.
- The subitem records who created and last updated it, when, and on what device, and its version.
- `createSubitem`, `getSubitem`, and `listSubitems`, with its `canonicalId` filter, are in the `public` OpenAPI document, marked unstable, under the scopes `subitems:read` and `subitems:write`, and the web client calls them through `api-client`.
- A subitem, or a business item's subitems, of another team is a `404`, not a `403`, and the isolation tests cover `subitems`.
- Deleting a business item's row deletes its subitems, which a database test proves.
- The demo users' business items have subitems.

Notes:

- The migration creates the whole table, with its draft flag and `deleted_at`, so that its partial unique indexes, `WHERE NOT is_draft AND deleted_at IS NULL`, are written once, though drafts and the trash come later. Its composite foreign key needs a unique key on `business_items (team_id, id)`.
- The month is a `date`, as the epic decides. The web client shows it in the user's locale, such as "March 2027".
- The subitem's page finds it through `listSubitems`'s `canonicalId` filter, as a business item's page finds the item through `listBusinessItems`'s. Each subitem page has a route under each of its business item's addresses, each a thin file over one shared component.
- `SubitemContent` parses a canonical ID by the rules of `BusinessItemContent`, which the vision says it shares, without a shared abstraction yet.

#### Story 61: List a business item's subitems on its page, by month

As a user, I want to see a business item's subitems on its page, by month, so that I find each one without leaving it.

Depends on [story 60](#story-60-add-a-subitem-and-open-it).

Acceptance:

- A business item's page, at any of its addresses, lists its subitems by month, with each one's canonical ID, linked to its page, its name, and its month. With none, it says so, and offers adding one, outside the trash.
- It loads more, a page at a time, and no page repeats or skips a subitem while others are added.
- A cursor from another business item's list, or from another sort or filter, is refused by its field.

Notes:

- `listSubitems` sorts only as the pages need: by `month` here, as its default. Stories 63 and 64 add `updatedAt` and `deletedAt`. Each sort has an index that begins with `business_item_id`, and [apps/api/Paging/](../apps/api/Paging) pages it, as it does business items.
- The cursor's fingerprint includes the business item, so that a cursor from another business item's list is refused.

#### Story 62: Edit a subitem, and resolve its edit conflicts

As a user, I want to edit a subitem, and choose what wins when my save conflicts with another device's, so that it stays correct, and I never lose an edit without knowing.

Depends on [story 60](#story-60-add-a-subitem-and-open-it).

Acceptance:

- **Edit**, on a subitem's page, changes its name and its month, with the same validation as adding one, and saves, naming its version with `If-Match`. Its canonical ID can't be changed, as a finished business item's can't.
- A save over a newer version says where and when the subitem changed, with **Reload** and **Overwrite**, as a business item's does. A save without a version is a `428`.
- A form with unsaved edits asks before it's left.
- `updateSubitem` is in the `public` OpenAPI document.

Notes:

- The editor copies [business-item-editor.tsx](../apps/web-client-spa/src/business-items/business-item-editor.tsx), and its conflict handling, rather than sharing them, as the epic decides. `UnsavedEditsGuard` is shared already.

### Drafts and the trash

#### Story 63: Save a subitem as a draft

As a user, I want to save an unfinished subitem as a draft, so that I can come back to it without losing what I've entered.

Depends on [story 61](#story-61-list-a-business-items-subitems-on-its-page-by-month) and [story 62](#story-62-edit-a-subitem-and-resolve-its-edit-conflicts).

Acceptance:

- Adding or editing a subitem can save it as a draft, with any field empty, its canonical ID too, which shows it as untitled, and with a canonical ID or a month that another subitem has. What it has is checked as a finished subitem's is.
- A draft's canonical ID can be changed, or left out. Finishing a draft requires each field, and refuses a canonical ID or a month that another finished subitem of its business item has, by field, even when two saves finish drafts with one value at once.
- A business item's subitem drafts are listed at `…/subitems/~/drafts`, with the latest changed first, linked from its page, and each opens at `…/subitems/~/drafts/{id}`. The business item's page lists only finished subitems. Finishing a draft, or turning a finished subitem back into one, goes to its page at its new address.
- A draft is marked as one, in text, wherever it's shown.
- The demo data has a subitem draft.

Notes:

- `listSubitems` gains a `draft` filter, and the `updatedAt` sort, as `listBusinessItems` has. `updateSubitem` takes `canonicalId` for a draft, as `updateBusinessItem` does.

#### Story 64: Trash and restore a subitem, as it was or as a draft

As a user, I want a deleted subitem to go to its business item's trash, and to restore it, as a draft when another subitem has its values now, so that deleting by mistake costs nothing.

Depends on [story 63](#story-63-save-a-subitem-as-a-draft).

Acceptance:

- **Delete**, on a subitem's page, moves it to the trash, goes to its business item's page, and shows a toast that undoes it.
- A business item's trashed subitems are listed at `…/subitems/~/trash`, with the latest deleted first, and when each was deleted. Each opens at `…/subitems/~/trash/{id}`, read-only, with **Restore**. Changing a trashed subitem is a `409` problem whose `code` is `inTrash`.
- A new or a finished subitem may take a trashed one's canonical ID or month. Restoring a finished subitem whose canonical ID or month another finished subitem now has is refused, saying which, by field, and offers **Restore as a draft**, which brings back the same subitem, as a draft. A trashed draft always comes back as it was.
- `deleteSubitem` and `restoreSubitem`, with its `asDraft`, are in the `public` OpenAPI document.
- The demo data has a trashed subitem, and another whose month a finished subitem now has.

Notes:

- `listSubitems` gains a `trashed` filter, and the `deletedAt` sort, as `listBusinessItems` has.

#### Story 65: Keep a trashed business item's subitems

As a user, I want trashing a business item to leave its subitems as they are, so that restoring it brings them all back.

Depends on [story 64](#story-64-trash-and-restore-a-subitem-as-it-was-or-as-a-draft).

Acceptance:

- A business item's page in the trash lists its subitems, unchanged and read-only, and each subitem's page under it opens read-only, with no **Add**, **Edit**, **Delete**, or **Restore**.
- While a business item is in the trash, adding, changing, trashing, or restoring one of its subitems is a `409` problem that says its business item is in the trash, and changes nothing.
- Restoring the business item, as it was or as a draft, brings back its subitems as they were, those in its subitem trash included.
- The demo data has subitems under `hazel-crate`, which is in the trash.

Notes:

- The problem's `code`, such as `businessItemInTrash`, differs from a trashed subitem's `inTrash`, so that the web client words each.
- A subitem's write reads its business item with a lock, such as `FOR SHARE`, so that trashing the business item at the same time can't slip between the check and the write.

## Epic 8: The local demo

The epic's [decisions](upcoming-epics.md#decisions-1) apply to each of its stories.

### The demo and the recipe

#### Story 41: Prove the local demo from a fresh clone

As a contributing developer, I want to get from a fresh clone to a demo of the product on my own workstation by following `CONTRIBUTING.md`, so that the demo works on any contributor's machine, not only on the one it was built on.

Depends on every story of the epics before it.

Acceptance:

- Someone who didn't write `CONTRIBUTING.md` follows it on a clean workstation, from cloning to `mise start`, without the tools that only deploying needs, and every gap they find is fixed.
- They sign in as a demo user through Mailpit, and show each of the local epics' user outcomes, from [web client polish](upcoming-epics.md#epic-4-web-client-polish-local) to [subitems](upcoming-epics.md#outcomes): adding, finding, editing, and saving drafts of business items and subitems, resolving a conflict, trashing and restoring them, restoring one as a draft, and changing their display name and their email.
- `CONTRIBUTING.md` has a short demo walkthrough: which demo user to sign in as, and how to show each outcome, such as a conflict, from two tabs, and an email change, through Mailpit.
- After a demo, `mise drop-db`, then `mise start`, returns the local system to its demo data.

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
  - The web client's pages, their paths under the `~` control root, and their link in the app shell's navigation, in [web-client-shell.tsx](../apps/web-client-spa/src/shell/web-client-shell.tsx).
  - The demo data, and the tests at each level.
- [Guides](../CONTRIBUTING.md#guides), in `CONTRIBUTING.md`, lists it.
- Someone who didn't write it follows it to add a throwaway entity, on a branch that's never merged, and every gap they find is fixed.

Notes:

- With two entities, what the layers repeat isn't abstracted yet (see [DRY with the Rule of Three](engineering/engineering-principles.md#dry-with-the-rule-of-three)). The recipe names each repetition, so that the third entity can abstract it.

## Done

No story is done since the last epic was. [Done](upcoming-epics.md#done), in the epics, summarizes each finished epic.
