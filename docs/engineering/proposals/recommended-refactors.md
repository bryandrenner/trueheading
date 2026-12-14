# Proposal: Recommended refactors and improvements

This document reviews the whole repository, from its layout down to single files, for changes that would make it simpler, more conventional, more consistent, and cheaper to change. The aim is a codebase that a junior developer or an AI agent can work in without tripping over local quirks. Each recommendation can land as a series of small changesets. Replacing a core platform, such as Nx, Aspire, React, EF Core, or OpenTofu, is out of scope, and ideas of that size are listed under [Set aside](#set-aside).

Ten read-only reviewers each took one slice of the repository at commit `f659f8a`, applied the same rubric, and quoted the code for every finding. Their 107 findings were checked against the code, merged by root cause into 60 recommendations, and ordered by value and effort. [Method](#method) says how to run the review again.

## Summary

The repository is well documented, and its riskiest rules, tenancy and access, are enforced by tests that name the fix. One recommendation is still open, and it waits for the staff console, the third SPA: the two SPAs each model the same problem details, which a third would copy again ([SPA-7](#spa-7-share-the-model-of-a-problem)).

## How to read this

- **Effort:** S is up to 2 hours, in one changeset. M is up to a day. L is 2 to 5 days, in several changesets. XL is over a week; none is.
- **Value:** low is cosmetic, or code changed less than monthly. Moderate removes a recurring surprise or duplication in code changed monthly, or simplifies one contributor task. High removes a trap for agents and juniors, makes a weekly task cheaper, or deletes 500 or more lines of custom code. Extra high touches nearly every change, or unblocks two or more high ones. Value weighs how often the code changes, from git history, as well as how bad the problem is.
- **Wave:** 0 is quick wins: small, low risk, and needing nothing else first. An entry made of several such changesets counts. 1 is consolidations that later work builds on. 2 is larger changes, spikes, and changes that wait for a trigger, such as a third SPA.
- **Kind:** delete, replace (with an off-the-shelf tool or a framework API), consolidate, rename, restructure, enforce (with a check), or document.
- **Evidence:** `path:line`. Lines drift as the code changes, so search near them for what the entry describes.

## Index

The index is in the suggested order: by wave, then by value, then by effort.

<!-- When an entry lands, delete it and its row, rather than marking it done. -->

| Wave | Recommendation | Kind | Effort | Value |
| --- | --- | --- | --- | --- |
| 2 | [SPA-7: Share the model of a problem](#spa-7-share-the-model-of-a-problem) | consolidate | M | moderate |

## Projects

### SPAs

#### SPA-7: Share the model of a problem

- **Today:** the two SPAs model the same RFC 9457 problem twice, each with a Problem type, a Result shaped `{ok, data}` or `{ok, value}`, and a parser, with the same fallbacks.
- **Recommend:** when the staff console makes a third SPA, export one Problem, `Result<T>`, and parser from api-client, since the error shape is a recorded one-way door that the API and the identity host share. Each SPA keeps its own wording.
- **Evidence:** `apps/web-client-spa/src/api/problem.ts:4`, `apps/identity-spa/src/json-api.ts:9`.

## Kept as is

The reviewers judged these sound, so they needn't be raised again:

- One .NET test project per kind per subject, as Microsoft's integration-test guide and eShop separate them. It keeps containers out of `mise verify` by structure, rather than by a trait that every author must remember.
- Running `.test.ts` in Node and `.test.tsx` in a browser: rendering needs JSX, so the extension follows the test's need.
- `stubApi` over MSW: 110 lines of routing, typed by the OpenAPI schemas, which throws on an unhandled call.
- BannedSymbols.txt with BannedApiAnalyzers, and Central Package Management with transitive pinning.
- The tenancy and access tests, such as TenancyTests and TeamIsolationTests: generic, with messages that name the fix. They're the model for the other conventions.
- RequireJoined as one endpoint filter: finding the member, authorizing, and running the handler must share one transaction, and authorization middleware runs before it.
- Loosely typed request records, parsed into domain types one step in, so every mistake becomes a field error with a code.
- Committed OpenAPI documents and generated clients, checked against the build.
- The pending sign-in and email-change tables, over Identity's token providers: the spec's reasons hold.
- EmailChange.cs, at 705 lines: one cohesive state machine.
- libs/email's Razor templates through HtmlRenderer, with copy in .resx files, and MailKit.
- ApiAccessToken's own token refresh, which tells an outage from a refusal, and ViteDevServer's 20-line forward, which keeps the BFF's cookies and Content Security Policy in front of Vite.
- libs/ui exporting raw `.tsx`, as shadcn/ui's monorepo template does.
- The SPAs' near-copied tsconfig and Vite configs, which rarely change. Revisit them with the staff console.
- OpenTofu lookups by name, rather than remote state, and the backend and provider blocks copied into each configuration, since OpenTofu can't include root-module settings.
- dependency-overrides.toml as a ledger, since package.json can't hold comments.
- husky with lint-staged, running formatters only.
- `AddValidatedOptions` skipping `ValidateOnStart` under the build-time OpenAPI generator, as ASP.NET Core's docs advise.
- HostFactory, which works around dotnet/aspnetcore#69684, with the reason recorded.
- No README file per project. The libraries table in [CONTRIBUTING.md](../../../CONTRIBUTING.md#codebase-map) covers the gap.
- The commands in the docs: every `mise` and `nx` command they mention resolves, and a test checks the `mise` ones.
- local-development.md and checks-and-tests.md, with numbered steps and exact commands, which suit a junior.
- Comments that explain why, at 10 to 20% of lines.

## Set aside

These ideas are too large for this proposal, or not worth their cost now:

- **Nx's JS inference plugins,** such as @nx/vite and @nx/vitest. They're more typical, but the split by Vitest project still needs hand-written targets, and they add four packages locked to Nx's version.
- **A local Nx inference plugin** to infer each project's targets. It trades declarative JSON for TypeScript that a junior must learn, and nx.json's `targetDefaults` get most of the gain.
- **One .NET test project per subject, split by xUnit traits.** It trades a structural guarantee for an authoring rule that nothing enforces.
- **Deleting the AWS layer now.** Deferred to epic 9, as [the debt](../debt.md#the-dormant-aws-layer-is-still-checked) records.
- **Terragrunt,** to share the configurations' blocks. A new tool for dormant code.
- **Keycloak in place of the identity host,** its recorded exit path. A platform change.
- **The starter as a `dotnet new` template,** so that a fork's rename is one command.
- **Authorization middleware and a transaction middleware in place of RequireJoined.** Three moving parts in place of one documented, tested filter.
- **A domain library split from libs/database.** Revisit when the worker needs the rules without EF Core.
- **Service defaults split so that the DB migrator can use a smaller image.** It revisits a recorded image decision, for little value while nothing is deployed.
- **An OpenAPI document for the identity host, so its SPA can use openapi-fetch.** It crosses ecosystems for a surface that rarely changes.
- **TanStack Form or React Hook Form.** One complex form is weak grounds to revisit the forms decision, and React Aria's own validation simplifies it within that decision.
- **TanStack Query in the identity SPA, to poll the email change's status.** It adds Query to the sign-in pages for one tested loop. Revisit if the identity SPA gains more server state.

## Appendix

### How the SPAs differ

| Concern | Web client SPA | Identity SPA |
| --- | --- | --- |
| Reading data | TanStack Query, with `queryOptions`, and a route loader for an item's page | Route loaders over hand-typed fetch helpers |
| Writes | `useMutation`, over `attempt()` | Helper calls, with `useState` |
| Problem and Result | `Result` shaped `{ok, data}` | `Result` shaped `{ok, value}` |
| Sign-in gate | `beforeLoad`, on the route that needs it | None, since the host decides |
| Forms | `ApiForm`, over React Aria's `Form` | React Aria's `Form` with `validationErrors` |

### Method

- **Levels:** the repository, each Nx project, and each file.
- **Dimensions:** each finding named one or two of conventionality, simplicity, consistency between siblings, navigability, change cost, feedback and verification, docs and agent-readiness, dependency hygiene, and dormant or dead code.
- **Inputs:** `nx show project --json` for all 47 projects, a baseline of sizes and duplicated files, and churn and co-change from `git log`, so that value follows how often code changes.
- **Reviewers:** four repository-wide (workspace and orchestration, workstation tooling, delivery and infrastructure, and docs), five by project slice (the API; identity and email; the SPAs; the web client, UI library, and public website; and data and runtime), and one across all tests. Each was read-only, worked from a shared rubric and the technical spec's Avoided tools, quoted a `path:line` for every finding, gave the strongest case for keeping things as they are, and walked through one common task.
- **Verification:** a script checked that every quote appeared at its cited line, and 429 of 431 did. The other two cited files outside the repository, in the installed SDK, and were checked by hand. Every high-value finding, every one that revisits a decision, and a sample of the rest were rechecked against the code, and `main`'s failing tests were run.
- **Synthesis:** findings were merged by root cause, overlaps with debt.md became links, and a recorded decision was challenged only with its recorded reason quoted.
