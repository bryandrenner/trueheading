# Local development

How to work on one deployable or library at a time, with or without `mise start`, and how to change what the API exposes and what the databases hold.

## Work on the UI library

```sh
npx nx storybook ui
npx nx story-test ui
```

`storybook` starts [Storybook](https://storybook.js.org/docs) at `http://localhost:6006`, where each component's **Accessibility** panel shows what axe found. It isn't a host, so `mise start` doesn't start it. In VS Code, the **ui: Storybook** configuration starts it.

`story-test` is performed as a part of `CI=true mise verify`, but not `mise verify`, since it runs each story as a test in a real browser, which color contrast and focus can't be checked without. Its `browsers` target installs that browser first, with Playwright, outside the repository, and does nothing once it's there. In VS Code, the **ui: story tests** and **ui: story tests in current file** configurations debug them. To run or debug the test at the cursor, use the gutter icons from the Vitest extension.

To add a component from [shadcn/ui's registry](https://ui.shadcn.com/docs/components), on its React Aria base, then give it a story:

```sh
cd libs/ui
npx shadcn@latest add <component>
```

Review what it changes, since it may also add dependencies and tokens. The registry's `aria-vega` style doesn't cover every component the way React Aria's current API needs, such as its checkbox, which styles React Aria's deprecated `Checkbox` and draws its label inside its box, so check each in its story, and compose React Aria's parts with the registry's classes where it falls short, or has no such component, as [checkbox.tsx](../../../libs/ui/src/components/checkbox.tsx), [text-field.tsx](../../../libs/ui/src/components/text-field.tsx), and [toast.tsx](../../../libs/ui/src/components/toast.tsx) do. A GUI imports `@bryandrenner/ui/globals.css` once, from its own stylesheet, and each component from `@bryandrenner/ui/components/<component>`. To restyle the product, change the tokens in [globals.css](../../../libs/ui/src/styles/globals.css), rather than a component.

## Work on the web client

`mise start` runs the BFF and the Vite dev server. Open the **web-client** resource's URL from the Aspire dashboard, rather than **web-client-spa**'s, so that you get the BFF's headers and cookies. The BFF forwards to Vite whatever it doesn't serve itself, including hot reload's WebSocket. A change to the SPA's code appears at once, and a change to the BFF's restarts it.

To sign in, open the web client, which sends you to the identity host. Continue with any email, and open the link, or enter the code, from the email in [Mailpit](../../../CONTRIBUTING.md#common-tasks). Once the identity host has signed you in, it sends you back to the route you opened. The first time, the web client asks you to join, with a name, an attestation that you're at least the minimum age, and the terms and the privacy policy, which link to the public website. To be asked to accept a newer version, change `Join__TermsVersion` or `Join__PrivacyPolicyVersion` in the API's [appsettings.json](../../../apps/api/appsettings.json), and restart `mise start`. The BFF signs in as the identity host's `web-client` OIDC client, which the AppHost registers with a secret it generates, and keeps the tokens in its session cookie, which data protection encrypts, and which is HttpOnly, so no script on the page can read them. The session lasts until 14 days pass without using the web client. **Sign out** ends the BFF's session, then the identity host's, and lands on `/signed-out`.

The SPA learns who's signed in from `/bff/user`, which answers with the user's email and where to sign out, or with a `401` problem. A route that needs sign-in sends a signed-out browser to `/bff/sign-in?returnUrl=<route>`. `/bff/sign-out` signs out only when its `sessionId` names the session, as `/bff/user` gives it, so that another site can't sign anyone out by linking to it.

The SPA calls the API through the BFF, which forwards `/api/internal/{**path}` to the API's `/internal/{**path}`, and each public resource's root the same way, such as `/api/business-items/{**path}`, as the signed-in user. The BFF attaches their access token to each call, on the server, in place of any `Authorization` header from the browser, and the browser never sees it. Each access token lasts five minutes, so once one is within 30 seconds of expiring, the BFF redeems the refresh token for new tokens at the identity host first, and keeps them in its session cookie. If the identity host refuses the refresh token, such as once the identity is deleted, the session ends, and the call goes on without a token, as a signed-out browser's does, so the API answers with a `401` problem. If the identity host can't be reached, the BFF answers with a `502` problem, and keeps the session. Each call that changes state needs a token, which the SPA gets from `/bff/antiforgery-token`, and sends in the `X-XSRF-TOKEN` header. Without a valid one, the BFF answers with a `400` problem, whose `code` is `invalidAntiforgeryToken`, and forwards nothing. Each page load's call to the API shows in the Aspire dashboard's **Traces** view as one trace across the BFF and the API.

To run them without the AppHost, at `http://localhost:5200`:

```sh
npx nx start web-client-spa
npx nx start web-client
```

Each is a long-running command, so use two terminals. The BFF's [launch profile](../../../apps/web-client/Properties/launchSettings.json) points it at Vite's default port, through `ViteDevServer__Url`, at the port in the API's launch profile, through `Api__Url`, and at the identity host's, through `Oidc__Authority`, each of which the AppHost sets when it runs them. It refuses to start without `Oidc__ClientSecret`, which isn't in the launch profile, since it's a secret. Set it, without committing it, to any value, and to sign in, [run the identity host alone](#run-the-identity-host-alone) too, with the `web-client` client registered with the same secret, and with `https://localhost:7200/signin-oidc` and `https://localhost:7200/signout-callback-oidc` as its redirect URIs. Until you [run the API alone](#run-the-api-alone) too, the page shows that it couldn't load your account. To debug, run the **web-client** configuration in VS Code's **Run and Debug** view for the BFF, or **web-client-spa: browser** for the SPA, in Chrome, once both are running. `npx nx debug web-client` and `npx nx debug web-client-spa` say the same.

Outside Development, the BFF needs no Vite. It serves the production build from its web root, which `dotnet publish` fills from `apps/web-client-spa/dist/`, through [SpaBuild.targets](../../../libs/spa-hosting/SpaBuild.targets), and stops at startup if that's missing. Any path that isn't a file gets the SPA's page, for its router to show or say isn't found, so that a route with a dot in it, such as a canonical ID, survives a reload. A missing file under `/assets/` is a `404`, since a stale page's script mustn't be answered with a page.

The page's Content Security Policy is in [PageSecurityHeaders.cs](../../../libs/spa-hosting/PageSecurityHeaders.cs). What the dev server needs, such as inline scripts, applies in Development only, so a check of the policy itself takes the image:

```sh
npx nx package web-client
podman run --rm --publish 8080:8080 --env OTEL_SERVICE_NAME=web-client --env Api__Url=http://127.0.0.1:9 --env Oidc__Authority=https://auth.example.test --env Oidc__ClientId=web-client --env Oidc__ClientSecret=unused b2c-starter-web-client:$(git rev-parse HEAD)
```

The BFF refuses to start without `Api__Url` and the `Oidc__…` settings, and nothing listens at those, so a route that needs sign-in says it couldn't check who's signed in, after TanStack Query's retries, and `/signed-out` is the page to check. Browse to `http://localhost:8080/signed-out`, and look for violations in the browser's console. React Aria adds `style` elements as it runs, and gives them the nonce in the page's `csp-nonce` meta tag, which the BFF renews for each response.

## Run the API alone

```sh
ConnectionStrings__database='<connection string>' npx nx start api
```

This starts the API without the AppHost, at `https://localhost:7100`, so its telemetry goes nowhere, and applies hot reload when files change. Its launch profile has it accept the access tokens of the identity host at its own launch profile's port, through `Oidc__Authority`, and point to the public website's terms, privacy policy, and homepage at Astro's port, through `Join__TermsUrl`, `Join__PrivacyPolicyUrl`, and `Join__HomepageUrl`, so to call an operation as a user, [run the identity host alone](#run-the-identity-host-alone) too, and sign in through the web client. While `mise start` runs, the Aspire dashboard shows a connection string for the `database` resource, which connects as the master user, rather than the API's role. Without the variable, it stops at once, naming it. To debug it, set the variable in [its launch profile](../../../apps/api/Properties/launchSettings.json), without committing it, then run the **api** configuration in VS Code's **Run and Debug** view.

The API, like every .NET host, refuses to start without `OTEL_SERVICE_NAME`, which names it in its telemetry. Aspire sets it, and so does the API's launch profile.

## Run the identity host alone

```sh
ConnectionStrings__identityDatabase='<connection string>' npx nx start identity
```

This starts the identity host without the AppHost, at `https://localhost:7300`, and applies hot reload when files change. Its launch profile sends sign-in email to an SMTP server at `localhost:1025`, Mailpit's own port, which nothing answers unless you run Mailpit there yourself, so asking for an email gets an `emailNotSent` problem. Under `mise start`, the AppHost points it at its Mailpit instead. While `mise start` runs, the Aspire dashboard shows a connection string for the `identity-database` resource. Without the variable, it stops at once, naming it. To debug it, set the variable in [its launch profile](../../../apps/identity/Properties/launchSettings.json), without committing it, then run the **identity** configuration in VS Code's **Run and Debug** view.

It forwards its sign-in UI to the Vite dev server at port 5174, through `ViteDevServer__Url`, as the BFF does the web client's SPA. To see the UI, start that too, in another terminal, with `npx nx start identity-spa`, and browse to `/sign-in`. To debug the UI's code, run the **identity-spa: browser** configuration, in Chrome, once both are running. Outside Development, it serves the production build, which `dotnet publish` fills from `apps/identity-spa/dist/`.

Its discovery document is at `/.well-known/openid-configuration`. Its access tokens are JWTs for the API, whose audience is `api`, and last five minutes. They're signed, but not encrypted, so that the API validates them with the public keys from discovery alone. In Development, it signs and encrypts tokens with development certificates, which OpenIddict creates once in your user's certificate store, and it accepts plain HTTP, since the AppHost's health checks and the cross-host tests use each host's `http` endpoint. Outside Development, it refuses to start without `OidcCertificates__Signing` and `OidcCertificates__Encryption`, each a PKCS #12 file with its private key and no password, in base64, and it refuses OIDC requests over plain HTTP.

It registers each OIDC client in its settings as it starts, creating it or bringing it up to date, such as with `OidcClients__web-client__ClientSecret` and `OidcClients__web-client__RedirectUris__0` (see [OidcClientOptions.cs](../../../apps/identity/OidcClientOptions.cs)). The AppHost registers the web client's BFF, as `web-client`, at both of its endpoints, with a secret that it generates and gives the BFF too. An end-session request, at `/connect/endsession`, signs the browser out only when its `id_token_hint` is an ID token of the identity that's signed in, so that another site can't sign anyone out by linking to it. Either way, it sends the browser back to the client's registered `post_logout_redirect_uri`.

## Run the public website alone

```sh
npx nx start public-website
```

This starts Astro's dev server, without the AppHost, and prints its URL. To debug the pages' server-side code, run the **public-website** configuration in VS Code's **Run and Debug** view. Or, from a shell, run `npx nx debug public-website`, then attach with the **public-website: attach** configuration, or any Node inspector client, on port 9229.

To build the static site into `apps/public-website/dist/`:

```sh
npx nx build public-website
```

This is performed as a part of `mise verify` and `CI=true mise verify`.

> [!NOTE]
> When Astro detects an AI agent, `astro dev` starts the server in the background and exits, unless it's given `--ignore-lock`. The website's `dev` script, which the AppHost runs, and its `start` and `debug` Nx targets, pass it, so that the AppHost or Nx keeps control of the server. If you run `astro dev` yourself, as an agent, pass it too, or stop the background server afterward with `npx astro dev stop`.

## Run the DB migrator alone

```sh
ConnectionStrings__database='<connection string>' ConnectionStrings__identityDatabase='<connection string>' ApiDatabaseRole__Username=b2c_starter_api ApiDatabaseRole__Password='<password>' IdentityDatabaseRole__Username=b2c_starter_identity IdentityDatabaseRole__Password='<password>' npx nx run db-migrator:run
```

`mise start` already runs it, so you need this only to debug it. While `mise start` runs, the Aspire dashboard shows the connection strings for the `database` and `identity-database` resources, and the `api-database-role-password` and `identity-database-role-password` parameters. To debug it, set the variables in [its launch profile](../../../apps/db-migrator/Properties/launchSettings.json), without committing them, then run the **db-migrator** configuration in VS Code's **Run and Debug** view. Without any one of them, it stops at once, naming it.

## Run the DB seeder alone

```sh
ConnectionStrings__database='<connection string>' ConnectionStrings__identityDatabase='<connection string>' Seed__DataSets__0=demo npx nx run db-seeder:run
```

`mise db-seed` runs it in the AppHost, so you need this only to debug it, against the same connection strings as the DB migrator's. To debug it, set them in [its launch profile](../../../apps/db-seeder/Properties/launchSettings.json), which names the `demo` data set, without committing them, then run the **db-seeder** configuration in VS Code's **Run and Debug** view. It reads the minimum age and the current versions of the terms and the privacy policy from [the API's appsettings.json](../../../apps/api/appsettings.json), which its build copies beside it, so the demo users have accepted what the API asks of them. A data set is a class that implements [IDataSet](../../../apps/db-seeder/DataSets/IDataSet.cs), listed in `KnownDataSets`, built with the domain's types, so that a change to the model that breaks a seed fails the build. Give each record a fixed key, and write it with `UpsertAsync`, so that seeding again changes nothing, which [its database tests](../../../apps/db-seeder-database-tests) check by each row's `xmin`.

## Read the email that the hosts send

While `mise start` runs, every email the hosts send goes to Mailpit, which keeps it, rather than to anyone's inbox. Open the **mailpit** resource's **Inbox** link from the Aspire dashboard, which is always `http://localhost:8025`. Mailpit keeps nothing once the AppHost stops. The cross-host tests run a Mailpit of their own.

## Send an email

1. Add its template, a Razor component that derives from `EmailTemplate<TModel>`, where the model holds what varies from one email to the next, such as a link. Render its body inside an `EmailLayout`, in semantic HTML, such as a heading and paragraphs, and implement its `Subject` and `PlainText`, writing out each link in the plain text. See [WelcomeEmail.razor](../../../libs/email-smtp-tests/Templates/WelcomeEmail.razor).
2. Put its copy in a `.resx` file of the same name beside it, and read it through an injected `IStringLocalizer` of the template's type. Say what each placeholder holds in the entry's comment.
3. In the host, call `builder.Services.AddEmail(builder.Configuration.GetSection(EmailOptions.SectionName))`, and give it `Email__SmtpHost`, `Email__SmtpPort`, `Email__SenderAddress`, and `Email__SenderName`, without which it stops at startup, naming the one that's missing. Locally, the AppHost points it at Mailpit's `smtp` endpoint, with `Email__SmtpSecurity=None`, since Mailpit offers no TLS. Elsewhere, leave it at its default, `StartTls`. `Email__Timeout` bounds how long a send takes, 10 seconds by default.
4. Send it with `IEmailSender.SendAsync<TTemplate, TModel>`, and answer `EmailSendResult.NotSent` with its problem, such as with `TypedResults.Problem(notSent.Problem)`. Nothing retries it. The sender has logged why, with a warning. It throws for an address that it can't send to, so check an address where it's entered with `EmailRecipients.CanSendTo`, as the identity host's [EmailAddress](../../../apps/identity/SignIn/EmailAddress.cs) does.

## Change the API's contract

Every build of the API, such as in `mise verify`, regenerates its OpenAPI documents in [apps/api/openapi/](../../../apps/api/openapi): `api_public.json`, for outside consumers, and `api_internal.json`, for the product's own clients. Review what changed in them, then commit them with the change. `CI=true mise verify` runs the `check-openapi` target, which fails if they differ from what git has staged.

```sh
npx nx check-openapi api
```

The web client's types come from both documents, through [libs/api-client/](../../../libs/api-client). Typechecking the SPA, such as in `mise verify`, builds the API and regenerates them first, so it fails where the SPA uses what changed. Commit [internal.gen.ts](../../../libs/api-client/src/internal.gen.ts) and [public.gen.ts](../../../libs/api-client/src/public.gen.ts) with the change too. `CI=true mise verify` runs the `check-generated` target, which fails if either differs from what git has staged.

```sh
npx nx run api-client:generate
npx nx check-generated api-client
```

A change to the `public` document must stay backward compatible (see [Backward compatibility by default](../engineering-principles.md#backward-compatibility-by-default)). The `internal` document's consumers deploy with the API, so it can change in lockstep with them.

The documents are generated by [Microsoft.Extensions.ApiDescription.Server](https://learn.microsoft.com/aspnet/core/fundamentals/openapi/aspnetcore-openapi#generate-openapi-documents-at-build-time), which starts the API during the build, without the settings a running host gets. So `AddValidatedOptions` validates options when they're first used, rather than at startup, during that build step. Code in `Program.cs` that would reach a dependency, such as the database, at startup must skip that step too. Registering the database's context and its health check reaches nothing until they're used, so they needn't. See Microsoft's guide to [customizing build-time behavior](https://learn.microsoft.com/aspnet/core/fundamentals/openapi/aspnetcore-openapi#customize-run-time-behavior-during-build-time-document-generation).

## Add a database migration

1. Change the model, in [libs/database/](../../../libs/database). Name tables and columns as PostgreSQL's own are, in lowercase with underscores, as [ProductDbContext](../../../libs/database/ProductDbContext.cs) does. For the identity host's database, change [libs/identity-store/](../../../libs/identity-store) instead, and use `--project libs/identity-store` below. Its context names its tables, and EFCore.NamingConventions names its columns.
2. Add the migration, named for what it does:

   ```sh
   dotnet ef migrations add AddBusinessItems --project libs/database
   ```

   It reaches no database. `mise catchup` installs `dotnet ef`. To undo a migration that you haven't applied or committed, run `dotnet ef migrations remove --project libs/database`.

3. Review what it wrote to `libs/database/Migrations/`, and commit it with the code that needs it. `npx nx test database` fails if the model has changed without a migration.
4. Restart `mise start`, which applies it. The AppHost runs the DB migrator once per start, so hot reload doesn't apply it.

The API's role, `b2c_starter_api`, can read and write a new table in the product's database without a grant of its own, and can't change the schema, and so can the identity host's role, `b2c_starter_identity`, in the identity database. Neither can read the other's. So a migration that a host's role shouldn't use in full revokes what it shouldn't have, and one that adds a team-owned table gives it its row-level security policy (see [Codebase tour](../../../CONTRIBUTING.md#codebase-tour)).

On `main`, the deploy workflow applies it before rolling out anything. During a rollout, the previous version runs against the new schema, so make each change in steps that both versions can run on, by expanding first, and contracting in a later commit, once nothing uses what's going (see [Backward compatibility by default](../engineering-principles.md#backward-compatibility-by-default)). Never change a migration that has reached `main`, since it won't run again. To correct one, add another.
