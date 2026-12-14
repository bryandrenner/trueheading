# Proposal: Recommended refactors and improvements

This document reviews the whole repository, from its layout down to single files, for changes that would make it simpler, more conventional, more consistent, and cheaper to change. The aim is a codebase that a junior developer or an AI agent can work in without tripping over local quirks. Each recommendation can land as a series of small changesets. Replacing a core platform, such as Nx, Aspire, React, EF Core, or OpenTofu, is out of scope, and ideas of that size are listed under [Set aside](#set-aside).

Ten read-only reviewers each took one slice of the repository at commit `f659f8a`, applied the same rubric, and quoted the code for every finding. Their 107 findings were checked against the code, merged by root cause into 60 recommendations, and ordered by value and effort. [Method](#method) says how to run the review again.

## Summary

The repository is well documented, and its riskiest rules, tenancy and access, are enforced by tests that name the fix. What's still open is custom code where a tool or a framework's own API fits, most of it in the SPAs, and each piece gets copied as the product grows:

- **The SPAs do by hand what their libraries do.** The web client's SPA writes outside TanStack Query's mutations, gates and loads outside TanStack Router, and validates its forms in three ways ([SPA-6](#spa-6-read-and-write-through-tanstack-querys-own-apis), [SPA-9](#spa-9-gate-and-load-in-the-router), [SPA-8](#spa-8-validate-forms-through-react-arias-form)). CONTRIBUTING.md says to copy BusinessItems for a new entity, so the next one copies these too.
- **Shared code knows about one entity.** The web client's shared problem handling words generic problems as "This business item …", and the two SPAs each model the same problem ([SPA-7](#spa-7-keep-problem-handling-neutral-and-shared)).
- **Homegrown tooling stands where a standard tool may fit:** Podman CLI fixtures beside Testcontainers, and a script that upgrades .NET packages ([TS-6](#ts-6-build-the-image-test-fixtures-on-testcontainers), [TL-4](#tl-4-try-dotnet-outdated-for-net-upgrades)).

The [index](#index) lists each, in a suggested order.

## How to read this

- **Effort:** S is up to 2 hours, in one changeset. M is up to a day. L is 2 to 5 days, in several changesets. XL is over a week; none is.
- **Value:** low is cosmetic, or code changed less than monthly. Moderate removes a recurring surprise or duplication in code changed monthly, or simplifies one contributor task. High removes a trap for agents and juniors, makes a weekly task cheaper, or deletes 500 or more lines of custom code. Extra high touches nearly every change, or unblocks two or more high ones. Value weighs how often the code changes, from git history, as well as how bad the problem is.
- **Wave:** 0 is quick wins: small, low risk, and needing nothing else first. An entry made of several such changesets counts. 1 is consolidations that later work builds on. 2 is larger changes, spikes, and changes that wait for a trigger, such as a third SPA.
- **Kind:** delete, replace (with an off-the-shelf tool or a framework API), consolidate, rename, restructure, enforce (with a check), or document.
- **Evidence:** `path:line` at commit `6dff287`. Lines drift as the code changes, so search near them for what the entry describes.

## Index

The index is in the suggested order: by wave, then by value, then by effort.

<!-- When an entry lands, delete it and its row, rather than marking it done. -->

| Wave | Recommendation | Kind | Effort | Value |
| --- | --- | --- | --- | --- |
| 2 | [SPA-6: Read and write through TanStack Query's own APIs](#spa-6-read-and-write-through-tanstack-querys-own-apis) | replace | L | high |
| 2 | [TS-6: Build the image-test fixtures on Testcontainers](#ts-6-build-the-image-test-fixtures-on-testcontainers) | replace | L | high |
| 2 | [TL-4: Try dotnet-outdated for .NET upgrades](#tl-4-try-dotnet-outdated-for-net-upgrades) | replace | M | moderate |
| 2 | [SPA-7: Keep problem handling neutral and shared](#spa-7-keep-problem-handling-neutral-and-shared) | consolidate | M | moderate |
| 2 | [SPA-8: Validate forms through React Aria's Form](#spa-8-validate-forms-through-react-arias-form) | replace | M | moderate |
| 2 | [SPA-9: Gate and load in the router](#spa-9-gate-and-load-in-the-router) | replace | L | moderate |

## Repository-wide

### Custom tooling

#### TL-4: Try dotnet-outdated for .NET upgrades

- **Today:** `upgrade-dotnet-deps.ts` (311 lines, plus 308 of tests) lists outdated packages, replaces versions in Directory.Packages.props as strings, and holds back Aspire, ASP.NET Core, and EF Core through a hard-coded list that restates dependencies.md. It avoids `dotnet package update`, which crashes on a GlobalPackageReference.
- **Recommend:** spike dotnet-outdated (MIT, a local dotnet tool), whose README documents Central Package Management support, `--version-lock Major`, `--upgrade`, and `--exclude`. If it handles the GlobalPackageReference, make `upgrade-deps` one command and delete the script. When Renovate lands, keep the held groups there, as `packageRules`.
- **Evidence:** `tools/commands/src/upgrade-dotnet-deps.ts:7`, `tools/commands/src/upgrade-dotnet-deps.ts:39`, `docs/engineering/how-tos/dependencies.md:42`.

### Test architecture

The split of .NET tests into one project per kind per subject, such as `api-tests`, `api-database-tests`, and `api-image-tests`, is sound, and stays ([Kept as is](#kept-as-is)). This entry changes what sits around it.

#### TS-6: Build the image-test fixtures on Testcontainers

- **Today:** each of the 4 .NET image-test projects shells out to `podman` through its own copy of ExternalCommand.cs (68 lines, identical but for the namespace), and each fixture reimplements the same steps: run, find the port, poll `/alive`, read the logs on failure, and remove. That's 1,327 lines, beside database tests and a MailpitFixture that already use Testcontainers.
- **Recommend:** build the fixtures on Testcontainers' `ContainerBuilder`, with a random host port and `Wait.ForUnixContainer().UntilHttpRequestIsSucceeded(…)`, as MailpitFixture does, and use `Testcontainers.PostgreSql` for the API's database, as [libs/postgres-testing](../../../libs/postgres-testing) does. Keep one small helper for what Testcontainers lacks, such as the non-root check through `podman top`. Convert one fixture per changeset: the web client's first, and the API's and the DB migrator's last, since they share PostgreSQL's network namespace, which takes `WithCreateParameterModifier`.
- **Evidence:** `apps/api-image-tests/ExternalCommand.cs:5`, `apps/web-client-image-tests/WebClientContainerFixture.cs:161`, `libs/email-smtp-tests/MailpitFixture.cs:31`, `Directory.Packages.props:51`.

## Projects

### SPAs

#### SPA-6: Read and write through TanStack Query's own APIs

- **Today:** no component uses `useMutation`. Each write calls `attempt()`, keeps its own pending flag in `useState` (6 flags in 6 components), and updates the cache where it's called: create and edit set the item, trash and restore also invalidate the list, and joining invalidates two keys. The list's key is written out 3 times in 2 files, two queries repeat a 15-line page fetcher, and five repeat the same "The API answered" check.
- **Recommend:** give each resource one module of queries and writes. A `businessItemQueries` object, built from `queryOptions` and `infiniteQueryOptions`, shares each key with its fetcher, so an invalidation names `businessItemQueries.lists().queryKey`. Each write is a `useMutation` hook, such as `useTrashBusinessItem`, whose `mutationFn` returns `attempt()`'s Result, so refusals stay values, and whose `onSuccess` updates the cache, once. Components read `isPending` from it. These are TanStack Query's documented patterns, in its "Query Options", "Mutations", and "Invalidations from Mutations" guides. Start with the key factory, then trash and restore, and convert one resource at a time, with the component tests unchanged.
- **Evidence:** `apps/web-client-spa/src/business-items/business-item-trash.ts:24`, `apps/web-client-spa/src/business-items/business-items-query.ts:17`, `apps/web-client-spa/src/business-items/new-business-item-page.tsx:42`, `apps/web-client-spa/src/account/display-name-setting.tsx:83`.

#### SPA-7: Keep problem handling neutral and shared

- **Today:** the web client's shared `api/problem.ts` words generic codes as "This business item …", so a second entity's form would inherit that text. And the two SPAs model the same RFC 9457 problem twice, each with a Problem type, a Result shaped `{ok, data}` or `{ok, value}`, and a parser, with the same fallbacks.
- **Recommend:** first, move the three BusinessItem wordings into a `businessItemProblemMessage` beside the form, falling back to `problemMessage`. That can land any time. Then, when the staff console makes a third SPA, export one Problem, `Result<T>`, and parser from api-client, since the error shape is a recorded one-way door that the API and the identity host share. Each SPA keeps its own wording.
- **Evidence:** `apps/web-client-spa/src/api/problem.ts:80`, `apps/web-client-spa/src/api/problem.ts:17`, `apps/identity-spa/src/json-api.ts:19`.

#### SPA-8: Validate forms through React Aria's Form

- **Today:** the web client validates forms three ways. BusinessItemForm hand-builds touched fields, a tried-to-save flag, per-field server codes, a `bind()` helper, focus on the first invalid field, and an imperative save handle, in about 150 lines. The join page uses React Aria's `Form` with `validationErrors`, and the display-name form keeps a refused flag of its own. The identity SPA's four forms all use `validationErrors`.
- **Recommend:** stay within the recorded "React Aria Components forms and Zod". Give each field a `validate` derived from the Zod schema, let React Aria's native validation decide when to show errors and focus the first invalid field, and pass the API's field errors through `Form`'s `validationErrors`, which it clears as the user edits. Prove it on the one-field display-name form first. When errors appear and where focus lands could change for screen reader users, so the form's component tests are the guard.
- **Evidence:** `apps/web-client-spa/src/business-items/business-item-form-view.tsx:89`, `apps/web-client-spa/src/account/join-page.tsx:112`, `apps/web-client-spa/src/account/display-name-setting.tsx:82`.

#### SPA-9: Gate and load in the router

- **Today:** SignedInLayout fetches the user with `useQuery`, sends a signed-out browser to sign in from a `useEffect`, and passes the user down through a React context. Nothing uses router context, `beforeLoad`, or loaders, so 7 pages and gates each render their own loading, failure, and retry block. The identity SPA already loads its pages' data in route loaders.
- **Recommend:** follow TanStack Router's documented pattern, from its "Authenticated Routes" and "External Data Loading" guides: `createRootRouteWithContext<{ queryClient }>()`, a `beforeLoad` on `_signed-in` that ensures the user query and redirects when no one is signed in, loaders that call `ensureQueryData`, and components on `useSuspenseQuery` with default pending and error components. Start with the router context and one page.
- **Evidence:** `apps/web-client-spa/src/shell/signed-in-layout.tsx:29`, `apps/web-client-spa/src/routes/__root.tsx:3`, `apps/identity-spa/src/routes/change-email.tsx:11`, `apps/web-client-spa/src/business-items/business-item-page.tsx:99`.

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
- **TanStack Form or React Hook Form.** One complex form is weak grounds to revisit the forms decision, and [SPA-8](#spa-8-validate-forms-through-react-arias-form) simplifies it within that decision.
- **TanStack Query in the identity SPA, to poll the email change's status.** It adds Query to the sign-in pages for one tested loop. Revisit if the identity SPA gains more server state.

## Appendix

### How the SPAs differ

| Concern | Web client SPA | Identity SPA |
| --- | --- | --- |
| Reading data | TanStack Query, with `queryOptions` | Route loaders over hand-typed fetch helpers |
| Writes | `attempt()`, with `useState` | Helper calls, with `useState` |
| Problem and Result | `Result` shaped `{ok, data}` | `Result` shaped `{ok, value}` |
| Sign-in gate | A `useEffect` in a layout | None, since the host decides |
| Forms | Three styles | React Aria's `Form` with `validationErrors` |

### Method

- **Levels:** the repository, each Nx project, and each file.
- **Dimensions:** each finding named one or two of conventionality, simplicity, consistency between siblings, navigability, change cost, feedback and verification, docs and agent-readiness, dependency hygiene, and dormant or dead code.
- **Inputs:** `nx show project --json` for all 47 projects, a baseline of sizes and duplicated files, and churn and co-change from `git log`, so that value follows how often code changes.
- **Reviewers:** four repository-wide (workspace and orchestration, workstation tooling, delivery and infrastructure, and docs), five by project slice (the API; identity and email; the SPAs; the web client, UI library, and public website; and data and runtime), and one across all tests. Each was read-only, worked from a shared rubric and the technical spec's Avoided tools, quoted a `path:line` for every finding, gave the strongest case for keeping things as they are, and walked through one common task.
- **Verification:** a script checked that every quote appeared at its cited line, and 429 of 431 did. The other two cited files outside the repository, in the installed SDK, and were checked by hand. Every high-value finding, every one that revisits a decision, and a sample of the rest were rechecked against the code, and `main`'s failing tests were run.
- **Synthesis:** findings were merged by root cause, overlaps with debt.md became links, and a recorded decision was challenged only with its recorded reason quoted.
