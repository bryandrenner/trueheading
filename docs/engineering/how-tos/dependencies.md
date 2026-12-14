# Dependencies

How to add and upgrade the repository's tools, packages, and pinned images. Where a version is pinned in more than one place, a `*-version-pins.test.ts` test in [tools/commands/config-tests/](../../../tools/commands/config-tests) fails, naming each place, until they agree. So run `nx check-config commands` after moving a pin.

## Upgrade within the allowed ranges

```sh
mise upgrade-deps
```

Then review what changed in Git, and run `mise verify`.

- npm packages move within the ranges in each `package.json`. A package pinned to an exact version, such as Prettier or Nx, doesn't move.
- NuGet packages move to the newest version in their major version. A version in [Directory.Packages.props](../../../Directory.Packages.props) is a minimum, which NuGet resolves to exactly, so it acts as a pin until this command changes it.
- Aspire's, ASP.NET Core's, and EF Core's packages are held, since each moves with something else, as [Upgrade .NET, Aspire, or EF Core](#upgrade-net-aspire-or-ef-core) describes. The `upgrade-deps` task, in [mise.toml](../../../mise.toml), lists them, and ends by naming each that has a newer version.

`mise show-outdated-deps` lists what has a newer version, including past the allowed ranges, and `mise audit-deps` lists the known vulnerabilities. Neither changes anything. In `CI=true mise verify`, the `scan-dependencies` target fails on a vulnerability.

## Add a workstation tool

If mise can install it, add it at its major version to `[tools]` in [mise.toml](../../../mise.toml), such as `sops = "3"`, then run `mise lock`, which locks the newest version within that major in [mise.lock](../../../mise.lock). Otherwise, as with Podman:

