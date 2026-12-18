# Trueheading

> [!NOTE]
>
> See [CONTRIBUTING.md](CONTRIBUTING.md) for a developer quick-start.

## Contents

- [Contents](#contents)
- [Introduction](#introduction)
- [Status](#status)
- [Disambiguating concepts](#disambiguating-concepts)

## Introduction

<!-- MAINTAINER: Describe what Trueheading is, and who it's for, here. -->

Trueheading is built on [B2C Starter](https://github.com/bryandrenner/b2c-starter), a foundation for consumer SaaS, and merges its improvements, so its code still uses B2C Starter's names. [Merging from B2C Starter](CONTRIBUTING.md#merging-from-b2c-starter) says how.

## Status

<!-- MAINTAINER: This is the one home of what's built, and of the facts that are true only for now. Link here, rather than restating them. Update it when a change, or a merge from B2C Starter, builds something, or changes one of the facts. -->

**Built,** and run on a workstation with `mise start`:

- Signing up, joining, and signing in, by an emailed link or code. Each user gets a personal team, whose data is kept apart from every other team's.
- Account settings, where a user changes their display name and their email.
- BusinessItems, and each one's subitems, with drafts, the trash, and edit conflicts.
- The API, the identity host, the web client, and a public website with placeholder pages.
- Demo users with demo data, a [walkthrough](CONTRIBUTING.md#demo-walkthrough) to demo it, and a [recipe](docs/engineering/how-tos/business-entities.md) for adding a business entity.

**Not built yet,** and arriving from B2C Starter:

- Multi-factor authentication, and its recovery codes
- The staff console, and holding, banning, or restoring a user
- Features toggled per user, and the billing seam

The [technical spec](docs/engineering/technical-spec.md#decisions) says which of its tools are in use.

**For now:**

- **Nothing is deployed.**
- **The AWS layer is dormant.** The OpenTofu configurations, the settings in `envs/`, and the commands that deploy are kept for `prod`, and nothing uses them. [What's deployed](docs/engineering/how-tos/deploying.md#whats-deployed) says when to change them.
- **CI is turned off,** and so is the deploy workflow. `CI=true mise verify`, on your own machine, is what checks a change before it's pushed.

## Disambiguating concepts

The docs use "account" only as UI language ("account settings", "delete your account"), never as a domain term. As a domain term it would mean a user in one place, a team in another, and a billing account in a third.

### People

- An **identity** is what a person signs in as: one proven email, kept by the identity host in the identity store, apart from the product's database. Its ID, the OIDC `sub`, stays the same when its email changes, and the code calls it the **subject**.
- A **user** is a person who has joined the product: Trueheading's customer. Their record refers to their identity by its subject, and holds what the product knows of them, such as their display name. An identity that hasn't joined has no user.
- To **sign in** is to prove an identity to the identity host, such as with the link or the code that it emails. The first sign-in with an email creates its identity, but not a user.
- To **join** is to become a user: a signed-in person gives a display name, attests to the minimum age, and accepts the terms and the privacy policy. Joining creates their user, their personal team, and their owner membership in it, all at once.
- To **sign up** is the whole of a new person's path: signing in for the first time, then joining. No single operation does it.
- A **caller** is whoever sends a request to the API, as their access token identifies them. A caller may not have joined yet. Once the API has found a joined caller's user and membership, they're the request's **current member**, `CurrentMember` in the code.

### Teams

- A **team** is the tenant: a group of users who share data.
  - A **personal team** is the one that each customer user gets by joining. The GUIs don't show it by default.
  - A **shared team** is one that several users belong to. The data model allows for them, so that they can be added.
- A **membership** is a user's place in a team. It carries one of the team roles: **owner**, **member**, or **viewer**.
- The **acting team** is the team whose data a request reads and changes. The API finds it from the user's memberships, never from the request.
- A **personal API key** belongs to a membership and acts as that member, in that team.

### BusinessItems

- A **BusinessItem** is the exemplar of a business entity: a generic, team-owned record that shows how to build one. A product org copies it to [add an entity of its own](docs/engineering/how-tos/business-entities.md). See [The BusinessItem exemplar](docs/product/product-vision.md#the-businessitem-exemplar) for its properties and rules.
- A **canonical ID** is the identifier that users choose for an item, and see in its page's URL. It isn't the item's database ID, which is generated, and which other records refer to it by.
- A **draft** is an item saved before it's finished, so it may leave out fields that a finished one requires.
- The **trash** holds deleted items, which can be restored from it.

### GUIs and staff

- The **web client** is the web-based end-user GUI. The docs avoid calling it "the app", because that has too many false friends, and "the workspace", because many consumer products call a team a workspace.
- A **third-party app** is another product that a user connects to this one.
- **Staff** are Trueheading's _internal_ staff. They work through dedicated **staff users**, separate from customer users.
- The **staff console** is the GUI that staff use for instance troubleshooting, customer service, and other internal operations.
