# Conventions

How to write code in this repository. Most link an example to copy. Each ends with what enforces it: a test, a check, an analyzer, or the compiler, which fails with a message that says what to fix. One that ends with **(review)** is enforced by nothing but a review, and one that's **partly** checked needs one too. So those are what to look for when you review a change. The [technical spec](technical-spec.md#conventions-at-one-way-doors) records the decisions that are expensive to reverse, such as [identifier formats](technical-spec.md#identifier-formats), [errors](technical-spec.md#errors), [paging](technical-spec.md#paging), [concurrency](technical-spec.md#concurrency), and [tenancy](technical-spec.md#tenancy), and why.

## Projects and names

- A .NET project's namespace starts with `B2cStarter`, such as `B2cStarter.Api`. Its Nx project is named for the deployable or library alone, such as `api`, by a `project.json` beside the `.csproj` that holds only `name` and any target overrides. Add the project to [B2cStarter.slnx](../../B2cStarter.slnx). (partly checked by solution-projects.test.ts, which covers the solution)
- A type in a .NET executable is `internal`, since nothing but its own tests can use it, and those see it through `InternalsVisibleTo`, as [the API's project](../../apps/api/B2cStarter.Api.csproj) grants. CA1515 fails the build on a public one. A test project's types are exempt, since xUnit needs its test classes and fixtures to be public. (analyzer: CA1515)
- A JavaScript project is an npm workspace with its own `package.json`. Its Nx targets are in a `project.json` beside it, rather than inferred from its scripts. **(review)**
- What every target of a kind runs first, such as `check-session` before a suite that starts containers, is in that kind's `dependsOn`, in [nx.json](../../nx.json)'s `targetDefaults`. A project's own `dependsOn` replaces it, so start that with `"..."`, which stands for the default, as [apps/api-image-tests/project.json](../../apps/api-image-tests/project.json) does. (checked by nx-targets.test.ts)
- A .NET library that a packaged host references declares `"build-release": {}`, and the host's `package` target depends on `^build-release` and passes `-p:BuildProjectReferences=false`. Nx packages the hosts in parallel, so each library is built in Release once, before them, rather than by each host at the same time. `dotnet publish` accepts `--no-dependencies` too, but ignores it. (checked by nx-targets.test.ts)

## Hosts

A host is anything that `mise start` keeps running to serve requests: the API, the identity host, the web client, the public website, and each SPA's dev server. The DB migrator and the DB seeder run once, then exit.

- Register every host in the [AppHost](../../apps/app-host/AppHost.cs) in the same change that adds it, so that `mise start` runs everything. **(review)**
- A host has a `start` target, which runs it alone and reloads it on changes. It runs `check-host` and `check-session` first, by default, though a dev server's, such as Vite's, needs only `check-host`. To debug a host, give it a VS Code configuration, in [launch.json](../../.vscode/launch.json). Give it a `debug` target only if a shell can debug it, as the public website's does. (partly checked by nx-targets.test.ts, which covers what runs before `start`)
- No secret is in the repository. Under `mise start`, the AppHost generates any that a host needs, as it does each database role's password. (partly checked by `scan-secrets`, which finds one that's recognizable)
- Every .NET host calls `AddServiceDefaults` and `UseServiceDefaults`, as [the API's Program.cs](../../apps/api/Program.cs) does, and binds its settings with `AddValidatedOptions`, so that a missing setting stops it at startup. (partly checked by each host's ServiceDefaultsTests)
- A .NET host's feature registers itself with an `Add` extension, and maps its endpoints with a `Map` one, which `Program.cs` calls, as [the web client's](../../apps/web-client/Program.cs) does. Each returns what it extends, such as the builder or the app, as ASP.NET Core's own do. A settings class names its configuration section in a `SectionName` constant, as [ApiOptions.cs](../../apps/web-client/ApiOptions.cs) does. **(review)**
- .NET code reads the clock only through an injected `TimeProvider`, so that tests can control time. [BannedSymbols.txt](../../BannedSymbols.txt) bans the static clocks. (analyzer: BannedSymbols.txt)

