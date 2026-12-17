# B2C Starter

> [!NOTE]
>
> See [CONTRIBUTING.md](CONTRIBUTING.md) for a developer quick-start.

## Contents

- [Contents](#contents)
- [Introduction](#introduction)
- [Status](#status)
- [Disambiguating concepts](#disambiguating-concepts)

## Introduction

B2C Starter is being built to be a deploy-ready, fully instrumented, open-source foundation for consumer (B2C) SaaS. A startup will duplicate it, and have a working product skeleton on day one. This introduction describes that goal, and [Status](#status) says how much of it is built.

Every runtime, framework, and dependency is preselected and preconfigured. Foundational tooling decisions — runtime, language, APIs, front end, CMS, documentation, frameworks, deployment — have been made deliberately, up front, to maximize robustness and minimize future distractions and refactors.

The finished repo will ship the features nearly every consumer SaaS product eventually needs but no user ever notices: account creation, sign-in, account recovery, users, teams, and team memberships. It will go further than typical boilerplate by including operator-facing tooling that startups usually build late and badly: customer-service controls to hold, ban, or restore a user, and to toggle features per user. Billing will be a deliberate seam rather than a half-built integration, so whatever payment provider arrives later drops in cleanly.

Alongside those, it will ship a minimal example feature ("BusinessItem") and the essential deployables: an API, an end-user web client, and a staff console. CI/CD and developer experience will be wired end-to-end, so the first commit deploys. The whole structure is designed to be navigated and extended by LLM coding agents, so a founder's first prompt produces product code, not plumbing. With the technical decisions already made or teed up, agent and human collaboration can focus on business value from day one.

## Status

<!-- MAINTAINER: This is the one home of what's built, and of the facts that are true only for now. Link here, rather than restating them. Update it when an epic is done, or when one of the facts changes. -->

**Built,** and run on a workstation with `mise start`:

- Signing up, joining, and signing in, by an emailed link or code. Each user gets a personal team, whose data is kept apart from every other team's.
- Account settings, where a user changes their display name and their email.
- BusinessItems, and each one's subitems, with drafts, the trash, and edit conflicts.
- The API, the identity host, the web client, and a public website with placeholder pages.
- Demo users with demo data, a [walkthrough](CONTRIBUTING.md#demo-walkthrough) to demo it, and a [recipe](docs/engineering/how-tos/business-entities.md) for adding a business entity.

**Not built yet,** each with the epic that brings it:

- [Multi-factor authentication, and its recovery codes](docs/upcoming-epics.md#epic-11-account-security)
- [The staff console, and holding, banning, or restoring a user](docs/upcoming-epics.md#epic-13-staff-console)
- [Features toggled per user, and the billing seam](docs/upcoming-epics.md#epic-14-feature-flags-entitlements-and-the-billing-seam)

The [upcoming epics](docs/upcoming-epics.md) say what's next, and list the rest. The [technical spec](docs/engineering/technical-spec.md#decisions) says which of its tools are in use.

**For now:**

- **Nothing is deployed.** The `dev` environment, which ran on AWS, is torn down. It returns with [epic 9](docs/upcoming-epics.md#epic-9-sign-up-and-businessitems-live), on Hetzner-based infrastructure that another repository provides, reachable only over Tailscale. `prod` arrives on AWS, in its own account, with [epic 21](docs/upcoming-epics.md#epic-21-production-on-aws).
- **The AWS layer is dormant.** The OpenTofu configurations, the settings in `envs/`, and the commands that deploy are kept for `prod`, and nothing uses them. [What's deployed](docs/engineering/how-tos/deploying.md#whats-deployed) says when to change them.
- **CI is turned off,** and so is the deploy workflow. `CI=true mise verify`, on your own machine, is what checks a change before it's pushed.

## Disambiguating concepts

B2C Starter itself is a product used to build other products, and it is treated as a product whether or not it is ever sold. To avoid confusion, unless otherwise specified the word **product** refers to the derivative product. **Product org** refers to the organization (typically a startup) that builds upon the foundation to provide their unique product.

The docs use "account" only as UI language ("account settings", "delete your account"), never as a domain term. As a domain term it would mean a user in one place, a team in another, and a billing account in a third.

### People

- An **identity** is what a person signs in as: one proven email, kept by the identity host in the identity store, apart from the product's database. Its ID, the OIDC `sub`, stays the same when its email changes, and the code calls it the **subject**.
- A **user** is a person who has joined the product: the product org's customer. Their record refers to their identity by its subject, and holds what the product knows of them, such as their display name. An identity that hasn't joined has no user. See [User-owned identity](docs/product/product-vision.md#user-owned-identity).
- To **sign in** is to prove an identity to the identity host, such as with the link or the code that it emails. The first sign-in with an email creates its identity, but not a user.
- To **join** is to become a user: a signed-in person gives a display name, attests to the minimum age, and accepts the terms and the privacy policy. Joining creates their user, their personal team, and their owner membership in it, all at once.
- To **sign up** is the whole of a new person's path: signing in for the first time, then joining. No single operation does it. See [Signup](docs/product/product-vision.md#signup).
- A **caller** is whoever sends a request to the API, as their access token identifies them. A caller may not have joined yet. Once the API has found a joined caller's user and membership, they're the request's **current member**, `CurrentMember` in the code.

### Teams

- A **team** is the tenant: a group of users who share data.
  - A **personal team** is the one that each customer user gets by joining. The GUIs don't show it by default.
  - A **shared team** is one that several users belong to. The data model allows for them, so that a product org can add them. See [Shared teams](docs/product/product-vision.md#shared-teams).
- A **membership** is a user's place in a team. It carries one of the team roles: **owner**, **member**, or **viewer**. See [Authorization: roles](docs/product/product-vision.md#authorization-roles).
- The **acting team** is the team whose data a request reads and changes. The API finds it from the user's memberships, never from the request.
- A **personal API key** belongs to a membership and acts as that member, in that team. See [API keys](docs/product/product-vision.md#api-keys).

### BusinessItems

- A **BusinessItem** is the exemplar of a business entity: a generic, team-owned record that shows how to build one. A product org copies it to [add an entity of its own](docs/engineering/how-tos/business-entities.md). See [The BusinessItem exemplar](docs/product/product-vision.md#the-businessitem-exemplar) for its properties and rules.
- A **canonical ID** is the identifier that users choose for an item, and see in its page's URL. It isn't the item's database ID, which is generated, and which other records refer to it by.
- A **draft** is an item saved before it's finished, so it may leave out fields that a finished one requires.
- The **trash** holds deleted items, which can be restored from it. See [Soft delete and archive](docs/product/product-vision.md#soft-delete-and-archive).

### GUIs and staff

- The **web client** is the web-based end-user GUI. The docs avoid calling it "the app", because that has too many false friends, and "the workspace", because many consumer products call a team a workspace.
- A **third-party app** is another product that a user connects to this one. See [Third-party apps](docs/product/product-vision.md#third-party-apps).
- **Staff** are the product org's _internal_ staff, who maintain and provide their distinct product. They work through dedicated **staff users**, separate from customer users. See [Staff identity](docs/product/product-vision.md#staff-identity).
- The **staff console** is the GUI that staff use for instance troubleshooting, customer service, and other internal operations. See [Staff console](docs/product/product-vision.md#staff-console).
