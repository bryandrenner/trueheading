# Dependencies

How to add and upgrade the repository's tools, packages, and pinned images. `mise upgrade-deps` upgrades packages within their allowed ranges, as [Common tasks](../../../CONTRIBUTING.md#common-tasks) describes. These cover the rest.

## Add a workstation tool

If mise can install it, pin it in `[tools]` in [mise.toml](../../../mise.toml), at an exact version, and run `mise lock`. mise installs it before the next task runs, on every workstation. Otherwise, as with Podman:

1. Check for its command in the check that the targets which need it depend on: [check-workstation.ts](../../../tools/commands/src/check-workstation.ts), which `mise prep-deps` and the `check-session` target run, for what containers need, or `LOCAL_TOOLS` in [check-deploy-env.ts](../../../tools/commands/src/check-deploy-env.ts) for what only deploying needs.
2. Add a case to the tests beside it.
3. Add it to [One-time workstation setup](../../../CONTRIBUTING.md#one-time-workstation-setup).

## Upgrade a tool that mise installs

[mise.toml](../../../mise.toml) pins each tool to one exact version, and [a test](../../../tools/commands/src/mise-version-pins.test.ts) fails on a range. For Node, follow the next section instead, and for the .NET SDK, the one after it.

1. Update its version in [mise.toml](../../../mise.toml). For OpenTofu, also update the tag and digest of the `tofu-check` target's image, in [nx.json](../../../nx.json), together, since [a test](../../../tools/commands/src/opentofu-version-pins.test.ts) fails if they differ.
2. Update [mise.lock](../../../mise.lock), which records each platform's download and checksum, so that CI and every workstation get the same one. Commit it with the change.

   ```sh
   mise lock
   ```

3. After pulling the change, each contributor's next task, such as `mise prep`, installs it.

To upgrade mise itself, update its `version` in [the setup action](../../../.github/actions/setup/action.yml), which CI and cloud sessions install, and `min_version` in [mise.toml](../../../mise.toml), together, since [a test](../../../tools/commands/src/mise-version-pins.test.ts) fails if they differ. Then run `mise lock`, since a newer mise can write a lockfile that an older one can't read.

## Upgrade Node or npm

Workstations, CI, and images all use the exact version in [mise.toml](../../../mise.toml), and [a test](../../../tools/commands/src/node-version-pins.test.ts) fails if anything that names one disagrees.

1. Update `node` in [mise.toml](../../../mise.toml), and run `mise lock`.
2. Update `engines` in [package.json](../../../package.json), with the npm version that this Node includes, and run `npm install` to update the lockfile.
3. Update the tag and digest of each image with a Node base, together.
4. After pulling the change, each contributor runs `mise prep`.

## Upgrade .NET or Aspire

- For the .NET SDK, update the version in [global.json](../../../global.json), which mise reads too, and run `mise lock`. After pulling the change, each contributor runs `mise prep`.
- For Aspire, update the version of `Aspire.AppHost.Sdk` in [the AppHost's project file](../../../apps/app-host/B2cStarter.AppHost.csproj), and every `Aspire.*` package in [Directory.Packages.props](../../../Directory.Packages.props), together. The SDK adds the matching `Aspire.Hosting.AppHost` package itself. The build fetches the matching Aspire CLI through `dnx`, for its orchestrator and dashboard, so the CLI needn't be installed.
- For the .NET runtime, update the tag and digest of `ContainerBaseImage` in [the API's project file](../../../apps/api/B2cStarter.Api.csproj), and of `ContainerBaseImage` in [the DB migrator's](../../../apps/db-migrator/B2cStarter.DbMigrator.csproj), [the web client's](../../../apps/web-client/B2cStarter.WebClient.csproj), and [the identity host's](../../../apps/identity/B2cStarter.Identity.csproj), whose `-extra` variant has a digest of its own, which [a test](../../../tools/commands/src/database-version-pins.test.ts) keeps at the same runtime version, and the `Microsoft.AspNetCore.*`, `Microsoft.Extensions.ApiDescription.Server`, and `Microsoft.Extensions.Diagnostics.HealthChecks.EntityFrameworkCore` packages in [Directory.Packages.props](../../../Directory.Packages.props), together, so that the API's packages and the runtime they ship on stay at one patch. `mise upgrade-deps` holds these, along with Aspire's.
- For EF Core, update every `Microsoft.EntityFrameworkCore.*` package in [Directory.Packages.props](../../../Directory.Packages.props), and `dotnet-ef` in [dotnet-tools.json](../../../dotnet-tools.json), together. `mise upgrade-deps` holds these too, and [a test](../../../tools/commands/src/database-version-pins.test.ts) fails if they differ.

## Add or update a NuGet package

1. Set its version in [Directory.Packages.props](../../../Directory.Packages.props), with a `PackageVersion` item.
2. Reference it, without a version, from each project that uses it, with a `PackageReference` item.
3. Run `mise verify`. Its restore updates each affected project's `packages.lock.json`. Commit those with the change, since CI restores in locked mode, and fails if they're stale.

## Upgrade Nx

```sh
nx migrate latest
nx migrate --run-migrations
```

See [Nx's guide to updating dependencies](https://nx.dev/docs/features/automate-updating-dependencies). Nx and its plugins move together, only this way, since a new version may need its migrations. So `package.json` pins them all to one exact version, and [a test](../../../tools/commands/src/nx-version-pins.test.ts) fails on a range, or on versions that differ.

`package.json` also overrides `eslint-plugin-jsx-a11y`'s peer dependency on ESLint, whose latest release declares support only up to ESLint 9. Once a release declares support for the ESLint in use, remove the entry. It overrides `openapi-typescript`'s peer dependency on TypeScript too, whose latest release declares support only up to TypeScript 5. Once a release declares support for the TypeScript in use, remove that entry. It overrides the `minimatch` of `nx` and `@nx/devkit` as well, which pin 11.0.8, so that they get the fix for [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w). Once Nx depends on 11.0.10 or later, remove those entries.

Nx's install script is denied in `package.json`'s `allowScripts`. It only updates the Nx Cloud client, which this repository doesn't use.

## Respond to an install script warning

npm runs a package's install scripts only if `package.json`'s `allowScripts` allows them, and warns about any that it doesn't cover. Run `npm install-scripts ls` to review them, then allow or deny each in `allowScripts`, and say why in the commit. Deny a script that the package works without. For example, `fsevents` ships a prebuilt binary, so its script, which would only rebuild it, is denied. So is `esbuild`'s, which only checks the binary from its platform's package.

## Upgrade Prettier

> [!WARNING]
> [Prettier's documentation](https://prettier.io/docs/install) warns, "We change how code is formatted in each release! It’s important to have a locked down version of Prettier in your `package.json`."
>
> It is recommended to upgrade Prettier _and reformats all files_ in a dedicated commit. Otherwise future file changes may result in unrelated formatting changes.

1. Upgrade Prettier.

   ```sh
   npm install --save-dev --save-exact prettier@latest
   ```

2. Reformat all files.

   ```sh
   npx prettier --write .
   ```

   This only occasionally results in changes. Prettier is trustworthy, so those changes are safe.

## Upgrade CSharpier

1. Upgrade CSharpier.

   ```sh
   dotnet tool update --local csharpier
   ```

2. Reformat all files, in a dedicated commit, as with [Prettier](#upgrade-prettier).

   ```sh
   dotnet csharpier format .
   ```

## Upgrade PostgreSQL

Locally, and in the tests that run it, PostgreSQL is the image pinned by tag and digest in [the AppHost](../../../apps/app-host/AppHost.cs), [ApiDatabaseFixture](../../../apps/api-database-tests/ApiDatabaseFixture.cs), [ApiContainerFixture](../../../apps/api-image-tests/ApiContainerFixture.cs), [MigratorEnvironmentFixture](../../../apps/db-migrator-image-tests/MigratorEnvironmentFixture.cs), [SeederDatabaseFixture](../../../apps/db-seeder-database-tests/SeederDatabaseFixture.cs), and [IdentityDatabaseFixture](../../../apps/identity-database-tests/IdentityDatabaseFixture.cs). In `dev`, it's `postgres_major_version` in [infra/database/dev.tfvars](../../../infra/database/dev.tfvars). Update them together, and [a test](../../../tools/commands/src/database-version-pins.test.ts) fails if their major versions differ. A new major version can't read the old one's data, so rebuild the local databases, with `mise drop-db`, then `mise start`.

## Upgrade Mailpit

Mailpit's image is pinned by tag and digest in [the AppHost](../../../apps/app-host/AppHost.cs) and [MailpitFixture](../../../libs/email-smtp-tests/MailpitFixture.cs). Update them together, and [a test](../../../tools/commands/src/mailpit-version-pins.test.ts) fails if they differ.
