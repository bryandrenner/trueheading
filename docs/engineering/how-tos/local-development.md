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

A GUI imports `@bryandrenner/ui/globals.css` once, from its own stylesheet, and each component from `@bryandrenner/ui/components/<component>`.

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

Each host has a `start` target, which runs it alone, with the settings in its launch profile, and reloads it when files change. Telemetry goes nowhere. A host stops at startup, naming any setting it needs that's missing. Set those in your shell, or in its launch profile without committing them. While `mise start` runs, the Aspire dashboard shows each database's connection string.

```sh
ConnectionStrings__database='<connection string>' nx start api
```

| Host           | Command                                                     | Serves                   | Needs                                                                                                                                                                                                                                         |
| -------------- | ----------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API            | `nx start api`                                              | `https://localhost:7100` | `ConnectionStrings__database`                                                                                                                                                                                                                 |
| Identity       | `nx start identity`, and `nx start identity-spa` for its UI | `https://localhost:7300` | `ConnectionStrings__identityDatabase`. It sends email to an SMTP server at `localhost:1025`, which isn't there unless you run one.                                                                                                            |
| Web client     | `nx start web-client`, and `nx start web-client-spa`        | `https://localhost:7200` | `Oidc__ClientSecret`, and, to sign in, the identity host, with the `web-client` client registered with the same secret, and with `https://localhost:7200/signin-oidc` and `https://localhost:7200/signout-callback-oidc` as its redirect URIs |
| Public website | `nx start public-website`                                   | The URL it prints        | Nothing                                                                                                                                                                                                                                       |
| DB migrator    | `nx run db-migrator:run`                                    |                          | Both connection strings, and each database role's `…DatabaseRole__Username` and `…DatabaseRole__Password`                                                                                                                                     |
| DB seeder      | `nx run db-seeder:run`                                      |                          | Both connection strings, and `Seed__DataSets__0=demo`                                                                                                                                                                                         |

To debug a host, run its configuration in VS Code's **Run and Debug** view, which has the host's name, such as **api**. To debug the public website from a shell, run `nx debug public-website`, then attach with the **public-website: attach** configuration, on port 9229.

> [!NOTE]
>
> When Astro detects an AI agent, `astro dev` starts its server in the background and exits, unless it's given `--ignore-lock`. The public website's targets pass it. If you run `astro dev` yourself, as an agent, pass it too.

## Change the API's contract

1. Change the API. Each build of it, such as in `mise verify`, regenerates its OpenAPI documents in [apps/api/openapi/](../../../apps/api/openapi): `public`, for outside consumers, and `internal`, for the product's own clients. Review what changed in them.
1. Type-checking a SPA, such as in `mise verify`, regenerates the TypeScript clients in [libs/api-client/](../../../libs/api-client) first, so it fails where the SPA uses what changed. To regenerate them alone, run `nx run api-client:generate`.
1. Commit the documents and the clients with the change. In `CI=true mise verify`, `nx check-openapi api` and `nx check-generated api-client` fail if they differ from what's staged.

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

1. Add its template: a Razor component that derives from `EmailTemplate<TModel>`, renders its body inside an `EmailLayout`, in semantic HTML, and implements `Subject` and `PlainText`, writing out each link in the plain text. See [WelcomeEmail.razor](../../../libs/email-smtp-tests/Templates/WelcomeEmail.razor).
1. Put its copy in a `.resx` file of the same name beside it, and read it through an injected `IStringLocalizer` of the template's type. Say what each placeholder holds in the entry's comment.
1. In the host, call `builder.Services.AddEmail(builder.Configuration.GetSection(EmailOptions.SectionName))`. In the AppHost, give the host the `Email__…` settings that point it at Mailpit, as the identity host's are in [AppHost.cs](../../../apps/app-host/AppHost.cs).
1. Send it with `IEmailSender.SendAsync<TTemplate, TModel>`, and answer `EmailSendResult.NotSent` with its problem. Nothing retries it. Check an address where it's entered, with `EmailRecipients.CanSendTo`, as the identity host's [EmailAddress](../../../apps/identity/SignIn/EmailAddress.cs) does.

Under `mise start`, every email that a host sends goes to Mailpit, at `http://localhost:8025`, which keeps nothing once the AppHost stops.
