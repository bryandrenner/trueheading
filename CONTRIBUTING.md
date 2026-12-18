# Contributing

<!-- Agents start from AGENTS.md, which points here. Keep instructions for contributors here, not in agent instruction files. -->

This guide gets you from a fresh clone to running, checking, and changing Trueheading. It's for every contributor, human or agent. The setup is tuned for macOS and Visual Studio Code. It should work on common Linux distributions too, but only macOS is tested. Setup that's the same in every repository is in the [dev handbook](https://github.com/bryandrenner/dev-handbook), which the steps below link to.

## Workstation prerequisites

1. Set up mise, as the handbook's [mise workstation setup guide](https://github.com/bryandrenner/dev-handbook/blob/main/handbook/engineering/technologies/mise/workstation-setup.md) describes, including the shims for non-interactive shells.

   mise installs every other tool at the version that [mise.toml](mise.toml) pins, and the .NET SDK at the version in [global.json](global.json). Put nothing that provides the same tools, such as nvm's Node, ahead of mise on your `PATH`.

1. Install [Podman](https://podman.io/docs/installation), which runs the local databases, Mailpit, and the slower checks in containers. On macOS, give its machine at least 4 GiB of memory, since some checks run out of memory with less, without saying why:

   ```sh
   podman machine init --memory 4096
   ```

   The database, SMTP, and .NET image tests use [Testcontainers](https://dotnet.testcontainers.org/), which looks for Docker's API. If they can't find a Docker endpoint, run `sudo podman-mac-helper install` on macOS, or point `DOCKER_HOST` at Podman's socket in your shell's profile:

   ```sh
   export DOCKER_HOST="unix://$(podman machine inspect --format '{{.ConnectionInfo.PodmanSocket.Path}}')"
   ```

   On Linux, skip the machine, run `systemctl --user enable --now podman.socket`, and use `unix://$XDG_RUNTIME_DIR/podman/podman.sock`. To use Docker Engine instead, put a `podman` symlink to [tools/podman-on-docker.sh](tools/podman-on-docker.sh) on your `PATH`.

1. If you'll deploy, also follow [Get operator access](docs/engineering/how-tos/deploying.md#get-operator-access). You don't need it to run, check, or change the product.

## Post-clone setup

1. Follow the handbook's [mise post-clone steps](https://github.com/bryandrenner/dev-handbook/blob/main/handbook/engineering/technologies/mise/post-clone-steps.md). They set up this repository's VS Code profile, and trust `mise.toml`. Install the extensions that VS Code recommends.
1. Get the repository ready:

   ```sh
   mise prep
   ```

   This installs the tools and dependencies, trusts the HTTPS development certificate, which on macOS asks for your password once, and starts Podman's machine. It stops at anything that needs you, and says what to do.

   > [!NOTE]
   >
   > If installing .NET fails with `Permission denied` on a folder such as `/usr/local/share/dotnet/.mise-dotnet-shared`, your shell's `DOTNET_ROOT` names a .NET that was installed another way, and mise installs into that folder unless told otherwise. Point mise at its own folder, then run `mise prep` again:
   >
   > ```sh
   > mise settings set dotnet.dotnet_root ~/.local/share/mise/dotnet-root
   > ```

1. Point C# Dev Kit at mise's .NET. It follows mise's `dotnet` shim to the `mise` binary, so it reports that no .NET SDK is installed. Don't use its **Install .NET SDK** button. Instead, add the path that `mise which dotnet` prints to this repository's VS Code profile, then reload the window:

   ```jsonc
   "dotnet.projectSdkPath": "/Users/<you>/.local/share/mise/dotnet-root/dotnet"
   ```

## Daily workflow

Run `mise prep` at the start of each day, and after pulling or switching commits. It's safe to rerun, and skips what's already done. If it changes a lockfile, commit the change.

## Run the product locally

```sh
mise start
```

This starts PostgreSQL and Mailpit in containers, migrates and seeds the databases, then starts every host, and reloads them when files change. It prints the URL of the Aspire dashboard, which links to each host, and shows their logs, traces, and metrics. Press Ctrl+C to stop everything.

To debug instead, run the **app-host** configuration from VS Code's **Run and Debug** view.

Only `mise check`, `mise test`, and `mise verify` show Nx's terminal UI, which stays open until you press `q`. Set `NX_TUI=false` to skip it. Any other Nx command prints its output plainly, and sends your keys straight through, such as to answer a confirmation, or Ctrl+R to restart `dotnet watch`. Add `--tui` to an `nx` command to show the terminal UI.

### Sign in as a demo user

`mise start` seeds three demo users, each ready to use the product, with a team full of BusinessItems and their subitems:

- `amara@example.test`
- `kenji@example.test`
- `lucia@example.test`

Open the web client from the Aspire dashboard, and continue with a demo user's email. Then open Mailpit's inbox, from the dashboard, or at <http://localhost:8025> in the first clone, and use the email's link or code. Every email the hosts send goes to Mailpit. [DemoDataSet.cs](apps/db-seeder/DataSets/DemoDataSet.cs) defines the demo data.

To put back demo data that you've changed, while `mise start` runs:

```sh
mise seed-db
```

### Demo walkthrough

To demo the product, sign in as Amara, then open **Business items**. Each step shows an outcome of the local epics, using records that the demo data already holds:

1. **Find business items.** Sort the list by a column's heading, and filter it from **Filters**, such as by tier. Choose, resize, and reset its columns from **Columns**. The view stays as you leave it when you reload the page.
1. **Add and edit.** Choose **Add a business item**, save it, then choose **Edit**. Open the Aurora desk lamp, and choose **Add a subitem**. The item's page lists its subitems, by month.
1. **Save drafts.** Check **Save as a draft**, to save an item with empty fields. **Drafts**, beside the list's heading, lists the drafts apart, such as the next version of the Basil grow kit, which shares the finished one's canonical ID.
1. **Resolve a conflict.** Open the Cedar garden bench in two tabs, and choose **Edit** in each. Save in one, then in the other, which says where the item changed, and offers **Reload** or **Overwrite**.
1. **Trash and restore.** Choose **Delete** on an item, then **Undo** in the message that follows. **Trash**, beside the list's heading, lists what's deleted. Open the Juniper wall shelf there, and choose **Restore**, which is refused, since the Cedar garden bench has its rank now. Then choose **Restore as a draft**. The Hazel storage crate, in the trash, shows its subitems, which can't be changed until it's restored. Each item's subitems have **Drafts** and **Trash** of their own, beside their heading, such as the Aurora desk lamp's Early March batch, which also restores only as a draft.
1. **Change account settings.** Sign in as Kenji in a private window, since a browser holds one user's session. Choose **Account settings** from the menu under his name, at the top right, and change his display name. Then choose **Change email**, and use the code or link that Mailpit shows for the new address. Using Kenji keeps Amara's account as this walkthrough describes it.

To return to the demo data afterwards, [rebuild the local databases](#rebuild-the-local-databases).

### Rebuild the local databases

To start over with only the demo data, stop `mise start`, then:

```sh
mise drop-db
mise start
```

This rebuilds only this clone's databases. Do this too if the DB migrator fails with `password authentication failed`.

### Run another clone beside this one

To try a branch, or a fresh clone, without stopping this one, clone the repository into another folder, and follow [Post-clone setup](#post-clone-setup) there. `mise prep` gives each clone on the workstation a slot, from 0 to 9, which it keeps in the clone's `clone.local.json`. Each slot after 0 adds 10 to every port that `mise start` fixes, so the second clone's web client is at <https://localhost:7210>, and its Mailpit at <http://localhost:8035>. Each clone has its own databases too, which `mise drop-db` and `mise seed-db` change without touching another's. `mise start` prints the clone's dashboard URL, which links to the rest.

Open each clone's web client in its own browser profile, or in a private window. A browser shares its `localhost` cookies across ports, so signing in to one clone would sign you out of the other.

## Common commands

| To | Across the repository | For one project |
| --- | --- | --- |
| Run the fast checks and tests, often | `mise verify` |  |
| Run everything CI runs, before pushing | `CI=true mise verify` |  |
| Check that files are formatted, links resolve, and code type-checks, lints, and builds | `mise check` | `nx typecheck <project>`, `nx build <project>` |
| Run the fast tests | `mise test` | `nx test <project>` |
| Format every file | `mise format` |  |
| Show outdated dependencies | `mise show-outdated-deps` |  |
| Show dependencies with known vulnerabilities | `mise audit-deps` |  |
| Upgrade dependencies within their allowed ranges | `mise upgrade-deps` |  |
| Delete build output, and clear the Nx cache | `mise clean` |  |
| Also delete every fetched dependency, to start over | `mise nuke`, then `mise prep` |  |

`mise check` and `mise verify` fail on any warning. `CI=true mise verify` adds the slow checks and tests, which need Podman or a browser. It's the check to run before you push, since [no CI run follows](README.md#status). The `[vars]` in [mise.toml](mise.toml) list the Nx targets that each command runs, and [Checks and tests](docs/engineering/how-tos/checks-and-tests.md) says how to run one on its own.

You rarely need `mise format`: your editor and the commit hook format what you change. A commit made without the hook may need it, and `mise check` says so.

### Command naming

Commands are named as the dev handbook's [dev commands standard](https://github.com/bryandrenner/dev-handbook/blob/main/handbook/engineering/topics/dev-commands.md) names them. For example, `check` runs static analysis, `test` runs automated tests, and `verify` runs both. A command that acts on the repository as a whole is a mise task, `mise <task>`. A command that acts on one project is an Nx target, `nx <target> <project>`. With `CI=true`, commands never prompt, and some are stricter, as the standard describes.

To find commands:

```sh
mise tasks
nx show projects
nx show project <project>
```

`mise <task> --help` shows a task's options.

## Codebase map

| Path | What's there |
| --- | --- |
| [apps/](apps) | The deployables, their test projects, and the Aspire AppHost, in [apps/app-host/](apps/app-host), which runs everything locally. One folder per Nx project, named for it. |
| [libs/](libs) | Libraries that the apps share, laid out the same way |
| [infra/](infra) | OpenTofu configurations that the deployables share. What only one deployable needs is in an `infra/` folder beside its code. All of it is dormant for now: see [What's deployed](docs/engineering/how-tos/deploying.md#whats-deployed). |
| [envs/](envs) | Each deploy environment's settings and encrypted secrets, which are dormant for now too. See [Deploying](docs/engineering/how-tos/deploying.md). |
| [tools/](tools) | Scripts behind the Nx targets and mise tasks. [tools/commands/](tools/commands) holds the TypeScript scripts, and their tests, and the tests of the repository's configuration. |
| [docs/](docs) | Product and engineering docs. See [Docs](#docs). |
| [mise.toml](mise.toml) | The pinned tools, and the mise tasks |
| [nx.json](nx.json), [project.json](project.json) | Nx's settings, and the checks that cover the whole repository |
| [B2cStarter.slnx](B2cStarter.slnx), [Directory.Build.props](Directory.Build.props), [Directory.Packages.props](Directory.Packages.props) | The .NET solution, its build settings, and its package versions |
| [BannedSymbols.txt](BannedSymbols.txt) | .NET APIs that fail the build, each with what to use instead |

The deployables:

| Deployable | Nx projects | What it is |
| --- | --- | --- |
| API | `api` | The product's HTTP API. Its OpenAPI documents, in [apps/api/openapi/](apps/api/openapi), describe its operations. |
| Identity | `identity`, `identity-spa` | The OIDC provider, and its sign-in UI |
| Web client | `web-client`, `web-client-spa` | The end-user GUI: a backend for frontend (BFF), and the React SPA it serves |
| Public website | `public-website` | The product's public face, built with Astro |
| DB migrator | `db-migrator` | Applies the database migrations, then exits |
| DB seeder | `db-seeder` | Seeds the demo data, on workstations only |

The libraries, each with its test projects beside it, such as `email-tests` and `email-smtp-tests`:

| Library | Used by | What it holds |
| --- | --- | --- |
| [api-client](libs/api-client) | The web client's SPA | Typed clients for the API's public and internal operations, generated from its OpenAPI documents |
| [browser-testing](libs/browser-testing) | The SPAs, ui, and the end-to-end tests | The Vitest projects that run unit and component tests, and the accessibility check that browser tests share |
| [database](libs/database) | API, DB migrator, DB seeder | The product's entities, such as users, teams, and BusinessItems, the rules that their values obey, tenancy, and the product database's migrations |
| [email](libs/email) | Identity | Rendering an email from its Razor template, in a shared layout, and sending it through SMTP |
| [host-testing](libs/host-testing) | The .NET hosts' component and database tests, and those of the libraries that a host is built on | `HostFactory`, which hosts a deployable in a test, and what those tests share, such as `ProblemReader` and `StandInSpaBuild` |
| [identity-store](libs/identity-store) | Identity, DB migrator, DB seeder | The identity host's database: its identities, pending sign-ins and email changes, OIDC clients and tokens, and migrations |
| [image-testing](libs/image-testing) | The .NET image tests | `DeployableImage`, which runs a deployable's image through Testcontainers, and reports its output if it never gets ready |
| [postgres-testing](libs/postgres-testing) | The .NET database tests | `PostgresServer`, which runs PostgreSQL once for a test project, and gives each test a migrated database of its own |
| [service-defaults](libs/service-defaults) | Every .NET deployable | What each one sets up the same way: telemetry, health checks, problem details, security headers, and options validated at startup |
| [spa-hosting](libs/spa-hosting) | Identity, web client | Serving a host's SPA, from its build, or from Vite's dev server in Development |
| [ui](libs/ui) | The SPAs, public website | The React components, with their Storybook stories, and the design tokens that give every GUI its look |

[README.md](README.md) defines the domain's terms, such as user, team, and membership. BusinessItems are the exemplar entity, and subitems the exemplar child: copy them when you add one, as [Add a business entity](docs/engineering/how-tos/business-entities.md) describes.

## Making a change

1. Know who the change is for, and the scenarios that show it's done.
1. Follow the [conventions](docs/engineering/conventions.md), and copy the nearest existing example.
1. Add tests at the right level. The [conventions](docs/engineering/conventions.md#tests) list the kinds of test, and [Checks and tests](docs/engineering/how-tos/checks-and-tests.md) says how to run each.
1. Run `mise verify` as you go, and `CI=true mise verify` before you push.
1. Commit. The commit hook formats the files you've staged.
1. Push to `main`. While one developer builds the repository, changes go straight to `main`, without pull requests.

### Docs

Each kind of fact has one home. Link to it rather than restating it.

| Fact | Home |
| --- | --- |
| What the product is, how much of it is built, what's true only for now, and its domain terms | [README.md](README.md) |
| Getting started, and everyday commands | This guide |
| How to write code here: projects, hosts, API operations, the database, SPAs, email, tests, and mise tasks | [Conventions](docs/engineering/conventions.md) |
| How to do a less common task | The [guides](#guides) |
| Which tools we use, and why, and the decisions at one-way doors, such as names, hostnames, identifiers, and errors | The [technical spec](docs/engineering/technical-spec.md) |
| The principles the code leans on, and how to weigh a trade-off | The [engineering principles](docs/engineering/engineering-principles.md). Start with its [In this repository](docs/engineering/engineering-principles.md#in-this-repository). |
| Known shortcomings, to revisit | [Debt](docs/engineering/debt.md) |

Update the docs when a change alters how to set up, run, check, or deploy, or changes a convention or a recorded decision. Explain how code works in the code itself, through its names, its types, and a comment where the reason isn't obvious, rather than in the docs. Don't repeat what `mise tasks`, `--help`, or a command's own messages already say.

Write each paragraph on one line. Prettier joins a paragraph's lines, which keeps a wide table compact. So put a blank `>` line after an alert's marker, such as `> [!NOTE]`, or Prettier joins the marker to the text, and GitHub shows a plain quote.

## Merging from B2C Starter

Trueheading is forked from [B2C Starter](https://github.com/bryandrenner/b2c-starter), and merges its improvements from the `upstream` remote. B2C Starter's names stay in the code until those merges stop, as the [debt](docs/engineering/debt.md#the-code-and-inherited-docs-still-say-b2c-starter) says.

1. Once per clone, so that a mistaken push can't send Trueheading to B2C Starter: `git remote set-url --push upstream DISABLED`.
1. Run `tools/merge-upstream.sh`. It merges `upstream/main`, and keeps deleted the B2C Starter docs that Trueheading deleted.
1. Resolve any conflicts. Expect them in README.md, this guide, AGENTS.md, and the technical spec: keep upstream's new facts, without B2C Starter's epics and stories.
1. Run `CI=true mise verify`, then `git commit` and `git push origin main`.

Merge, rather than rebase or squash: each merge commit moves the merge base forward, so a conflict you've resolved doesn't come back. If a merge goes wrong, `git merge --abort` undoes it while it's open, and `git reset --hard ORIG_HEAD` after its commit, until you push.

## Troubleshooting

- **A check dies with no error of its own, or Podman runs out of memory.** Give the Podman machine at least 4 GiB: `podman machine stop`, `podman machine set --memory 4096`, then `podman machine start`.
- **The browser warns about the HTTPS development certificate, or `mise start` stops at `check-host`.** `mise prep` couldn't trust the certificate. Run `mise prep-host`, or follow Microsoft's [guide to trusting it](https://learn.microsoft.com/aspnet/core/security/enforcing-ssl#trust-the-aspnet-core-https-development-certificate).
- **A cached result looks stale.** Run `nx reset`, which clears the Nx cache and stops its daemon.
- **Something's broken in a way you can't explain.** Run `mise nuke`, then `mise prep`. `mise nuke` lists the ignored files it leaves, such as `.env`, for you to delete if you choose.

## Guides

| Guide | Read it when you're |
| --- | --- |
| [Local development](docs/engineering/how-tos/local-development.md) | working on one deployable or library, running a host without the AppHost, sending an email, changing the API's contract, or adding a database migration |
| [Add a business entity](docs/engineering/how-tos/business-entities.md) | adding a business entity, or a child of one, through every layer, with its demo data and its tests |
| [Checks and tests](docs/engineering/how-tos/checks-and-tests.md) | running one check or test suite on its own, building and scanning a deployable's image, or handling a scanner's finding |
| [Dependencies](docs/engineering/how-tos/dependencies.md) | adding or upgrading a tool, package, or pinned image |
| [Reskinning](docs/engineering/how-tos/reskinning.md) | changing the GUIs' look, such as colours, fonts, the favicon, or icons |
| [Cloud sessions](docs/engineering/how-tos/cloud-sessions.md) | changing how a Claude Code on the web session is set up |
| [Deploying](docs/engineering/how-tos/deploying.md) | getting operator access, or working on deploy environments, secrets, the CI or deploy workflows, or publishing and rolling out by hand |
| [Infrastructure](docs/engineering/how-tos/infrastructure.md) | adding to, changing, checking, applying, or tearing down an environment's infrastructure, in `infra/`, other than the bootstrap, or in a deployable's `infra/` folder |
| [Bootstrap](docs/engineering/how-tos/bootstrap.md) | changing `infra/bootstrap/`, or the deploy role's permissions, or preparing an environment's AWS account |
