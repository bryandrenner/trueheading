# Proposal: Recommended refactors and improvements

This document reviews the whole repository, from its layout down to single files, for changes that would make it simpler, more conventional, more consistent, and cheaper to change. The aim is a codebase that a junior developer or an AI agent can work in without tripping over local quirks. Each recommendation can land as a series of small changesets. Replacing a core platform, such as Nx, Aspire, React, EF Core, or OpenTofu, is out of scope, and ideas of that size are listed under [Set aside](#set-aside).

Ten read-only reviewers each took one slice of the repository at commit `f659f8a`, applied the same rubric, and quoted the code for every finding. Their 107 findings were checked against the code, merged by root cause into the 60 recommendations below, and ordered by value and effort. [Method](#method) says how to run the review again.

> [!IMPORTANT]
> Two problems in `mise verify` come before anything else here:
>
> - `main` is red. Three of the version-pin test files fail, 9 tests in all, since the last three commits changed how tools are pinned. [WS-1](#ws-1-make-main-green) fixes it.
> - On 2027-01-08, all 14 dependency reviews fall due at once, and `mise verify` then fails for everyone, whatever they changed. [TL-1](#tl-1-take-the-due-dates-out-of-mise-verify) stops that. Bumping the dates only postpones it.

## Summary

The repository is well documented, and its riskiest rules, tenancy and access, are enforced by tests that name the fix. Most of what follows is cost that has built up around that core in eight weeks of fast work:

- **The verify loop can't be fully trusted.** `main` fails, a date will fail it again, the config tests can replay a stale cached pass, warnings fail only in CI, and no doc gives a shell command to run one test ([WS-1](#ws-1-make-main-green), [TL-1](#tl-1-take-the-due-dates-out-of-mise-verify), [WS-5](#ws-5-give-the-config-tests-complete-inputs), [WS-10](#ws-10-make-mise-verify-as-strict-as-ci), [WS-2](#ws-2-document-how-to-run-one-test)).
- **The exemplar's flaws get copied.** CONTRIBUTING.md says to copy BusinessItems for a new entity, and the commit that added them touched 56 files in 12 projects. No checklist lists those files, and several of them should be shared or derived rather than copied: names mapped one by one, paging typed to one entity, a flat SPA folder, and a hand-kept forwarding list ([DC-4](#dc-4-add-an-add-an-entity-checklist), [DATA-1](#data-1-name-the-product-databases-columns-by-convention), [API-3](#api-3-make-keyset-paging-generic), [SPA-4](#spa-4-group-businessitems-spa-code-in-a-feature-folder), [WEB-1](#web-1-forward-all-of-api-to-the-api)).
- **Some docs describe the target as if it were built, and some contradict the code.** The README describes a staff console and CI/CD that don't exist yet, and the spec prescribes a validation API that no host calls ([DC-7](#dc-7-give-the-status-one-home-and-mark-whats-built), [DC-3](#dc-3-correct-the-docs-that-the-code-contradicts)). Facts with more than one home have drifted ([DC-2](#dc-2-make-agentsmd-the-verify-loop-and-a-pointer), [DC-5](#dc-5-keep-one-glossary), [DC-8](#dc-8-mark-what-enforces-each-convention)).
- **Each new project repeats boilerplate that a test then checks row by row:** 47 `clean` stubs, 61 prerequisite entries, 18 test forwarders, 8 `debug` stubs, and 44 launch configurations ([WS-6](#ws-6-declare-target-prerequisites-once), [WS-8](#ws-8-delete-the-clean-and-debug-stubs), [WS-9](#ws-9-keep-launchjson-for-hosts)).
- **Homegrown code stands where a standard tool fits:** three parsers written to avoid packages, a syntax check that passes unformatted files, two copies of a framework security check, Podman CLI fixtures beside Testcontainers, and writes outside TanStack Query's mutations ([TL-3](#tl-3-narrow-the-built-ins-only-rule), [TL-2](#tl-2-replace-two-homegrown-checks-with-standard-commands), [CF-2](#cf-2-use-the-frameworks-islocalurl), [TS-6](#ts-6-build-the-image-test-fixtures-on-testcontainers), [SPA-6](#spa-6-read-and-write-through-tanstack-querys-own-apis)).
- **About half of the conventions are prose only.** Of the 51 rules in conventions.md, 25 are enforced by nothing ([enforcement](#enforcement-of-the-conventions), [WS-3](#ws-3-turn-six-prose-only-rules-into-checks), [SPA-1](#spa-1-lint-hooks-and-router-links-in-every-file), [SPA-5](#spa-5-lint-and-extract-formatjs-messages)).
- **The dormant AWS layer sits on the daily path.** It's about 12,800 lines, and every first `mise prep` selects a torn-down environment ([DL-2](#dl-2-freeze-the-aws-layer-and-take-it-off-the-daily-path)).

The [index](#index) lists all 60 in a suggested order.

## How to read this

- **Effort:** S is up to 2 hours, in one changeset. M is up to a day. L is 2 to 5 days, in several changesets. XL is over a week; none is.
- **Value:** low is cosmetic, or code changed less than monthly. Moderate removes a recurring surprise or duplication in code changed monthly, or simplifies one contributor task. High removes a trap for agents and juniors, makes a weekly task cheaper, or deletes 500 or more lines of custom code. Extra high touches nearly every change, or unblocks two or more high ones. Value weighs how often the code changes, from git history, as well as how bad the problem is.
- **Wave:** 0 is quick wins: small, low risk, and needing nothing else first. An entry made of several such changesets counts. 1 is consolidations that later work builds on. 2 is larger changes, spikes, and changes that wait for a trigger, such as a third SPA.
- **Kind:** delete, replace (with an off-the-shelf tool or a framework API), consolidate, rename, restructure, enforce (with a check), or document.
- **Revisits:** marks an entry that challenges a recorded decision. It quotes the recorded reason, and says what has changed since.
- **Evidence:** `path:line` at commit `f659f8a`. Lines drift as the code changes, so search near them for what the entry describes.
- The 15 entries most worth reading in full also give a first changeset, a way to tell it's done, the case for keeping things as they are, and the risk. The rest are compact.
- An entry that overlaps [debt](../debt.md) or [Faster CI](ci-speedup.md) links the item rather than repeating it.

## Index

The index is in the suggested order: by wave, then by value, then by effort.

<!-- When an entry lands, delete it and its row, rather than marking it done. -->

| Wave | Recommendation                                                                                                                         | Kind        | Effort | Value      |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------ | ---------- |
| 0    | [WS-1: Make `main` green](#ws-1-make-main-green)                                                                                       | enforce     | S      | extra high |
| 0    | [TL-1: Take the due dates out of `mise verify`](#tl-1-take-the-due-dates-out-of-mise-verify)                                           | restructure | S      | high       |
| 0    | [WS-2: Document how to run one test](#ws-2-document-how-to-run-one-test)                                                               | document    | S      | high       |
| 0    | [DC-1: Stop re-padding wide Markdown tables](#dc-1-stop-re-padding-wide-markdown-tables)                                               | replace     | S      | high       |
| 0    | [DC-2: Make AGENTS.md the verify loop and a pointer](#dc-2-make-agentsmd-the-verify-loop-and-a-pointer)                                | document    | S      | high       |
| 0    | [DC-3: Correct the docs that the code contradicts](#dc-3-correct-the-docs-that-the-code-contradicts)                                   | document    | S      | high       |
| 0    | [DC-4: Add an "Add an entity" checklist](#dc-4-add-an-add-an-entity-checklist)                                                         | document    | S      | high       |
| 0    | [DC-5: Keep one glossary](#dc-5-keep-one-glossary)                                                                                     | consolidate | S      | high       |
| 0    | [WEB-1: Forward all of `/api` to the API](#web-1-forward-all-of-api-to-the-api)                                                        | delete      | S      | high       |
| 0    | [DATA-1: Name the product database's columns by convention](#data-1-name-the-product-databases-columns-by-convention)                  | replace     | S      | high       |
| 0    | [SPA-1: Lint hooks and router links in every file](#spa-1-lint-hooks-and-router-links-in-every-file)                                   | enforce     | S      | high       |
| 0    | [CF-1: Log and trace what a troubleshooter needs](#cf-1-log-and-trace-what-a-troubleshooter-needs)                                     | document    | S      | high       |
| 0    | [API-1: Publish the contracts' docs in the OpenAPI documents](#api-1-publish-the-contracts-docs-in-the-openapi-documents)              | document    | S      | high       |
| 0    | [DL-1: Run `tofu-check` on mise's OpenTofu](#dl-1-run-tofu-check-on-mises-opentofu)                                                    | consolidate | S      | moderate   |
| 0    | [CF-2: Use the framework's `IsLocalUrl`](#cf-2-use-the-frameworks-islocalurl)                                                          | replace     | S      | moderate   |
| 0    | [API-2: Gather and extend the endpoint-convention tests](#api-2-gather-and-extend-the-endpoint-convention-tests)                       | enforce     | S      | moderate   |
| 0    | [ID-1: Complete "Send an email"](#id-1-complete-send-an-email)                                                                         | document    | S      | moderate   |
| 0    | [SPA-2: Generate the route tree before typecheck](#spa-2-generate-the-route-tree-before-typecheck)                                     | enforce     | S      | moderate   |
| 0    | [WEB-2: Give `libs/ui` the `lib/utils` that shadcn expects](#web-2-give-libsui-the-libutils-that-shadcn-expects)                       | consolidate | S      | moderate   |
| 0    | [DATA-2: Cover every table in the seeder's idempotency test](#data-2-cover-every-table-in-the-seeders-idempotency-test)                | enforce     | S      | moderate   |
| 0    | [WS-3: Turn six prose-only rules into checks](#ws-3-turn-six-prose-only-rules-into-checks)                                             | enforce     | M      | moderate   |
| 0    | [TL-2: Replace two homegrown checks with standard commands](#tl-2-replace-two-homegrown-checks-with-standard-commands)                 | replace     | M      | moderate   |
| 0    | [DC-6: Make three reference docs easier to navigate](#dc-6-make-three-reference-docs-easier-to-navigate)                               | restructure | M      | moderate   |
| 0    | [WS-4: Tidy the root configuration](#ws-4-tidy-the-root-configuration)                                                                 | delete      | S      | low        |
| 0    | [TS-1: Stop writing coverage that nothing reads](#ts-1-stop-writing-coverage-that-nothing-reads)                                       | delete      | S      | low        |
| 0    | [SPA-3: Adopt three small SPA idioms](#spa-3-adopt-three-small-spa-idioms)                                                             | consolidate | M      | low        |
| 1    | [WS-5: Give the config tests complete inputs](#ws-5-give-the-config-tests-complete-inputs)                                             | restructure | M      | high       |
| 1    | [WS-6: Declare target prerequisites once](#ws-6-declare-target-prerequisites-once)                                                     | consolidate | M      | high       |
| 1    | [WS-9: Keep `launch.json` for hosts](#ws-9-keep-launchjson-for-hosts)                                                                  | delete      | M      | high       |
| 1    | [TL-3: Narrow the built-ins-only rule](#tl-3-narrow-the-built-ins-only-rule)                                                           | restructure | M      | high       |
| 1    | [DL-2: Freeze the AWS layer, and take it off the daily path](#dl-2-freeze-the-aws-layer-and-take-it-off-the-daily-path)                | restructure | M      | high       |
| 1    | [DC-7: Give the status one home, and mark what's built](#dc-7-give-the-status-one-home-and-mark-whats-built)                           | document    | M      | high       |
| 1    | [API-3: Make keyset paging generic](#api-3-make-keyset-paging-generic)                                                                 | consolidate | M      | high       |
| 1    | [ID-2: Give the shared email-proof code a neutral home](#id-2-give-the-shared-email-proof-code-a-neutral-home)                         | restructure | M      | high       |
| 1    | [SPA-4: Group BusinessItems' SPA code in a feature folder](#spa-4-group-businessitems-spa-code-in-a-feature-folder)                    | restructure | M      | high       |
| 1    | [SPA-5: Lint and extract FormatJS messages](#spa-5-lint-and-extract-formatjs-messages)                                                 | enforce     | M      | high       |
| 1    | [WS-7: Slim the `@nx/dotnet` registrations](#ws-7-slim-the-nxdotnet-registrations)                                                     | consolidate | S      | moderate   |
| 1    | [API-4: Name the response contract `BusinessItemResponse`](#api-4-name-the-response-contract-businessitemresponse)                     | rename      | S      | moderate   |
| 1    | [DATA-3: Configure each entity in its own class](#data-3-configure-each-entity-in-its-own-class)                                       | restructure | S      | moderate   |
| 1    | [WS-8: Delete the `clean` and `debug` stubs](#ws-8-delete-the-clean-and-debug-stubs)                                                   | delete      | M      | moderate   |
| 1    | [WS-10: Make `mise verify` as strict as CI](#ws-10-make-mise-verify-as-strict-as-ci)                                                   | restructure | M      | moderate   |
| 1    | [WS-11: Define each pinned image once](#ws-11-define-each-pinned-image-once)                                                           | consolidate | M      | moderate   |
| 1    | [DC-8: Mark what enforces each convention](#dc-8-mark-what-enforces-each-convention)                                                   | document    | M      | moderate   |
| 1    | [TS-2: Share each host's test settings and helpers](#ts-2-share-each-hosts-test-settings-and-helpers)                                  | consolidate | M      | moderate   |
| 1    | [TS-3: Share one database server and one AppHost per test assembly](#ts-3-share-one-database-server-and-one-apphost-per-test-assembly) | restructure | M      | moderate   |
| 1    | [TS-4: Give every browser-tested project the same Vitest projects](#ts-4-give-every-browser-tested-project-the-same-vitest-projects)   | consolidate | M      | moderate   |
| 1    | [TS-5: Test the service defaults once](#ts-5-test-the-service-defaults-once)                                                           | consolidate | M      | moderate   |
| 1    | [API-5: Finish the feature folders in the API and identity host](#api-5-finish-the-feature-folders-in-the-api-and-identity-host)       | restructure | M      | moderate   |
| 1    | [WEB-3: Cover every form of the product's name](#web-3-cover-every-form-of-the-products-name)                                          | document    | M      | moderate   |
| 1    | [DATA-4: Register each DbContext in its library](#data-4-register-each-dbcontext-in-its-library)                                       | consolidate | M      | moderate   |
| 1    | [CF-3: Build coded problems one way](#cf-3-build-coded-problems-one-way)                                                               | consolidate | M      | moderate   |
| 1    | [CF-4: Give the .NET hosts one wiring shape](#cf-4-give-the-net-hosts-one-wiring-shape)                                                | consolidate | M      | moderate   |
| 2    | [SPA-6: Read and write through TanStack Query's own APIs](#spa-6-read-and-write-through-tanstack-querys-own-apis)                      | replace     | L      | high       |
| 2    | [TS-6: Build the image-test fixtures on Testcontainers](#ts-6-build-the-image-test-fixtures-on-testcontainers)                         | replace     | L      | high       |
| 2    | [TL-4: Try dotnet-outdated for .NET upgrades](#tl-4-try-dotnet-outdated-for-net-upgrades)                                              | replace     | M      | moderate   |
| 2    | [SPA-7: Keep problem handling neutral and shared](#spa-7-keep-problem-handling-neutral-and-shared)                                     | consolidate | M      | moderate   |
| 2    | [SPA-8: Validate forms through React Aria's Form](#spa-8-validate-forms-through-react-arias-form)                                      | replace     | M      | moderate   |
| 2    | [SPA-9: Gate and load in the router](#spa-9-gate-and-load-in-the-router)                                                               | replace     | L      | moderate   |
| 2    | [WS-12: Move the Podman commands into scripts](#ws-12-move-the-podman-commands-into-scripts)                                           | restructure | S      | low        |
| 2    | [DL-3: Delete the nightly teardown reminder](#dl-3-delete-the-nightly-teardown-reminder)                                               | delete      | S      | low        |

## Repository-wide

### Workspace and tasks

#### WS-1: Make `main` green

- **Today:** e234fe5 loosened mise.toml's `[tools]` to major versions, leaving the exact versions only in mise.lock, and f659f8a replaced package.json's `engines` with `devEngines`. Three pin tests still assert the old policy, so `nx test commands` fails 9 tests, and so does `mise verify`. The drift that the OpenTofu pin test guards against has already happened: mise installs OpenTofu 1.13.11, while `tofu-check` runs 1.13.2.
- **Recommend:** finish mise's documented lockfile pattern: loose versions in mise.toml, exact ones in mise.lock. Point `mise-version-pins` and `node-version-pins` at mise.lock, through smol-toml, which `support/mise-config.ts` already uses. Compare the `devEngines` floor for Node with mise.lock's version, and name mise.lock in nx.json's `sharedGlobals`. Settle the OpenTofu pin through [DL-1](#dl-1-run-tofu-check-on-mises-opentofu), which drops the container, or else move `tofu-check`'s image to 1.13.11. Update the version rows in technical-spec.md, and the steps in dependencies.md and comments in mise.toml that still name `engines`.
- **First changeset:** the two test rewrites, `sharedGlobals`, and the doc edits, in one commit.
- **Done when:** `nx test commands --skip-nx-cache` passes, and `rg -n "engines" docs/engineering mise.toml` finds no mention of the old field.
- **Case for keeping:** exact versions in mise.toml can be read at a glance, without opening a 220-line lockfile. If the loosening wasn't meant, reverting e234fe5's `[tools]` lines is the one-line alternative.
- **Risk:** low. Keep the Node assertion strict, so the `devEngines` floor equals the locked version.
- **Evidence:** `mise.toml:29`, `tools/commands/src/mise-version-pins.test.ts:18`, `tools/commands/src/node-version-pins.test.ts:28`, `package.json:5`, `nx.json:77`, `mise.lock:167`.

#### WS-2: Document how to run one test

- **Today:** checks-and-tests.md says to run a suite by naming the project under test, as in `nx test api`. That reaches `api-tests` through an `nx:noop` forwarder, one of 18. Nx passes arguments through `dependsOn` only with `params: "forward"`, which no forwarder sets, so `nx test api -- --filter-method X` quietly runs the whole suite. The docs give no shell command to run one test of any kind, only VS Code's gutter icons, which an agent can't click.
- **Recommend:** keep one test project per kind per subject, as Microsoft's integration-test guide advises, and run a suite by naming its test project, such as `nx test api-tests` or `nx database-test api-database-tests`, the way Nx's own `*-e2e` projects work. Add a "Run one test" table to checks-and-tests.md, with one command per runner: xUnit v3's `--filter-method` (as in `nx test api-tests -- --filter-method "*UnknownRoute*"`), Vitest's file and `-t` filter, and Playwright's file and `-g` filter. Delete the 14 forwarders that aren't `image-test`, their meta-test rows, and the conventions.md bullet that teaches them.
- **First changeset:** the table and the deletions together. Keep the 4 `image-test` forwarders, which the dormant `publish` targets depend on.
- **Done when:** each command in the table runs exactly one test, and only the 4 `image-test` forwarders remain.
- **Case for keeping:** `nx test api` lets a contributor test a deployable without knowing where its tests live, and `nx show project api` lists every kind of test that it has.
- **Revisits:** [conventions.md, Tests](../conventions.md#tests): "The project it tests gets a target of the same name, with the `nx:noop` executor, which depends on it … So `nx test api` runs `api-tests`." What changed: the forwarder drops arguments, so the documented command can't run one test, and each new test project costs a forwarder and a meta-test row to save typing `-tests`.
- **Risk:** habit. `nx test api` then fails with "Cannot find target", which names the problem.
- **Evidence:** `docs/engineering/how-tos/checks-and-tests.md:12`, `docs/engineering/how-tos/checks-and-tests.md:41`, `apps/api/project.json:55`, `docs/engineering/conventions.md:80`.

#### WS-3: Turn six prose-only rules into checks

Six rules are stated in the docs and checked by nothing, though each fits a cheap check whose failure names the fix. Each is a changeset of its own.

| Rule                                                                                                                  | Check                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The C# style that the code already follows: file-scoped namespaces (182 of 188 files) and `_camelCase` private fields | `.editorconfig` rules at warning, which `EnforceCodeStyleInBuild` already enforces. Start from `dotnet new editorconfig`, and leave layout to CSharpier.                                                                   |
| Every .csproj is in B2cStarter.slnx                                                                                   | A meta-test that compares `git ls-files '*.csproj'` with the solution. Today a missing project still builds, but the solution-wide restore, audit, and upgrade commands skip it without a word.                            |
| Never change a migration that has reached `main`                                                                      | A check that `git diff --diff-filter=MDR` from the merge base with `origin/main` touches no `libs/*/Migrations/2*.cs`, skipped with a notice when there's no `origin`.                                                     |
| Add no avoided package, such as Moq, FluentAssertions, MediatR, Serilog, or Swashbuckle                               | A test over Directory.Packages.props and every package.json, whose message names the technical spec's alternative.                                                                                                         |
| Code that reaches across teams names the filter it turns off                                                          | Ban the parameterless `IgnoreQueryFilters()` in BannedSymbols.txt, as the static clocks are banned. The DB seeder already breaks the rule. Prove the ban with a scratch call, since a wrong documentation ID bans nothing. |
| Each libs/ui component has a story                                                                                    | Stories for `input`, `label`, and `textarea`, which have none, and a test that compares the components with the stories by glob.                                                                                           |

- **Evidence:** `.editorconfig:14`, `Directory.Build.props:7`, `B2cStarter.slnx:27`, `docs/engineering/conventions.md:40`, `docs/engineering/technical-spec.md:270`, `apps/db-seeder/Upserts.cs:63`, `libs/ui/src/components/input.tsx:8`.

#### WS-4: Tidy the root configuration

- **Today:** some configuration is left over from earlier layouts. tsconfig.json includes `layers/**/*.ts`, which doesn't exist. .editorconfig has a `[*.py]` section, with no Python left. nx.json's production input excludes `**/*.Tests/**`, which matches nothing. .gitattributes repeats `text` for 20 names after `* text=auto`, and .prettierignore exempts one SPA's routeTree.gen.ts but not the other's. The API's `check-openapi` and api-client's `check-generated` run the same script under two names. And .gitattributes marks only the lockfiles as generated, though the OpenAPI documents, the generated clients, the route trees, and the EF snapshots are generated too.
- **Recommend:** delete the leftovers. Rename `check-openapi` to `check-generated`, so `nx run-many -t check-generated` covers every generated file. Mark the generated paths `linguist-generated=true`, so GitHub collapses them in diffs and leaves them out of search.
- **Evidence:** `tsconfig.json:14`, `.editorconfig:23`, `nx.json:10`, `.gitattributes:3`, `.prettierignore:5`, `apps/api/project.json:6`, `.gitattributes:28`.

#### WS-5: Give the config tests complete inputs

- **Today:** `commands:test` is cached, with a hand-kept list of inputs. But the tests that police the repository also read AppHost.cs, five test fixtures, four .csproj files, Directory.Packages.props, both workflows, package-lock.json, every tracked .md, .ts, and .cs file, and `mise usage`, and none of those is an input. Bump Mailpit in AppHost.cs alone, or mistype a `mise` command in CONTRIBUTING.md, and `mise verify` replays a cached pass. Only `nx reset` or an uncached run catches it.
- **Recommend:** move those tests (the seven `*-version-pins` tests, `mise-tasks`, and `nx-targets`) into a Vitest project of their own, run by a `check-config` target whose inputs are `{workspaceRoot}/**/*` and `{"runtime": "mise --version"}`, as Nx's "Inputs and Named Inputs" describes. List it in `check_targets`. The scripts' own unit tests stay in `test`, with today's narrow inputs.
- **First changeset:** widen `commands:test`'s inputs to the whole workspace and mise's version. It's one file, and it makes a stale pass impossible. Split the target second. This is also a prerequisite of [persisting Nx's cache in CI](ci-speedup.md#persist-nxs-cache-between-runs), which would otherwise replay stale passes there.
- **Done when:** after a change to only the Mailpit tag in `apps/app-host/AppHost.cs`, the config tests run rather than report a cache hit.
- **Case for keeping:** with whole-workspace inputs, the config tests rerun after every change, which costs seconds per `mise verify`. The split confines that cost to them.
- **Risk:** low. CI's matrix must gain `check-config`, and `nx-targets.test.ts` names the fix if it doesn't.
- **Evidence:** `tools/commands/project.json:33`, `tools/commands/src/mailpit-version-pins.test.ts:40`, `tools/commands/src/mise-tasks.test.ts:269`, `tools/commands/src/nx-targets.test.ts:603`.

#### WS-6: Declare target prerequisites once

- **Today:** 61 `dependsOn` entries name `commands:check-session` or `check-host`, and 21 more name `check-deploy-env`. Each project.json repeats them for the same target kinds: `tflint` and `tofu-check` in 10 infra projects, `scan-image` and `package` in 5 deployables, `start` in 7 hosts, and each container test kind. nx.json's `targetDefaults` already hold these targets' commands, but not their prerequisites. `nx-targets.test.ts` asserts each copy against hand-kept lists of projects, so a new host escapes the check unless its author edits the test too.
- **Recommend:** put each target kind's prerequisites in `targetDefaults`, the job that Nx's "nx.json reference" gives them, and let a project add its own with Nx's `"..."` spread, which the installed Nx 24.1.0 merges. Scope each to need: Vite's and Astro's `start` take only `check-host`, since a dev server needs no container runtime. Replace the meta-test's per-project rows with one assertion per target kind. A local inference plugin would remove more, but it's custom TypeScript for a junior to learn, so stop at `targetDefaults`. Leave the dormant deploy targets as they are, under [DL-2](#dl-2-freeze-the-aws-layer-and-take-it-off-the-daily-path).
- **First changeset:** the four container test kinds, whose 9 test projects then declare no targets of their own.
- **Done when:** `git ls-files '*project.json' | xargs grep -oE '"target": "check-(session|host)"' | wc -l` prints 6 or fewer, and each project's `nx show project --json` matches a snapshot taken before.
- **Case for keeping:** today each project.json states everything that its targets need. With defaults, a reader must open nx.json too.
- **Risk:** a target that shares a name but differs in kind needs an override, such as public-website's `image-test`, which runs Vitest. Snapshot `nx show project --json` for all 47 projects first, and diff afterward.
- **Evidence:** `nx.json:65`, `apps/api/project.json:36`, `apps/web-client-spa/project.json:26`, `infra/dns/project.json:16`, `tools/commands/src/nx-targets.test.ts:299`.

#### WS-7: Slim the `@nx/dotnet` registrations

- **Today:** nx.json registers `@nx/dotnet` five times, in 172 of its 263 lines, only to rename `test` for each test kind, as a recorded gotcha requires. Each registration repeats `publish: false`, and restore's and build's `dependsOn` and `ci` configuration. The plugin also infers `watch` on all 29 .NET projects and `pack` on the libraries, which nothing uses, and `nx watch api` runs without `start`'s checks.
- **Recommend:** keep five registrations, since only a plugin option renames a target, but cut each to what differs: its include or exclude and its test target's name, plus `watch: false` and `pack: false`. Move build's and restore's shared settings into `targetDefaults` entries filtered to the plugin, which Nx 24.1 accepts, such as `"build": [{"filter": {"plugin": "@nx/dotnet"}, …}]`. Give every test kind the same `ci` configuration while there, or none ([TS-1](#ts-1-stop-writing-coverage-that-nothing-reads)). A wrong filter silently drops `restore` from `build`, so snapshot the 29 projects' targets before and after, and build from a fresh clone.
- **Evidence:** `nx.json:140`, `nx.json:164`, `docs/engineering/technical-spec.md:97`, `node_modules/nx/schemas/nx-schema.json:1032`.

#### WS-8: Delete the `clean` and `debug` stubs

- **Today:** all 47 project.json files declare `"clean": {}`, so that nx.json's `rm -rf` default reaches them, and a test asserts all 47, though `@nx/dotnet` already infers `clean` for the 29 .NET projects. 8 hosts declare `"debug": {}` to get a target that prints "A shell can't attach a debugger" and exits 1, which traps anything that runs every target, such as an agent or `nx run-many`. And `nuke.ts` (177 lines, plus 181 of tests) mostly works around `mise clean` needing Nx.
- **Recommend:** make `mise clean` a `find` over the checkout for the same names, as `delete-deps` already works, then `nx reset`. Set `clean: false` in `@nx/dotnet`'s options, and delete the 47 stubs, the default, the conventions bullet, and the 47-case test, keeping the behavioural test. Delete the `debug` stubs and their default, since CONTRIBUTING.md and local-development.md already send debugging to VS Code's Run and Debug view. Then make `nuke` an inline mise task with mise's built-in `confirm`.
- **Revisits:** [conventions.md, Hosts](../conventions.md#hosts): "A host that a shell can't debug declares `"debug": {}`, which names its VS Code configuration, and starts nothing." What changed: a target that always fails costs more than the pointer it gives, and the docs already give that pointer.
- **Evidence:** `docs/engineering/conventions.md:9`, `tools/commands/src/nx-targets.test.ts:395`, `mise.toml:438`, `nx.json:28`, `apps/api/project.json:17`, `tools/commands/src/nuke.ts:78`.

#### WS-9: Keep `launch.json` for hosts

- **Today:** launch.json has 44 configurations in 441 lines, and 31 of them run tests: a suite each, plus "current file" runners. Their own comments send the reader to the Testing view of C# Dev Kit, Vitest, and Playwright, which extensions.json recommends, for a single test. The "Every story" rule asks for configurations for each new suite, so launch.json changed in 31 of 214 commits, and nothing checks its hand-typed names.
- **Recommend:** keep configurations only where VS Code can't otherwise launch something: the 9 hosts, the Chrome entries, Storybook, and the suites that need a pre-launch task or a special environment (the image tests, e2e, and smoke). Debug the rest from the Testing view, which runs a project, a file, or one test. Add `compounds` for the hosts that start together, as VS Code's "Compound launch configurations" describes, and reword the Every story bullet.
- **Revisits:** [upcoming-stories.md, Every story](../../upcoming-stories.md#every-story): "Makes each new test suite runnable through Nx, with VS Code configurations to debug the suite and a focused test." What changed: the recommended extensions already debug a suite, a file, or one test, as launch.json's own comments say. Check each kind in the Testing view before deleting its entries, since C# Dev Kit's Microsoft.Testing.Platform support and Vitest's browser-mode debugging are young.
- **Evidence:** `.vscode/launch.json:22`, `.vscode/extensions.json:13`, `docs/upcoming-stories.md:23`, `docs/engineering/how-tos/checks-and-tests.md:41`.

#### WS-10: Make `mise verify` as strict as CI

- **Today:** warnings fail only with `CI=true`: MSBuild's `TreatWarningsAsErrors`, ESLint's `--max-warnings 0` and its `no-unused-vars`, and `astro check`'s severity. Nx hides the output of tasks that pass, so `mise verify` passes, silently, code that `CI=true mise verify` fails.
- **Recommend:** let `CI=true` change which targets run, not how strict the static checks are. Have `mise check` and `mise verify` use the strict configuration, and set `no-unused-vars` to warn everywhere, so editors show it and `--max-warnings 0` fails the gate. Keep the inner loop lenient by setting `TreatWarningsAsErrors` only in the strict configuration, which `dotnet watch`, `nx start`, and editors don't use. Key `ContinuousIntegrationBuild` on `GITHUB_ACTIONS`, as SourceLink's docs intend.
- **Revisits:** Directory.Build.props: "Warnings fail the build in CI, but stay warnings locally, so they don't block the inner loop." What changed: the inner loop is the editor, `dotnet watch`, and `nx start`, which stay lenient, while `mise verify` is a gate that hides its warnings.
- **Evidence:** `Directory.Build.props:16`, `eslint.config.ts:51`, `project.json:26`, `docs/engineering/how-tos/checks-and-tests.md:37`.

#### WS-11: Define each pinned image once

- **Today:** the PostgreSQL image, by tag and digest, is in AppHost.cs and 5 test fixtures, Mailpit's is in 2 files, and the chiseled ASP.NET base image is in 4 .csproj files. Two meta-tests (155 lines) keep the copies in step with regular expressions, which break on reformatting, and miss a new fixture.
- **Recommend:** define each image once: MSBuild properties in Directory.Build.props for the .NET base images (`<ContainerBaseImage>$(ChiseledAspNetImage)</ContainerBaseImage>`), and one C# file of image constants that the AppHost and the fixtures share. Delete the regex tests, but keep the checks that can't be single-sourced, such as dotnet-ef against EF Core. Renovate, planned for epic 10, then has one place to update each image.
- **Evidence:** `tools/commands/src/database-version-pins.test.ts:33`, `apps/app-host/AppHost.cs:30`, `apps/db-migrator/B2cStarter.DbMigrator.csproj:11`, `tools/commands/src/mailpit-version-pins.test.ts:20`.

#### WS-12: Move the Podman commands into scripts

- **Today:** `scan-image`, `tflint`, and `tofu-check` in nx.json, and `scan-dependencies` and `scan-secrets` in the root project.json, are one-line Podman commands of up to 560 characters, each pinning its image inline. JSON has no comments, so the reasons for their flags are written nowhere.
- **Recommend:** one small script per tool under `tools/`, as tools/check-generated-files.sh already is, with its image pinned once under a `# renovate: datasource=docker` comment, the pattern of Renovate's regex managers, and each flag that isn't obvious explained. conventions.md keeps a command inline only until it needs real control flow, and these have `&&` chains and parameter expansion. Land it after [DL-1](#dl-1-run-tofu-check-on-mises-opentofu), which removes `tofu-check`'s.
- **Evidence:** `nx.json:72`, `nx.json:77`, `docs/upcoming-epics.md:200`, `docs/engineering/conventions.md:90`.

### Custom tooling

#### TL-1: Take the due dates out of `mise verify`

- **Today:** `check-dependency-exceptions` fails `mise verify` once a `reviewBy` or `ignoreUntil` date arrives, or when one is more than 30 days ahead. All 14 entries, 11 in dependency-overrides.toml and 3 in osv-scanner.toml, fall due on 2027-01-08. That day, every contributor's and agent's `mise verify` fails, whatever they changed, and so does every older commit, which breaks `git bisect`. A failure keyed to the calendar also invites an agent to bump the date to get green, which defeats the review.
- **Recommend:** split the check. Keep the half that depends only on the commit (every override and pin is recorded with a reason and `removeOnce`, and nothing recorded is gone) in `check_targets`, cached, with the four files as inputs. Move the date rules to a target in `ci_check_targets`, beside `scan-dependencies`, which already varies with time. Drop the 30-day cap, which OSV-Scanner doesn't impose, and which forces a commit of date bumps each month. Renovate's Dependency Dashboard can take the reminders over in epic 10.
- **First changeset:** a `--check-dates` flag or a second target, listed in `ci_check_targets` and in ci.yml's security scans, with caching turned on for the other half. Land it before 2027-01-08.
- **Done when:** with every date in the past, `mise verify` passes, and `CI=true mise verify` fails, naming the due entries.
- **Case for keeping:** only plain `mise verify` reaches everyone, since CI's scans need Podman.
- **Revisits:** check-dependency-exceptions.ts: "This runs locally, in `mise verify`, so a due review reaches every contributor, rather than only CI's scans." What changed: CONTRIBUTING.md now asks for `CI=true mise verify` before every push, so a due review still reaches each contributor before they push.
- **Risk:** someone who runs only plain `mise verify` sees a due review later, at their next pre-push run.
- **Evidence:** `dependency-overrides.toml:31`, `osv-scanner.toml:16`, `tools/commands/src/check-dependency-exceptions.ts:9`, `tools/commands/src/check-dependency-exceptions.ts:28`, `mise.toml:47`.

#### TL-2: Replace two homegrown checks with standard commands

- **Today:** `check-syntax` runs Prettier, `tofu fmt`, CSharpier, and `bash -n` only to see whether files parse, and passes unformatted files. It does that with exit-code tables and a match on CSharpier's message (408 lines with tests). So a commit made without the hook, such as Sveltia CMS's or a `--no-verify` one, keeps its drift. `check-deps.ts` (122 lines with tests) checks that one file exists. And `check-runner.ts`, which 9 checks share, has no test of its own, while 8 check tests each retest its behaviour, in about 250 lines.
- **Recommend:** make `check-syntax` a `check-format` target that runs `prettier --check .`, `dotnet csharpier check .`, `tofu fmt -check -recursive`, and `bash -n` on the tracked scripts, with `mise format` as the named fix, which is how Prettier's and CSharpier's docs expect them to run in CI. Make `check-deps` an inline mise task. Add `check-runner.test.ts` with a fake check and a shared recording terminal, and keep one exit-code test per check. The first run may flag files that have already drifted, so land that reformat in a commit of its own.
- **Evidence:** `tools/commands/src/check-syntax.ts:4`, `tools/commands/src/check-syntax.ts:28`, `tools/commands/src/check-deps.ts:55`, `tools/commands/src/check-runner.ts:35`, `tools/commands/src/check-host.test.ts:108`.

#### TL-3: Narrow the built-ins-only rule

- **Today:** conventions.md applies the rule to "a script that may run before packages are installed", but bootstrap-scripts.test.ts enforces it on all 29 modules, while only `check-workstation`, `check-deps`, and `nuke` can really run that early. The rule has produced three hand-written parsers: a TOML subset in check-dependency-exceptions.ts, a YAML subset in environment-files.ts, and a 125-line JSON Schema subset, though smol-toml is already a dependency.
- **Recommend:** name the scripts that run before `fetch-deps`, and the modules they import, in the convention, and limit the import test to them, or replace it with an ESLint `no-restricted-imports` override on those files. Switch `check-dependency-exceptions` to smol-toml's `parse`, and delete its TOML reader. The YAML reader and the schema validator serve only the frozen deploy layer, so leave them until it's revived, then replace them with `yaml` and Zod.
- **Revisits:** [conventions.md, mise tasks and scripts](../conventions.md#mise-tasks-and-scripts): "A script that may run before packages are installed … imports only Node's built-in modules". What changed: the test applies the rule to every module, which the convention doesn't ask for, and its cost is now three parsers.
- **Evidence:** `docs/engineering/conventions.md:91`, `tools/commands/src/bootstrap-scripts.test.ts:46`, `tools/commands/src/check-dependency-exceptions.ts:14`, `tools/commands/package.json:6`.

#### TL-4: Try dotnet-outdated for .NET upgrades

- **Today:** `upgrade-dotnet-deps.ts` (311 lines, plus 308 of tests) lists outdated packages, replaces versions in Directory.Packages.props as strings, and holds back Aspire, ASP.NET Core, and EF Core through a hard-coded list that restates dependencies.md. It avoids `dotnet package update`, which crashes on a GlobalPackageReference.
- **Recommend:** spike dotnet-outdated (MIT, a local dotnet tool), whose README documents Central Package Management support, `--version-lock Major`, `--upgrade`, and `--exclude`. If it handles the GlobalPackageReference, make `upgrade-deps` one command and delete the script. When Renovate lands, keep the held groups there, as `packageRules`.
- **Evidence:** `tools/commands/src/upgrade-dotnet-deps.ts:7`, `tools/commands/src/upgrade-dotnet-deps.ts:39`, `docs/engineering/how-tos/dependencies.md:44`.

### Delivery and infrastructure

Nothing runs on AWS today, and the technical spec moves `dev` to Hetzner and keeps AWS for prod, in epic 21. These entries change only what confuses a reader now, and how the dormant layer is checked.

#### DL-1: Run `tofu-check` on mise's OpenTofu

- **Today:** `tofu-check` runs OpenTofu 1.13.2 from a pinned image through Podman, behind a `check-session` prerequisite in each of 10 infra projects. Every contributor already installs OpenTofu 1.13.11 through mise, since the commit hook and `check-syntax` run `tofu fmt`. A test exists only to keep the two versions equal, and it fails today ([WS-1](#ws-1-make-main-green)).
- **Recommend:** run `tofu init -backend=false -input=false -lockfile=readonly && tofu validate && tofu test` with mise's `tofu`, with `TF_DATA_DIR` in the project's ignored `.local/`. Drop the image, the provider volume, the 10 prerequisites, the `fmt -check` that the format check already covers, and opentofu-version-pins.test.ts. Keep TFLint in its container, since mise doesn't install it. This changes how the frozen configurations are checked, not the configurations. On macOS, `tofu test` downloads the darwin provider, so run it on a Mac and on Linux before landing.
- **Revisits:** technical-spec.md, Static analysis, OpenTofu: "They run from pinned upstream images with Podman, so contributors who never touch infrastructure needn't install them." What changed: since f507828, mise installs OpenTofu for every contributor, so the reason holds only for TFLint.
- **Overlaps:** [`tofu-check` runs OpenTofu's tests](../debt.md#tofu-check-runs-opentofus-tests).
- **Evidence:** `docs/engineering/technical-spec.md:209`, `mise.toml:30`, `nx.json:77`, `tools/commands/src/opentofu-version-pins.test.ts:2`.

#### DL-2: Freeze the AWS layer, and take it off the daily path

- **Today:** the AWS deploy layer is about 12,800 lines: the OpenTofu configurations, over half of tools/commands, three how-tos, and deploy.yml. It brings 10 Nx projects, 20 of the 118 tasks in `CI=true mise verify`, and 6 of the 24 visible mise tasks, yet only the how-tos say it's dormant. Every first `mise prep` copies example.env to `.env`, which selects `dev`, a torn-down environment whose settings still name the organization's management account. `prep` then checks its configs and secrets, and signs in to AWS, on every contributor's daily path.
- **Recommend:** freeze the layer in place, since epic 21 builds prod from it, and the rule that a deployable's resources sit beside its code argues against moving it. Say so once, in [What's deployed](../how-tos/deploying.md#whats-deployed): the frozen paths change only to keep their checks passing or to revive them. Put a one-line dormant banner where readers land: deploy.yml, ci.yml, the 10 infra READMEs, and the codebase map's `infra/` and `envs/` rows, and correct three stale claims. Take the layer off the daily path: example.env stops selecting `dev`, `check-configs` treats "nothing selected" as fine locally, as it already does in CI, and `prep` drops `prep-configs`, `prep-secrets`, and the AWS sign-in, which `check-deploy-env` can run on demand. At epic 9, if epic 21 isn't next, delete the layer behind a git tag.
- **First changeset:** the banners and the stale claims, in comments and docs only. Then example.env, `check-configs`, and `prep`'s run list.
- **Done when:** on a clone with no `.env`, `mise prep` creates none, and `mise check-deploy-env` still names every missing piece.
- **Case for keeping:** the dev-commands standard gives `prep` stages for configs and secrets, and an operator who comes back at epic 21 finds an environment already selected.
- **Risk:** the next deployer depends on `check-deploy-env` to set things up, so test that path when epic 9 starts.
- **Overlaps:** [`dev`'s AWS settings point at the management account](../debt.md#devs-aws-settings-point-at-the-management-account).
- **Evidence:** `example.env:7`, `mise.toml:74`, `mise.toml:193`, `tools/commands/src/check-configs.ts:61`, `.github/workflows/deploy.yml:1`, `docs/engineering/how-tos/deploying.md:7`.

#### DL-3: Delete the nightly teardown reminder

- **Today:** infra/cost-alerts holds a 231-line Step Functions and EventBridge Scheduler stack, 9 of its 18 test runs, 2 variables, and an output, to send an email each evening while an environment's hourly-charged layers are up. Only the torn-down AWS `dev` ever needed it. Prod, the one environment planned on AWS, never comes down at night.
- **Recommend:** at the epic 9 checkpoint ([DL-2](#dl-2-freeze-the-aws-layer-and-take-it-off-the-daily-path)), delete teardown_reminder.tf, its test runs, its variables, its output, and its steps in infrastructure.md, and reduce the spec's Cost alerts row to AWS Budgets.
- **Revisits:** technical-spec.md, Cost alerts: "The reminder emails while an environment's hourly-charged layers are up." What changed: bc054c4 moved `dev` to Hetzner, leaving AWS to prod alone.
- **Evidence:** `infra/cost-alerts/teardown_reminder.tf:1`, `docs/engineering/technical-spec.md:233`, `docs/upcoming-epics.md:299`.

### Docs and agent-readiness

#### DC-1: Stop re-padding wide Markdown tables

- **Today:** Prettier pads every Markdown table to its widest cell, so editing one cell rewrites every row. Commit 39131c4 changed one row of the spec's Back end table, and rewrote all 28 rows. 353 table rows are wider than 80 characters, and their padding is about 70 KB, 17% of the tracked Markdown, which agents pay for in tokens and in exact-match edits of 800-character lines. 176 of 214 commits touch Markdown.
- **Recommend:** add a Prettier override for `*.md` with `proseWrap: "never"`. In the installed Prettier 3.9.10, a table wider than `printWidth` then prints compactly, while a narrow table stays aligned. No tracked Markdown is hard-wrapped, so wide tables are the only change. See Prettier's [Prose Wrap](https://prettier.io/docs/options#prose-wrap) option.
- **First changeset:** the override, then `mise format`, committed alone so that `git blame --ignore-rev` can skip it.
- **Done when:** editing one cell of technical-spec.md's Back end table gives a one-line diff.
- **Case for keeping:** aligned tables read better in a plain-text editor. Narrow ones stay aligned, and wide ones, at 400 to 900 characters a row, can't be read raw anyway.
- **Risk:** one large commit of whitespace only.
- **Evidence:** `prettier.config.ts:6`, `docs/engineering/technical-spec.md:123`.

#### DC-2: Make AGENTS.md the verify loop and a pointer

- **Today:** AGENTS.md's one instruction-like note says "don't worry about the CI run. Only consider services, checks, and tests that can run locally. Don't wait for the full CI check." CONTRIBUTING.md calls `CI=true mise verify` everything CI runs, and asks for it before every push, so an agent can read the note as leave to skip it. Which doc to read when is written three times: in AGENTS.md's table, and in CONTRIBUTING.md's Docs table and Guides list. And AGENTS.md sends every implementation task to the 448-line engineering principles.
- **Recommend:** replace the note with the loop, spelled out: iterate with `nx test <project>` and `nx typecheck <project>`, run `mise verify` often, and run `CI=true mise verify`, which runs locally and needs Podman, before pushing to `main`. GitHub CI is off, so there's no run to wait for. Keep one doc index, in AGENTS.md's "Read it when" form, as CONTRIBUTING.md's Guides, and have AGENTS.md point there. Give engineering-principles.md a short "In this repository" section naming the 6 to 8 principles that the code leans on, each with its mechanism, and send agents to the full catalogue only to weigh a trade-off. That's what the [AGENTS.md](https://agents.md) format asks for: the exact build and test commands.
- **First changeset:** the AGENTS.md note alone.
- **Done when:** AGENTS.md names `CI=true mise verify` as the step before pushing, and each how-to is described once, in CONTRIBUTING.md.
- **Case for keeping:** the note records the owner's solo workflow, and stops agents waiting on a GitHub run that never comes. The new wording keeps both. AGENTS.md is loaded into every session, so its table costs no extra read; if agents turn out to skip CONTRIBUTING.md, keep the index in AGENTS.md instead, and link to it from CONTRIBUTING.md.
- **Risk:** none to code. The note is the owner's, so they should confirm the wording.
- **Evidence:** `AGENTS.md:6`, `AGENTS.md:19`, `CONTRIBUTING.md:162`, `CONTRIBUTING.md:168`, `CONTRIBUTING.md:192`.

#### DC-3: Correct the docs that the code contradicts

- **Today:** several docs say things that the code doesn't do, and an agent follows the doc:
  - technical-spec.md's Request validation row says "Built-in Minimal API validation (`AddValidation`)", but no host calls it. The only `AddValidation` is OpenIddict's. The API takes loosely typed records, parsed with `TryParse` and refused through `FieldProblems.Of`. An agent who follows the row adds DataAnnotations, whose problems carry no `errorCodes`.
  - The spec says CI runs oasdiff, which epic 10 plans, and that a fresh clone typechecks before anything builds, though `nx typecheck web-client-spa` builds the API first.
  - conventions.md says a call that changes state "goes through `internalApi`", but every BusinessItem write goes through `publicApi`. It also cites `home.greeting`, where the page uses `landing.greeting`.
  - The spec calls `libs/database` "the product's EF Core context and migrations", and lists domain libraries apart, but the domain types and their rules live in `libs/database`.
  - dependencies.md says `mise verify` updates each packages.lock.json, but its locked restore fails first. `mise prep-deps` updates them.
  - Nothing says that the API's paths carry no version, though the engineering principles list path versions as a one-way door.
- **Recommend:** make each say what the code does. Word the validation row as "loosely typed request records, parsed into domain types with `TryParse`, refused through `FieldProblems.Of`", unless `AddValidation` is still the target, in which case the row must say how its problems get `errorCodes`. Mark oasdiff as planned ([DC-7](#dc-7-give-the-status-one-home-and-mark-whats-built)). Say that `nx typecheck` builds the API first. Say that a write goes through `internalApi` or `publicApi`, by which document has the operation, and that both send the antiforgery token. Call `libs/database` the product's domain model, with its EF Core context, and add to conventions.md that an entity's rules live beside it. Have dependencies.md run `mise prep-deps`, then commit the lockfiles. Add "no version segment" to the API paths door.
- **First changeset:** all of the above, in docs only.
- **Done when:** `rg -n "home.greeting|goes through .internalApi." docs` finds nothing, and the validation row either describes `TryParse` or says how `errorCodes` are produced.
- **Case for keeping:** the spec's introduction says it "describes the target architecture", so rows that run ahead of the code are deliberate. [DC-7](#dc-7-give-the-status-one-home-and-mark-whats-built) keeps them, and marks them.
- **Revisits:** technical-spec.md, Request validation: "Request shape only. Domain invariants live in domain types, parsed one step in." What changed: the shipped API takes every request field as nullable, so each mistake becomes a field error with a code. The owner should settle whether `AddValidation` is still the target before the row changes.
- **Evidence:** `docs/engineering/technical-spec.md:127`, `apps/api/AccessTokens.cs:32`, `docs/engineering/conventions.md:51`, `apps/web-client-spa/src/business-item-trash.ts:29`, `docs/engineering/technical-spec.md:68`, `docs/engineering/how-tos/dependencies.md:50`, `docs/engineering/technical-spec.md:257`.

#### DC-4: Add an "Add an entity" checklist

- **Today:** CONTRIBUTING.md says "BusinessItems are the exemplar entity: copy them when you add one." The commit that added them, 89bba21, touched 56 files in 12 projects. What to touch is spread over five conventions.md sections and the "Every story" list, and four steps fail no check when they're forgotten: the BFF's forwarding list, an index for each sortable field, demo data, and the end-to-end journey.
- **Recommend:** add an "Add an entity" section to local-development.md, beside "Change the API's contract" and "Add a database migration". Make it a numbered list, by layer, of the files to add or change, each linked to the BusinessItems file to copy and to the test that enforces it, where one does. Keep it to paths and links into conventions.md, rather than restated rules, so that `validate-links` catches a renamed file. Point CONTRIBUTING.md's sentence at it, and shorten the list as [WEB-1](#web-1-forward-all-of-api-to-the-api), [DATA-1](#data-1-name-the-product-databases-columns-by-convention), [API-3](#api-3-make-keyset-paging-generic), and [SPA-4](#spa-4-group-businessitems-spa-code-in-a-feature-folder) land.
- **First changeset:** the section and the pointer.
- **Done when:** `rg -n "^## Add an entity" docs/engineering/how-tos/local-development.md` finds it, and `nx validate-links workspace` passes.
- **Case for keeping:** the docs give each fact one home, and a checklist can drift from conventions.md.
- **Risk:** drift, which links rather than restated rules keep small.
- **Evidence:** `CONTRIBUTING.md:155`, `docs/engineering/conventions.md:28`, `docs/engineering/how-tos/local-development.md:65`, `docs/upcoming-stories.md:32`.

#### DC-5: Keep one glossary

- **Today:** the "Disambiguating concepts" glossary is in both README.md and product-vision.md, and the copies have drifted. It defines a user as "their core identity", but the code separates an identity, a proven email in the identity store, from a user, created when the identity joins. None of identity, join, or sign up is defined, though `join` appears in 60 lines of the API and database code, and the tests say `signUp`.
- **Recommend:** keep the glossary in README.md alone, with the vision linking to it, and add identity, sign in, join, sign up, acting team, canonical ID, draft, trash, and BusinessItem as the exemplar. The code calls the person by about five names, such as Caller, CurrentMember, JoinedUsers, identity, and User, and the glossary is where each gets its meaning.
- **Evidence:** `README.md:28`, `docs/product/product-vision.md:120`, `libs/identity-store/IdentityStoreDbContext.cs:62`, `apps/api/Joining/JoinedUsers.cs:80`.

#### DC-6: Make three reference docs easier to navigate

- **Today:** CONTRIBUTING.md's codebase map describes each deployable, but sums up `libs/` as "Libraries that the apps share", so a newcomer opens each library to find where something lives. technical-spec.md's 15 one-way doors are paragraphs inside table cells, of up to 122 words, on lines of up to 800 characters, so links can only target the whole table. debt.md is a flat list of 32 items in arrival order, with an account-takeover path beside a tooling nit.
- **Recommend:** add an eight-row libraries table to the codebase map, in place of per-project README files, which would drift. Give each door a heading of its own, with its rule as bullets and its reason last, and retarget the 7 links into the table. Group debt.md under four headings (security and privacy, product behaviour, accessibility, and tooling and operations), keeping each item's title.
- **Evidence:** `CONTRIBUTING.md:134`, `docs/engineering/technical-spec.md:266`, `docs/engineering/debt.md:36`.

#### DC-7: Give the status one home, and mark what's built

- **Today:** README.md, which every agent reads first, says in the present tense that the repository ships a staff console, controls to hold, ban, or restore a user, per-user feature toggles, a billing seam, and CI/CD "so the first commit deploys". None exists yet. Meanwhile the temporary status (nothing deployed, CI off, `dev` returning on Hetzner) is restated in 11 sentences across 9 files. technical-spec.md's 84 decision rows mix what's built with what later epics add, with one sentence to tell them apart, and at least 15 rows have no trace in the code, such as OpenFeature, Scalar, HybridCache, PostHog, and Weblate.
- **Recommend:** add a short Status section to README.md: what's built, what's next, linking to the upcoming epics, and the temporary facts. Word the introduction as the goal, and replace each restated status sentence with a link to the section. Then give each spec decision a status, "In use" or "Planned (epic N)", so that an agent knows whether to look for an integration or to add one. That follows CONTRIBUTING.md's own rule: "Each kind of fact has one home."
- **First changeset:** README.md's Status section and its reworded introduction.
- **Done when:** `rg -n -i "turned off|nothing is deployed|nothing runs on AWS" --glob '*.md'` matches only README.md, and every decision row has a status.
- **Case for keeping:** the README doubles as the starter's pitch, about the finished product. A status line in each how-to helps a reader who lands there directly, and a status column is one more fact to keep current.
- **Risk:** a stale "Planned" misleads too. Pair it with the "Every story" rule that a story updates the spec.
- **Evidence:** `README.md:18`, `README.md:20`, `CONTRIBUTING.md:111`, `docs/engineering/how-tos/deploying.md:7`, `docs/engineering/technical-spec.md:5`, `docs/engineering/technical-spec.md:139`.

#### DC-8: Mark what enforces each convention

- **Today:** conventions.md says "Where a test or analyzer enforces one, it fails with a message", but not which. Of its 51 rules, 25 are prose only, and 12 are partly checked ([tally](#enforcement-of-the-conventions)). Meanwhile 8 of the 14 "Every story" bullets restate a rule that conventions.md owns, and upcoming-epics.md restates two of them again, so the AppHost, migration, and demo-data rules each have three homes.
- **Recommend:** mark each conventions.md bullet with what enforces it, such as "(checked by TenancyTests)", "(analyzer: BannedSymbols.txt)", or "(review)". A reviewer's checklist is then the "(review)" bullets. In "Every story", keep only the story process, and one line: "Follows every convention in conventions.md." Add the markers after [WS-3](#ws-3-turn-six-prose-only-rules-into-checks) and [SPA-1](#spa-1-lint-hooks-and-router-links-in-every-file), which turn several prose rules into checks.
- **Evidence:** `docs/engineering/conventions.md:3`, `docs/upcoming-stories.md:22`, `docs/upcoming-epics.md:10`.

### Test architecture

The split of .NET tests into one project per kind per subject, such as `api-tests`, `api-database-tests`, and `api-image-tests`, is sound, and stays ([Kept as is](#kept-as-is)). These entries change what sits around it.

#### TS-1: Stop writing coverage that nothing reads

- **Today:** the `ci` configuration passes `--coverlet` only to the main registration's `test`, so the database, SMTP, image, and cross-host suites write no coverage, though 12 test projects reference coverlet.MTP. No workflow reads TestResults/, yet checks-and-tests.md says that coverage "is reported".
- **Recommend:** delete the coverlet arguments, the 12 package references, and the claim, until something consumes coverage. If coverage is wanted now, give every kind the same arguments ([WS-7](#ws-7-slim-the-nxdotnet-registrations)), and upload TestResults/ as a CI artifact.
- **Revisits:** technical-spec.md, Testing: ".NET coverage: coverlet, through `coverlet.MTP`". What changed: in eight weeks no consumer appeared, and the per-kind registrations silently leave out the database suites, which exercise most endpoints.
- **Evidence:** `nx.json:129`, `docs/engineering/how-tos/checks-and-tests.md:37`, `.github/workflows/ci.yml:80`.

#### TS-2: Share each host's test settings and helpers

- **Today:** the API's and identity's database fixtures build a plain `WebApplicationFactory<Program>`, and repeat their component-test factory's settings, so a new required setting, such as `Join:TermsUrl`, goes into ApiFactory, ApiDatabaseFixture, and ApiContainerFixture. They also skip HostFactory, which conventions.md requires, and hard-code the terms versions from appsettings.json. Helpers are copied too: 15 files in 5 projects read problem details their own way (9 helpers in 5 shapes in the API's tests alone), identity's database tests copy `AssertProblemAsync` and `SignedInAsync`, and three projects each write a stand-in SPA build.
- **Recommend:** link ApiFactory.cs into api-database-tests, as TestTokens.cs already is, and derive the fixture through `WithWebHostBuilder`, overriding only the connection string. Do the same with IdentityFactory. Read the terms versions from the host's `IOptions<JoinOptions>`. Add a problem reader and a `StandInSpaBuild` to libs/host-testing, and move identity's copied helpers onto its fixture. Tests stay DAMP: the helper reads, and the test asserts.
- **Evidence:** `apps/api-database-tests/ApiDatabaseFixture.cs:94`, `apps/api-database-tests/ApiDatabaseFixture.cs:100`, `apps/api-tests/ApiFactory.cs:49`, `docs/engineering/conventions.md:82`, `apps/identity-database-tests/EmailSignInTests.cs:410`, `apps/web-client-tests/SpaBuildFactory.cs:13`.

#### TS-3: Share one database server and one AppHost per test assembly

- **Today:** ApiDatabaseFixture and SeederDatabaseFixture are fields, so each of 97 test methods, and each theory case, starts and migrates a PostgreSQL container of its own. AppHostFixture is per class, so a run starts the whole system (PostgreSQL, Mailpit, two Vite servers, Astro, and four hosts) five times, in parallel.
- **Recommend:** share the AppHost across classes with xUnit v3's `[assembly: AssemblyFixture(typeof(AppHostFixture))]`, from the installed xunit.v3 4.0.2. Share one PostgreSQL container per assembly the same way, migrate it once into a template database, and give each test its own database with `CREATE DATABASE … TEMPLATE …`, which keeps today's isolation without changing the tests. DatabaseHealthTests, which stops its database, keeps a container of its own. `CREATE DATABASE … TEMPLATE` fails while a connection to the template is open, so clear Npgsql's pools after migrating, and run the row-level security tests on the clones. Time the suites before and after.
- **Evidence:** `apps/api-database-tests/ApiDatabaseFixture.cs:20`, `apps/api-database-tests/DatabaseHealthTests.cs:35`, `apps/app-host-tests/AppHostFixture.cs:6`.

#### TS-4: Give every browser-tested project the same Vitest projects

- **Today:** conventions.md says that a `.test.ts` in a project's `test/` folder runs under `test`, but identity-spa and ui have no `unit` Vitest project and no `test` target, so such a file never runs. The same 15-line browser block is copied into 3 Vitest configs, and the accessibility helper has drifted across 3 copies: identity-spa's doesn't wait for transitions.
- **Recommend:** one `vitest.shared.ts` that exports a unit project and a component project, as Vitest's "Test Projects" guide describes, used by both SPAs and ui; `test` and `component-test` targets for identity-spa and ui; and one `expectNoAccessibilityViolations`, with the transition wait and the shared exclusions, which e2e uses too.
- **Evidence:** `apps/identity-spa/vitest.config.ts:5`, `docs/engineering/conventions.md:70`, `libs/ui/vitest.config.ts:56`, `apps/identity-spa/test/support/accessibility.ts:8`.

#### TS-5: Test the service defaults once

- **Today:** service-defaults-tests holds 3 tests, of ProblemCodes. What the library does to a host (security headers, HSTS, problem responses, `/alive` versus `/health`, and a required `OTEL_SERVICE_NAME`) is tested through the API's factory, in 8 tests, and again through identity's, in 5, with the Content Security Policy copied into both. The web client has none.
- **Recommend:** host a minimal app with `UseTestServer()` in service-defaults-tests, calling `AddServiceDefaults` and `UseServiceDefaults`, as ASP.NET Core's "Test middleware with TestServer" describes. Move those tests there, and keep one wiring test per host.
- **Evidence:** `apps/api-tests/ServiceDefaultsTests.cs:86`, `apps/identity-tests/ServiceDefaultsTests.cs:48`, `libs/service-defaults-tests/ProblemCodesTests.cs:3`.

#### TS-6: Build the image-test fixtures on Testcontainers

- **Today:** each of the 4 .NET image-test projects shells out to `podman` through its own copy of ExternalCommand.cs (68 lines, identical but for the namespace), and each fixture reimplements the same steps: run, find the port, poll `/alive`, read the logs on failure, and remove. That's 1,327 lines, beside database tests and a MailpitFixture that already use Testcontainers.
- **Recommend:** build the fixtures on Testcontainers' `ContainerBuilder`, with a random host port and `Wait.ForUnixContainer().UntilHttpRequestIsSucceeded(…)`, as MailpitFixture does, and use `Testcontainers.PostgreSql` for the API's database. Keep one small helper for what Testcontainers lacks, such as the non-root check through `podman top`. Convert one fixture per changeset: the web client's first, and the API's and the DB migrator's last, since they share PostgreSQL's network namespace, which takes `WithCreateParameterModifier`.
- **Evidence:** `apps/api-image-tests/ExternalCommand.cs:5`, `apps/web-client-image-tests/WebClientContainerFixture.cs:137`, `libs/email-smtp-tests/MailpitFixture.cs:34`, `Directory.Packages.props:52`.

## Projects

### API

#### API-1: Publish the contracts' docs in the OpenAPI documents

- **Today:** the API's C# carries 57 `<param>` docs, most of them on contract records, but `GenerateDocumentationFile` is off, so no schema property in either OpenAPI document has a description. Positional record parameters without defaults are marked required, so BusinessItemRequest lists `notes` and `draft` as required, though the API accepts a request without them.
- **Recommend:** set `GenerateDocumentationFile` in the API's project, with CS1591 suppressed there. The installed Microsoft.AspNetCore.OpenApi 10.0.16 ships the source generator that copies XML comments into the documents. Then, in a second changeset, give each optional request parameter a default, such as `bool? Draft = null`, which makes the generated TypeScript fields optional.
- **Evidence:** `apps/api/BusinessItems/BusinessItemContract.cs:11`, `apps/api/BusinessItems/BusinessItemContract.cs:30`, `apps/api/openapi/api_public.json:727`.

#### API-2: Gather and extend the endpoint-convention tests

- **Today:** three tests scan the API's endpoints for conventions, split between AccessTokensTests and ProductAccessTests. Nothing checks that each operation names its OpenAPI document, though ApiDocuments leaves an operation without one out of both documents, so it quietly gets no client type. Nothing checks `WithName` either, which gives the generated `operations` their keys.
- **Recommend:** move the three scans into EndpointConventionsTests.cs, and add two: every product endpoint has a group name, of ApiDocuments.Public or Internal, and an endpoint name. Leave out `/health` and `/alive`. Each failure names the call to add.
- **Evidence:** `apps/api/ApiDocuments.cs:34`, `apps/api-tests/AccessTokensTests.cs:118`, `apps/api-tests/ProductAccessTests.cs:117`, `docs/engineering/conventions.md:24`.

#### API-3: Make keyset paging generic

- **Today:** the cursor, the sort parser, and the expression-tree comparisons (BusinessItemCursor, BusinessItemSort, and BusinessItemSortField: 343 lines) are generic in all but a `using Item = B2cStarter.Database.BusinessItem` alias. conventions.md tells the next list to page "as BusinessItemCursor.cs does", so the next entity copies the trickiest code in the API, and a fix lands in one copy only.
- **Recommend:** move the generic part to `apps/api/Paging/`: a `KeysetCursor`, `SortField<TEntity, TKey>`, and `Sort<TEntity>` with Parse, Order, and IsAfter, plus the "limit + 1, then the next cursor" step. BusinessItems keeps its field table, its filters, and its request. Paging is a recorded one-way door, which the Rule of Three's own exception covers. No library fits as it is: MR.EntityFrameworkCore.KeysetPagination doesn't order nulls last per direction or enums by name (not tried).
- **First changeset:** add a `TEntity` type parameter to the four types in place, replacing the alias, with the list tests unchanged. Move them to `Paging/` second.
- **Done when:** `rg -n "using Item = B2cStarter.Database.BusinessItem" apps/api` finds nothing.
- **Case for keeping:** only one entity is listed, so a generic shape is a guess until a second one, with other filters, arrives.
- **Risk:** generic expression trees can change the SQL that EF Core emits. Compare the SQL of a few list tests before and after.
- **Overlaps:** [A deep page of BusinessItems reads past the pages before it](../debt.md#a-deep-page-of-businessitems-reads-past-the-pages-before-it), whose fix would then land once.
- **Evidence:** `apps/api/BusinessItems/BusinessItemSortField.cs:74`, `apps/api/BusinessItems/BusinessItemCursor.cs:4`, `docs/engineering/conventions.md:29`.

#### API-4: Name the response contract `BusinessItemResponse`

- **Today:** `BusinessItem` names both the entity, in B2cStarter.Database, and the API's response record, so five files alias the entity as `Item`, and two write it as `Database.BusinessItem`. In the API it means the contract, and in the database tests the entity. The request records are already BusinessItemRequest and BusinessItemUpdateRequest.
- **Recommend:** rename the response record BusinessItemResponse, as Microsoft's minimal API tutorial keeps TodoItemDTO apart from TodoItem. The public schema's name changes with it, which is cheap while the document says "Unstable". Land it after [API-3](#api-3-make-keyset-paging-generic), which removes most of the aliases.
- **Evidence:** `apps/api/BusinessItems/BusinessItemContract.cs:99`, `apps/api/BusinessItems/BusinessItemEndpoints.cs:121`, `apps/web-client-spa/src/business-item-form.ts:6`.

#### API-5: Finish the feature folders in the API and identity host

- **Today:** in the API, feature folders hold BusinessItems and Joining, but the `/me` feature is a root file, Callers.cs, and Access and Joining depend on each other: ProductAccess calls Joining's `SubjectOf` and `JoinRequiredProblem`, while Joining uses Access's Members. DeviceLabels, which every entity's writes need, sits in BusinessItems, and BusinessItemEndpoints mixes mapping, handlers, and 110 lines of uniqueness handling. The identity host keeps its five OIDC files at the root, maps each JSON endpoint flat with a full path, and keeps the `/api` catch-all inside the sign-in feature and its SPA's page paths in five classes.
- **Recommend:** in the API, move Callers.cs to `Callers/`, `SubjectOf` to AccessTokens, the join requirement to Access, DeviceLabels to the root beside EntityVersions, and the uniqueness checks to BusinessItemUniqueness.cs. In the identity host, move the OIDC files to `Oidc/`, map `/api` as a route group, with a sub-group per flow and the catch-all, and gather the page paths in one IdentityUiPaths class. All of these are moves, with no change in behaviour. Land [ID-2](#id-2-give-the-shared-email-proof-code-a-neutral-home) first, since it moves the same identity files.
- **Evidence:** `apps/api/Callers.cs:42`, `apps/api/Access/ProductAccess.cs:62`, `apps/api/Joining/JoinEndpoints.cs:121`, `apps/api/BusinessItems/BusinessItemEndpoints.cs:428`, `apps/identity/SignIn/EmailSignInEndpoints.cs:99`, `apps/identity/OidcClientOptions.cs:18`.

### Identity and email

#### ID-1: Complete "Send an email"

- **Today:** local-development.md's "Send an email" covers the template, its copy, `AddEmail`, and sending. It doesn't say how to test a new email, through an accessor on SentEmails and a reader in the e2e Mailpit helper, or what a host's first email needs: NeutralLanguage, an `_Imports.razor`, and, in a Web SDK host, `RequiresAspNetWebAssets=false`. conventions.md and the how-to name different exemplars, and libs/email's comments say every host's image runs in invariant globalization mode, which the identity host's doesn't.
- **Recommend:** add those steps, name SignInEmail.razor as the one exemplar, say that a notice sent after a commit logs NotSent and carries on, as EmailChange's TellOldEmailAsync does, and correct the two comments.
- **Evidence:** `docs/engineering/how-tos/local-development.md:95`, `libs/email/EmailLayout.razor:67`, `apps/identity/B2cStarter.Identity.csproj:30`, `libs/email/B2cStarter.Email.csproj:4`.

#### ID-2: Give the shared email-proof code a neutral home

- **Today:** ChangeEmail/ reaches into SignIn/ about 32 times: SignInSecrets, PendingSignInRules, EmailSignInOptions, and EmailSignInEndpoints' problem helper, Retry-After handling, IsLocalUrl, rate-limit partition, and paths. AddEmailChange depends on AddEmailSignIn, which also registers services for the whole host. Much of the rest is copied: about 127 lines are shared between EmailSignIn.cs and EmailChange.cs, and 76 between their endpoint classes. Epic 11 brings a third email proof.
- **Recommend:** move what both flows use into a neutral `EmailProofs/` folder: EmailProofSecrets, renamed from SignInSecrets, EmailAddress, one EmailProofRules over an `IPendingEmailProof` interface that both pending entities implement, with no schema change, the coded-problem helper and shared codes, Retry-After, and an `AddEmailProofs()` that Program.cs calls first. Don't extract a shared proof service yet. Wait for epic 11's third proof, and record that trigger in debt.md. Keep the problem codes, cookie names, and paths, which are the identity SPA's contract.
- **Evidence:** `apps/identity/ChangeEmail/EmailChangeEndpoints.cs:61`, `apps/identity/ChangeEmail/PendingEmailChangeRules.cs:18`, `apps/identity/ChangeEmail/EmailChange.cs:44`, `docs/upcoming-epics.md:210`.

### SPAs

#### SPA-1: Lint hooks and router links in every file

- **Today:** eslint.config.ts applies the React Hooks rules, with the React Compiler's, and the TanStack Query rules only to `**/*.tsx`. But 8 custom hooks and every `queryOptions` module are `.ts` files, so none of those rules checks them. And only prose says that a link to another page is `RouterLink`, not TanStack's `Link`.
- **Recommend:** move both configs to a `**/*.{ts,tsx}` block, limited to the SPAs and libs/ui, as the Query plugin's docs apply it, and keep jsx-a11y on `.tsx`. Add core ESLint's `no-restricted-imports` for `Link` from `@tanstack/react-router`, with a message naming `RouterLink`.
- **Evidence:** `eslint.config.ts:55`, `apps/web-client-spa/src/user-query.ts:41`, `apps/web-client-spa/src/business-item-trash.ts:15`, `docs/engineering/conventions.md:49`.

#### SPA-2: Generate the route tree before typecheck

- **Today:** only the Vite plugin writes routeTree.gen.ts, as a side effect of `start`, `build`, or a Vitest run, and `typecheck` depends on none of them. So a new route file fails tsc until something runs Vite, and nothing compares the committed tree with `routes/`.
- **Recommend:** add a cached `generate-routes` target that runs TanStack Router's CLI, `tsr generate` from @tanstack/router-cli at the plugin's version, make `typecheck` depend on it, and add both SPAs' trees to `check-generated`.
- **Evidence:** `apps/web-client-spa/project.json:39`, `apps/web-client-spa/vite.config.ts:15`, `libs/api-client/project.json:7`.

#### SPA-3: Adopt three small SPA idioms

- **Today:** the same `<main>` class list appears 23 times in 16 files across both SPAs, and the page heading's 20 times. Four routes write `validateSearch` by hand over `Record<string, unknown>`, while the list route wraps a Zod schema. And `internalApi` and `publicApi` each wrap fetch in their own `withAntiforgery`, so each keeps its own token cache.
- **Recommend:** add `Page` and `PageHeading` to libs/ui, with stories, as Tailwind's docs suggest when a list of utilities repeats. Pass Zod schemas straight to `validateSearch`, which TanStack Router accepts through Standard Schema. Export one antiforgery-wrapped fetch, and give it to both clients.
- **Evidence:** `apps/web-client-spa/src/signed-in-layout.tsx:48`, `apps/identity-spa/src/routes/sign-in.tsx:8`, `apps/web-client-spa/src/public-api.ts:6`.

#### SPA-4: Group BusinessItems' SPA code in a feature folder

- **Today:** web-client-spa/src has 39 files at its top level. 10 are named `business-item*`, and 4 more are BusinessItem-only under generic names (`edit-conflict.tsx`, `unsaved-edits.tsx`, `draft-badge.tsx`, and `pages/trash-page.tsx`). The BusinessItem type is exported from the form module, so the queries and the trash hook import it from `business-item-form.ts`. A second entity copied from this adds about 17 more files to the same folders, and collides on `trash-page.tsx` and `edit-conflict.tsx`.
- **Recommend:** move every BusinessItem module, and its 4 pages, into `src/business-items/` with `git mv`. Prefix the 4 generic names with `business-item-`, and export the type from `business-items/business-item.ts`. Keep `routes/` as thin route files, since TanStack Router scans only that folder. Group the rest as `shell/`, `api/`, `account/`, and `pages/` for the pages that no feature owns, the grouping by feature that React's docs describe. Reword conventions.md's SPAs bullet to say where an entity's modules go.
- **First changeset:** the BusinessItem moves, the import fixes, including 6 tests that import the form module, and the conventions.md edit. Typecheck and the existing tests prove it.
- **Done when:** `ls apps/web-client-spa/src | grep -c business-item` prints 0.
- **Case for keeping:** with one entity, the shared prefix already keeps its files together in a listing.
- **Risk:** merge conflicts with work in flight. Land it alone, between stories.
- **Evidence:** `CONTRIBUTING.md:155`, `docs/engineering/conventions.md:45`, `apps/web-client-spa/src/edit-conflict.tsx:10`, `apps/web-client-spa/src/business-item-query.ts:2`, `apps/web-client-spa/src/pages/trash-page.tsx:30`.

#### SPA-5: Lint and extract FormatJS messages

- **Today:** technical-spec.md says that FormatJS messages get "CLI extraction", but neither @formatjs/cli nor eslint-plugin-formatjs is installed, and only prose holds the rule that all user-facing text is a message, a one-way door. The same id and default message are written out in up to 5 files, and nothing would catch two copies drifting apart.
- **Recommend:** add eslint-plugin-formatjs (MIT, from FormatJS) to the `.tsx` block, with `enforce-default-message`, `enforce-placeholders`, `no-invalid-icu`, and `no-literal-string-in-jsx`, applied to JSX text first. Check its ESLint 10 support before adding it. Add a cached `extract-messages` target to each SPA that runs `formatjs extract … --throws`, which fails when one id has two default messages. Share repeated labels through `defineMessages` in the module that owns them. Weblate will need the extracted file in the localization epic.
- **Evidence:** `docs/engineering/technical-spec.md:116`, `apps/web-client-spa/src/business-item-form-view.tsx:302`, `apps/identity-spa/src/problem-message.ts:79`, `docs/upcoming-stories.md:28`.

#### SPA-6: Read and write through TanStack Query's own APIs

- **Today:** no component uses `useMutation`. Each write calls `attempt()`, keeps its own pending flag in `useState` (6 flags in 6 components), and updates the cache where it's called: create and edit set the item, trash and restore also invalidate the list, and joining invalidates two keys. The list's key is written out 3 times in 2 files, two queries repeat a 15-line page fetcher, and five repeat the same "The API answered" check.
- **Recommend:** give each resource one module of queries and writes. A `businessItemQueries` object, built from `queryOptions` and `infiniteQueryOptions`, shares each key with its fetcher, so an invalidation names `businessItemQueries.lists().queryKey`. Each write is a `useMutation` hook, such as `useTrashBusinessItem`, whose `mutationFn` returns `attempt()`'s Result, so refusals stay values, and whose `onSuccess` updates the cache, once. Components read `isPending` from it. These are TanStack Query's documented patterns, in its "Query Options", "Mutations", and "Invalidations from Mutations" guides. Start with the key factory, then trash and restore, and convert one resource at a time, with the component tests unchanged.
- **Evidence:** `apps/web-client-spa/src/business-item-trash.ts:24`, `apps/web-client-spa/src/business-items-query.ts:17`, `apps/web-client-spa/src/pages/new-business-item-page.tsx:41`, `apps/web-client-spa/src/display-name-setting.tsx:82`.

#### SPA-7: Keep problem handling neutral and shared

- **Today:** the shared problem.ts words generic codes as "This business item …", so a second entity's form would inherit that text. And the two SPAs model the same RFC 9457 problem twice, each with a Problem type, a Result shaped `{ok, data}` or `{ok, value}`, and a parser, with the same fallbacks.
- **Recommend:** first, move the three BusinessItem wordings into a `businessItemProblemMessage` beside the form, falling back to `problemMessage`. That can land any time. Then, when the staff console makes a third SPA, export one Problem, `Result<T>`, and parser from api-client, since the error shape is a recorded one-way door that the API and the identity host share. Each SPA keeps its own wording.
- **Evidence:** `apps/web-client-spa/src/problem.ts:86`, `apps/web-client-spa/src/problem.ts:18`, `apps/identity-spa/src/json-api.ts:19`.

#### SPA-8: Validate forms through React Aria's Form

- **Today:** the web client validates forms three ways. BusinessItemForm hand-builds touched fields, a tried-to-save flag, per-field server codes, a `bind()` helper, focus on the first invalid field, and an imperative save handle, in about 150 lines. The join page uses React Aria's `Form` with `validationErrors`, and the display-name form keeps a refused flag of its own. The identity SPA's four forms all use `validationErrors`.
- **Recommend:** stay within the recorded "React Aria Components forms and Zod". Give each field a `validate` derived from the Zod schema, let React Aria's native validation decide when to show errors and focus the first invalid field, and pass the API's field errors through `Form`'s `validationErrors`, which it clears as the user edits. Prove it on the one-field display-name form first. When errors appear and where focus lands could change for screen reader users, so the form's component tests are the guard.
- **Evidence:** `apps/web-client-spa/src/business-item-form-view.tsx:89`, `apps/web-client-spa/src/pages/join-page.tsx:111`, `apps/web-client-spa/src/display-name-setting.tsx:81`.

#### SPA-9: Gate and load in the router

- **Today:** SignedInLayout fetches the user with `useQuery`, sends a signed-out browser to sign in from a `useEffect`, and passes the user down through a React context. Nothing uses router context, `beforeLoad`, or loaders, so 7 pages and gates each render their own loading, failure, and retry block. The identity SPA already loads its pages' data in route loaders.
- **Recommend:** follow TanStack Router's documented pattern, from its "Authenticated Routes" and "External Data Loading" guides: `createRootRouteWithContext<{ queryClient }>()`, a `beforeLoad` on `_signed-in` that ensures the user query and redirects when no one is signed in, loaders that call `ensureQueryData`, and components on `useSuspenseQuery` with default pending and error components. Start with the router context and one page.
- **Evidence:** `apps/web-client-spa/src/signed-in-layout.tsx:30`, `apps/web-client-spa/src/routes/__root.tsx:3`, `apps/identity-spa/src/routes/change-email.tsx:14`, `apps/web-client-spa/src/pages/business-item-page.tsx:113`.

### Web client, UI library, and public website

#### WEB-1: Forward all of `/api` to the API

- **Today:** the BFF forwards only `/api/internal/**` and `/api/business-items/**`, from a list that conventions.md tells each new resource to extend. A forgotten root isn't an error. Outside Development, SpaBuild's catch-all answers `/api/<root>` with the SPA's index.html and a 200, and in Development Vite's fallback likely does the same, so the SPA's client fails to parse HTML. The forwarding test asserts only that nothing reached the API.
- **Recommend:** map one `MapForwarder("/api/{**path}", …)` with the same transforms, and answer `/api/health` and `/api/alive` with a 404 problem before it. A new resource then needs no BFF change, and an unknown path gets the API's own 404 problem. Delete the conventions.md sentence, and reword the spec's Forwarding bullet. If the allowlist stays, at least map `/api/{**path}` to a 404 problem, as SpaBuild does for `/assets/{**path}`, and test that every path root in the committed OpenAPI documents is forwarded.
- **First changeset:** the single forwarder, the two 404 routes, a test that an unlisted root is forwarded, and the doc edits.
- **Done when:** `git grep -n ForwardedPaths -- apps docs` prints nothing, and `nx test web-client-tests` passes.
- **Case for keeping:** an allowlist is the safer default, and Microsoft's BFF sample forwards named paths. Anything the API later adds for other callers stays out of the browser's reach.
- **Revisits:** technical-spec.md, BFF: "Forwarding covers only the API's operations that the SPA calls, so the browser can't reach what the API serves its load balancer." What changed: what the API serves its load balancer is `/health` and `/alive`, which the service defaults call safe to serve to anyone, and the Hostnames door gives the API a public host of its own, so the list guards little.
- **Risk:** a future endpoint meant only for internal callers would be reachable through the BFF, with the user's token. The API's own authorization still applies.
- **Evidence:** `apps/web-client/ApiForwarder.cs:22`, `docs/engineering/conventions.md:28`, `libs/spa-hosting/SpaBuild.cs:54`, `apps/web-client-tests/ApiForwarderTests.cs:130`, `docs/engineering/technical-spec.md:168`.

#### WEB-2: Give `libs/ui` the `lib/utils` that shadcn expects

- **Today:** libs/ui's components.json points the `utils` alias at the package's `lib/utils` and `hooks` at its `hooks`, but neither exists, and all 16 components import `cn` from the `cn` package directly. local-development.md says to add components with `npx shadcn@latest add`, whose output imports `cn` through the alias, so each added component needs its imports fixed by hand.
- **Recommend:** match shadcn/ui's monorepo template: add `src/lib/utils.ts`, which re-exports `cn`, add a `./hooks/*` export or drop that alias, and import `cn` through the alias everywhere. Try `npx shadcn@latest add separator` on a branch first, to see what the CLI writes today.
- **Evidence:** `libs/ui/components.json:17`, `libs/ui/components.json:20`, `libs/ui/src/components/button.tsx:3`, `docs/engineering/how-tos/local-development.md:17`.

#### WEB-3: Cover every form of the product's name

- **Today:** reskinning.md's "Rename the product" covers only the display name, "B2C Starter", in 49 files, and says to search for the rest. A forker also meets `B2cStarter` in 263 files, `b2c-starter` in 78, `b2c_starter` in 17, and the npm scope in 47, which is the author's handle rather than the product's name. Nothing says which forms reach deployed state. The identity SPA writes the name into its messages' default text, while the web client passes it as an argument.
- **Recommend:** split the section into the display name, listing each file, and the identifiers, one row per form with its `git grep` command, marked as one-way where it reaches deployed state, such as database names and image repositories, or free, such as namespaces. Rename the npm scope to a neutral `@workspace/`, as shadcn/ui's monorepo template does, so it never needs renaming. Pass the name to the identity SPA's messages as an argument. Rename the scope in a changeset of its own, with a fresh `npm ci`.
- **Overlaps:** [The product's name is in many places](../debt.md#the-products-name-is-in-many-places).
- **Evidence:** `docs/engineering/how-tos/reskinning.md:27`, `apps/identity-spa/src/pages/sign-in-page.tsx:84`, `apps/web-client-spa/src/pages/join-page.tsx:91`, `libs/ui/package.json:2`.

### Data and runtime

#### DATA-1: Name the product database's columns by convention

- **Today:** ProductDbContext names every column, key, foreign key, and index by hand, in 40 `HasColumnName`, 15 `HasDatabaseName`, 6 `HasConstraintName`, and 5 `HasName` calls, each spelling what EFCore.NamingConventions' `UseSnakeCaseNamingConvention()` would produce. The identity store gets the same names from that one call. The naming test checks only tables and columns, and one key has already escaped: the product's `PK_data_protection_keys`, beside the identity store's `pk_data_protection_keys`. Each new entity copies another block of these calls.
- **Recommend:** call `UseSnakeCaseNamingConvention()` in ProductDbContext, as IdentityStoreDbContext does, and delete every naming call whose value equals the convention's. Keep the explicit table names, the check constraints' names, and the two index constants that the API maps unique violations by. Extend the naming test to keys, foreign keys, and indexes. Reword the Database names door to say that both contexts name through the convention. The package is already an accepted risk.
- **First changeset:** the call, the deletions, the extended test, and a migration whose only operation is the key's rename, or a pin of the old name and no migration.
- **Done when:** `grep -c HasColumnName libs/database/ProductDbContext.cs` prints 0, and `nx test database-tests` passes. `Model_MatchesItsMigrations` proves that no other name changed.
- **Case for keeping:** a hand-mapped name can't change when someone renames a C# property, and the convention widens reliance on a package with one maintainer. A rename would still surface as a migration to review.
- **Revisits:** technical-spec.md, Database names: "Lowercase with underscores, such as `team_id`, so queries needn't quote them, and mapped explicitly." No reason is recorded for "explicitly". What changed: the identity store already uses the convention, the hand mapping has produced an inconsistent name, and a second entity, Subitem, is next.
- **Risk:** the generated migration shows any unexpected rename, and must hold only the key's. Land it before Subitem.
- **Evidence:** `libs/database/ProductDbContext.cs:104`, `libs/identity-store/IdentityStoreDbContext.cs:49`, `libs/database/Migrations/20261105133806_AddDataProtectionKeys.cs:29`, `libs/database-tests/ProductDbContextTests.cs:41`.

#### DATA-2: Cover every table in the seeder's idempotency test

- **Today:** `SeedingAgain_WritesNothing` compares each row's `xmin` before and after reseeding, over a UNION that names five product tables and one identity table by hand, so a new entity's table isn't covered until someone edits that SQL. The class also starts a container for a test that reads no database.
- **Recommend:** build the UNION from the two models' table names, through `Model.GetEntityTypes()`, quoting each identifier, and move the test that needs no database to a class of its own.
- **Evidence:** `apps/db-seeder-database-tests/DemoDataSetTests.cs:268`, `apps/db-seeder-database-tests/DemoDataSetTests.cs:236`.

#### DATA-3: Configure each entity in its own class

- **Today:** one 407-line ProductDbContext holds every entity's table, keys, indexes, check constraints, relationships, and value converters, and BusinessItem's block alone is about 150 lines. Copying BusinessItems means copying an entity file plus a slice of a shared method.
- **Recommend:** after [DATA-1](#data-1-name-the-product-databases-columns-by-convention), give each entity an `IEntityTypeConfiguration<T>` beside it, and call `ApplyConfigurationsFromAssembly`, the grouping that EF Core's docs describe. Keep in the context only what needs its instance, the collation and the tenancy filters, with a comment that says why.
- **Evidence:** `libs/database/ProductDbContext.cs:201`, `libs/database/ProductDbContext.cs:355`.

#### DATA-4: Register each DbContext in its library

- **Today:** four options classes bind the same two connection strings, and six `AddDbContext` blocks repeat `UseNpgsql(…)` across the API, the identity host, the DB migrator, and the DB seeder. The API and the identity host each add their own health check. The planned worker and staff console would copy it all again.
- **Recommend:** add `AddProductDatabase` to libs/database and `AddIdentityStoreDatabase` to libs/identity-store, each binding one options class with `AddValidatedOptions`, registering the context, and adding the health check, in the shape of the existing `AddIdentityStore`. Keep `AddDbContext` rather than Aspire's `AddNpgsqlDbContext`, which pools contexts: ProductDbContext carries per-request state, `ActingTeamId`, that a pooled context would keep between requests, and the hosts' own transactions rule out EF Core's retries.
- **Evidence:** `apps/db-migrator/DatabaseOptions.cs:19`, `apps/db-seeder/DatabaseOptions.cs:13`, `apps/api/DatabaseOptions.cs:16`, `apps/identity/IdentityStoreExtensions.cs:38`.

## Code and files

These patterns recur across projects, so each entry spans several.

### CF-1: Log and trace what a troubleshooter needs

- **Today:** apps/api has no `ILogger` or `[LoggerMessage]` at all, while the identity host, the web client, the DB tools, and libs/email have 36 such methods. Permission refusals, join-required refusals, lost version races, and unique-index races go unlogged, and an operation copied from BusinessItems logs nothing. conventions.md has no logging rule, and EventIds collide: 2001 to 2003 are used by both identity's EmailSignIn and the web client's UserSession. The service defaults trace no database calls, so the Aspire dashboard shows no database spans under a request.
- **Recommend:** add `[LoggerMessage]` methods to the exemplar's paths, logging IDs rather than emails: Warning for a permission refusal, Information for a user joining, and Debug for a lost race. Add a conventions.md rule: log through a `[LoggerMessage]` method in the class that logs, at the levels the principles give, with an EventId from the host's range, in a short table of ranges. Add `.AddSource("Npgsql")` and `.AddMeter("Npgsql")` to the service defaults' telemetry, as Aspire's Npgsql integration does, after checking the names in the dashboard.
- **Evidence:** `apps/api/Access/ProductAccess.cs:124`, `apps/identity/SignIn/EmailSignIn.cs:343`, `apps/web-client/UserSession.cs:369`, `libs/service-defaults/ServiceDefaultsExtensions.cs:108`.

### CF-2: Use the framework's `IsLocalUrl`

- **Today:** the identity host and the BFF each reimplement the open-redirect check, each with a comment saying it decides "as ASP.NET Core's IsLocalUrl decides". ASP.NET Core 10 exposes that check as `RedirectHttpResult.IsLocalUrl`, and the copies already differ from it: they refuse `~/` paths.
- **Recommend:** call `Microsoft.AspNetCore.Http.HttpResults.RedirectHttpResult.IsLocalUrl`, and delete both copies and the identity copy's unit tests, keeping the endpoint-level open-redirect tests. Where the result becomes a challenge's redirect URI rather than a local redirect, also refuse a leading `~`, and pin that with a test case.
- **Evidence:** `apps/identity/SignIn/EmailSignInEndpoints.cs:108`, `apps/web-client/UserSession.cs:187`, `apps/identity-tests/EmailSignInEndpointsTests.cs:114`.

### CF-3: Build coded problems one way

- **Today:** the spec's Errors door gives each field problem a stable code in `errorCodes`, but only BusinessItems and `/me` follow it. The API's Joining and the identity host's field refusals call `TypedResults.ValidationProblem` with English text only, so the same display-name rule answers with a code at `/me/display-name` but not at `/join`. Problems with a code are built by hand in 6 places across 5 files, the identity host's helper lives in EmailSignInEndpoints, which email change borrows, and the email library builds an HTTP 503 itself. FieldError, which three features use, is declared inside BusinessItemContent.cs.
- **Recommend:** move a coded-problem factory and `FieldProblems.Of` into libs/service-defaults, beside ProblemCodes, and use them in both hosts. Give Joining's and identity's field errors codes. Move FieldError to a file of its own, with the shared codes, such as `required` and `invalid`. Have the email library's NotSent carry no problem, and let each host answer it as a 503 with the code `emailNotSent`. Start with Joining, whose tests can then assert the codes.
- **Evidence:** `docs/engineering/technical-spec.md:263`, `apps/api/Joining/JoinEndpoints.cs:104`, `apps/identity/SignIn/EmailSignInEndpoints.cs:294`, `libs/database/BusinessItemContent.cs:55`, `libs/email/EmailSendResult.cs:27`.

### CF-4: Give the .NET hosts one wiring shape

- **Today:** the API declares 41 public types and 1 internal one, while the identity host is internal by default, with InternalsVisibleTo for its tests, and nothing records why. The web client's six Add and Map extensions return `void`, while the other hosts' return the builder, and it binds two options classes by string literal, where the rest use a `SectionName` constant. OidcEndpoints returns untyped `Results.*`, while the host's other endpoints return TypedResults.
- **Recommend:** make internal the default in executables, as CA1515 recommends, by setting its severity to warning in .editorconfig, since the SDK turns it on only at `AnalysisMode` All, and add InternalsVisibleTo for the API's test projects. Return the builder or the app from every extension, as ASP.NET Core's own do, add the `SectionName` constants, and return TypedResults from OidcEndpoints. Settle this shape before the staff console copies the web client.
- **Evidence:** `apps/api/BusinessItems/BusinessItemEndpoints.cs:17`, `apps/identity/B2cStarter.Identity.csproj:44`, `apps/web-client/UserSession.cs:97`, `apps/web-client/ApiForwarder.cs:26`, `apps/identity/OidcEndpoints.cs:80`.

## Change-amplification walkthroughs

Each reviewer followed the docs through one common task, counting the "Every story" duties, and noted what made it harder than it needed to be.

| Task                                                    | Docs read | Files touched | What made it harder                                                                                                                                                                    | Helped by                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------- | --------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add a .NET project, such as the planned worker          | 7         | 19            | "Host" doesn't fit a worker. Prerequisites, forwarders, launch configurations, and the solution entry are copied by hand, and the meta-tests check only the projects they list.        | [WS-2](#ws-2-document-how-to-run-one-test), [WS-3](#ws-3-turn-six-prose-only-rules-into-checks), [WS-6](#ws-6-declare-target-prerequisites-once), [WS-8](#ws-8-delete-the-clean-and-debug-stubs), [WS-9](#ws-9-keep-launchjson-for-hosts)                                         |
| Add a repository-wide check                             | 5         | 10            | No doc says how. Five places list the checks, and a script can't import a package.                                                                                                     | [TL-3](#tl-3-narrow-the-built-ins-only-rule), [DC-8](#dc-8-mark-what-enforces-each-convention)                                                                                                                                                                                    |
| Upgrade a dependency past its range                     | 3         | 3             | dependencies.md says `mise verify` updates the lockfiles, and its Node steps name the removed `engines`.                                                                               | [WS-1](#ws-1-make-main-green), [DC-3](#dc-3-correct-the-docs-that-the-code-contradicts)                                                                                                                                                                                           |
| Add an API operation                                    | 5         | 10            | The spec prescribes `AddValidation`. Nothing checks the document name, there's no logging to copy, the XML docs don't reach the documents, and even a test of a 400 needs a container. | [DC-3](#dc-3-correct-the-docs-that-the-code-contradicts), [API-1](#api-1-publish-the-contracts-docs-in-the-openapi-documents), [API-2](#api-2-gather-and-extend-the-endpoint-convention-tests), [CF-1](#cf-1-log-and-trace-what-a-troubleshooter-needs)                           |
| Add a resource like BusinessItems                       | 6         | 14            | No checklist, 343 lines of paging to copy, the entity's name clash, DeviceLabels in BusinessItems, and the forwarding list.                                                            | [DC-4](#dc-4-add-an-add-an-entity-checklist), [API-3](#api-3-make-keyset-paging-generic), [API-4](#api-4-name-the-response-contract-businessitemresponse), [API-5](#api-5-finish-the-feature-folders-in-the-api-and-identity-host), [WEB-1](#web-1-forward-all-of-api-to-the-api) |
| Add a team-owned entity, with a migration and demo data | 6         | 9             | A naming call per column and key, the idempotency test's hand-written UNION, and FieldError in another entity's file.                                                                  | [DATA-1](#data-1-name-the-product-databases-columns-by-convention), [DATA-2](#data-2-cover-every-table-in-the-seeders-idempotency-test), [DATA-3](#data-3-configure-each-entity-in-its-own-class), [CF-3](#cf-3-build-coded-problems-one-way)                                     |
| Add the SPA pages for a new resource                    | 4         | 11            | Nothing says where its 13 modules go, generic file names collide, problem.ts holds entity wording, the write pattern varies by call site, and a new route fails typecheck.             | [SPA-2](#spa-2-generate-the-route-tree-before-typecheck), [SPA-4](#spa-4-group-businessitems-spa-code-in-a-feature-folder), [SPA-6](#spa-6-read-and-write-through-tanstack-querys-own-apis), [SPA-7](#spa-7-keep-problem-handling-neutral-and-shared)                             |
| Add an email                                            | 5         | 13            | Two exemplars, no word on testing a new email, and three project settings that a host's first email needs.                                                                             | [ID-1](#id-1-complete-send-an-email)                                                                                                                                                                                                                                              |
| Rename the product                                      | 4         | 10            | The guide covers the display name only, leaving over 400 files with its other forms.                                                                                                   | [WEB-3](#web-3-cover-every-form-of-the-products-name)                                                                                                                                                                                                                             |
| Add tests at each level for a new operation             | 5         | 12            | No shell command runs one test, each database test starts its own container, a setting lives in three fixtures, and an identity-spa `.test.ts` never runs.                             | [WS-2](#ws-2-document-how-to-run-one-test), [TS-2](#ts-2-share-each-hosts-test-settings-and-helpers), [TS-3](#ts-3-share-one-database-server-and-one-apphost-per-test-assembly), [TS-4](#ts-4-give-every-browser-tested-project-the-same-vitest-projects)                         |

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
- EmailChange.cs, at 705 lines: one cohesive state machine. Only its shared mechanics move ([ID-2](#id-2-give-the-shared-email-proof-code-a-neutral-home)).
- libs/email's Razor templates through HtmlRenderer, with copy in .resx files, and MailKit.
- ApiAccessToken's own token refresh, which tells an outage from a refusal, and ViteDevServer's 20-line forward, which keeps the BFF's cookies and Content Security Policy in front of Vite.
- libs/ui exporting raw `.tsx`, as shadcn/ui's monorepo template does.
- The SPAs' near-copied tsconfig and Vite configs, which rarely change. Revisit them with the staff console. [TS-4](#ts-4-give-every-browser-tested-project-the-same-vitest-projects) shares the Vitest setup for other reasons.
- OpenTofu lookups by name, rather than remote state, and the backend and provider blocks copied into each configuration, since OpenTofu can't include root-module settings.
- dependency-overrides.toml as a ledger, since package.json can't hold comments. [TL-1](#tl-1-take-the-due-dates-out-of-mise-verify) changes only its check.
- husky with lint-staged, running formatters only.
- `AddValidatedOptions` skipping `ValidateOnStart` under the build-time OpenAPI generator, as ASP.NET Core's docs advise.
- HostFactory, which works around dotnet/aspnetcore#69684, with the reason recorded.
- No README file per project. A libraries table ([DC-6](#dc-6-make-three-reference-docs-easier-to-navigate)) covers the gap.
- The commands in the docs: every `mise` and `nx` command they mention resolves, and a test checks the `mise` ones.
- local-development.md and checks-and-tests.md, with numbered steps and exact commands, which suit a junior.
- Comments that explain why, at 10 to 20% of lines.

## Set aside

These ideas are too large for this proposal, or not worth their cost now:

- **Nx's JS inference plugins,** such as @nx/vite and @nx/vitest. They're more typical, but the split by Vitest project still needs hand-written targets, and they add four packages locked to Nx's version.
- **A local Nx inference plugin** to generate the stubs. It trades declarative JSON for TypeScript that a junior must learn, and `targetDefaults` ([WS-6](#ws-6-declare-target-prerequisites-once)) gets most of the gain.
- **One .NET test project per subject, split by xUnit traits.** It trades a structural guarantee for an authoring rule that nothing enforces.
- **Deleting the AWS layer now.** Deferred to the epic 9 checkpoint ([DL-2](#dl-2-freeze-the-aws-layer-and-take-it-off-the-daily-path)).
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

### Consistency matrix

Each project-slice reviewer filled in the same fact sheet for its projects. The .NET hosts:

| Concern                       | API                                         | Identity host                                   | Web client                                      | DB migrator and DB seeder                                   |
| ----------------------------- | ------------------------------------------- | ----------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------- |
| Folders                       | Feature folders, plus 8 root files          | 2 feature folders, plus 8 root files            | Flat, 7 files                                   | Flat                                                        |
| What `Add*` and `Map*` return | The builder                                 | The builder                                     | `void`                                          | Not used: a top-level Program.cs                            |
| Options                       | `AddValidatedOptions`, with `SectionName`   | The same                                        | The same, but 2 bound by literal                | The same                                                    |
| Problems with a code          | `FieldProblems.Of`, and by hand in 4 places | A helper in the sign-in feature                 | A literal `"code"` key                          | None                                                        |
| Logging                       | None                                        | `[LoggerMessage]`, EventIds in blocks per class | `[LoggerMessage]`, EventIds in blocks per class | `[LoggerMessage]`                                           |
| Type visibility               | Public, 41 of 42 types                      | Internal, with InternalsVisibleTo               | Internal                                        | Mostly internal                                             |
| DbContext registration        | Its own                                     | Its own                                         | None                                            | Their own, twice each                                       |
| Database test fixture         | A container per test                        | A container per class                           | None                                            | Migrator: a database per test; seeder: a container per test |
| The person                    | Caller, CurrentMember, JoinedUsers          | identity                                        | User                                            | DemoUser, User                                              |

The SPAs:

| Concern                  | Web client SPA                      | Identity SPA                                |
| ------------------------ | ----------------------------------- | ------------------------------------------- |
| Folders                  | Flat by layer, 39 top-level files   | Flat by layer, 11 top-level files           |
| Reading data             | TanStack Query, with `queryOptions` | Route loaders over hand-typed fetch helpers |
| Writes                   | `attempt()`, with `useState`        | Helper calls, with `useState`               |
| Problem and Result       | `Result` shaped `{ok, data}`        | `Result` shaped `{ok, value}`               |
| Sign-in gate             | A `useEffect` in a layout           | None, since the host decides                |
| Forms                    | Three styles                        | React Aria's `Form` with `validationErrors` |
| Unit tests in `.test.ts` | Run                                 | Never run, with no unit project             |

### Enforcement of the conventions

The docs reviewer classified each of conventions.md's 51 rules by what enforces it: a test (9), an analyzer (1), the compiler (1), configuration (2), a generator (1), partly (12), or nothing but prose (25). The prose-only rules cluster in the API's operations, such as paging, ETags, trash, and field problems, and in the SPAs, such as messages, router links, signed-in routes, and unsaved-edit guards. [DC-8](#dc-8-mark-what-enforces-each-convention) puts each classification beside its rule.

### Method

- **Levels:** the repository, each Nx project, and each file.
- **Dimensions:** each finding named one or two of conventionality, simplicity, consistency between siblings, navigability, change cost, feedback and verification, docs and agent-readiness, dependency hygiene, and dormant or dead code.
- **Inputs:** `nx show project --json` for all 47 projects, a baseline of sizes and duplicated files, and churn and co-change from `git log`, so that value follows how often code changes.
- **Reviewers:** four repository-wide (workspace and orchestration, workstation tooling, delivery and infrastructure, and docs), five by project slice (the API; identity and email; the SPAs; the web client, UI library, and public website; and data and runtime), and one across all tests. Each was read-only, worked from a shared rubric and the technical spec's Avoided tools, quoted a `path:line` for every finding, gave the strongest case for keeping things as they are, and walked through one common task.
- **Verification:** a script checked that every quote appeared at its cited line, and 429 of 431 did. The other two cited files outside the repository, in the installed SDK, and were checked by hand. Every high-value finding, every one that revisits a decision, and a sample of the rest were rechecked against the code, and `main`'s failing tests were run.
- **Synthesis:** findings were merged by root cause, overlaps with debt.md became links, and a recorded decision was challenged only with its recorded reason quoted.
