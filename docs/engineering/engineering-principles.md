# Engineering principles and practices

The principles and practices that guide implementation in this repository.

- [In this repository](#in-this-repository)
- [The principles and practices](#the-principles-and-practices)
  - [Value and focus](#value-and-focus)
    - [Leverage](#leverage)
    - [Lean](#lean)
    - [Agile](#agile)
    - [User-centered and use-case-driven design](#user-centered-and-use-case-driven-design)
    - [Consider every consumer](#consider-every-consumer)
    - [Reversibility: one-way and two-way doors](#reversibility-one-way-and-two-way-doors)
    - [YAGNI](#yagni)
  - [Simplicity and predictability](#simplicity-and-predictability)
    - [Vanilla first](#vanilla-first)
    - [Principle of Least Astonishment](#principle-of-least-astonishment)
    - [Consistent errors for operational failures](#consistent-errors-for-operational-failures)
    - [Make the right thing the easy thing](#make-the-right-thing-the-easy-thing)
    - [Fast feedback](#fast-feedback)
    - [Agent-ready by default](#agent-ready-by-default)
  - [Design and structure](#design-and-structure)
    - [Separation of concerns](#separation-of-concerns)
    - [Single Responsibility Principle](#single-responsibility-principle)
    - [High cohesion, low coupling](#high-cohesion-low-coupling)
    - [Interface Segregation Principle](#interface-segregation-principle)
    - [Dependency Inversion Principle](#dependency-inversion-principle)
    - [Open-closed and Liskov substitution](#open-closed-and-liskov-substitution)
    - [Composition over inheritance](#composition-over-inheritance)
    - [DRY with the Rule of Three](#dry-with-the-rule-of-three)
    - [AHA: avoid hasty abstractions](#aha-avoid-hasty-abstractions)
    - [Wrap the messy; don't re-wrap the abstract](#wrap-the-messy-dont-re-wrap-the-abstract)
    - [Fail fast](#fail-fast)
    - [Make illegal states unrepresentable](#make-illegal-states-unrepresentable)
    - [Functional core, imperative shell](#functional-core-imperative-shell)
  - [Domain and organization](#domain-and-organization)
    - [Domain-driven design](#domain-driven-design)
    - [Decoupled generic subdomains](#decoupled-generic-subdomains)
  - [Testing and delivery](#testing-and-delivery)
    - [Test-driven development](#test-driven-development)
    - [Robust coverage per the Test Pyramid](#robust-coverage-per-the-test-pyramid)
    - [Continuous integration](#continuous-integration)
    - [Continuous delivery](#continuous-delivery)
    - [Build once, deploy many](#build-once-deploy-many)
    - [Idempotent](#idempotent)
    - [Leave the door open to automation](#leave-the-door-open-to-automation)
    - [Backward compatibility by default](#backward-compatibility-by-default)
  - [Operability, security, and privacy](#operability-security-and-privacy)
    - [Configuration and secrets](#configuration-and-secrets)
    - [Stateless, disposable processes](#stateless-disposable-processes)
    - [Secure by default](#secure-by-default)
    - [Privacy by design](#privacy-by-design)
    - [Observable by default](#observable-by-default)
    - [Structured logs with meaningful levels](#structured-logs-with-meaningful-levels)
  - [Openness and independence](#openness-and-independence)
    - [Open standards over vendor lock-in](#open-standards-over-vendor-lock-in)
    - [Strongly favor FOSS](#strongly-favor-foss)
    - [Neutral governance over single-vendor control](#neutral-governance-over-single-vendor-control)
- [One-Way Doors](#one-way-doors)
  - [Data-shaped (expensive because data written without them can't be retrofitted)](#data-shaped-expensive-because-data-written-without-them-cant-be-retrofitted)
  - [Contract-shaped (expensive because consumers depend on whatever is observable)](#contract-shaped-expensive-because-consumers-depend-on-whatever-is-observable)
  - [Promise-shaped (expensive because they are commitments)](#promise-shaped-expensive-because-they-are-commitments)

## In this repository

The code leans on these principles most. Each says what puts it into practice. Read the [full catalogue](#the-principles-and-practices) when you're weighing a trade-off.

- [Secure by default](#secure-by-default): tenant isolation is in one place. A team-owned entity implements `ITeamOwned`, and a named query filter and row-level security limit each query to the caller's team. A product operation names its permission with `RequirePermission`, and [PolicyCheck](../../apps/api/Access/PolicyCheck.cs) decides it. [TeamIsolationTests](../../apps/api-database-tests/TeamIsolationTests.cs) and [EndpointConventionsTests](../../apps/api-tests/EndpointConventionsTests.cs) fail a table or an operation that's left out.
- [Make the right thing the easy thing](#make-the-right-thing-the-easy-thing): [BannedSymbols.txt](../../BannedSymbols.txt) fails the build on an API that has a better alternative, and says which. Convention tests, such as the two above, fail with a message that names the fix. The commit hook formats what you stage.
- [Fail fast](#fail-fast): .NET's nullable reference types and TypeScript's strict mode catch mistakes at compile time. `AddValidatedOptions` stops a host at startup when a setting is missing. `mise verify` turns warnings into errors.
- [Consistent errors for operational failures](#consistent-errors-for-operational-failures): every error response is problem details with a stable `code`, from [ProblemCodes](../../libs/service-defaults/ProblemCodes.cs). [FieldProblems](../../libs/service-defaults/FieldProblems.cs) gives each refused field its own code, and the web client's SPA reads a refusal by its code, not its message.
- [Observable by default](#observable-by-default): `AddServiceDefaults` gives every .NET host OpenTelemetry logs, traces, and metrics, and health checks. Problem details carry the trace ID. Locally, the Aspire dashboard shows it all.
- [Test-driven development](#test-driven-development) and the [Test Pyramid](#robust-coverage-per-the-test-pyramid): each kind of test has its own project or file name, and its own Nx target, as the [conventions](conventions.md#tests) list. Database tests run against a real PostgreSQL through Testcontainers. Code reads the clock through an injected `TimeProvider`, so tests control time.
- [Agent-ready by default](#agent-ready-by-default): each fact has [one home](../../CONTRIBUTING.md#docs), which AGENTS.md points to. Each repository-wide task is one mise command, and `mise tasks` lists them.

## The principles and practices

> [!IMPORTANT]
>
> The guiding principle is outcomes over dogma. Each entry below is a default; deviate when the context warrants it.

### Value and focus

#### Leverage

Spend effort where it produces the most value per unit of effort. Edmond Lau's _The Effective Engineer_ calls this leverage, and names the highest-leverage activities: optimizing for learning, investing in iteration speed, validating ideas early, measuring what matters, and automating repeated work. Prefer work that speeds up every later change (tooling, generators, fast tests, clear conventions) over work that speeds up one.

- **Limits:**
  - Leverage estimates undervalue low-visibility, high-consequence work: security, data integrity, accessibility, backups. Count risk avoided as impact.
  - Tooling is leverage only when it's used. Investing in the toolchain instead of shipping is a cost, not leverage.

#### Lean

Work in small increments through tight build-measure-learn loops: ship the smallest thing that tests an idea, measure what happens, and let the result shape the next step. Gall's Law applies: complex systems that work evolve from simple systems that worked. Feature work lands as small, working, end-to-end slices rather than finished layers.

- **Choose otherwise when:**
  - **Up-front design** for [one-way doors](#one-way-doors). Mistakes there are expensive to undo, so decide them deliberately and early.
  - **Learn before building** when an experiment can answer the question more cheaply than a build: a spike, a prototype, or a conversation with a user.

#### Agile

Value working software, collaboration, and responding to change, as the Agile Manifesto puts it, over ceremonies. Iterate in short cycles, keep work visible, and replan as you learn.

- **Choose otherwise when:**
  - **Plan-driven delivery** when scope and dates are fixed externally (a contract, a compliance deadline, a customer's change window). Even then, build and integrate incrementally inside the plan.

#### User-centered and use-case-driven design

Two related practices. **User-centered design** (ISO 9241-210) starts from users, their goals, and their context, and iterates designs with real feedback. **Use-case-driven development** (Ivar Jacobson) lets use cases (an actor, a goal, and the scenarios that reach it) drive requirements, architecture slices, and acceptance tests. End-to-end tests follow user journeys, and acceptance criteria are written as scenarios. Developer experience is a use case, though secondary.

- **Choose otherwise when:**
  - **Jobs to Be Done** framing for discovery, when the problem itself is still unclear.
  - **User stories** as a lighter unit for day-to-day planning; a use case can generate several.
  - **Proxies for users** (support tickets, analytics, staff knowledge) when users can't be reached, as with early proofs of concept. Validate with real users as soon as there are some.

#### Consider every consumer

Every artifact has several consumers. Design for all of them, not only the first that comes to mind:

- **End users** in the web client, including people using assistive technology.
- **Team owners**, who manage members, roles, security, and data.
- **Technical consumers:** API integrators and the code they write, which depends on stable contracts, clear docs, and consistent errors.
- **Support staff:** customer support using the staff console.
- **Content editors**, who change copy and docs without engineering help.
- **Operators**, who deploy, configure, monitor, back up, and troubleshoot the system.
- **Developers:** future contributors, humans and LLM agents alike, working as engineers and QA, who need readable code, recorded reasoning, and tests that explain intent.
- **Limits:** consumers' needs conflict, for example an integrator's wish for flexibility against an operator's wish for predictability. Name the conflict and record the trade-off in the spec rather than letting it fall out of implementation.

#### Reversibility: one-way and two-way doors

Match decision effort to how hard the decision is to undo. Two-way doors (cheap to reverse) get decided quickly by whoever is closest to the work. [One-way doors](#one-way-doors) (expensive to reverse) get research and deliberate, documented decisions. Most library choices behind an interface or a standard, internal code organization, and UI layout are two-way doors. A one-way door is a call for consideration, not an instruction to walk through it now.

- **Limits:** a two-way door becomes one-way once others depend on it. Hyrum's Law applies to anything observable through a public interface.

#### YAGNI

You aren't gonna need it. Add implementation when a real, repeated need appears. Speculative features cost building, testing, and maintaining, plus the complexity they add to everything around them.

- **Choose otherwise when:** the need is near-certain and adding it later is expensive or breaking (see [One-Way Doors](#one-way-doors)). A cheap seam that keeps an option open (an interface the implementation owns, a standard protocol) isn't a YAGNI violation; building the feature behind it would be.

### Simplicity and predictability

#### Vanilla first

Keep it simple. Prefer the boring, widely documented way of doing things. Every unusual choice costs debugging time, with fewer tutorials to lean on. Skills practiced here should transfer to other work. Master the industry standard before reinventing it.

Build with the most contemporary, but not bleeding-edge, technologies and practices, including the most popular, de facto standard runtimes and frameworks. Keep framework defaults unless there's a reason to change them. Spend innovation where it buys something the product needs.

- **Choose otherwise when:**
  - The vanilla option fails a hard requirement.
  - A newer option is already becoming the default and the older one is clearly declining.
  - A spike or proof of concept is explicitly evaluating something new. Contain it so it can be thrown away.

#### Principle of Least Astonishment

A component should behave the way its consumers expect. Names say what things do; similar things work the same way; defaults are safe; side effects are visible; platform conventions are followed. Explicit beats implicit when the implicit version would surprise someone.

- **Choose otherwise when:** the conventional behavior is unsafe or wrong for the domain. Break the convention loudly: make the difference visible in names, types, and docs, so nobody relies on the expected behavior by accident.

#### Consistent errors for operational failures

Throw an error when an operation fails unexpectedly and an upstream component should handle it. Don't throw errors to communicate expected domain or operational outcomes between layers, such as negative results (not found, invalid user input, conflict).

Errors have the same shape every time: a stable, machine-readable code; a human-readable message; and the context the consumer needs to act.

Handle errors consistently, and **never just swallow them**.

#### Make the right thing the easy thing

Enforce by tools, not manual discipline. If a rule matters, make the tooling apply it, check it, or make the right path the shortest one: a "pit of success". Discipline fails under deadlines; defaults, generators, and failing builds don't.

- **Choose otherwise when:**
  - **Documented convention and review** when the rule is a judgment call, or when tooling would cost more than the mistakes it prevents.
  - **A local suppression with a stated reason** when a rule is wrong for one case. Never a blanket disable.
  - **Checks in CI rather than in commit hooks** when they're slow. A hook slow enough to tempt `--no-verify` makes the wrong thing easy.

#### Fast feedback

Shorten every feedback loop: the inner loop (edit, run, see) to seconds; the outer loop (commit to verified build) to minutes. Fast loops make mistakes cheap and keep flow intact. Examples: hot reload, watch-mode unit tests, task orchestration with caching, typechecking and static analysis that run apart from the build, and fast test suites that run apart from slower ones.

- **Choose otherwise when:** a check needs fidelity more than speed (full end-to-end suites, cross-host tests). Run those less often (before merge, or on a schedule) and keep them few.

#### Agent-ready by default

Treat LLM agents as first-class contributors. They follow tooling and written conventions far more reliably than unwritten norms, so this principle is a sharper case of the two before it. Everything a contributor needs is in the repository as text, or otherwise reachable by an agent, and agent instruction files point to it rather than duplicate it. One obvious command per task. Machine-readable feedback: typed errors, deterministic test output, and logs and telemetry exposed through a CLI.

- **Limits:** don't write separate agent-only docs that drift from the human ones. One source, with pointers.

### Design and structure

#### Separation of concerns

Each part of the system deals with one concern, and code doesn't mix levels of abstraction. A function that orchestrates a use case reads as a sequence of steps; it doesn't also build SQL strings and format HTTP headers (the Single Level of Abstraction Principle). Application logic (use cases, authorization checks), domain rules, and infrastructure (persistence, email, telemetry) stay distinguishable.

- **Choose otherwise when:**
  - **Vertical slices** (organizing by feature, with each slice owning its endpoint, logic, and data access) fit when changes are mostly feature-shaped and the shared domain model is thin. **Horizontal layers** (clean or hexagonal architecture) fit when a rich domain model is shared across many features. Both separate concerns; they cut along different axes.
  - **Collapse the layers** for trivial CRUD with no rules worth isolating. An API operation that goes straight to the database is fine until there's logic to separate.

#### Single Responsibility Principle

A module has one reason to change: it answers to one actor or one concern. Gather together things that change for the same reasons, and separate things that change for different reasons.

- **Choose otherwise when:** splitting would scatter one concept across many tiny units that always change together. That's lower cohesion, not better design. Split when reasons to change actually diverge.

#### High cohesion, low coupling

Keep related things together and unrelated things apart. A cohesive module can change internally without rippling outward; loosely coupled modules interact through narrow, stable contracts. Law of Demeter heuristic: talk to your direct collaborators, not to their collaborators.

- **Choose otherwise when:**
  - Two modules always change together: merge them. Coupling that can't be removed should at least live in one place.
  - Two bounded contexts genuinely share a small model: a deliberate **shared kernel**, kept small and changed by agreement.

#### Interface Segregation Principle

Clients shouldn't depend on members they don't use. Prefer small, role-specific interfaces over broad ones.

- **Choose otherwise when:** every client uses the whole interface, or the interface is a framework's own seam. Fragmenting a cohesive interface into one-method pieces adds noise without decoupling anything.

#### Dependency Inversion Principle

High-level policy shouldn't depend on low-level details; both depend on abstractions, and the abstraction belongs to the policy side. Business rules define the port; infrastructure implements it.

- **Choose otherwise when:** the dependency is stable, standard, or already the decided mechanism: a built-in library, a cross-cutting logger or telemetry interface, database access inside the persistence layer. Depend on it directly. An interface for a class with one implementation and no test-seam need is ceremony.

#### Open-closed and Liskov substitution

**Open-closed:** add behavior by adding code (a new handler, a new implementation, a new middleware) rather than editing stable code. **Liskov substitution:** every implementation of an abstraction honors its full contract, including errors and edge cases, so callers never need to know which one they have.

- **Limits:** open-closed is subordinate to YAGNI. Design extension points where variation has been observed, not where it might someday appear.

#### Composition over inheritance

Build behavior by combining small parts rather than extending class hierarchies. Composition keeps parts independently testable and replaceable; deep inheritance couples every subclass to its ancestors' internals. In practice: hooks, middleware pipelines, decorators registered through DI, and sealed classes by default.

- **Choose otherwise when:** a framework expects inheritance, or for a genuine, stable is-a relationship. Keep such hierarchies shallow, one level where possible.

#### DRY with the Rule of Three

Don't repeat yourself, applied to **knowledge**: every piece of knowledge has one authoritative representation (Hunt and Thomas). For **code**, wait for the third occurrence before extracting an abstraction; by then the real shape of the commonality is visible.

- **Choose otherwise when:**
  - **Duplication across bounded contexts** is often correct: each context's model of a concept changes for its own reasons.
  - **Tests favor DAMP** (descriptive and meaningful phrases) over DRY: a test that reads top to bottom beats one that hides its setup in shared helpers.
  - **Deliberate, guarded duplication:** client-side form schemas duplicate server validation for quick feedback, while the server stays authoritative and its problem-details errors map back onto the fields.

#### AHA: avoid hasty abstractions

Prefer duplication over the wrong abstraction. Optimize for change: an abstraction made too early encodes a guess, then accumulates parameters and flags as reality diverges from it. When a shared helper grows conditionals for its callers, inline it back into them and re-extract once the real pattern is clear.

- **Choose otherwise when:** the abstraction is a well-known, stable concept rather than a guess: an open standard, a framework seam, or a one-way-door contract the implementation must get right up front.

#### Wrap the messy; don't re-wrap the abstract

An abstraction, such as an interface, earns its indirection when it passes CURE:

- **C**leans a **c**oncrete mess, rather than re-wrapping existing abstractions.
- **U**se-case driven: shaped by consumers' use cases, not the underlying API's primitives.
- **R**eal (not imagined) variation: one you'll actually exercise.
- **E**ncapsulates (not forwards): it holds a policy, rather than just forwarding calls to a library it hides.

#### Fail fast

Detect errors as early and as close to their cause as possible, and stop loudly rather than continuing in a bad state. The earliest place is the compiler, then the build, then startup, then the request boundary. In practice: strict null checking, strict types, warnings as errors in `mise verify`, configuration validated at startup, and input parsed at trust boundaries.

- **Choose otherwise when:**
  - **Graceful degradation** when a non-critical runtime dependency fails and the user's task can still succeed. For example, UI text falls back to bundled English when the translation service is unavailable. Fail fast for programmer and configuration errors; degrade for dependency failures off the critical path.
  - **Retry first** for transient faults, through the HTTP resilience in service defaults.
  - **Collect, then report** for user input: validate every field and return all the errors together, rather than stopping at the first.

#### Make illegal states unrepresentable

Use types so invalid data can't be constructed, and parse untrusted input into those types once, at the boundary. Inner code then trusts its inputs instead of re-checking them.

- **Choose otherwise when:** the data is at a transport edge (request and response DTOs). Plain shapes are fine there; parse them into domain types one step in. Don't wrap primitives that carry no invariant.

#### Functional core, imperative shell

Keep decisions in pure functions operating on immutable data, and push effects (I/O, database, network, clock, randomness) to a thin outer shell. The core becomes trivially testable; the shell stays simple enough to cover with a few component tests. Permission checks, role-ceiling comparisons, entitlement and quota rules, and state transitions are candidates for pure functions. Inject the clock rather than reading it.

- **Choose otherwise when:** there's no logic to extract (plain CRUD), or a measured hot path needs mutation.

### Domain and organization

#### Domain-driven design

Model the software on the business domain, in the domain's own language. **Strategic DDD** is the default everywhere: a ubiquitous language, explicit bounded contexts, and classifying subdomains as core (differentiating), supporting, or generic. **Tactical DDD** (aggregates, entities, value objects, domain events) applies where the domain's complexity warrants it.

- **Choose otherwise when:**
  - **Transaction scripts or plain CRUD** for supporting subdomains with few rules. Aggregates around a simple form are overhead.
  - **Buy or integrate** generic subdomains rather than model them (see the next entry).

#### Decoupled generic subdomains

Bound each generic subdomain so that whatever owns it can be swapped out. For example, account and user management might eventually move to an external product. The same goes for roles and permissions, analytics data exposures, feature flags and toggles, log and metric collection and views, alerting, and so on. If a well-vetted FOSS library or sidecar does one of these well, use it right away rather than building custom. Integrate through an open standard where one exists (OIDC for identity, OpenTelemetry for telemetry, OpenFeature for flags); otherwise put an interface in front (authorization checks, entitlement checks).

### Testing and delivery

#### Test-driven development

Write a failing test, make it pass simply, then refactor (red, green, refactor). The point is design feedback as much as verification: code that's hard to test is usually too coupled, hides its I/O, or does too much. Leave the code a little better than you found it on each pass. Test behavior through real collaborators, and substitute only at process boundaries (a real PostgreSQL through Testcontainers; an in-memory fake for SMTP). Mock roles you own, not types you don't.

- **Choose otherwise when:**
  - **Spike, then TDD:** explore an unknown with throwaway code, then rebuild it test-first.
  - **Learning tests** pin down how a third-party library behaves before depending on it.
  - **Test-after** for visual layout and styling, reviewed in Storybook; and for proofs of concept that are expected to be thrown away.
  - **Outside-in (London-style)** TDD, with mocks driving the design of collaborators, when designing a new set of interacting roles top-down.

#### Robust coverage per the Test Pyramid

Many fast, isolated tests at the bottom; fewer, broader tests in the middle; a few end-to-end tests at the top. Push each check to the lowest level that can catch the defect. The levels, from the bottom: static analysis and typechecking, unit, component, cross-host, and end-to-end.

- **Choose otherwise when:**
  - **Testing Trophy**, integration-heavy with static analysis at the base, for front ends and thin-logic APIs, where most bugs live in how parts fit together. Real-dependency component tests are cheap here, so the API's shape may lean this way.
  - **Testing Honeycomb** for fleets of small services, where integration between services is the main risk.
- **Limits:** coverage is a signal, not a target. A threshold can catch untested areas, but chasing it produces assertion-free tests. Enforcing one is a CI concern.

#### Continuous integration

Integrate changes into the main branch as often as possible, through short-lived branches and small pull requests. Every change gets built and verified automatically, and `main` stays releasable.

#### Continuous delivery

Keep every commit on `main` deployable, and make deploying a routine, automated, push-button act. Migrations ship with the code that needs them and apply automatically; feature flags decouple deploying code from releasing a feature.

- **Choose otherwise when:**
  - **Trust is weak** in tests, observability, and rollback mechanisms.
  - **Scheduled or batched releases** when enterprise customers require change windows or advance notice. Keep deploying continuously to lower environments, and release to customers behind flags.

#### Build once, deploy many

Every commit on `main` builds exactly one artifact per deployable. Promotion between environments reuses those artifacts and never rebuilds them. Environment differences come from configuration, not from different builds. For example, each image is tagged with its commit's full SHA, so a commit identifies its images without any extra record.

- **In this repository:** the .NET SDK's container publishing builds the host images; the BFF images include their SPA's production build.
- **Limits:** no real alternative for deployables. Rebuilding per environment means production runs something that was never tested.

#### Idempotent

Running an operation twice has the same effect as running it once. Deploying an unchanged deliverable again changes nothing. Versioned migrations apply once; the seeding routine is idempotent; API update operations are safe to retry.

- **Choose otherwise when:**
  - **Idempotency keys** for operations that are inherently non-idempotent, such as creating a resource with `POST`, once clients need safe retries.
  - **At-most-once delivery** is acceptable for side effects whose loss is harmless, such as a non-critical metric.

#### Leave the door open to automation

Nothing assumes it runs on a developer's workstation, so it can later deploy and run from CI without a redesign. Tasks run through command-line tools, not through IDE-only steps or interactive prompts.

- **Choose otherwise when:** a one-time, inherently personal setup step (signing in to a registry with your own credentials, or storing and providing secrets) can stay manual, as long as it's documented.

#### Backward compatibility by default

Changes to anything another party depends on are additive by default. Breaking changes are deliberate, versioned, and announced. Hyrum's Law: with enough consumers, every observable behavior of an interface will be depended on by somebody. API operations are versioned in the request; event formats are versioned per consumer; database changes follow expand-and-contract, so old and new code can run side by side during a rollout.

- **Choose otherwise when:**
  - **Internal contracts** whose producer and consumer deploy together (the internal API document, used by the web client and staff console through their BFFs) can change in lockstep.
  - **Before the first external consumer** exists, breaking changes are cheap. Make the important ones before release.

### Operability, security, and privacy

#### Configuration and secrets

**No secrets in the repository, encrypted or not.** The repository may declare which secrets exist. The values arrive at runtime as environment variables or git-ignored files, from wherever the developer keeps them.

- **Choose otherwise when:** non-secret, structured configuration may live in committed per-environment files, with environment variables overriding them. Encrypted secrets in the repository (SOPS, sealed secrets) may be considered for private repositories, especially private infrastructure.

#### Stateless, disposable processes

State lives in backing services, not in process memory or local disk; scale by adding processes; any process can be killed and replaced at any moment. This is what makes horizontal scaling and zero-downtime deploys boring.

#### Secure by default

The safe behavior is the default; anything less safe demands an explicit, visible choice. Least privilege, deny by default, defense in depth. Make it structurally impossible for one tenant to see another's data: tenant isolation is enforced centrally, in one place (named query filters, row-level security), never per query. Every credential carries a deliberate bound, such as a role ceiling, a granted scope, or a resource-pinned grant. Tokens stay out of the browser (BFF). MFA is required. Harden the edges and the supply chain: restrictive headers and CSP on every host; dependency and secret scanning in CI.

- **Choose otherwise when:** development needs a relaxed setting (local certificates, a seeded admin). Scope it to development explicitly; never relax a default silently.

#### Privacy by design

Collect, store, and spread the least personal data that does the job, and design data rights (export, deletion, anonymization) into the model from the start. Event payloads carry IDs, not personal data; telemetry and logs exclude personal data and secrets; soft delete, retention, and purge are designed mechanisms.

- **Limits:** where a feature genuinely needs personal data, keep it in as few stores as possible and document where it lives, so export and deletion can find it.

#### Observable by default

A feature isn't done until it can be seen working in production: structured logs, traces, and metrics, emitted through open standards, with enough context to debug without redeploying. "Well instrumented" is part of the product's own description. Telemetry in every host through service defaults; trace IDs in every problem-details response; a health endpoint; business events emitted as metrics through an outbox.

- **Choose otherwise when:** a throwaway proof of concept can make do with default logging. Anything that ships to customers can't.

#### Structured logs with meaningful levels

Log entries are structured data, not arbitrarily interpolated strings. Each entry has a timestamp, a level, a unique message, and structured details particular to the event. Better yet, when relevant, it has a stable event code and a correlation ID.

Recommended levels:

- **Trace** — internal stepping: variable dumps, function entry/exit. Selectively enabled in local development.
- **Debug** — developer diagnostics finer than the healthy narrative. Selectively enabled in lower environments.
- **Info** — the narrative of healthy operation: lifecycle milestones, significant expected events. Infrequent enough to be readable.
- **Warning** — an anticipated scenario that is only interesting if it crosses a threshold (the trend deserves eyes).
- **Error** — attention-worthy but contained: an operation failed and the system recovered or degraded by design. Someone should look; no one should panic.
- **Fatal** — the process must not continue or data has been corrupted. Demands immediate attention.

### Openness and independence

#### Open standards over vendor lock-in

Prefer tools that speak open, documented standards, so any component can be swapped for another implementation. The standard is the decoupling layer.

- **Choose otherwise when:** no standard covers the capability. Keep the code that calls the vendor narrow, behind an interface the implementation owns.

#### Strongly favor FOSS

Ideally, all software that runs on contributor machines (servers, developer tooling, CI steps), during deployment, at instance runtime, or as an intermediary for service delivery has an OSI-approved license. Open-core products are acceptable when their open-source core covers what's used. Avoid tools that require commercial licenses. Exceptions are temporary, and documented with a FOSS exit path.

- **Limits:** licenses change, especially for privately governed products.

#### Neutral governance over single-vendor control

Prefer projects governed by foundations or communities over projects controlled by one company, whose license and direction can change unilaterally; corporate benevolence isn't a guarantee. Where a single-vendor tool is chosen, record it and its neutrally governed alternative.

- **Choose otherwise when:** a corporate-governed project is compelling and has a track record of trustworthiness. Document these as accepted risks with the rationale. Flag single-maintainer projects as a bus-factor risk even when they're community-governed.

## One-Way Doors

One-way doors are implementation choices that are expensive to add later or to change. They warrant up-front research and documented decisions.

A capability can be expensive to retrofit and still rational to omit. Adopting it early trades a large later effort for a permanent burden: from the day it ships, it must be maintained, operated, monitored, and kept current, and over the product's life that recurring cost may outweigh the effort it defers. The deferred effort is also success-contingent: you pay it only if the product earns it, with revenue, traction, or customers who can fund the work. Many products never get there and never pay it; you're lucky to owe it.

Three mechanisms create one-way doors:

- **Data already written.** History that wasn't recorded can't be reconstructed; columns that weren't there can't be meaningfully backfilled. Retrofit cost grows with every write.
- **Dependencies already formed.** Anything observable through an interface becomes contract (Hyrum's Law), whether or not you promised it.
- **Promises already made.** Legal and commercial commitments can't be unmade unilaterally.

The potential one-way doors below are grouped by mechanism.

### Data-shaped (expensive because data written without them can't be retrofitted)

- **Tenancy on every record** — the tenancy model and tenant key must exist before rows are written; retrofitting means backfilling every table with a key you can't reliably infer.
- **Audit outbox / immutable event log** — history not recorded can't be reconstructed.
- **Optimistic concurrency** — version columns must precede the concurrent writers they arbitrate.
- **Deletion and anonymization semantics** — erasure must be designed before data escapes into logs, exports, backups, analytics, and third-party systems.
- **Idempotency keys / processing guarantees** — duplicates can't be deduped after they've been consumed.
- **Data classification (PII tagging) and field-level encryption** — plaintext that escaped can't be un-leaked; classification determines what may be exported, indexed, or shared.
- **Data residency / regional partitioning** — jurisdiction can't be imposed retroactively; splitting a live dataset across regions is a migration.
- **Encoding, collation, and Unicode normalization** — stored keys can't be renormalized without breaking joins and equality.
- **Currency, units, and timezone on every measurement** — ambiguity compounds silently until reports betray it.

### Contract-shaped (expensive because consumers depend on whatever is observable)

- **The public API contract** — paths, resource and field names, error format, status semantics.
- **Path-versioned routes** — retrofitting a versioning scheme onto live routes strands clients.
- **Cursor paging** — cursor tokens leak into integrations, and offset semantics that clients already depend on can't be honored at scale.
- **Ordering and sorting guarantees** — once clients rely on stable order, order is contract.
- **Webhook and event delivery** — ordering, delivery guarantees (such as at-least-once), payload signing, replay.
- **Identifier formats** — IDs leak into bookmarks, exports, integrations, support tickets, and customers' own data.
- **AuthN/AuthZ model** — credential presentation, token semantics, scope granularity.
- **Localized text keys** — retrofitting externalizes strings one at a time across every surface, while raw strings keep leaking into persisted data, emails, screenshots, and docs.

### Promise-shaped (expensive because they are commitments)

- **The license** — legal, and ecosystem gravity.
- **SLAs / uptime targets.**
- **Deprecation, support, and compatibility policy** — published promises about old behavior.