1. Check for its command in [check-workstation.ts](../../../tools/commands/src/check-workstation.ts), if containers need it, or in `LOCAL_TOOLS` in [check-deploy-env.ts](../../../tools/commands/src/check-deploy-env.ts), if only deploying needs it, and add a case to the tests beside it.
1. Add it to [Workstation prerequisites](../../../CONTRIBUTING.md#workstation-prerequisites).

## Upgrade a tool that mise installs

1. Run `mise lock <tool>@<version>`, such as `mise lock opentofu@1.13.11`. It locks that exact version in [mise.lock](../../../mise.lock), with each platform's download and checksum. If the version is outside the major version in [mise.toml](../../../mise.toml), it updates that too.
1. Commit mise.lock, and mise.toml if it changed.

To upgrade mise itself, update `version` in [the setup action](../../../.github/actions/setup/action.yml), and `min_version` in [mise.toml](../../../mise.toml), together. Then run `mise lock`, since a newer mise can write a lockfile that an older one can't read.

## Upgrade Node or npm

1. Run `mise lock node@<version>`, as for [any tool that mise installs](#upgrade-a-tool-that-mise-installs).
1. Update `devEngines` in [package.json](../../../package.json): the `runtime` floor to this Node, and the `packageManager` floor to the npm version that it includes. Then run `npm install`.
1. Update the tag and digest of each image with a Node base.

## Upgrade .NET, Aspire, or EF Core

- **The .NET SDK:** update [global.json](../../../global.json), which mise reads too, and run `mise lock`.
- **Aspire:** update `Aspire.AppHost.Sdk` in [the AppHost's project file](../../../apps/app-host/B2cStarter.AppHost.csproj), and every `Aspire.*` package in [Directory.Packages.props](../../../Directory.Packages.props), together.
- **The .NET runtime:** update the tag and digest of both base images in [Directory.Build.props](../../../Directory.Build.props), and the packages that the `upgrade-deps` task, in [mise.toml](../../../mise.toml), lists as `runtime`, together, so that the packages and the runtime they ship on stay at one patch. The `-extra` variant, which has ICU, has a digest of its own.
- **EF Core:** update every `Microsoft.EntityFrameworkCore.*` package, and `dotnet-ef` in [dotnet-tools.json](../../../dotnet-tools.json), together.

## Upgrade PostgreSQL or Mailpit

Update the image's tag and digest, together, in [PinnedImages.cs](../../../apps/app-host/PinnedImages.cs), which the AppHost and the tests share. PostgreSQL's major version is also in [dev.tfvars](../../../infra/database/dev.tfvars), for RDS.

## Add or update a NuGet package

1. Set its version with a `PackageVersion` item in [Directory.Packages.props](../../../Directory.Packages.props).
1. Reference it, without a version, with a `PackageReference` item in each project that uses it.
1. Run `mise prep-deps`, which updates each affected project's `packages.lock.json`. Commit them with the change, since `mise verify` and CI fail on a stale lockfile.

## Upgrade Nx

```sh
nx migrate latest
nx migrate --run-migrations
```

Nx and its plugins move together, and only this way, since a new version may need its migrations. So `package.json` pins them all to one exact version. See [Nx's guide to updating dependencies](https://nx.dev/docs/features/automate-updating-dependencies).

## Override or pin a dependency

When a dependency depends on a version that's vulnerable, or that conflicts with ours, and no version of the dependency fixes that, force the version it gets:

- **npm:** add an entry to `overrides`, in [package.json](../../../package.json), scoped to the dependency, such as `"svgo": { "css-what": "^8.1.0" }`, and run `npm install`.
- **NuGet:** add a `PackageVersion` for the package to [Directory.Packages.props](../../../Directory.Packages.props), though no project references it, and run `mise verify`. `CentralPackageTransitivePinningEnabled` makes every project resolve it at that version, which is a transitive pin.

Then record it in [dependency-overrides.toml](../../../dependency-overrides.toml), with why, what upstream change makes it unnecessary, and a `reviewBy` date, such as a month ahead. `nx check-dependency-exceptions workspace`, which `mise verify` runs, fails if an override or a transitive pin isn't recorded there.

A package that's pinned to keep it in step with others, rather than to work around them, as EF Core's are, isn't an exception. Reference it from the projects that need it, as the database libraries reference `Microsoft.EntityFrameworkCore.Relational`.

## Review an override, a pin, or an ignored vulnerability

On its `reviewBy` date, or an ignored vulnerability's `ignoreUntil` date, in [osv-scanner.toml](../../../osv-scanner.toml), `nx check-dependency-reviews workspace` fails, and names it. CI runs it, and so does `CI=true mise verify`, but plain `mise verify` doesn't, so that a date alone never fails a change that's unrelated, or an older commit. Then:

1. Check whether its `removeOnce`, or the ignore's `reason`, still holds, such as with `npm view <parent> dependencies` or `mise show-outdated-deps`.
1. If upstream has caught up, upgrade the dependency, then remove the override, pin, or ignore, with its entry. `mise audit-deps`, and `CI=true mise verify`'s scans, confirm that nothing vulnerable is left.
1. Otherwise, set a later date, such as a month ahead, and update the reason if it has changed.

## Respond to an install script warning

npm runs a package's install scripts only if `allowScripts`, in `package.json`, allows them, and warns about any it doesn't cover. Run `npm install-scripts ls` to review them. Then allow or deny each in `allowScripts`, and say why in the commit. Deny a script that the package works without, such as one that only rebuilds or checks a prebuilt binary, as `fsevents`' and `esbuild`'s do, or Nx's, which only updates the Nx Cloud client.

## Upgrade a formatter

Prettier and CSharpier change how they format in each release, so each is pinned exactly. Upgrade one, and reformat every file, in a commit of its own, so that later changes don't pick up unrelated formatting:

```sh
npm install --save-dev --save-exact prettier@latest
dotnet tool update --local csharpier
mise format
```

## Upgrade PostgreSQL or Mailpit

Each image is pinned by tag and digest, in [the AppHost](../../../apps/app-host/AppHost.cs), and in the test fixtures that run it. Search the repository for the current tag, and update every match together. For PostgreSQL, also update `postgres_major_version` in [infra/database/dev.tfvars](../../../infra/database/dev.tfvars).

A new PostgreSQL major version can't read the old one's data, so then [rebuild the local databases](../../../CONTRIBUTING.md#rebuild-the-local-databases).
