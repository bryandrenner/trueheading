# Upcoming stories

The stories that deliver the [immediate epics](upcoming-epics.md), in the order they should land, all on a workstation, under `mise start`. The epics say what each delivers and why it comes when it does. This document says how to get there in small, verifiable steps.

So far, only the first and the last epics have their stories. [Subitems](upcoming-epics.md#epic-7-subitems-local) gets its stories here once [drafts, the trash, and uniqueness](upcoming-epics.md#epic-6-drafts-the-trash-and-uniqueness-local) is nearly done.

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

## Epic 6: Drafts, the trash, and uniqueness

The epic's [decisions](upcoming-epics.md#decisions) apply to each of its stories. Story 57 can run in parallel with stories 54 to 56. Between stories 55 and 56, restoring an item whose canonical ID or rank another item has taken is refused, with no way round it yet, which is safe, since nothing is deployed.

### The trash

#### Story 54: Open a trashed item at its own address

As a user, I want each item in the trash to have a page of its own, by its ID, so that I can open it however many items share its canonical ID.

Acceptance:

- Each row of the trash links to its item's page, at `/business-items/~/trash/{id}`, which shows the item as it is, with when it was deleted, and **Restore**, but no **Edit** or **Delete**. Its back link goes to the trash.
- **Restore** brings the item back, and goes to its page at `/business-items/{canonicalId}`, with a toast that says it's restored.
- `/business-items/{canonicalId}` shows only an item outside the trash. For a canonical ID that only a trashed item has, it says that no item has it, and offers the trash, besides adding one.
- `/business-items/~/trash/{id}` for an item that isn't in the trash goes to its page at `/business-items/{canonicalId}`. One for an ID that the team has no item with says that no item in the trash has it.
- Deleting an item that someone else has already moved to the trash goes to its page in the trash, and says that it was already there. Restoring one that someone else has already restored goes to its page, and says that it was already restored.

Notes:

- The page loads the item through `getBusinessItem`, which answers with a trashed item too, so the API doesn't change. `byCanonicalId`, in [business-item-queries.ts](../apps/web-client-spa/src/business-items/business-item-queries.ts), stops looking in the trash.
- The item's page, in [business-item-page.tsx](../apps/web-client-spa/src/business-items/business-item-page.tsx), shows both a finished item and a trashed one today. The trashed item's page shares its details with it.
- A write keeps what the web client has of the item under both its ID and its canonical ID. A trashed item leaves its canonical ID's entry, which a loader with `staleTime: 'static'` would otherwise go on showing, since that skips an invalidated entry too.

#### Story 55: Free the trash's canonical IDs and ranks

As a user, I want to give a new or a finished item the canonical ID or the rank of an item in the trash, so that what I've deleted doesn't hold values that I need.

Depends on [story 54](#story-54-open-a-trashed-item-at-its-own-address).

Acceptance:

- Adding an item, or saving a finished one, with the canonical ID or the rank of an item in the trash saves it.
- Restoring a trashed item whose canonical ID or rank an item outside the trash now has is refused, saying which, by field, and nothing changes. A draft is refused too, until [story 58](#story-58-let-drafts-share-change-or-leave-out-a-canonical-id-and-rank) frees drafts' values.
- When two saves take the same canonical ID or rank at once, one is refused by its field, as now.

Notes:

- The two unique indexes in [BusinessItemConfiguration](../libs/database/BusinessItemConfiguration.cs) become partial, `WHERE deleted_at IS NULL`, in a new migration, and [BusinessItemUniqueness](../apps/api/BusinessItems/BusinessItemUniqueness.cs) leaves out the trash.
- `restoreBusinessItem` answers with a `409` problem whose `code` is `restoreConflict`, and which names each field, as `errorCodes` does. A restore that loses a race to the index is refused the same way. Its OpenAPI description, and `deleteBusinessItem`'s, which says that a trashed item keeps its values, change with it, as `api-client` does.
- `takenInTrash` retires, from the API, the web client's messages, and the [conventions](engineering/conventions.md#api-operations), which say instead that the trash holds no unique values.
- The end-to-end journey's trashing test, which shows the trash holding the values, shows them freed instead.

#### Story 56: Restore an item as a draft

As a user, I want to restore an item whose canonical ID or rank is taken as a draft, so that I get it back, and fix what's taken, rather than losing it.

Depends on [story 55](#story-55-free-the-trashs-canonical-ids-and-ranks).

Acceptance:

- When restoring an item is refused because its values are taken, the trash, and the trashed item's page, each say which, and offer **Restore as a draft**.
- **Restore as a draft** brings back the same item, with its ID, its values, and its history, as a draft.
- The demo data has a trashed item whose rank a finished item has, so that a demo can restore it as a draft.

Notes:

- `restoreBusinessItem` takes `asDraft`, such as a query parameter, and the restored draft's page is at `/business-items/{canonicalId}` until [story 57](#story-57-list-drafts-and-open-each-by-its-id) gives drafts their own address.
- The demo data is in [DemoDataSet.cs](../apps/db-seeder/DataSets/DemoDataSet.cs).

### Drafts

#### Story 57: List drafts, and open each by its ID

As a user, I want my drafts in a list of their own, each at its own address, so that the list of business items shows only what's finished, and a draft is found however many share its canonical ID.

Acceptance:

- `/business-items/~/drafts`, linked from the list beside the trash, lists the team's drafts outside the trash, sorted and paged as the trash is, and each links to its page at `/business-items/~/drafts/{id}`.
- The list of business items shows only finished items, and has no draft filter. A link that has one still opens the list, without it.
- Saving a new item as a draft goes to its page at `/business-items/~/drafts/{id}`. Finishing a draft goes to its page at `/business-items/{canonicalId}`, and saving a finished item as a draft goes to its page among the drafts.
- `/business-items/{canonicalId}` shows only a finished item. `/business-items/~/drafts/{id}` for an item that isn't a draft goes to its address.

Notes:

- `listBusinessItems` gains a filter, such as `drafts`, that lists only drafts, and its default leaves them out. Its `draft` sort retires, unless the drafts' list keeps it.
- A trashed draft's page stays at `/business-items/~/trash/{id}`, and restoring it goes to its page among the drafts.

#### Story 58: Let drafts share, change, or leave out a canonical ID and rank

As a user, I want a draft to take any canonical ID and rank, or none, so that I can start an item before I know what it'll be called, and check its values only when I finish it.

Depends on [story 55](#story-55-free-the-trashs-canonical-ids-and-ranks) and [story 57](#story-57-list-drafts-and-open-each-by-its-id).

Acceptance:

- Saving a draft with the canonical ID or the rank of another item, draft or finished, saves it.
- A draft's canonical ID can be changed, or left out, when it's added or edited. A draft without one shows as untitled, in the drafts' list and on its page.
- Finishing a draft refuses a canonical ID or a rank that a finished item outside the trash has, by its field, and a missing canonical ID, as any other required field.
- Restoring a trashed draft always brings it back as it was.
- The demo data has a draft that shares a finished item's canonical ID.
- A database test shows the index refusing one of two saves that finish drafts with the same canonical ID at once.

Notes:

- The unique indexes become `WHERE NOT is_draft AND deleted_at IS NULL`, and `canonical_id` nullable, except for a finished item, through `ck_business_items_complete`.
- `updateBusinessItem` takes `canonicalId` for an item that's a draft before the update, and ignores it, or refuses it, for a finished one. Its summary, "every field … but its canonical ID", changes with it.
- `BusinessItemContent`'s canonical ID becomes optional for a draft, as its other required fields are, and the form's canonical ID field becomes editable while the item is a draft.
- The list's sort by canonical ID puts a missing one last, as it does a draft's other empty fields.

## Epic 8: The local demo

The epic's [decisions](upcoming-epics.md#decisions-2) apply to each of its stories.

### The demo and the recipe

#### Story 41: Prove the local demo from a fresh clone

As a contributing developer, I want to get from a fresh clone to a demo of the product on my own workstation by following `CONTRIBUTING.md`, so that the demo works on any contributor's machine, not only on the one it was built on.

Depends on every story of the epics before it.

Acceptance:

- Someone who didn't write `CONTRIBUTING.md` follows it on a clean workstation, from cloning to `mise start`, without the tools that only deploying needs, and every gap they find is fixed.
- They sign in as a demo user through Mailpit, and show each of the local epics' user outcomes, from [web client polish](upcoming-epics.md#epic-4-web-client-polish-local) to [subitems](upcoming-epics.md#outcomes-1): adding, finding, editing, and saving drafts of business items and subitems, resolving a conflict, trashing and restoring them, restoring one as a draft, and changing their display name and their email.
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

None yet, since Epic 5's stories left Done with it.
