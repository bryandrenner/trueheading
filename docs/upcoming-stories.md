# Upcoming stories

The stories that deliver the [immediate epics](upcoming-epics.md), in the order they should land, all on a workstation, under `mise start`. The epics say what each delivers and why it comes when it does. This document says how to get there in small, verifiable steps.

So far, only the last epic has its stories. [Subitems](upcoming-epics.md#epic-7-subitems-local), which comes first, gets its stories here next, now that [drafts, the trash, and uniqueness](upcoming-epics.md#epic-6-drafts-the-trash-and-uniqueness-local) is done.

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
