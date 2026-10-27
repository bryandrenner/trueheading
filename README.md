# B2C SaaS Foundation

> [!NOTE]
> See [CONTRIBUTING.md](CONTRIBUTING.md) for a developer quick-start.

## Contents

- [Contents](#contents)
- [Introduction](#introduction)
- [Disambiguating concepts](#disambiguating-concepts)
- [See also](#see-also)

## Introduction

The Foundation is is a deploy-ready, fully instrumented, open-source starter repository for consumer (B2C) SaaS. A startup duplicates it and has a working product skeleton on day one.

Every runtime, framework, and dependency is preselected and preconfigured. Foundational tooling decisions — runtime, language, APIs, front end, CMS, documentation, frameworks, deployment — have been made deliberately, up front, to maximize robustness and minimize future distractions and refactors.

The repo ships the features nearly every consumer SaaS product eventually needs but no user ever notices: account creation, sign-in, account recovery, users, teams, and team memberships. It goes further than typical boilerplate by including operator-facing tooling that startups usually build late and badly: customer-service controls to hold, ban, or restore a user, and to toggle features per user. Billing is included as a deliberate seam rather than a half-built integration, so whatever payment provider arrives later drops in cleanly.

Alongside those, it ships a minimal example feature ("BusinessItem") and the essential deployables: an API, an end-user web client, and a staff console. CI/CD and developer experience are wired end-to-end, so the first commit deploys. The whole structure is designed to be navigated and extended by LLM coding agents, so a founder's first prompt produces product code, not plumbing. With the technical decisions already made or teed up, agent and human collaboration can focus on business value from day one.

## Disambiguating concepts

The Foundation itself is a product used to build other products, and it is treated as a product whether or not it is ever sold. To avoid confusion, unless otherwise specified the word **product** refers to the derivative product. **Product org** refers to the organization (typically a startup) that builds upon the foundation to provide their unique product.

Within a product instance:

- A **user** is a person who can sign into the product: their core identity, and the product org's customer.
- A **team** is the tenant: a group of users who share data.
  - Every customer user has a **personal team**, created at signup. It's opaque (hidden from the user) by default.
  - A product org may easily implement the ability for users to create **shared teams** and belong to several.
- A **membership** is a user's place in a team. It carries one of the team roles: **owner**, **member**, or **viewer**. Out-of-the-box, the concept of "membership" is opaque
- A **personal API key** belongs to a membership and acts as that member, in that team.

This document uses "account" only as UI language ("account settings", "delete your account"), never as a domain term. As a domain term it would mean a user in one place, a team in another, and a billing account in a third.

**The web client** is the web-based end-user GUI. This document deliberately avoids calling it "the app", because that has too many false friends, and "the workspace", because many consumer products call a team a workspace. By contrast, a **third-party app** would be a product that a user connects to this one via integration.

**Staff** refers to the product org's _internal_ staff, who maintain and provide their distinct product. Staff work through dedicated **staff users**, separate from customer users. The **staff console** is the GUI used by staff to perform instance troubleshooting, customer service, and other internal operations.

## See also

See the extended [product vision](docs/product-vision.md).
