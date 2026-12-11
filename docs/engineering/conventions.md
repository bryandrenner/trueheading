# Conventions

How to write code in this repository. Each convention links an example to copy. Where a test or analyzer enforces one, it fails with a message that says what to fix. The [technical spec](technical-spec.md#conventions-at-one-way-doors) records the decisions that are expensive to reverse, such as identifier formats, errors, paging, concurrency, and tenancy, and why.

## Projects and names

- A .NET project's namespace starts with `B2cStarter`, such as `B2cStarter.Api`. Its Nx project is named for the deployable or library alone, such as `api`, by a `project.json` beside the `.csproj` that holds only `name` and any target overrides. Add the project to [B2cStarter.slnx](../../B2cStarter.slnx).
- A JavaScript project is an npm workspace with its own `package.json`. Its Nx targets are in a `project.json` beside it, rather than inferred from its scripts.
- Every Nx project declares `"clean": {}`, which takes the default in [nx.json](../../nx.json), so that `mise clean` reaches it. To clean a new kind of generated file, add it to that default.

## Hosts

A host is anything that `mise start` keeps running to serve requests: the API, the identity host, the web client, the public website, and each SPA's dev server. The DB migrator and the DB seeder run once, then exit.

- Register every host in the [AppHost](../../apps/app-host/AppHost.cs) in the same change that adds it, so that `mise start` runs everything.
- A host has a `start` target, which runs it alone and reloads it on changes, and a `debug` target. `start`, and a `debug` that starts the host, declare `check-host` and `check-session` in their `dependsOn`. A host that a shell can't debug declares `"debug": {}`, which names its VS Code configuration, and starts nothing.
- Every .NET host calls `AddServiceDefaults` and `UseServiceDefaults`, as [the API's Program.cs](../../apps/api/Program.cs) does, and binds its settings with `AddValidatedOptions`, so that a missing setting stops it at startup.
- .NET code reads the clock only through an injected `TimeProvider`, so that tests can control time. [BannedSymbols.txt](../../BannedSymbols.txt) bans the static clocks.

## API operations

[BusinessItemEndpoints.cs](../../apps/api/BusinessItems/BusinessItemEndpoints.cs) is the exemplar of an entity's operations, and [Program.cs](../../apps/api/Program.cs) maps them, with `MapBusinessItems`, in the route group that sets their document and access.

- Map each operation in a route group that names its OpenAPI document, with `WithGroupName(ApiDocuments.Public)` or `WithGroupName(ApiDocuments.Internal)`. Return `TypedResults`, so that the documents describe each response. Commit the regenerated documents and clients, as [Change the API's contract](how-tos/local-development.md#change-the-apis-contract) describes.
- Every operation requires a signed-in caller, unless it calls `AllowAnonymous`.
- A product operation's route group calls `RequireJoined`, and the operation takes the caller as a `CurrentMember` parameter. It names the permission it needs with `RequirePermission` and a scope from [ProductScopes](../../apps/api/Access/Scope.cs). For a new resource or action, add a scope there, with the lowest role that's granted it.
- An operation that decides a permission on one resource asks [PolicyCheck](../../apps/api/Access/PolicyCheck.cs), rather than comparing roles itself.
- A public path starts with its resource, such as `/business-items`, and names an entity by its `id`. A list's filter finds an entity by an identifier that users choose, such as a canonical ID. Add each new resource's root to `ForwardedPaths` in the BFF's [ApiForwarder.cs](../../apps/web-client/ApiForwarder.cs), so that the SPA can call it.
- A list pages by a keyset cursor, over an index for each field it sorts by, as [BusinessItemCursor.cs](../../apps/api/BusinessItems/BusinessItemCursor.cs) does.
- An operation that answers with an entity gives its version as the `ETag`, with `EntityVersions.Set`. One that changes the entity checks `If-Match`, with `EntityVersions.Check`.
- Deleting an entity that users may delete by mistake moves it to the trash, by setting its `deleted_at`. A list leaves out the trash unless it's asked for it. A trashed entity keeps its unique values, so that restoring it can't conflict, and saving another entity with one of them is that field's `takenInTrash` error. Changing a trashed entity is a `409` problem whose `code` is `inTrash`.
- An operation that refuses fields answers with `FieldProblems.Of`, which gives each field's error a stable code, such as `taken`. The client words it in the user's language, as [business-item-form.ts](../../apps/web-client-spa/src/business-item-form.ts) does.

## Database and tenancy

- A table that holds a team's data is team-owned. Its entity implements `ITeamOwned`, with a non-null `team_id`, and the migration that adds it enables row-level security with a policy, as [IsolateTeams](../../libs/database/Migrations/20261117144806_IsolateTeams.cs) does.
- A table whose rows belong to no team, such as `users`, has no `team_id`, and is listed, with the reason, in `Tenancy.TeamIndependentTables`, in [Tenancy.cs](../../libs/database/Tenancy.cs).
- An insert takes its `team_id` from `CurrentMember.Membership.TeamId`, never from the request.
- The team is set only for a transaction, so a product operation reads and writes in the one that `RequireJoined` opens. Code that must reach across teams turns off the filter by name, with `IgnoreQueryFilters([Tenancy.TeamFilter])`. Row-level security still applies.
- Add a migration rather than changing one that has reached `main`. See [Add a database migration](how-tos/local-development.md#add-a-database-migration).
- Give each new entity demo data, in the [demo data set](../../apps/db-seeder/DataSets/DemoDataSet.cs). Give each record a fixed key, and write it with `UpsertAsync`, so that seeding again changes nothing.

## SPAs

- Each file in `src/routes/` is a route, whose page is in `src/pages/`. TanStack Router's plugin writes `src/routeTree.gen.ts`, so commit it with the change.
- In the web client's SPA, a route that needs sign-in is in a file named `_signed-in.*`, as [\_signed-in.index.tsx](../../apps/web-client-spa/src/routes/_signed-in.index.tsx) is. Its page reads the user with `useSignedInUser`.
- An entity's page is named by its canonical ID. Every other page of its resource is under `~`, such as `/business-items/~/new`.
- Each piece of user-facing text is a FormatJS message, with a stable, dotted `id`, such as `home.greeting`, and an English `defaultMessage`, as [landing-page.tsx](../../apps/web-client-spa/src/pages/landing-page.tsx) does.
- A link to another page is a `RouterLink`, and a page's main action is a `RouterLinkButton`, from [router-links.ts](../../apps/web-client-spa/src/router-links.ts). A `Button` changes something. A new area of the web client gets its navigation link in [web-client-shell.tsx](../../apps/web-client-spa/src/web-client-shell.tsx).
- Data from the API comes through TanStack Query, from a `queryOptions` that calls the API client, as [me-query.ts](../../apps/web-client-spa/src/me-query.ts) does. A page shows its loading and failed states.
- A call that changes state goes through `internalApi`, which sends the BFF's antiforgery token. A page reads a refusal by its `code`, with `attempt`, from [problem.ts](../../apps/web-client-spa/src/problem.ts), as [join-page.tsx](../../apps/web-client-spa/src/pages/join-page.tsx) does.
- A form with unsaved edits asks before the user leaves it, through [unsaved-edits-guard.tsx](../../apps/web-client-spa/src/unsaved-edits-guard.tsx).

## UI library

- Each component in [libs/ui](../../libs/ui) has a story, in a `.stories.tsx` file beside it, which is also its test. An accessibility violation fails it.
- Change the product's look through its design tokens, rather than its components. See [Reskinning](how-tos/reskinning.md).

## Email

- Each email is a Razor component that derives from `EmailTemplate<TModel>`, renders its body inside an `EmailLayout`, and reads its copy from a `.resx` file beside it. It lives in the host that sends it, as the identity host's [SignInEmail.razor](../../apps/identity/SignIn/SignInEmail.razor) does. See [Send an email](how-tos/local-development.md#send-an-email).

## Tests

Each kind of test has its own place, name, and Nx target. `mise verify` runs the `test` target. `CI=true mise verify` runs every target but `smoke-test`.

| Kind                              | Where                                                                                               | Nx target         |
| --------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------- |
| .NET unit and component tests     | A sibling project with a `-tests` suffix, such as `apps/api-tests/`, named `*.Tests`                | `test`            |
| TypeScript unit tests             | A `.test.ts` file, beside the code in `tools/commands/`, or in the project's `test/` folder         | `test`            |
| SPA component tests, in a browser | A `.test.tsx` file in the SPA's `test/` folder                                                      | `component-test`  |
| UI stories, in a browser          | A `.stories.tsx` file beside the component                                                          | `story-test`      |
| Tests against a real database     | A sibling project with a `-database-tests` suffix, named `*.Database.Tests`                         | `database-test`   |
| Tests against a real SMTP server  | A sibling project with an `-smtp-tests` suffix, named `*.Smtp.Tests`                                | `smtp-test`       |
| Tests of a deployable's image     | A sibling project with an `-image-tests` suffix, named `*.Image.Tests`, or an `.image.test.ts` file | `image-test`      |
| Cross-host tests                  | [apps/app-host-tests/](../../apps/app-host-tests)                                                   | `cross-host-test` |
| End-to-end tests                  | [apps/web-client-e2e/](../../apps/web-client-e2e)                                                   | `e2e-test`        |
| Smoke tests, after each rollout   | An `.smoke.test.ts` file                                                                            | `smoke-test`      |

- A suite in its own project has the real target, and runs by that project's name, such as `nx test api-tests`. The project it tests gets no target that depends on it, since Nx wouldn't pass the arguments that run one test. The exception is `image-test`, which a deployable's `publish` depends on: a deployable whose image tests are in a project of their own gets an `image-test` target, with the `nx:noop` executor, which depends on that project, as [apps/api/project.json](../../apps/api/project.json) does.
- A .NET test's name separates its subject, scenario, and outcome with underscores, such as `UnknownRoute_GetsANotFoundProblem`.
- A .NET component test hosts its deployable with [HostFactory](../../libs/host-testing/HostFactory.cs), or a factory that derives from it, such as [ApiFactory](../../apps/api-tests/ApiFactory.cs). An API component test calls as a signed-in user with `ApiFactory.CreateSignedInClient`.
- A SPA component test stands in for the BFF with [stubApi](../../apps/web-client-spa/test/support/stub-api.ts), and checks each screen with axe. It runs at a phone's viewport, unless it sets another with `page.viewport`.
- An end-to-end test finds elements by their role and accessible name, checks each page with `expectNoAccessibilityViolations`, and signs in as an email that no other test uses, as [sign-in.test.ts](../../apps/web-client-e2e/src/sign-in.test.ts) does. Each story that adds to what a user can do extends a journey.
- A cross-host test starts the AppHost through [AppHostFixture](../../apps/app-host-tests/AppHostFixture.cs), and calls each host's `http` endpoint, since the HTTPS development certificate isn't trusted on Linux.

## mise tasks and scripts

- A task's name is the one that the dev handbook's [dev commands standard](https://github.com/bryandrenner/dev-handbook/blob/main/handbook/engineering/topics/dev-commands.md) gives it: a verb, then what it acts on, such as `prep-deps`. A task that the standard discourages running directly has `hide = true`.
- A task stays inline, in [mise.toml](../../mise.toml), until it needs real control flow. Then it calls a TypeScript script in [tools/commands/src/](../../tools/commands/src), which Node runs directly by stripping its types. So a script uses only syntax that Node can erase, such as no enums, and names the `.ts` file in a relative import.
- A script that may run before packages are installed, such as [check-deps.ts](../../tools/commands/src/check-deps.ts), imports only Node's built-in modules and its sibling scripts.
- A script's tests use Vitest, in a `.test.ts` file beside it, and replace the workstation with a fake.
- A task that others depend on accepts `--quiet`, through a `usage` spec. Its prerequisites are in `depends`. Where their order matters, as in `prep`, it runs them through a `run` list instead.
