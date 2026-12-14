# Rejected refactors

Refactors that a review of the whole repository considered, in December 2026, and decided against, with the reasons. Read this before proposing one of them again, and raise it only if its reason no longer holds, or the trigger that its entry names has come.

## Kept as is

These are sound as they are:

- One .NET test project per kind per subject, as Microsoft's integration-test guide and eShop separate them. It keeps containers out of `mise verify` by structure, rather than by a trait that every author must remember.
- Running `.test.ts` in Node and `.test.tsx` in a browser: rendering needs JSX, so the extension follows the test's need.
- `stubApi` over MSW: a small router, typed by the OpenAPI schemas, which throws on an unhandled call.
- BannedSymbols.txt with BannedApiAnalyzers, and Central Package Management with transitive pinning.
- The tenancy and access tests, such as TenancyTests and TeamIsolationTests: generic, with messages that name the fix. They're the model for the other conventions.
- RequireJoined as one endpoint filter: finding the member, authorizing, and running the handler must share one transaction, and authorization middleware runs before it.
- Loosely typed request records, parsed into domain types one step in, so every mistake becomes a field error with a code.
- Committed OpenAPI documents and generated clients, checked against the build.
- The pending sign-in and email-change tables, over Identity's token providers: the spec's reasons hold.
- EmailChange.cs, at about 700 lines: one cohesive state machine.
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

These ideas are too large, or not worth their cost now:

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
- **TanStack Form or React Hook Form.** One complex form is weak grounds to revisit the forms decision, and `ApiForm`, over React Aria's own validation, keeps it simple within that decision.
- **TanStack Query in the identity SPA, to poll the email change's status.** It adds Query to the sign-in pages for one tested loop. Revisit if the identity SPA gains more server state.