## Logs and traces

- Log through a `[LoggerMessage]` method in the class that logs, as [ProductAccess.cs](../../apps/api/Access/ProductAccess.cs) does, at the level that the [principles](engineering-principles.md#structured-logs-with-meaningful-levels) give: for example, Warning for a refused permission, Information for a user joining, and Debug for a race lost to another request. **(review)**
- Name a user, a team, or an entity in a log by its ID, never by an email, a name, or anything else that a user typed. **(review)**
- Each `EventId` is unique across the repository. Take it from the range of the host or library that logs, below, where each class takes the next unused hundred, such as 1101 to 1199. A new host or library takes the next thousand. **(review)**
- The service defaults trace each database query, with its text but no parameter's value. So give a query its values as parameters. Run a statement that can't take a secret as one untraced, as [DatabaseRole.cs](../../apps/db-migrator/DatabaseRole.cs) does. (partly checked by DatabaseTelemetryTests, which covers the API)

| Host or library                | EventIds     |
| ------------------------------ | ------------ |
| API                            | 1000 to 1999 |
| Identity                       | 2000 to 2999 |
| Web client                     | 3000 to 3999 |
| DB migrator                    | 4000 to 4999 |
| DB seeder                      | 5000 to 5999 |
| [libs/email](../../libs/email) | 6000 to 6999 |

## API operations

[BusinessItemEndpoints.cs](../../apps/api/BusinessItems/BusinessItemEndpoints.cs) is the exemplar of an entity's operations, and [Program.cs](../../apps/api/Program.cs) maps them, with `MapBusinessItems`, in the route group that sets their document and access.

- Map each operation in a route group that names its OpenAPI document, with `WithGroupName(ApiDocuments.Public)` or `WithGroupName(ApiDocuments.Internal)`, and give it a name, with `WithName`, which the generated clients key it by. An internal operation's path is under `/internal`, and a public one's isn't. Return `TypedResults`, so that the documents describe each response. Commit the regenerated documents and clients, as [Change the API's contract](how-tos/local-development.md#change-the-apis-contract) describes. (partly checked by EndpointConventionsTests, which covers the document, the name, and the path, and by `check-generated`, which covers the documents and clients)
- Name an entity's contracts with a suffix, such as `BusinessItemRequest` and `BusinessItemResponse`, since the entity has the plain name. **(review)**
- A contract's XML comments become its schemas' descriptions in the OpenAPI documents, so write them for the API's consumers. Describe an operation with `WithSummary` and `WithDescription`, and keep its handler private, since a public handler's XML comment replaces them. **(review)**
- Give a request record's optional parameter a default, such as `string? Notes = null`. Without one, the documents list its field as required, though the API accepts a request without it. **(review)**
- Every operation requires a signed-in caller, unless it calls `AllowAnonymous`. (checked by EndpointConventionsTests)
- A product operation's route group calls `RequireJoined`, and the operation takes the caller as a `CurrentMember` parameter. It names the permission it needs with `RequirePermission` and a scope from [ProductScopes](../../apps/api/Access/Scope.cs). For a new resource or action, add a scope there, with the lowest role that's granted it. (checked by EndpointConventionsTests and ProductAccessTests)
- An operation that decides a permission on one resource asks [PolicyCheck](../../apps/api/Access/PolicyCheck.cs), rather than comparing roles itself. **(review)**
- A public path starts with its resource, such as `/business-items`, and names an entity by its `id`. A list's filter finds an entity by an identifier that users choose, such as a canonical ID. **(review)**
- A list pages by a keyset cursor, over an index for each field it sorts by. [apps/api/Paging/](../../apps/api/Paging) does the paging for every list, so a new one gives it only its fields, as [BusinessItemSort.cs](../../apps/api/BusinessItems/BusinessItemSort.cs) does, and its filters, as [BusinessItemListQuery.cs](../../apps/api/BusinessItems/BusinessItemListQuery.cs) does. **(review)**
- An operation that answers with an entity gives its version as the `ETag`, with `EntityVersions.Set`. One that changes the entity checks `If-Match`, with `EntityVersions.Check`. **(review)**
- Deleting an entity that users may delete by mistake moves it to the trash, by setting its `deleted_at`. A list leaves out the trash unless it's asked for it. The trash holds no unique values: each unique index leaves it out, with `WHERE deleted_at IS NULL`, so another entity may take a trashed one's. An entity with drafts leaves them out too, with `WHERE NOT is_draft AND deleted_at IS NULL`, and checks uniqueness only as a draft is finished, so drafts may share a value, or take a finished entity's. Restoring an entity whose unique value another has now is a `409` problem, such as `restoreConflict`, that names each field, through `FieldProblems.Coded`. Changing a trashed entity is a `409` problem whose `code` is `inTrash`. **(review)**
- An operation that refuses fields answers with [FieldProblems.Of](../../libs/service-defaults/FieldProblems.cs), which gives each field's error a stable code, such as `taken`. Any other refusal with a cause of its own, such as `inTrash`, is a [CodedProblems.Of](../../libs/service-defaults/CodedProblems.cs). The identity host's endpoints use both too. The client words it in the user's language, as [business-item-form.ts](../../apps/web-client-spa/src/business-items/business-item-form.ts) does. **(review)**

## Database and tenancy

- An entity, and the rules that its values obey, live in [libs/database](../../libs/database), beside the `IEntityTypeConfiguration` that maps it to its table, as [BusinessItemConfiguration.cs](../../libs/database/BusinessItemConfiguration.cs) does. [ProductDbContext.cs](../../libs/database/ProductDbContext.cs) finds each configuration, and holds only what needs the context itself, such as the team filters. An operation parses its request into the entity's types with their `TryParse`, as [BusinessItemContent.cs](../../libs/database/BusinessItemContent.cs) does. **(review)**
- A host registers its database with its library's extension, [AddProductDatabase](../../libs/database/ProductDatabaseExtensions.cs) or [AddIdentityStoreDatabase](../../libs/identity-store/IdentityStoreDatabaseExtensions.cs), which binds its connection string and adds its health check, rather than with `AddDbContext`, or Aspire's `AddNpgsqlDbContext`, which pools contexts. **(review)**
- A table that holds a team's data is team-owned. Its entity implements `ITeamOwned`, with a non-null `team_id`, and the migration that adds it enables row-level security with a policy, as [IsolateTeams](../../libs/database/Migrations/20261117144806_IsolateTeams.cs) does. (checked by TenancyTests and TeamIsolationTests)
- A table whose rows belong to no team, such as `users`, has no `team_id`, and is listed, with the reason, in `Tenancy.TeamIndependentTables`, in [Tenancy.cs](../../libs/database/Tenancy.cs). (checked by TenancyTests and TeamIsolationTests)
- An insert takes its `team_id` from `CurrentMember.Membership.TeamId`, never from the request. (review, though row-level security refuses a row for another team)
- The team is set only for a transaction, so a product operation reads and writes in the one that `RequireJoined` opens. Code that must reach across teams turns off the filter by name, with `IgnoreQueryFilters([Tenancy.TeamFilter])`. [BannedSymbols.txt](../../BannedSymbols.txt) bans the call that names none. Row-level security still applies. (partly by an analyzer, BannedSymbols.txt, and checked by TenancyTests, which covers the transaction)
- Add a migration rather than changing one that has reached `main`, which `check-migrations` refuses. See [Add a database migration](how-tos/local-development.md#add-a-database-migration). (checked by `check-migrations`)
- Give each new entity demo data, in the [demo data set](../../apps/db-seeder/DataSets/DemoDataSet.cs). Give each record a fixed key, and write it with `UpsertAsync`, so that seeding again changes nothing. (partly checked by DemoDataSetTests, which covers seeding again)

## SPAs

- In the web client's SPA, an entity's modules, with its pages, are in a folder of their own in `src/`, such as [business-items/](../../apps/web-client-spa/src/business-items). Each module's name includes the entity's, so that another entity's can't be mistaken for it, and the entity's type is in a module named for it alone, as [business-item.ts](../../apps/web-client-spa/src/business-items/business-item.ts) is. **(review)**
- Each file in `src/routes/` is a route, which holds only what the router needs. Its page is in its feature's folder, or in `src/pages/` if no feature owns it. The web client's other folders are `shell/`, for what frames each signed-in page, `account/`, for who's signed in, joining, and account settings, and `api/`, for calling the API. TanStack Router writes `src/routeTree.gen.ts`, through its Vite plugin, or `nx generate-routes <spa>`, which `typecheck` runs first, so commit it with the change. (partly checked by `check-generated`, which covers the route tree)
- In the web client's SPA, a route that needs sign-in is in a file named `_signed-in.*`, as [\_signed-in.index.tsx](../../apps/web-client-spa/src/routes/_signed-in.index.tsx) is. The `beforeLoad` of [\_signed-in.tsx](../../apps/web-client-spa/src/routes/_signed-in.tsx) sends a signed-out browser to sign in, before anything under it loads. Its page reads the user with `useSignedInUser`. **(review)**
- A page is a `Page`, and its `<h1>` a `PageHeading`, from `ui`'s [page.tsx](../../libs/ui/src/components/page.tsx). **(review)**
- A route that reads search params passes a Zod schema to `validateSearch`, whose every param ends in `.catch(undefined)`, so that an edited URL shows the page, rather than an error. **(review)**
- An entity's page is named by its canonical ID. Every other page of its resource is under `~`, such as `/business-items/~/new`. **(review)**
- Each piece of user-facing text is a FormatJS message, with a stable, dotted `id`, such as `landing.greeting`, and an English `defaultMessage`, as [landing-page.tsx](../../apps/web-client-spa/src/pages/landing-page.tsx) does. One that more than one module uses is defined once, with `defineMessages`, as [business-item-messages.ts](../../apps/web-client-spa/src/business-items/business-item-messages.ts) does. ESLint refuses plain text in JSX, and `extract-messages` refuses one ID with two default messages. (checked by ESLint and `extract-messages`)
- A link to another page is a `RouterLink`, and a page's main action is a `RouterLinkButton`, from [router-links.ts](../../apps/web-client-spa/src/router-links.ts). A `Button` changes something. A new area of the web client gets its navigation link in [web-client-shell.tsx](../../apps/web-client-spa/src/shell/web-client-shell.tsx). (partly checked by ESLint, which refuses the router's own `Link`)
- Data from the API comes through TanStack Query. An entity's queries, with their keys, are in one object, as in [business-item-queries.ts](../../apps/web-client-spa/src/business-items/business-item-queries.ts), so that no other module writes a key out. **(review)**
- A page that's nothing without its data loads it in its route's `loader`, if `hasJoined`, and reads it with `useSuspenseQuery`, as [an item's route](../../apps/web-client-spa/src/routes/_signed-in.business-items.$canonicalId.tsx) and its page do. The router's defaults, in [page-status.tsx](../../apps/web-client-spa/src/page-status.tsx), show that it's loading, or failed. A section whose page is of use without it, such as a list, reads its data with `useQuery` or `useInfiniteQuery`, and shows both states itself. **(review)**
- Each write is a `useMutation` hook, whose `mutationFn` returns what `attempt` does, so that a refusal is a value, and whose `onSuccess` updates the cache, as in [business-item-mutations.ts](../../apps/web-client-spa/src/business-items/business-item-mutations.ts). A component reads `isPending` from it, rather than keeping its own. **(review)**
- A call to the API uses `internalApi` or `publicApi`, whichever client's OpenAPI document has its operation. Each sends the BFF's antiforgery token with a call that changes state. A page reads a refusal by its `code`, with `refusalOf`, from [problem.ts](../../apps/web-client-spa/src/api/problem.ts), which words only what any page may be refused with. An entity words its own, as [business-item-problem.ts](../../apps/web-client-spa/src/business-items/business-item-problem.ts) does. (partly by the compiler, which knows each client's operations)
- A form in the web client's SPA is an `ApiForm`, with `FormButton`s, from [api-form.tsx](../../apps/web-client-spa/src/api-form.tsx). Each field's `validate` finds its own mistakes, and the form's `validationErrors` holds what the API refused, so that React Aria shows both, and moves the focus. [display-name-setting.tsx](../../apps/web-client-spa/src/account/display-name-setting.tsx) is the simplest. **(review)**
- A form with unsaved edits asks before the user leaves it, through [unsaved-edits-guard.tsx](../../apps/web-client-spa/src/unsaved-edits-guard.tsx). **(review)**

## UI library

- Each component in [libs/ui](../../libs/ui) has a story, in a `.stories.tsx` file beside it, which is also its test. An accessibility violation fails it. (checked by stories.test.ts and `story-test`)
- Change the product's look through its design tokens, rather than its components. See [Reskinning](how-tos/reskinning.md). **(review)**

## Email

- Each email is a Razor component that derives from `EmailTemplate<TModel>`, renders its body inside an `EmailLayout`, and reads its copy from a `.resx` file beside it. It lives in the host that sends it, as the identity host's [SignInEmail.razor](../../apps/identity/SignIn/SignInEmail.razor) does. See [Send an email](how-tos/local-development.md#send-an-email). (partly checked by EmailRenderer, which refuses one without its layout)

## Tests

Each kind of test has its own place, name, and Nx target. `mise verify` runs the `test` and `check-config` targets. `CI=true mise verify` runs every target but `smoke-test`.

| Kind | Where | Nx target |
| --- | --- | --- |
| .NET unit and component tests | A sibling project with a `-tests` suffix, such as `apps/api-tests/`, named `*.Tests` | `test` |
| TypeScript unit tests, in Node | A `.test.ts` file, beside the code in `tools/commands/`, or in the project's `test/` folder | `test` |
| Tests that police the repository, rather than one script, such as that each copy of a pinned version agrees | A `.test.ts` file in [tools/commands/config-tests/](../../tools/commands/config-tests) | `check-config` |
| SPA and UI component tests, in a browser | A `.test.tsx` file in the project's `test/` folder | `component-test` |
| UI stories, in a browser | A `.stories.tsx` file beside the component | `story-test` |
| Tests against a real database | A sibling project with a `-database-tests` suffix, named `*.Database.Tests` | `database-test` |
| Tests against a real SMTP server | A sibling project with an `-smtp-tests` suffix, named `*.Smtp.Tests` | `smtp-test` |
| Tests of a deployable's image | A sibling project with an `-image-tests` suffix, named `*.Image.Tests`, or an `.image.test.ts` file | `image-test` |
| Cross-host tests | [apps/app-host-tests/](../../apps/app-host-tests) | `cross-host-test` |
| End-to-end tests | [apps/web-client-e2e/](../../apps/web-client-e2e) | `e2e-test` |
| Smoke tests, after each rollout | An `.smoke.test.ts` file | `smoke-test` |

- A suite in its own project has the real target, and runs by that project's name, such as `nx test api-tests`. The project it tests gets no target that depends on it, since Nx wouldn't pass the arguments that run one test. The exception is `image-test`, which a deployable's `publish` depends on: a deployable whose image tests are in a project of their own gets an `image-test` target, with the `nx:noop` executor, which depends on that project, as [apps/api/project.json](../../apps/api/project.json) does. (checked by nx-targets.test.ts)
- A new suite runs through Nx, and debugs from VS Code's Testing view. Give it a configuration in [launch.json](../../.vscode/launch.json) only if it needs a task or a setting first, as an image's tests do. **(review)**
- A .NET test's name separates its subject, scenario, and outcome with underscores, such as `UnknownRoute_GetsANotFoundProblem`. **(review)**
- What every .NET host gets from the service defaults is tested once, in [libs/service-defaults-tests/](../../libs/service-defaults-tests). Each host's own `ServiceDefaultsTests` covers only that it uses them. **(review)**
- A .NET component test hosts its deployable with [HostFactory](../../libs/host-testing/HostFactory.cs), or a factory that derives from it, such as [ApiFactory](../../apps/api-tests/ApiFactory.cs). A setting that a host comes to require is added to its factory alone, which its database tests compile too, overriding only the database's address and what they need of their own. An API component test calls as a signed-in user with `ApiFactory.CreateSignedInClient`. A test reads a problem with [ProblemReader](../../libs/host-testing/ProblemReader.cs), and asserts what it says. **(review)**
- A database test project runs PostgreSQL once, and each test, or test class, gets a clone of its migrated database, as [ApiDatabaseFixture](../../apps/api-database-tests/ApiDatabaseFixture.cs) does. Roles belong to the whole server, so every clone shares them. A test that stops the server starts one of its own. **(review)**
- A project whose tests run in a browser takes its Vitest projects from [browser-testing](../../libs/browser-testing/src/vitest-projects.ts), so that each runs the same files, in the same browser. **(review)**
- A SPA component test stands in for the BFF with [stubApi](../../apps/web-client-spa/test/support/stub-api.ts), and checks each screen with `expectNoAccessibilityViolations`, from [browser-testing](../../libs/browser-testing/src/accessibility.ts). It runs at a phone's viewport, unless it sets another with `page.viewport`. **(review)**
- An end-to-end test finds elements by their role and accessible name, checks each page with its own [`expectNoAccessibilityViolations`](../../apps/web-client-e2e/src/support/accessibility.ts), and signs in as an email that no other test uses, as [sign-in.test.ts](../../apps/web-client-e2e/src/sign-in.test.ts) does. Each story that adds to what a user can do extends a journey. **(review)**
- The cross-host tests share one AppHost, through [AppHostFixture](../../apps/app-host-tests/AppHostFixture.cs), and run in parallel against it, so each signs in as an email that no other uses. Each calls each host's `http` endpoint, since the HTTPS development certificate isn't trusted on Linux. **(review)**

## mise tasks and scripts

- A task's name is the one that the dev handbook's [dev commands standard](https://github.com/bryandrenner/dev-handbook/blob/main/handbook/engineering/topics/dev-commands.md) gives it: a verb, then what it acts on, such as `prep-deps`. A task that the standard discourages running directly has `hide = true`. (checked by mise-tasks.test.ts)
- A task stays inline, in [mise.toml](../../mise.toml), until it needs real control flow. Then it calls a TypeScript script in [tools/commands/src/](../../tools/commands/src), which Node runs directly by stripping its types. So a script uses only syntax that Node can erase, such as no enums, and names the `.ts` file in a relative import. (partly by the compiler, through `erasableSyntaxOnly`)
- A check that starts no container or browser runs in `mise check` and `mise verify`. A slower one runs only with `CI=true`. Add its target to the `[vars]` in [mise.toml](../../mise.toml), and to a group in the [CI workflow](../../.github/workflows/ci.yml). (partly checked by nx-targets.test.ts, which covers the CI workflow)
- A check that runs a tool from its image, through Podman, calls a Bash script in [tools/](../../tools), named for the tool, such as [tflint.sh](../../tools/tflint.sh). The script pins the image once, by tag and digest, under a `# renovate:` comment, and explains each flag whose reason isn't obvious. Add the script to the target's `inputs`, if it's cached. **(review)**
- [check-workstation.ts](../../tools/commands/src/check-workstation.ts) runs before any packages are installed. So it, and the modules it imports, [check-runner.ts](../../tools/commands/src/check-runner.ts) and [workstation.ts](../../tools/commands/src/workstation.ts), import only Node's built-in modules and each other. Any other script may import a package, once it's in [tools/commands/package.json](../../tools/commands/package.json). (checked by bootstrap-scripts.test.ts)
- A script's tests use Vitest, in a `.test.ts` file beside it, and replace the workstation with a fake. **(review)**
- A task that others depend on accepts `--quiet`, through a `usage` spec. Its prerequisites are in `depends`. Where their order matters, as in `prep`, it runs them through a `run` list instead. (partly checked by nx-targets.test.ts, which covers three of the checks' scripts)
