# Vision for B2C Starter

- [This document](#this-document)
  - [Tags](#tags)
- [Introduction](#introduction)
- [Target products](#target-products)
- [Disambiguating concepts](#disambiguating-concepts)
- [Out-of-the-box features](#out-of-the-box-features)
  - [Cross-cutting capabilities](#cross-cutting-capabilities)
    - [Users, teams, and memberships](#users-teams-and-memberships)
      - [Core entities](#core-entities)
      - [Shared teams](#shared-teams)
      - [User-owned identity](#user-owned-identity)
      - [Signup](#signup)
      - [Authorization: roles](#authorization-roles)
      - [User lifecycle and deletion](#user-lifecycle-and-deletion)
    - [Authentication and security](#authentication-and-security)
      - [Sign-in methods](#sign-in-methods)
      - [Sessions](#sessions)
      - [Abuse protection](#abuse-protection)
    - [Feature access and billing](#feature-access-and-billing)
      - [Feature flags and entitlements](#feature-flags-and-entitlements)
      - [Billing and plans](#billing-and-plans)
    - [Events, audit, and notifications](#events-audit-and-notifications)
      - [One event stream, several uses](#one-event-stream-several-uses)
      - [Audit](#audit)
      - [Notifications](#notifications)
    - [Service status](#service-status)
    - [Content and localization](#content-and-localization)
      - [Locale, market, and data residency](#locale-market-and-data-residency)
      - [Time zones and language](#time-zones-and-language)
    - [Data rights and privacy](#data-rights-and-privacy)
      - [Minimum age](#minimum-age)
    - [Growth and activation](#growth-and-activation)
    - [Accessibility](#accessibility)
    - [Compliance](#compliance)
    - [Trust and safety](#trust-and-safety)
    - [The BusinessItem exemplar](#the-businessitem-exemplar)
      - [Soft delete and archive](#soft-delete-and-archive)
      - [Concurrency conflicts](#concurrency-conflicts)
      - [Export](#export)
  - [Apps](#apps)
    - [Public website](#public-website)
      - [Help center](#help-center)
      - [Legal and consent](#legal-and-consent)
    - [Web client](#web-client)
    - [Mobile](#mobile)
    - [API](#api)
      - [Rate limiting](#rate-limiting)
      - [API keys](#api-keys)
      - [Third-party apps](#third-party-apps)
    - [Staff console](#staff-console)
      - [Hold, ban, and restore](#hold-ban-and-restore)
      - [Staff personas](#staff-personas)
      - [Staff identity](#staff-identity)
    - [CMS](#cms)
  - [Staff capabilities](#staff-capabilities)
    - [Business analytics](#business-analytics)
    - [Operations and observability](#operations-and-observability)
      - [Deployment posture](#deployment-posture)
  - [Developer experience](#developer-experience)
    - [Contributor docs](#contributor-docs)
    - [Build and quality tooling](#build-and-quality-tooling)
    - [Agent-readiness](#agent-readiness)
    - [Database data](#database-data)
    - [Upstream updates](#upstream-updates)
    - [License](#license)

## This document

This document provides an aspirational vision of "everything we could ever want". It is a compass direction, not a pass-fail goal. It is expected to evolve over time.

### Tags

This document includes light tags to inform later planning efforts.

The tags follow one deferral principle: defer by default, but never defer what is cheap now and unrecoverable later. Where a capability's later machinery depends on data written today, build only that data's shape (the seam) now. Where outside consumers will depend on a surface, keep it minimal until they do.

Roadmap tags:

- `[mvp]` — included in the MVP.
- `[mvp-non-deferrable]` — included in the MVP in full, never deferred: trivial now, unrecoverable later.
- `[mvp-seam]` — the MVP includes only the capability's seam: the cheap, write-time representation that its later machinery depends on. The machinery the item describes waits until the product needs it.
- `[mvp-restraint]` — included in the MVP, but contract-shaped: keep the surface minimal and coarse, and mark it unstable rather than promising it. Once outside consumers depend on a surface, every detail of it becomes hard to change.
- `[aspirational]` — features that would be nice but are especially long-term ideas.
- `[out-of-scope]` — features that are decidedly excluded from the vision.
  - Some are **enterprise-only, lucky to add on a revenue-funded rebuild**: capabilities that only business customers demand, through contracts, security reviews, and procurement. A consumer product rarely needs them. One that grows into selling to businesses is lucky to need them, and that revenue can fund an expensive refactor or a ground-up rebuild to get them. The foundation doesn't design for them or keep doors open to them. Each is marked "Enterprise-only, lucky to add on a revenue-funded rebuild", with its rationale.
  - Others wait for a trigger the foundation can't predict: real scale, real customer demand, outside consumers who depend on a contract, or an operating cost worth paying. API items that would expand the public contract (such as finer-grained credentials, bulk operations, path-versioned routes, and webhook delivery) are excluded the same way.

A feature with no roadmap tag (the default) is likely to be built, but _after_ the MVP.

Additional tags:

- `[vendor]` — a feature that will lean heavily on a FOSS library or service. A feature without this tag is likely to be more custom-built.
- `[question]` — a question left open deliberately.

## Introduction

**B2C Starter** is a deploy-ready, fully instrumented, open-source foundation for consumer (B2C) SaaS. A startup duplicates it and has a working product skeleton on day one.

Every runtime, framework, and dependency is preselected and preconfigured. Foundational tooling decisions — runtime, language, APIs, front end, CMS, documentation, frameworks, deployment — have been made deliberately, up front, to maximize robustness and minimize future distractions and refactors.

The repo ships the features nearly every consumer SaaS product eventually needs but no user ever notices: account creation, sign-in, account recovery, users, teams, and team memberships. It goes further than typical boilerplate by including operator-facing tooling that startups usually build late and badly: customer-service controls to hold, ban, or restore a user, and to toggle features per user. Billing is included as a deliberate seam rather than a half-built integration, so whatever payment provider arrives later drops in cleanly.

Alongside those, it ships a minimal example feature ("BusinessItem") and the essential deployables: an API, an end-user web client, and a staff console. CI/CD and developer experience are wired end-to-end, so the first commit deploys. The whole structure is designed to be navigated and extended by LLM coding agents, so a founder's first prompt produces product code, not plumbing. With the technical decisions already made or teed up, agent and human collaboration can focus on business value from day one.

## Target products

- For now, the foundation targets **subscription or prosumer products**: one person signs up and owns their data, which stays private to them.
- "B2B or B2C" is a spectrum, not a switch. The most likely product built on this foundation is a prosumer tool that later grows team plans; "consumer first, then sharing, then teams" is a common path (Notion, Figma, Dropbox, and Evernote all took it). So the foundation ships the seam for **teams**: collaborative groups, Notion-style, where a user can belong to several. That also covers families and households. See [Shared teams](#shared-teams).
- `[out-of-scope]` Social and user-generated-content products, and two-sided marketplaces. They bring trust-and-safety needs the foundation doesn't plan for; see [Trust and safety](#trust-and-safety).
- What makes a consumer foundation different: B2B has gated signups and contracts; B2C has anonymous attackers at volume, stricter and more self-serve privacy law, and low revenue per user. Those raise the priority of abuse protection, self-serve privacy, billing, and growth, and lower the priority of enterprise identity and administration.

## Disambiguating concepts

B2C Starter itself is a product used to build other products, and it is treated as a product whether or not it is ever sold. To avoid confusion, unless otherwise specified the word **product** refers to the derivative product. **Product org** refers to the organization (typically a startup) that builds upon the foundation to provide their unique product.

Within a product instance:

- A **user** is a person who can sign into the product: their core identity, and the product org's customer.
- A **team** is the tenant: a group of users who share data.
  - Every customer user has a **personal team**, created at signup. It's hidden in the MVP.
  - Later, users can create **shared teams** and belong to several.
- A **membership** is a user's place in a team. It carries one of the team roles: **owner**, **member**, or **viewer**. See [Authorization: roles](#authorization-roles).
- A **personal API key** belongs to a membership and acts as that member, in that team. See [API keys](#api-keys).

This document uses "account" only as UI language ("account settings", "delete your account"), never as a domain term. As a domain term it would mean a user in one place, a team in another, and a billing account in a third.

**The web client** is the web-based end-user GUI. This document deliberately avoids calling it "the app", because that has too many false friends, and "the workspace", because many consumer products call a team a workspace. **Third-party apps** are other products that a user connects to this one; see [Third-party apps](#third-party-apps).

**Staff** refers to the product org's _internal_ staff, who maintain and provide their distinct product. Staff work through dedicated **staff users**, separate from customer users; see [Staff identity](#staff-identity). The **staff console** is the GUI used by staff to perform instance troubleshooting, customer service, and other internal operations.

## Out-of-the-box features

### Cross-cutting capabilities

These features serve the product org's customers across multiple apps and services.

#### Users, teams, and memberships

##### Core entities

- `[mvp]` Users, teams, and memberships.
  - Each person has a **user**. Each customer user has a **personal team**, created with the user, and an owner membership in it. Staff users are the exception; see [Staff identity](#staff-identity).
  - A user has team-independent profile information.
  - A user has one **verified email**, which belongs to the user itself. See [User-owned identity](#user-owned-identity).
- `[mvp]` Multitenancy: each team is a tenant, and every record carries a `team_id` (its owning team), written by every insert. Team isolation is part of the MVP, not deferred.
  - Team-independent records, such as users and their verified email, have no `team_id` column, rather than a null one, and each such table is on an explicit allowlist, which a test enforces.
    - Why: a nullable `team_id` would let a team's record be written without its team, and every policy would have to decide what a null means.
- The identity paradigm should be industry-standard and compatible with OIDC (e.g., as implemented by OpenIddict) and relationship-based authorization (e.g., OpenFGA), as long as it delivers the features in this section. OIDC compatibility also makes [third-party apps](#third-party-apps) a natural later addition.

##### Shared teams

`[mvp-seam]` **Shared teams** are collaborative groups that several users belong to, Notion-style. A user can belong to several teams.

The seam the MVP builds:

- At signup, each user gets a hidden personal team.
- Every record carries `team_id`.
- A membership row links the user to their personal team, with the `owner` role.
- BusinessItem rank and canonical ID are unique per team.
- Authorization runs through one policy check, so roles, sharing, and per-resource permissions can later change in one place.
- Sessions are user-scoped, and the team is resolved per request (see [Sessions](#sessions)).
- The team, not the user, is the billing subject (see [Billing and plans](#billing-and-plans)).

The MVP has no team UI, invitations, or team switching.

Why: adding groups to a product whose records are owned by users reworks everything that keys on ownership. A hidden personal team costs little now and turns family or team plans into additions rather than a redesign; Notion, GitHub, and Figma work this way. The cost is hidden complexity that a pure consumer product may never use.

The machinery, after the MVP:

- Users create shared teams, and switch between teams without signing in again.
- **Invitations:**
  - An owner adds a person by email. This creates an **invitation**: a pending membership in "pending enrollment" status. "Pending enrollment" and "invitation" are one concept. Owners never create users directly.
  - The owner can either have an invitation email sent, or be given a link to forward to the person.
  - The person cannot complete enrollment without verifying via the email address the owner specified.
  - On enrollment, the pending membership becomes active. If the person already has a user, the membership attaches to it; otherwise their user (and their personal team) is created as part of enrolling.
  - Invitations can be resent and revoked.
  - Invitations expire after an app-configurable, sane duration.
  - Abuse protection for invitations:
    - Invitation sending is rate-limited per user and per team, and the number of pending invitations is capped.
    - Invitation emails carry no free-text message, and the user-supplied names in them (team and inviter) are short and never rendered as links.
    - The recipient can decline an invitation and report it.
    - Why: invitations let any user make the product send email to any address, with user-supplied text in it. Attackers abuse exactly this on established platforms: scam text placed in business names and invitation messages has gone out through Amazon Business's invite feature, sent from the platform's own authenticated mail. That harms recipients and the product's email deliverability alike.
- A personal team can become a shared team, by inviting others into it. That's how upgrading to a family or team plan moves nothing.
  - `[question]` Whether converting it gives the user a fresh personal team (presumably yes, so every customer user always has exactly one).
- A member can leave a shared team. The last-owner rule applies; see [Authorization: roles](#authorization-roles).
- Team lifecycle: owners can delete a shared team. A grace period follows, during which owners can restore it; downstream entities share that grace period; then the team is purged. The grace period is configurable alongside the others (see [User lifecycle and deletion](#user-lifecycle-and-deletion)).

##### User-owned identity

The guiding principle: **identity belongs to the user, not to any team.** This drives the email, recovery, and deletion rules.

- `[mvp]` **Verified email:** every user has exactly one verified, team-independent email. It's used for sign-in, magic links, MFA recovery, account and security notices, and (once passwords exist) password resets. The user can change it, verifying the new address.
  - Why one: several verified emails mainly protect people whose address belongs to an employer that can take it away. Consumers do lose old email accounts, but one verified email plus MFA and recovery codes is enough.
- **Account recovery:**
  - `[mvp-non-deferrable]` If MFA is enrolled, email alone can't recover the user; recovery also requires the second factor or a recovery code.
  - Staff-assisted recovery as a last resort (see [Staff console](#staff-console)).
  - Team owners can never recover or change a member's identity.
    - Why: whoever controls a user's sign-in controls the user, including their personal team and their memberships in unrelated teams. That risk arrives with shared teams, so the rule is set now.

##### Signup

`[mvp]` **Signup and onboarding**

- A person signs up, and gets a user and their personal team in one step. There's no separate step to create a team.
- Signup works with a magic link or a social login (see [Sign-in methods](#sign-in-methods)).
- Signup runs the [age check](#minimum-age), records acceptance of the terms and privacy policy (see [Data rights and privacy](#data-rights-and-privacy)), and runs [abuse protection](#abuse-protection): bot protection and configurable disposable-email blocking.
- Onboarding flows beyond signup are a growth feature; see [Growth and activation](#growth-and-activation).

##### Authorization: roles

- `[mvp-seam]` Team-wide roles, in a small set: **owner**, **member**, and **viewer**. In the MVP, the only membership is each user's owner membership in their personal team, but every authorization decision already goes through the one policy check (see [Shared teams](#shared-teams)).
- Roles are levels: viewer < member < owner. Each role can do everything the roles below it can.
  - **Viewer** — can view, but not change, the team's data.
  - **Member** — can view and change the team's data.
  - **Owner** — also manages the team: its details, memberships, roles, and invitations; its billing; deleting it; and assigning and removing owners, including transferring ownership.
  - Why a small set: consumer groups need far less structure than companies administering employees.
- There must always be at least one owner; owners can only be assigned by other owners. The last remaining owner of a shared team can't leave, delete their own user, or be demoted.
- `[mvp]` Resource-shaped scope names (such as `business-items:read` and `business-items:write`), used by [API keys](#api-keys).
  - Why: new resources get new scopes, so credentials already issued keep working as the product grows.
- Sharing a single item, with a link or with another user, complements team roles. Relationship-based authorization supports it without a redesign, and the one policy check is its seam.

##### User lifecycle and deletion

**Lifecycle states**

- `[mvp]` Active
- `[mvp]` Held — see [Hold, ban, and restore](#hold-ban-and-restore)
- `[mvp]` Banned — see [Hold, ban, and restore](#hold-ban-and-restore)
- `[mvp]` Scheduled for deletion — the grace period before purge, during which the user can cancel

**Deletion**

- `[mvp]` Self-serve account deletion: a user can delete their own user ("delete your account" in the UI).
  - A grace period, then real deletion: the user's data is purged, not anonymized.
  - The user cancels a pending deletion by signing in during the grace period.
  - Downstream entities share that grace period. The personal team and everything in it are deleted with the user.
  - Once shared teams exist, the last remaining owner of a shared team can't delete their user until they transfer ownership or delete the team.
  - Why real deletion: in a consumer product nobody else needs the attribution, and consumer privacy law gives people the right to have their data deleted.
- `[question]` Once shared teams exist: whether a deleted user's contributions to a shared team are deleted, or anonymized with attribution kept, so teammates' history stays coherent.
- `[question]` How a ban survives deletion. A ban blocks signing up again with the banned email, but real deletion purges that email. Options include keeping a hash of banned emails outside the user record, or letting deletion lift the ban.
- `[mvp]` Trash retention periods and deletion grace periods are configurable in the app configuration.
- Retention columns (when each row ages out) aren't recorded yet. When they're needed, they'll be added with default values.

#### Authentication and security

##### Sign-in methods

- `[mvp-non-deferrable]` `[vendor]` Magic links
- `[mvp-non-deferrable]` `[vendor]` MFA ("a no-brainer"), with recovery codes
  - Optional for users, because requiring it of every user hurts consumer conversion.
  - Required for staff (see [Staff identity](#staff-identity)).
- `[mvp]` `[vendor]` Social login ("Sign in with Google" buttons): Google first, with other providers pluggable.
  - `[mvp]` When a social login's email matches an existing user, the provider is linked to that user only after the person confirms through the existing user's verified email. If the user has MFA enrolled, linking also requires the second factor.
    - Why: a matching email alone doesn't prove the same person controls both. Providers don't all verify the emails they report, and automatic linking on email match is a known account-takeover path. Adding a sign-in method is as powerful as recovery, so it follows the [recovery rule](#user-owned-identity).
- `[vendor]` Passkeys
- `[vendor]` Passwords
- `[vendor]` Sign in with Apple, arriving with native [mobile](#mobile) apps.
  - Why: Apple's App Store guideline 4.8 requires an app that uses a third-party login (such as Google) for the user's primary account to also offer an equivalent login that limits data collection to name and email, lets users keep their email private, and doesn't collect interactions for advertising without consent. Sign in with Apple is the usual way to meet it.
- `[out-of-scope]` Phone and SMS sign-in. It's common in consumer products, but it carries SIM-swap risk.
- `[out-of-scope]` `[vendor]` Enterprise SSO (SAML or OIDC through a customer's identity provider).
  - Enterprise-only, lucky to add on a revenue-funded rebuild. Why: consumers have no company identity provider, and social login already covers "sign in with an account I have". Only business customers demand SSO, and they bring the revenue to fund it. SSO for the product org's own staff is separate; see [Staff identity](#staff-identity).
- `[out-of-scope]` `[vendor]` SCIM, and the organization-managed users it presumes (a company owns the identities on its domain).
  - Enterprise-only, lucky to add on a revenue-funded rebuild. Why: SCIM lets a customer's identity provider create, update, and deactivate users, which inverts [user-owned identity](#user-owned-identity). Only large business customers require it, usually alongside SSO.

The vision is to support a wide range of contemporary methods eventually.

##### Sessions

- `[mvp]` Sessions are user-scoped, and the team is resolved per request. Once shared teams exist, switching teams doesn't require signing in again.
  - Why: consumer team products such as Notion and Figma switch teams without signing in again, and teams here set no security policies of their own (no IP allowlists, no team-managed sessions) that would need a team-specific session.
- `[mvp-non-deferrable]` The web client's session credential is an HttpOnly cookie, so tokens never reach browser JavaScript (and an XSS bug can't steal them). The mechanism, a backend-for-frontend, belongs in the Technical Spec.
- `[vendor]` A user can view and revoke their own active sessions, in a **security activity** view that also shows recent sign-ins and devices.

##### Abuse protection

Anyone can sign up for a consumer product, so it faces anonymous attackers at volume: fake accounts, signup spam, credential stuffing, scraping, and account takeover. Defenses start on day one.

- `[mvp]` `[vendor]` Bot protection on signup, sign-in, and other public forms.
- `[mvp-non-deferrable]` Per-IP limits on unauthenticated endpoints, or some related or additional protective practice (see [API](#api)).
- `[mvp]` Per-user rate limits (see [Rate limiting](#rate-limiting)).
- `[mvp]` Configurable blocking of disposable email addresses at signup.
- `[mvp]` An email to the user when someone signs in from a new device.
- Deeper account-takeover detection, such as detecting credential stuffing.
- `[out-of-scope]` IP allowlists for customer teams.
  - Enterprise-only, lucky to add on a revenue-funded rebuild. Why: a company restricts access to its own networks; consumers sign in from anywhere. (An allowlist for the staff console is separate; see [Staff identity](#staff-identity).)

#### Feature access and billing

##### Feature flags and entitlements

Feature flags are release controls; entitlements are what a team is allowed (or pays) to use.

Feature flags:

- Global feature flags/toggles.
- `[aspirational]` Per-market feature flags. (For "market", see [Locale, market, and data residency](#locale-market-and-data-residency).)
- `[mvp]` Per-user feature flags, which staff toggle in the [staff console](#staff-console).
- Per-team feature flags.
- Staff with the "qa" permission can enable specific feature flags for themselves.
- Per environment, feature flags can be selectively enabled globally by environment variables.
- `[mvp-seam]` A/B testing (experiments), built on feature flags. The seam: flags are evaluated per user through one evaluation point, so experiments can add variants and exposure tracking there later. See [Growth and activation](#growth-and-activation).

Entitlements:

- `[mvp-seam]` Per-team (and per-user) enablement of features, driven by the team's plan and adjustable by customer ops (see [Staff console](#staff-console)). Feature checks read entitlements, never the plan or the payment provider directly. See [Billing and plans](#billing-and-plans).

##### Billing and plans

`[mvp-seam]` `[vendor]` Billing and plans. In consumer SaaS, billing is closer to core than in business software (assuming the product charges), but the MVP builds only its seam, not its machinery.

The seam the MVP builds:

- A provider-neutral subscription state for each team: trialing, active, past due, or canceled. Trials are part of the seam.
- Plans that define entitlements, which feature checks already read (see [Feature flags and entitlements](#feature-flags-and-entitlements)).
- The team is the billing subject — the personal team at first — so upgrading to a family or team plan moves nothing.
- No payment provider is wired in.

The machinery, once a payment provider arrives:

- Consumer subscriptions through the provider.
- Promo codes.
- Refunds and complimentary subscriptions, granted by staff (see [Staff console](#staff-console)).
- Failed-payment retries.
- Sales tax and VAT, often handled through a merchant of record.
- Owners manage billing in team settings (see [Web client](#web-client)).
- On mobile, app-store in-app purchase rules shape both pricing and architecture (see [Mobile](#mobile)).

#### Events, audit, and notifications

##### One event stream, several uses

The same business events feed the staff audit log, the user's security activity view, the business metrics, and business-analyst notifications. This is sound practice with these guardrails:

- Recording an event is atomic with the change it describes, so the audit log can't miss anything.
- Each consumer gets its own curated, versioned format. The internal event isn't a public contract.
- Each event type declares who may see it: staff-only audit, user-visible (the security activity view), or metric.
- Events carry IDs, not personal data, so real deletion (see [User lifecycle and deletion](#user-lifecycle-and-deletion)) doesn't fight an immutable log.

The business-analyst uses are staff capabilities; see [Business analytics](#business-analytics). Behavioral product analytics is a separate capability in the same section.

##### Audit

- `[mvp]` Every staff action gets an immutable audit entry (see [Staff console](#staff-console)).
- `[mvp-seam]` Some business events, and role and auth events, get logged immutably, however they get logged.
- A user-facing **security activity** view of recent sign-ins and devices (see [Sessions](#sessions)).
- These may be a superset of what's exposed via the business-analyst exposures — or something else entirely.

##### Notifications

- `[mvp]` Emails, and in-product notifications in the web client.
- `[mvp]` User preferences: enable and disable emails and in-product notifications for categories of notifications.
- `[mvp]` Marketing and lifecycle email is a separate stream from transactional email, with one-click unsubscribe; see [Growth and activation](#growth-and-activation).
- `[mvp-seam]` Notification channels are an interface (email and in-product to start), so push notifications become another channel when the PWA (web push) or native apps arrive (see [Mobile](#mobile)).
- `[mvp-seam]` Language-specific templates, with only English provided for now.
- `[mvp-seam]` Supporting other languages.

#### Service status

- `[out-of-scope]` `[vendor]` Public status page. It's primarily for customers (users), so it's a cross-cutting capability rather than a staff one. See also [Operations and observability](#operations-and-observability).

#### Content and localization

##### Locale, market, and data residency

"Region" is split into three ideas:

- `[mvp]` **locale** - a preferred language and time-zone-based formatting of date-times.
- `[aspirational]` **market** - a regional target for some content or feature, such as consumer pricing in local currencies. Consumer products tend to need markets sooner than business products do.
- `[out-of-scope]` **data residency** - the geographic location where a team elects to have its data stored.
  - Enterprise-only, lucky to add on a revenue-funded rebuild. Why: residency touches every data store at once (the database, backups, logs, the event stream, analytics, and each vendor that receives data) and requires routing each team to its region's stack. Designing for it now would shape the whole architecture around customers the product may never have: business and public-sector customers demand residency by contract, and consumers don't. It's a one-way door, declined deliberately: a product whose customers demand residency can fund the migration or rebuild.

##### Time zones and language

- `[mvp]` Time zone and language are two separate preferences, each set per user.
- `[mvp]` Each preference resolves as: the user's explicit setting → the browser.
- `[mvp-non-deferrable]` The time zone affects only the _formatting/display_ of otherwise-UTC dates and times.
- `[mvp]` Time zone can be explicitly set to "automatic", which uses the browser's reported time zone.
- `[mvp]` Language falls back to the browser's reported desired language.
- Where a shared team needs a shared time zone (e.g., a team deadline), show the zone explicitly on those views instead of overriding the user's display.
- `[mvp-seam]` Managed content supports per-language versions.

#### Data rights and privacy

Data rights holds versioned terms acceptance, consent, and self-serve privacy; the public website's [Legal and consent](#legal-and-consent) section points here rather than duplicating it.

Consumer privacy law (such as GDPR and CCPA) gives individuals rights over their own data, and consumers exercise those rights themselves rather than through a contract. So privacy is self-serve from the MVP.

- `[mvp]` Versioned acceptance of terms and privacy policy.
- `[mvp]` `[vendor]` Cookie consent, varying by region. It also gates behavioral product analytics (see [Business analytics](#business-analytics)), and users can change their choice later.
- `[mvp]` Self-serve personal data export, covering the user and their personal team.
- `[mvp]` Self-serve account deletion (see [User lifecycle and deletion](#user-lifecycle-and-deletion)).
- `[mvp]` Access and deletion requests (as under GDPR and CCPA) are self-service, through export and account deletion.
- `[mvp-seam]` Handling of other personal-data requests.
- `[question]` Export from shared teams. The working view: the team owns its data, so only an owner can export a shared team, and that export covers the whole team's data. Each user exports what's distinctly private to them (their user and personal team) separately.
  - A member's access request (as under GDPR) may still reach their personal data inside a shared team, such as their name on items. The handling of other personal-data requests would cover that.

##### Minimum age

- `[out-of-scope]` Products for children.
- `[mvp-seam]` Age assurance. The seam the MVP builds is the age attestation: at signup, the person attests "I'm at least N", and the attestation is recorded with the user. N is the configurable minimum age, defaulting to 18, the most conservative choice. Birth dates aren't collected.
  - Stronger age assurance (such as age estimation, or age signals from app stores and operating systems) waits until a law requires it, and then joins the attestation at the same point in signup.
  - Why 18: below it, the rules multiply and vary by place. In the US, COPPA governs children under 13. In the EU, GDPR sets the age of digital consent at 16 by default, and member states may lower it to as low as 13. US state age-appropriate design codes and app-store age-verification laws, which generally cover all minors, are in flux: as of mid-2026, some are in effect, some are partly enjoined, and some are delayed. A product org can lower the minimum deliberately, knowing what it takes on.

#### Growth and activation

- `[mvp]` Marketing and lifecycle email, kept separate from transactional email (sign-in links, security notices, receipts), with one-click unsubscribe.
  - Why: Gmail and Yahoo require one-click unsubscribe for marketing and subscribed messages from bulk senders (for Gmail, senders of more than 5,000 messages a day). Transactional messages are exempt.
- `[mvp]` `[vendor]` Behavioral product analytics, gated by consent. See [Business analytics](#business-analytics).
- `[mvp-seam]` A/B testing, built on feature flags. See [Feature flags and entitlements](#feature-flags-and-entitlements).
- Onboarding flows.
- Referrals.
- Guest mode: try the product before signing up.
- SEO for the [public website](#public-website).
- Import from a competitor's product is a common growth feature, but it's specific to each product, so the foundation ships no generic importer.

#### Accessibility

`[mvp]` All GUI apps and the help center are built accessibility-first — keyboard navigable, complying with contemporary accessibility standards.

The stakes are higher for consumer products:

- In the US, consumer-facing sites draw most web-accessibility lawsuits under the ADA. E-commerce alone accounted for 69% of the filings in the first half of 2025.
- In the EU, the European Accessibility Act has applied since 28 June 2025 to new consumer products and services, including e-commerce services, which can cover a consumer product sold online. Microenterprises providing services (fewer than 10 employees, and no more than €2 million in annual turnover or balance sheet) are exempt.

#### Compliance

`[out-of-scope]` SOC 2 compliance as a cross-cutting concern.

- Enterprise-only, lucky to add on a revenue-funded rebuild. Why: SOC 2 audits the product org's controls and operations over an observation period, with auditor fees and ongoing evidence collection. Business customers demand it in vendor reviews; consumers don't. A product org that grows into selling to businesses can fund it then. The foundation's existing practices (immutable audit, an MFA-only staff console, automated build and test) help, but the foundation doesn't design controls or evidence collection for SOC 2.

#### Trust and safety

`[out-of-scope]` Content-focused trust and safety: reporting, blocking, moderation tooling (including a moderation queue in the staff console), and enforcement of content rules.

- Why: the target products keep each user's data private, so there's little to moderate. It comes into scope if a product adds user-generated content or user-to-user interaction (see [Target products](#target-products)).
- Shared teams bring a small slice of it: invitation abuse (see [Shared teams](#shared-teams)).
- Account-level enforcement (holding and banning users) is in the MVP; see [Hold, ban, and restore](#hold-ban-and-restore).

#### The BusinessItem exemplar

BusinessItem is a generic domain concept that demonstrates various types of validation straight out of the box.

**Properties:**

- `[mvp-non-deferrable]` a generated database ID
- `[mvp]` a "canonical ID"
- `[mvp]` a "name"
- `[mvp]` "start" and "end" date-time properties
- `[mvp]` a decimal "measure" property
- `[mvp]` an integer "rank" property — unique among a team's finished items, outside the trash
- `[mvp]` a "tier" — a selectable enum of "A", "B", and "C"
- `[mvp]` a boolean "draft" flag
- `[mvp]` an optional "notes" property
- zero or more arbitrary textual "tags"
- `[mvp]` created and updated by whom and when

**Validation rules:**

- `[mvp]` All properties are required except notes and tags.
- `[mvp]` "Draft" relaxes validation: drafts have the same validation rules except "required" and uniqueness. Types, formats, and cross-field rules still apply, and uniqueness applies once a draft is finished.
- `[mvp]` Cross-field rules (e.g., end vs start).
- Tags: free-form, case-insensitive, with some generous but sane limits.
- `[mvp]` Numeric types: enforcing integer vs decimal (measure is decimal; rank is integer).
- `[mvp]` Rank already in use by another finished item: that's a validation error. Other items don't shift.

**Canonical ID:**

- `[mvp]` Primarily user supplied.
- Can be generated with extra opt-in, strongly discouraged.
- `[mvp]` Immutable once its item is finished. A draft's can be changed, or left out.
- A finished item's can be changed with extra opt-in, strongly discouraged.
- `[mvp]` Unique among a team's finished items, outside the trash.

Nothing internally should relationally key by canonical ID, but API operations and downstream analytics may use the canonical ID instead as an identifier.

**Subitems:**

A BusinessItem has zero or more subitems, each of which belongs to one BusinessItem. They demonstrate a child entity.

- `[mvp-non-deferrable]` a generated database ID
- `[mvp]` a "canonical ID", with the same rules as a BusinessItem's, but unique among its BusinessItem's finished subitems, outside the trash
- `[mvp]` a "name", which can be changed
- `[mvp]` a "month": a year and a month, unique among its BusinessItem's finished subitems, outside the trash
- `[mvp]` a boolean "draft" flag, which relaxes validation as a BusinessItem's does
- `[mvp]` created and updated by whom and when
- `[mvp]` All properties are required, except in a draft.
- `[mvp]` Their own trash, under their BusinessItem, with the same rules as a BusinessItem's.
- `[mvp]` Trashing a BusinessItem leaves its subitems as they are, so that restoring it brings them all back. Purging a BusinessItem from the trash purges its subitems with it.

Lifecycle and data movement:

##### Soft delete and archive

- `[mvp]` Soft delete: a deleted item goes to a trash, can be restored, and is purged after a retention period. This demonstrates the same pattern the grace period for [user deletion](#user-lifecycle-and-deletion) needs.
- `[mvp]` The trash reserves nothing: another item may take a trashed item's canonical ID or rank. Restoring an item whose canonical ID or rank another finished item now has brings it back as a draft, to be fixed before it's finished.
- Archive (hide by default; take extra steps to reveal).

##### Concurrency conflicts

- `[mvp-seam]` Every update and delete checks a version number.
- Conflicts mostly happen between the same person's devices; once shared teams exist, they also happen between teammates. The web client's conflict message is under [Web client](#web-client).

##### Export

- `[mvp]` BusinessItems and their subitems are included in the self-serve personal data export (see [Data rights and privacy](#data-rights-and-privacy)).

### Apps

#### Public website

A product homepage (not authenticated) with:

- a marketing contact-us subpage
- an "about-us" subpage
- a help center (see [Help center](#help-center))
- `[mvp-restraint]` `[vendor]` an API reference, autogenerated from the published OpenAPI spec, with a try-it console (see [API](#api)). It lives beside the homepage rather than in the help center, and is marked unstable.
- `[mvp]` a sign-in page, offering magic links and social login (see [Sign-in methods](#sign-in-methods)). A held or banned user who tries to sign in sees a message saying so (see [Hold, ban, and restore](#hold-ban-and-restore)).
- `[mvp]` a registration page, where signup creates a user and their personal team in one step (see [Signup](#signup))
- a forgot-password page and a reset-forgotten-password page (pseudo-authenticated), which arrive with passwords
- SEO (see [Growth and activation](#growth-and-activation))

##### Help center

- `[vendor]` A consumer help center. Available even when unauthenticated, and doubles as in-depth marketing material.
- Covers the web client and its workflows. There's no separate developer docs site; API consumers use the API reference.
- `[out-of-scope]` Changelog.

##### Legal and consent

`[mvp]` The public website hosts terms, privacy policy, and cookie consent. The capabilities themselves are in [Data rights and privacy](#data-rights-and-privacy).

#### Web client

`[mvp]` The end-user GUI for non-technical end users, accessible via web browser and mobile-responsive.

Team management is its own distinct area of the web client, called **Team settings**. It arrives with shared teams.

This section is the authority on what the web client exposes and how. The rules behind each item live in [Cross-cutting capabilities](#cross-cutting-capabilities), which defer here for web-client-specific details.

Abilities, grouped by area:

Signed-in navigation and teams:

- `[mvp]` an authenticated landing view (page)
- `[mvp-seam]` create a shared team (see [Shared teams](#shared-teams))
- `[mvp-seam]` switch between teams, without signing in again
- `[mvp-seam]` leave a shared team (the last-owner rule applies; see [Authorization: roles](#authorization-roles))

User settings ("account settings" in the UI):

- `[mvp]` verify their email
- `[mvp]` view and update their basic user details
- `[mvp]` change their verified email, verifying the new address
- `[mvp]` enroll in MFA and manage recovery codes
- `[mvp]` set their time zone and language preferences (see [Time zones and language](#time-zones-and-language))
- `[mvp]` set notification preferences, including unsubscribing from marketing email
- `[mvp]` change their cookie and analytics consent
- view and revoke their own active sessions, in the security activity view (see [Sessions](#sessions))
- `[mvp]` create, view, and revoke their own personal API keys in the current team — in the MVP, their personal team (see [API keys](#api-keys))
- `[mvp]` export their data (see [Data rights and privacy](#data-rights-and-privacy))
- `[mvp]` delete their account, and cancel a pending deletion by signing in during the grace period (see [User lifecycle and deletion](#user-lifecycle-and-deletion))

Team settings (owners; see [Authorization: roles](#authorization-roles)):

- `[mvp-seam]` view and update basic team details
- `[mvp-seam]` invite people by email, and view, resend, and revoke invitations
- `[mvp-seam]` assign and change members' roles
- `[mvp-seam]` remove members
- `[mvp-seam]` assign and remove owners, including transferring ownership
- `[mvp-seam]` delete the team
- `[mvp-seam]` billing (see [Billing and plans](#billing-and-plans))

Notifications and announcements:

- `[mvp]` in-product notifications, with user preferences to enable and disable emails and in-product notifications for categories of notifications
- site-wide announcement and maintenance banners

BusinessItems:

- `[mvp]` list, create, update, and delete BusinessItems, and each one's subitems (see [The BusinessItem exemplar](#the-businessitem-exemplar))
- `[mvp]` a trash view, where deleted BusinessItems and subitems can be seen and restored (see [Soft delete and archive](#soft-delete-and-archive))
- `[mvp-seam]` on a concurrency conflict, the user sees where and when the item changed ("Changed on your phone at 3:42") — and, once shared teams exist, by whom ("Changed by X at Y") — with **Reload** (keeping their unsaved edits visible) or **Overwrite** (see [Concurrency conflicts](#concurrency-conflicts))

Support:

- a "support" form that records support requests in a support queue (see [Staff console](#staff-console))

`[mvp]` The web client and help center are built accessibility-first (see [Accessibility](#accessibility)).

#### Mobile

- `[mvp]` Web only: the web client is mobile-responsive.
- `[mvp-seam]` The API and the notification-channel interface are the seam for mobile: a PWA or native apps consume the same [API](#api), and push notifications become another [notification](#notifications) channel.
- A progressive web app (PWA): the web client made installable, with web push. It comes before native apps.
  - Why first: it reuses the web client, and app-store rules (such as in-app purchase rules and Apple's login guideline) apply only to apps distributed through the stores.
- `[aspirational]` Native apps, with push notifications, deep links, the app-store release process, and possibly offline use and sync.
  - Sign in with Apple arrives with them (see [Sign-in methods](#sign-in-methods)).
  - App-store in-app purchase rules shape both pricing and architecture (see [Billing and plans](#billing-and-plans)).
  - Some US states' app-store accountability laws put duties on app developers as well as app stores (see [Minimum age](#minimum-age)).

#### API

For technical, programmatic consumers. The public API is in the MVP, restrained: a user can automate their own data with a personal key, and the surface stays minimal and unstable until outside consumers depend on it.

- `[mvp]` The web client consumes the API.
- `[mvp-restraint]` Internal operations used by the web client (e.g., optimized operations for faster GUI-serving) aren't publicly documented and aren't a stable contract with external API consumers.
- `[mvp-restraint]` Operations support all web-client functionality — productized, not sloppy internal.
- `[mvp]` A health-check operation.
- `[mvp-restraint]` When listing entities: sorting and filtering by one or more fields, and cursor-based paging.
- `[mvp-restraint]` One consistent error format.
- `[mvp-seam]` Optimistic concurrency, using a version number: the client sends the version back (ETag / If-Match) and gets a 412 if it's stale (see [Concurrency conflicts](#concurrency-conflicts)).
- `[out-of-scope]` Versioning and a deprecation policy.
- `[mvp-seam]` Idempotency keys.
- Request IDs.
- `[mvp-restraint]` A published OpenAPI spec.
- `[mvp-restraint]` `[vendor]` A try-it console in the API reference (see [Public website](#public-website)).
- `[mvp-non-deferrable]` Per-IP limits on unauthenticated endpoints (or some related or additional protective practice).
- `[out-of-scope]` Simple quotas per team and per user, defaulted, and configurable by customer ops.
- `[out-of-scope]` Bulk operations.
- `[out-of-scope]` `[vendor]` Generated SDKs.
- `[out-of-scope]` `[vendor]` Outbound webhooks.

##### Rate limiting

- `[mvp]` Per-user rate limiting, for web-client sessions and personal API keys alike.
  - Why: anyone can sign up, and API keys held by consumers invite leaks and scraping.
- `[out-of-scope]` Similar per-team rate limiting.
- `[out-of-scope]` Other essential API consumption constraints similar to the above.
- `[out-of-scope]` Escalating server-side penalties for repeat offenders. (Backing off is the client's job.)

##### API keys

The only API keys are **personal API keys**: each belongs to a membership and acts as that member, in that team.

For API keys in general:

- `[mvp-non-deferrable]` The secret is shown once.
- `[mvp-non-deferrable]` Keys have a recognizable prefix, so secret scanners can catch leaked keys.
- `[mvp-non-deferrable]` Optional expiry, last-used time, and revocation.
- `[mvp-non-deferrable]` Several keys can be active at once, so users can rotate without downtime.
- `[mvp-non-deferrable]` Each key has one of two permission levels, **read-only** or **full**, named as resource-shaped scopes: read-only grants scopes like `business-items:read`, and full adds scopes like `business-items:write`. A key never gets more than its creator's own permissions (checked when the key is created or changed).
  - Why scope names rather than bare levels: the levels can widen into finer scopes later without changing keys already issued.
- `[mvp-seam]` Actions are audited as the key plus its membership. The key's creator is recorded on the key.
- `[mvp]` Per-user rate limits apply (see [Rate limiting](#rate-limiting)).
- `[out-of-scope]` Choosing individual scopes per key, finer than the two levels, as in Stripe's restricted keys and GitHub's fine-grained tokens. Two levels are enough for now; the scope names and relationship-based authorization let finer scopes come later without a redesign.

Credential formats:

- `[mvp-restraint]` Opaque bearer secrets.

Personal API keys:

- `[mvp]` A key belongs to one membership — a user's membership in one team — and works only in that team. In the MVP, that's the user's personal team. There are no cross-team keys: a team's owners couldn't govern a credential that also opens other teams.
- `[mvp]` Users create their own keys.
- `[mvp-non-deferrable]` The key's permission level is a ceiling, not a grant: effective permission is the lower of the key's level and the member's current role, checked on every request. Demoting the member narrows the key automatically.
- `[mvp-non-deferrable]` When the membership is deactivated or the user is deleted, the member's keys expire and cease to function.
- `[mvp]` While a user is held or banned, their keys stop working (see [Hold, ban, and restore](#hold-ban-and-restore)).

Service accounts:

- `[out-of-scope]` Service accounts: non-human team members with their own keys, for integrations that shouldn't belong to any one person.
  - Enterprise-only, lucky to add on a revenue-funded rebuild. Why: they serve companies whose integrations must outlive any one employee. A consumer's integration acts as that consumer, through a personal key or a [third-party app](#third-party-apps).

##### Third-party apps

- `[vendor]` A user connects a third-party app ("connect app X") through OAuth, granting it scoped access without handing over a key. Consumer integrations usually come this way rather than through customer-held keys. The OIDC-compatible identity stack makes this a natural addition after the MVP.

#### Staff console

- `[mvp]` An internal console to manage customer data.
- `[mvp]` User lookup.
- `[mvp]` Hold, ban, and restore users (see [Hold, ban, and restore](#hold-ban-and-restore)).
- `[mvp]` Enable/disable features for users (via entitlements and per-user feature flags); once shared teams exist, for teams too.
- `[mvp]` Every staff action gets an audit entry.
- A support queue where staff manage requests from the web client's support form. Self-service (the help center, and self-serve export and deletion) comes first, and the queue handles what it can't.
- Staff manage site-wide announcement and maintenance banners.
- Staff-assisted account recovery as a last resort, with identity checks and audit.
- Fraud review.
- Refunds and complimentary subscriptions, which arrive with billing's machinery (see [Billing and plans](#billing-and-plans)).
- "View as customer" (impersonation), only with the user's consent. Consumer products need stricter consent rules than business ones; consent and audit rules to be designed when it's built.
- `[out-of-scope]` A moderation queue (see [Trust and safety](#trust-and-safety)).

##### Hold, ban, and restore

- `[mvp]` **Hold** — temporary and reversible, pending review. The user's sessions end and their API keys stop working. If they try to sign in, they see a message that they're held.
- `[mvp]` **Ban** — ends access for breaking the terms, and blocks signing up again with that verified email. As with a hold, sessions end, API keys stop working, and a sign-in attempt shows a message.
- `[mvp]` **Restore** — lifts a hold or a ban.
- `[out-of-scope]` Workflows for a held or banned user to request a reversal or contest the decision.
- `[question]` How a ban survives account deletion (see [User lifecycle and deletion](#user-lifecycle-and-deletion)).
- A user's own cancellation of a pending deletion is self-service (signing in during the grace period), not a staff restore.

##### Staff personas

- **Business analysts** — see [Business analytics](#business-analytics).
- **Content editors** — see [Content and localization](#content-and-localization) and [CMS](#cms).
- **Customer ops and customer success** — the staff console, including holds, bans, and restores.
- **IT, ops, and troubleshooting devs** — see [Operations and observability](#operations-and-observability).

##### Staff identity

- `[mvp]` A built-in **staff team**, created at deploy time. Why: the independent developer contributors don't have access to SSO, so they need a simple way to mark a user as internal staff.
  - Staff roles exist only in that team, and only a staff admin can grant them.
  - `[mvp]` The first staff admin is created from the command line.
  - `[mvp-non-deferrable]` The staff console requires membership in the staff team and a session with MFA.
  - Staff never join customer teams; they act through the audited staff console.
- `[mvp]` **Staff users** are dedicated, restricted-use users, separate from customer users. A staff user has no personal team and can't use the product as a customer. A staff member who's also a customer uses a separate customer user, with a different email. Staff users are created into the staff team, never through customer signup.
  - Why: isolating privileged accounts from everyday ones is standard security practice, and it scales. A compromise through a customer-facing flow (a social login, a personal email account) can't reach the staff console; offboarding a staff member doesn't touch their customer data; staff SSO can later apply to staff users alone; and the audit never has to guess whether a person acted as staff or as a customer.
- `[mvp-seam]` Restricting the staff console to an IP allowlist. The seam: every staff-console request passes one access check (staff-team membership and MFA), where an allowlist check can be added.
- `[mvp-seam]` `[vendor]` SSO for staff, later, turned on for the staff team. This is the product org's own identity provider, separate from enterprise SSO for customers (see [Sign-in methods](#sign-in-methods)).
- Staff roles (like it-ops, customer-ops, content-manager, dev, qa) form a related, additional roles-and-permissions structure, separate from team roles. (The content-manager role name doesn't yet match the "content editors" persona.)

#### CMS

- `[mvp]` Content editors can manage content, with room for alternate languages
- `[aspirational]` Per-market content.
- Scope:
  - `[mvp]` UI text
  - marketing pages
  - help content
  - announcements
  - `[mvp]` email copy
- `[mvp]` UI text: the code may indicate default English text with some kind of content ID, but a content editor must be able to update interface text without editing the code. The goal is to let non-technical people change UI text.
- Three homes, no single CMS:
  - `[vendor]` **UI text** lives in a translation-management tool. The code holds a key and the default English; content editors override text without touching code; the built-in defaults are the fallback.
  - `[vendor]` **Help center and marketing pages** live as files in the repository, with a git-based editor for content editors. AI agents can edit them too.
  - **Announcement and maintenance banners** live in the staff console.
- Guardrails for live-editable UI text: a review step before publishing, a check that placeholders survive edits, and rollback.
- Legal text stays out of the live-editable path (it's covered by versioned acceptance).

### Staff capabilities

These capabilities are for the product org's own staff rather than its customers. Most are used through the [Staff console](#staff-console) or integrated tools; see also [Staff personas](#staff-personas).

#### Business analytics

- `[vendor]` A list of business events, with the ability to notify a business analyst on things like a single occurrence, a spike or dip in occurrences, exceeding or falling below a threshold of occurrences over time, etc.
- `[vendor]` A standardized exposure of business event metrics over time (e.g., user creations, team creations, BusinessItem creations).
  - It should be easy to add new metric definitions for existing or new business events.
  - If possible, this exposure should be compatible with a variety of external data analytics tools and GUIs.
- Notification targets are an interface that allows this product's developers to implement additional targets.
  - Email and on-site notification targets.
- `[mvp]` `[vendor]` Behavioral product analytics (funnels, retention, feature adoption), gated by consent (see [Data rights and privacy](#data-rights-and-privacy)). Why: it's essential to a consumer product's growth (see [Growth and activation](#growth-and-activation)).

#### Operations and observability

- Prefer connecting established tools, with vendor neutrality (or good decoupling). Integrate rather than build.
  - `[question]` The integration posture and candidate tools?
- Instrument to open standards and integrate with existing tools rather than building log and metric screens.
- Self-hosting of the logging and metrics platforms should be possible but not required.

Capabilities:

- `[mvp]` `[vendor]` views of structured logs
- `[vendor]` views of technical metrics
- `[out-of-scope]` `[vendor]` the ability to set up alerting on log and metric thresholds, rate changes, etc.
- `[vendor]` distributed tracing
- `[vendor]` error tracking
- `[out-of-scope]` `[vendor]` uptime checks
- `[out-of-scope]` public status page: see [Service status](#service-status)

##### Deployment posture

- For now, an official Production hosted multitenant instance.
- `[out-of-scope]` Single-tenant deployments as a customer offering.
  - Enterprise-only, lucky to add on a revenue-funded rebuild. Why: offering dedicated instances means operating a fleet: per-customer provisioning, upgrades and migrations across instances, version skew, and per-instance staff access, monitoring, and support. Only large business customers ask for it, and they bring the revenue to fund it; consumers don't. The repository stays deploy-ready, so another instance of the same build can still be deployed; the foundation just doesn't design for running many.

### Developer experience

Capabilities for the product org's developers, and their LLM agents, who build on B2C Starter.

#### Contributor docs

- `[mvp]` Contributor docs that make it easy for the product org's devs to ramp up quickly.
  - `CONTRIBUTING.md` contains essential ramp-up and configuration steps, and common CLI tasks and workflows, for new contributing developers.

#### Build and quality tooling

- `[mvp]` One command starts the whole system locally.
- `[mvp]` Preconfigured automated test suites.
- `[mvp]` Build operations.
- `[mvp]` CI/CD wired end-to-end, so the first commit deploys.
- `[mvp]` Static analysis and typechecking.
- `[mvp]` Best-practice enforcement using lint/cop-style tools.

#### Agent-readiness

- `[mvp]` Basic agent readiness, achieved through product and engineering docs in the repository, with any necessary pointers to them from agent instruction files.
- Robust multi-agent readiness: agent instruction files, documented recipes, scaffolding, and fast feedback.

#### Database data

- `[mvp]` Migrations: versioned, ordered database migrations that are applied automatically as part of deployment, so schema changes ship with the code that needs them.
- `[mvp]` Seed data: an idempotent seeding routine can hydrate a local development database on demand.
  - Demo data is easy to define, and grows with each entity it exercises.

#### Upstream updates

- `[aspirational]` A product built on B2C Starter can pull upstream improvements from the foundation.

#### License

- `[mvp]` The repository ships with a chosen, standard open-source license.
  - `[question]` Which license.
