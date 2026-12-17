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

## Epic 8: The local demo

The epic's [decisions](upcoming-epics.md#decisions) apply to each of its stories.

### The demo and the recipe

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

#### Story 41: Prove the local demo from a fresh clone

Two people who didn't write `CONTRIBUTING.md` followed it from a fresh clone, on a separate workstation, to the demo, and found no gaps. `CONTRIBUTING.md` gained a [demo walkthrough](../CONTRIBUTING.md#demo-walkthrough), and `mise drop-db`, then `mise start`, was shown to return the system to its demo data.

#### Story 66: Run clones side by side

`mise prep` gives each clone of the repository a slot on the workstation, from 0 to 9, in its `clone.local.json`, and records it in a registry of the workstation's clones, in the user's config folder, so that no two clones have the same one. The AppHost moves every port that it fixes, and its dashboard's, by 10 for each slot after 0, and gives each slot a PostgreSQL volume of its own. So two clones run `mise start` at once, `mise drop-db` and `mise seed-db` change only their own clone's databases, and the end-to-end tests run against their own clone's system. The first clone keeps its ports and volume. `mise start` checks that the clone has a slot, through `check-host`, and the AppHost no longer opens a browser, since it printed the dashboard's URL already. [Run another clone beside this one](../CONTRIBUTING.md#run-another-clone-beside-this-one), in `CONTRIBUTING.md`, says how.
