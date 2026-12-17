# Local development

How to work on one deployable or library at a time, and how to change what the API exposes, what the databases hold, and what email the hosts send. `mise start` runs everything, as [CONTRIBUTING.md](../../../CONTRIBUTING.md#run-the-product-locally) describes. These recipes are for when you want less, or something more specific.

## Work on the UI library

```sh
nx storybook ui
```

This starts [Storybook](https://storybook.js.org/docs) at `http://localhost:6006`, where each component's **Accessibility** panel shows what axe found. In VS Code, the **ui: Storybook** configuration starts it too.

To add a component from [shadcn/ui's registry](https://ui.shadcn.com/docs/components), on its React Aria base:

```sh
cd libs/ui
npx shadcn@latest add <component>
```

Review what it changes, since it may also add dependencies and tokens, and give the component a story. The registry's `aria-vega` style doesn't fit every component to React Aria's current API, so check each in its story. Where it falls short, compose React Aria's parts with the registry's classes, as [checkbox.tsx](../../../libs/ui/src/components/checkbox.tsx) and [text-field.tsx](../../../libs/ui/src/components/text-field.tsx) do.

A GUI imports `@workspace/ui/globals.css` once, from its own stylesheet, and each component from `@workspace/ui/components/<component>`.

## Work on a SPA

Under `mise start`, open the **web-client** resource's URL from the Aspire dashboard, rather than **web-client-spa**'s, so that you get the BFF's cookies and headers. The BFF forwards to the Vite dev server whatever it doesn't serve itself, including hot reload. A change to the SPA appears at once, and a change to the BFF restarts it. The identity host serves its sign-in UI, `identity-spa`, the same way.

To debug the SPA's code in Chrome, run the **web-client-spa: browser** or **identity-spa: browser** configuration once it's running.

To be asked to accept a newer version of the terms or the privacy policy, change `Join__TermsVersion` or `Join__PrivacyPolicyVersion` in the API's [appsettings.json](../../../apps/api/appsettings.json), then restart `mise start`.

### Check the Content Security Policy

The pages' policy is in [PageSecurityHeaders.cs](../../../libs/spa-hosting/PageSecurityHeaders.cs). In Development, it also allows what the Vite dev server needs, so check the policy itself on the image:

```sh
nx package web-client
podman run --rm --publish 8080:8080 --env OTEL_SERVICE_NAME=web-client --env Api__Url=http://127.0.0.1:9 --env Oidc__Authority=https://auth.example.test --env Oidc__ClientId=web-client --env Oidc__ClientSecret=unused b2c-starter-web-client:$(git rev-parse HEAD)
```

Browse to `http://localhost:8080/signed-out`, which needs no API or identity host, and look for violations in the browser's console.

## Run a host without the AppHost

Each host has a `start` target, which runs it alone, with the settings in its launch profile, and reloads it when files change. Its launch profile's ports are those of the first clone, in slot 0, whatever this clone's slot is (see [Run another clone beside this one](../../../CONTRIBUTING.md#run-another-clone-beside-this-one)). Telemetry goes nowhere. A host stops at startup, naming any setting it needs that's missing. Set those in your shell, or in its launch profile without committing them. While `mise start` runs, the Aspire dashboard shows each database's connection string.

```sh
ConnectionStrings__database='<connection string>' nx start api
```

| Host | Command | Serves | Needs |
| --- | --- | --- | --- |
| API | `nx start api` | `https://localhost:7100` | `ConnectionStrings__database` |
| Identity | `nx start identity`, and `nx start identity-spa` for its UI | `https://localhost:7300` | `ConnectionStrings__identityDatabase`. It sends email to an SMTP server at `localhost:1025`, which isn't there unless you run one. |
| Web client | `nx start web-client`, and `nx start web-client-spa` | `https://localhost:7200` | `Oidc__ClientSecret`, and, to sign in, the identity host, with the `web-client` client registered with the same secret, and with `https://localhost:7200/signin-oidc` and `https://localhost:7200/signout-callback-oidc` as its redirect URIs |
| Public website | `nx start public-website` | The URL it prints | Nothing |
| DB migrator | `nx run db-migrator:run` |  | Both connection strings, and each database role's `…DatabaseRole__Username` and `…DatabaseRole__Password` |
| DB seeder | `nx run db-seeder:run` |  | Both connection strings, and `Seed__DataSets__0=demo` |

To debug a host, run its configuration in VS Code's **Run and Debug** view, which has the host's name, such as **api**. **identity and its SPA** and **web-client, its SPA, and api** each start the hosts that need each other. To debug the public website from a shell, run `nx debug public-website`, then attach with the **public-website: attach** configuration, on port 9229.

> [!NOTE]
>
> When Astro detects an AI agent, `astro dev` starts its server in the background and exits, unless it's given `--ignore-lock`. The public website's targets pass it. If you run `astro dev` yourself, as an agent, pass it too.

## Add an entity

Copy BusinessItems, a layer at a time, and leave out the parts that your entity doesn't need, such as drafts or the trash. Each step links the files to copy, the conventions behind them, and the test that fails if you miss something. Take care with what's marked **unchecked**: nothing fails if you forget it.

For an entity that belongs to another, copy what Subitems adds too: the composite foreign key, in [SubitemConfiguration.cs](../../../libs/database/SubitemConfiguration.cs), that keeps a subitem in its business item's team, the API paths under its business item's, in [apps/api/Subitems/](../../../apps/api/Subitems), and the web client's routes under each of its business item's addresses.

1. **Entity.** In [libs/database/](../../../libs/database), add the entity, as [BusinessItem.cs](../../../libs/database/BusinessItem.cs) is, and the rules that its values obey, as [BusinessItemContent.cs](../../../libs/database/BusinessItemContent.cs) has them. Test both, as [BusinessItemTests.cs](../../../libs/database-tests/BusinessItemTests.cs) and [BusinessItemContentTests.cs](../../../libs/database-tests/BusinessItemContentTests.cs) do. See [Database and tenancy](../conventions.md#database-and-tenancy).
1. **Mapping.** Beside the entity, add the class that configures it, as [BusinessItemConfiguration.cs](../../../libs/database/BusinessItemConfiguration.cs) does. Add the entity's `DbSet` to [ProductDbContext.cs](../../../libs/database/ProductDbContext.cs), which finds the class, and adds the team filter to a team-owned entity. [TenancyTests.cs](../../../libs/database-tests/TenancyTests.cs) checks its tenancy, and [ProductDbContextTests.cs](../../../libs/database-tests/ProductDbContextTests.cs) checks the names of its table, columns, keys, and indexes. Name only the table, and an index that code refers to by name, since a convention names the rest. **Unchecked:** an index for each field that a list sorts by.
1. **Migration.** [Add a database migration](#add-a-database-migration), with the row-level security policy at the end of [AddBusinessItems](../../../libs/database/Migrations/20261117155933_AddBusinessItems.cs). ProductDbContextTests.cs checks that the model has its migration, and [TeamIsolationTests.cs](../../../apps/api-database-tests/TeamIsolationTests.cs) checks the policy.
1. **Scopes.** Add its read and write scopes to `ProductScopes`, in [Scope.cs](../../../apps/api/Access/Scope.cs). [EndpointConventionsTests.cs](../../../apps/api-tests/EndpointConventionsTests.cs) checks that each product operation names one.
1. **API operations.** Add a folder beside [apps/api/BusinessItems/](../../../apps/api/BusinessItems), for the [contract](../../../apps/api/BusinessItems/BusinessItemContract.cs), the [endpoints](../../../apps/api/BusinessItems/BusinessItemEndpoints.cs), and the list's [query](../../../apps/api/BusinessItems/BusinessItemListQuery.cs) and [sort fields](../../../apps/api/BusinessItems/BusinessItemSort.cs). Use [Paging/](../../../apps/api/Paging) and [DeviceLabels.cs](../../../apps/api/DeviceLabels.cs) as they are, rather than copying them. Map the endpoints in [Program.cs](../../../apps/api/Program.cs), beside `MapBusinessItems`. EndpointConventionsTests.cs checks their access, document, name, and path. See [API operations](../conventions.md#api-operations).
1. **API tests.** Test the list's query without a database, as [BusinessItemListQueryTests.cs](../../../apps/api-tests/BusinessItemListQueryTests.cs) does, and the operations with one, as [BusinessItemsTests.cs](../../../apps/api-database-tests/BusinessItemsTests.cs), [BusinessItemListTests.cs](../../../apps/api-database-tests/BusinessItemListTests.cs), [BusinessItemUpdateTests.cs](../../../apps/api-database-tests/BusinessItemUpdateTests.cs), and [BusinessItemTrashTests.cs](../../../apps/api-database-tests/BusinessItemTrashTests.cs) do.
1. **Contract.** Regenerate and commit the OpenAPI documents and the TypeScript clients, as [Change the API's contract](#change-the-apis-contract) describes. `CI=true mise verify` checks them.
1. **SPA pages.** In [apps/web-client-spa/src/](../../../apps/web-client-spa/src), add a folder beside [business-items/](../../../apps/web-client-spa/src/business-items), for the entity's modules and pages, and copy the routes in `routes/` named `_signed-in.business-items*`. **Unchecked:** that a route's `loader` waits for `hasJoined`. Word the problems that are the entity's own, such as a conflict, as [business-item-problem.ts](../../../apps/web-client-spa/src/business-items/business-item-problem.ts) does. See [SPAs](../conventions.md#spas).
1. **Navigation.** Add its link to [web-client-shell.tsx](../../../apps/web-client-spa/src/shell/web-client-shell.tsx), with an icon from [icons.tsx](../../../libs/ui/src/components/icons.tsx). **Unchecked.**
1. **SPA tests.** Add its stand-in data to [stub-api.ts](../../../apps/web-client-spa/test/support/stub-api.ts), and test its modules and pages, as the tests of BusinessItems in [apps/web-client-spa/test/](../../../apps/web-client-spa/test) do.
1. **Demo data.** Add it to [DemoDataSet.cs](../../../apps/db-seeder/DataSets/DemoDataSet.cs). [DemoDataSetTests.cs](../../../apps/db-seeder-database-tests/DemoDataSetTests.cs) checks that each of the product's tables has some, and that seeding again changes nothing. Test there what's seeded too. **Unchecked:** that test.
1. **End-to-end journey.** Cover what users can now do, as [business-items.test.ts](../../../apps/web-client-e2e/src/business-items.test.ts) does. **Unchecked.**

## Change the API's contract

1. Change the API. Each build of it, such as in `mise verify`, regenerates its OpenAPI documents in [apps/api/openapi/](../../../apps/api/openapi): `public`, for outside consumers, and `internal`, for the product's own clients. Review what changed in them.
1. Type-checking a SPA, such as in `mise verify`, regenerates the TypeScript clients in [libs/api-client/](../../../libs/api-client) first, so it fails where the SPA uses what changed. To regenerate them alone, run `nx run api-client:generate`.
1. Commit the documents and the clients with the change. In `CI=true mise verify`, `nx check-generated api` and `nx check-generated api-client` fail if they differ from what's staged.

A change to the `public` document must stay backward compatible (see [Backward compatibility by default](../engineering-principles.md#backward-compatibility-by-default)). The `internal` document's consumers deploy with the API, so it can change in step with them.

The build starts the API to generate the documents, without the settings that a running host gets. So code in `Program.cs` that would reach a dependency, such as the database, at startup must skip that step, as `AddValidatedOptions` does.

## Add a database migration

1. Change the model, in [libs/database/](../../../libs/database). For the identity host's database, change [libs/identity-store/](../../../libs/identity-store) instead, and use `--project libs/identity-store` below.
1. Add the migration, named for what it does:

   ```sh
   dotnet ef migrations add AddBusinessItems --project libs/database
   ```

   It reaches no database. To undo a migration that you haven't applied or committed, run `dotnet ef migrations remove --project libs/database`.

1. Review what it wrote to `Migrations/`, and commit it with the code that needs it. `nx test database-tests` fails if the model has changed without a migration.
1. Restart `mise start`, which applies it.

A team-owned table needs its row-level security policy in the migration that adds it (see [Database and tenancy](../conventions.md#database-and-tenancy)). Each host's database role can read and write a new table without a grant of its own, so a migration revokes what a role shouldn't have.

During a rollout, the previous version runs against the new schema. So make each change in steps that both versions can run on: expand first, and contract in a later commit, once nothing uses what's going. Never change a migration that has reached `main`, since it won't run again. To correct one, add another.

## Send an email

1. Add its template: a Razor component that derives from `EmailTemplate<TModel>`, renders its body inside an `EmailLayout`, in semantic HTML, and implements `Subject` and `PlainText`, writing out each link in the plain text. Copy the identity host's [SignInEmail.razor](../../../apps/identity/SignIn/SignInEmail.razor).
1. Put its copy in a `.resx` file of the same name beside it, and read it through an injected `IStringLocalizer` of the template's type. Say what each placeholder holds in the entry's comment.
1. If it's the host's first email, set the host up to send it:
   - Reference [libs/email](../../../libs/email) in its project, and call `builder.Services.AddEmail(builder.Configuration.GetSection(EmailOptions.SectionName))`.
   - Add an `_Imports.razor` with the namespaces that its templates use, as [the identity host's](../../../apps/identity/_Imports.razor) does.
   - In its project, set `NeutralLanguage` to the language of its copy, which the email declares when the culture has no name, as in every host's image. Your workstation's culture has a name, so without it the email renders there, and fails only in the image. If the project uses the Web SDK, set `RequiresAspNetWebAssets` to `false` too, for the reason in [the identity host's project](../../../apps/identity/B2cStarter.Identity.csproj).
   - In the AppHost, give it the `Email__…` settings that point it at Mailpit, as the identity host's are in [AppHost.cs](../../../apps/app-host/AppHost.cs).
1. Send it with `IEmailSender.SendAsync<TTemplate, TModel>`. Nothing retries it. Check an address where it's entered, with `EmailRecipients.CanSendTo`, as the identity host's [EmailAddress](../../../apps/identity/EmailProofs/EmailAddress.cs) does. What to do with `EmailSendResult.NotSent` depends on the email:
   - If the user is waiting for it, such as to sign in, answer with a `503` whose `code` is `emailNotSent`, as `NotSent`, in [EmailProofProblems.cs](../../../apps/identity/EmailProofs/EmailProofProblems.cs), does.
   - If it's a notice of a change that has already committed, log a warning and carry on, since the change stands. Send it with `CancellationToken.None`, so that a browser that leaves doesn't cost the notice. `TellOldEmailAsync`, in [EmailChange.cs](../../../apps/identity/ChangeEmail/EmailChange.cs), does both.
1. Test that the host sends it, with the right content, in the host's database tests, where [SentEmails.cs](../../../apps/identity-database-tests/SentEmails.cs) stands in for the SMTP server. Add an accessor there that finds the email by its template's model, as `LatestSignInEmailTo` does. Test `NotSent` too, with `RefuseNext`.
1. If an end-to-end journey needs the email, add a reader of its plain text to [mailpit.ts](../../../apps/web-client-e2e/src/support/mailpit.ts), as `readSignInEmail` is. The address may have had other emails, such as the one to sign up, so find yours by its subject too, as `readEmailChangedNotice` does.

Under `mise start`, every email that a host sends goes to Mailpit, at `http://localhost:8025` in the first clone, which keeps nothing once the AppHost stops.
