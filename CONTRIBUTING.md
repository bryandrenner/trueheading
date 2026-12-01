# Contributing

This document is for every contributor, human or agent. Agents start from [AGENTS.md](AGENTS.md), which points here, so keep instructions in this document rather than in agent instruction files.

- [Quick start](#quick-start)
  - [One-time workstation setup](#one-time-workstation-setup)
  - [After cloning, and at the start of each day](#after-cloning-and-at-the-start-of-each-day)
  - [After switching to a different commit](#after-switching-to-a-different-commit)
  - [Cloud agent sessions](#cloud-agent-sessions)
- [Common tasks](#common-tasks)
- [Deployables](#deployables)
- [Instances](#instances)
- [Codebase tour](#codebase-tour)
- [Target environment](#target-environment)
- [Secrets](#secrets)
- [Continuous integration](#continuous-integration)
  - [One-time repository setup](#one-time-repository-setup)
- [Uncommon Tasks](#uncommon-tasks)

## Quick start

### One-time workstation setup

This repository's dev setup is tuned for macOS, Bash, and Visual Studio Code. It's meant to work on common Linux distributions too, but only macOS is tested, through use, so expect rough edges on Linux. It is likely compatible, though less convenient, with other OSes and editors.

1. **Install mise.**

   [mise](https://mise.jdx.dev/) installs the repository's other tools, at the exact versions in [mise.toml](mise.toml), and the .NET SDK at the version in [global.json](global.json). [mise.lock](mise.lock) records each one's download and checksum, so every workstation, CI, and cloud session runs the same ones. Install mise as [mise's guide](https://mise.jdx.dev/getting-started.html) describes, such as with [Homebrew](https://brew.sh). If it's older than `min_version` in `mise.toml`, mise says so, and `mise self-update`, or your package manager, upgrades it:

   ```sh
   brew install mise
   ```

   Then activate it in your shell's profile, so that, in the repository, your shell runs the versions it pins. For Bash, add this to `~/.bashrc`, and start a new shell:

   ```sh
   eval "$(mise activate bash)"
   ```

   For another shell, see [mise's guide to activation](https://mise.jdx.dev/getting-started.html#activate-mise). Activation also puts the repository's `node_modules/.bin` on the `PATH`, so that `nx` runs the repository's own Nx, and VS Code, started from that shell, runs the same tools. If you'd rather use mise's shims, as an IDE started some other way needs, see [mise's guide to shims](https://mise.jdx.dev/dev-tools/shims.html).

2. **Install the pinned tools.**

   From the repository's root:

   ```sh
   mise trust
   mise install
   ```

   mise asks you to trust `mise.toml` once, since it sets environment variables. This installs Node, the .NET SDK, [OpenTofu](https://opentofu.org/), the [AWS CLI](https://aws.amazon.com/cli/), [SOPS](https://getsops.io/docs/), and the [GitHub CLI](https://cli.github.com/). The last three are only for deploying, [secrets](#secrets), and rolling out `main` by hand.

   `mise.toml` also holds the commands that check your workstation and get the repository ready, as [mise tasks](https://mise.jdx.dev/tasks/). Run one with `mise <task>`, such as `mise prep`. `mise tasks` lists them, and `mise <task> --help` shows a task's options. Before a task runs, mise installs any pinned tool that's missing.

3. **Install Podman.**

   [Podman](https://podman.io/docs/installation) runs PostgreSQL and Mailpit for `mise start`, and the security scanners and OpenTofu checks for `CI=true mise verify`, in containers. mise doesn't install it, since it needs a virtual machine on macOS, and a system service on Linux, so install it however you like, such as with Homebrew.

   On macOS, Podman runs containers in a virtual machine, which needs at least 4 GiB of memory. `CI=true mise verify` runs several containers at once, and the OpenTofu checks run out of memory in the default 2 GiB. A check killed this way fails with no error of its own. Create the machine with enough:

   ```sh
   podman machine init --memory 4096
   ```

   On Linux, Podman runs containers without a virtual machine, so skip that step.

   [Testcontainers](https://dotnet.testcontainers.org/), which the database tests and the email library's SMTP tests use, looks for Docker's API rather than the `podman` command. If those tests fail to find a Docker endpoint, point it at Podman's socket, in your shell's profile:

   ```sh
   export DOCKER_HOST="unix://$(podman machine inspect --format '{{.ConnectionInfo.PodmanSocket.Path}}')"
   ```

   On Linux, run `systemctl --user enable --now podman.socket`, and use `unix://$XDG_RUNTIME_DIR/podman/podman.sock`. On macOS, `sudo podman-mac-helper install` instead sets up the socket that Testcontainers looks for by default.

   If you use Docker Engine instead, put a `podman` symlink to [tools/podman-on-docker.sh](tools/podman-on-docker.sh) on your `PATH`. It passes each command to Docker, and translates the few Podman options that the repository uses and Docker lacks. If `SSL_CERT_FILE` names a CA bundle, such as one that trusts a proxy that intercepts TLS, it gives containers that bundle too. A shell alias isn't enough, since Nx runs commands in a non-interactive shell.

4. **Check the workstation.**

   ```sh
   mise machine-check
   ```

   This reports as a problem mise or Podman being unavailable, mise not trusting `mise.toml`, a pinned tool that mise hasn't installed, and a pinned tool's command that the `PATH` finds somewhere other than mise, such as a Node from nvm, or an OpenTofu from Homebrew, ahead of mise's. On macOS, it also reports a Podman machine that's missing or has too little memory. Each problem names the command that fixes it, such as `mise install`. It exits nonzero if it finds a problem. To print only problems, add `--quiet`. The tools that only deploying needs are checked by `ops-check` too, as [Target environment](#target-environment) describes.

   It changes nothing, so it's safe to rerun. `build`, `restore`, and `package` run it first too, as an Nx task, which prints only problems.

5. **Trust the HTTPS development certificate.**

   The Aspire dashboard, and the hosts it starts, serve HTTPS on `localhost` with the .NET development certificate. Create it and trust it once per workstation:

   ```sh
   mise repo-wire
   ```

   This runs `mise machine-check --quiet` first, and stops if that finds a problem. If the certificate isn't trusted yet, on macOS it asks for your password, to add the certificate to your login keychain. It's safe to rerun, and says when the certificate is already trusted. If it can't trust the certificate, it prints a warning, which doesn't affect its exit code. To print nothing when the certificate is already trusted, add `--quiet`. If you skip this step on macOS, `mise start` stops at `repo-check`, which names `mise repo-wire`. See Microsoft's [guide to trusting the certificate](https://learn.microsoft.com/aspnet/core/security/enforcing-ssl#trust-the-aspnet-core-https-development-certificate).

6. **Install the recommended VS Code extensions,** when VS Code offers them. They're listed in [.vscode/extensions.json](.vscode/extensions.json).

7. **If you'll run commands that need secrets, set up SOPS.** See [Secrets](#secrets).

### After cloning, and at the start of each day

```sh
mise prep
```

This runs `mise catchup`, `mise repo-wire`, and `mise session-up`, each of which checks the workstation first, and stops if it finds a problem. `mise catchup` comes first so that an incompatible Node stops it before anything asks you to sign in. It's safe to rerun, and skips what's already done.

`mise session-up` starts the Podman machine (macOS only), and selects the `dev` [target environment](#target-environment) if none is selected, which it says loudly, even with `--quiet`. If you've set up that environment's `workstation-config.yaml`, and your session has expired, it also signs you in to its AWS profile, which opens your browser, and says how to set `AWS_PROFILE`, unless your shell already has that profile. Otherwise, to print nothing when everything is already up, add `--quiet`.

To run AWS CLI commands yourself, use `mise aws`, which runs them from the repository's root, with `AWS_PROFILE` set to the target environment's AWS profile. Or set `AWS_PROFILE`, and run the AWS CLI directly:

```sh
mise aws sts get-caller-identity
export AWS_PROFILE=b2c-starter-dev
```

### After switching to a different commit

```sh
mise catchup
```

Like every task, this first installs any tool whose pin in `mise.toml`, `mise.lock`, or `global.json` changed, and mise's shell activation then selects the pinned versions on its own, at your next prompt. Then it runs `mise deps-restore`, which runs `npm install`, which also installs the commit hook, then `dotnet tool restore`, which installs the .NET tools in [dotnet-tools.json](dotnet-tools.json), such as CSharpier, which the commit hook runs, then `dotnet restore`. To print nothing when everything is already installed, add `--quiet`.

It stops first, before installing anything, if `mise machine-check` finds a problem, such as a pinned tool's command that the `PATH` finds somewhere other than mise, and npm stops too if the active Node is incompatible with `engines` in [package.json](package.json). It installs what the lockfiles record, and changes a lockfile only when a project file no longer matches it, so commit any change that shows up in `git diff`. CI fails on a stale lockfile.

### Cloud agent sessions

[Claude Code on the web](https://code.claude.com/docs/en/claude-code-on-the-web) runs each session in a cloud VM whose image has Node 22, and none of the repository's other tools. Two scripts close the gap:

- [tools/cloud-setup.sh](tools/cloud-setup.sh) installs mise, at the version that CI's [setup action](.github/actions/setup/action.yml) pins, checking it against its release's checksums, then has mise install what [mise.lock](mise.lock) records, as on a workstation. It points `podman` at the image's Docker Engine, through [tools/podman-on-docker.sh](tools/podman-on-docker.sh), installs TFLint's AWS ruleset, at the version that [infra/.tflint.hcl](infra/.tflint.hcl) pins, from its release's files, checked against the release's checksums, and warms the npm, NuGet, and browser caches.
- [tools/cloud-session-start.sh](tools/cloud-session-start.sh) runs at the start of each session, through the `SessionStart` hook in `.claude/settings.json`. It reruns the setup if `machine-check`, under mise's environment, finds a problem, such as after a pin moves, if the setup's `podman` link is missing or stale, or if TFLint's AWS ruleset isn't installed at the pinned version. Then it gives the session's commands mise's environment, through the file that Claude Code reads before each, so that they run the pinned tools, and `TFLINT_PLUGIN_CACHE`, which has the `tflint` target use the ruleset that the setup installed, starts Docker, and runs `mise catchup --quiet`. Outside a cloud session, it does nothing.

To set up a cloud environment for this repository, edit it from the environment menu in a session's title bar:

1. Under **Setup script**, enter:

   ```sh
   bash b2c-starter/tools/cloud-setup.sh
   ```

   It runs from the directory above the checkout, before each new session. When it finishes within about five minutes, the VM is snapshotted, and later sessions start from the snapshot, with the tools installed.

2. Under **Network access**, choose **Full**. Or choose **Custom**, include the default package managers, and allow `github.com`, `api.github.com`, `release-assets.githubusercontent.com`, `nodejs.org`, `awscli.amazonaws.com`, `dot.net`, `builds.dotnet.microsoft.com`, `ci.dot.net`, `api.nuget.org`, `cdn.playwright.dev`, `playwright.download.prss.microsoft.com`, and `mirror.gcr.io`. If the setup's log names another denied host, allow it too.

3. Leave out AWS credentials, SOPS keys, and `workstation-` files, so that a cloud session can't change an environment. Operators' workstations and the deploy workflow deploy.

Docker Hub rate-limits the VM's shared address, so the setup has Docker pull Docker Hub's images through Google's mirror of it, `mirror.gcr.io`, which serves the same digests.

Two checks in `CI=true mise verify` would fail in a cloud session for reasons outside the repository, so each works around its reason there:

- `tflint` downloads TFLint's AWS ruleset through the GitHub API, which the session's network proxy lets reach only the repositories attached to the session. So the setup installs the ruleset, and `TFLINT_PLUGIN_CACHE` names where, which the `tflint` target mounts, read-only, for `tflint --init` to find, so that it needs no network. Elsewhere, the variable is unset, and `--init` downloads the ruleset into each run's own container.
- `public-website:image-test` can't run the image, since the VM's kernel has no IPv6, and the site's nginx also listens on IPv6, so it exits at once. So its tests skip on any host whose kernel has no IPv6, saying so, and CI runs them.

## Common tasks

**Start the local system:**

```sh
mise start
```

This restores dependencies, checks that the workstation, the checkout, and the session are ready, then builds and starts the Aspire AppHost, which starts PostgreSQL and Mailpit in containers, runs the DB migrator to completion, then the DB seeder, which seeds the [demo users](#common-tasks), and only then starts the hosts that use the database. It starts every host, listed in [Deployables](#deployables), and reloads them when files change. The API starts once the identity host reports healthy, and the web client once the API does. If the DB migrator or the DB seeder fails, neither the API nor the identity host starts, and the dashboard shows its output. It prints the Aspire dashboard's URL, including a login token. The dashboard shows each host's logs, traces, and metrics, and links to each host's URL. Press Ctrl+C to stop everything. If a check fails, it names the fix, such as `mise session-up` when the Podman machine is stopped.

Nx and Aspire have separate jobs here. `mise start` runs `nx start app-host`, so Nx builds what's needed first, and Aspire then starts and supervises the hosts. Every host has its own `start` target, to run alone, so don't run `nx run-many -t start`, which would start each host a second time, beside the AppHost's.

When a command runs more than one Nx task, it uses Nx's terminal UI, which stays open after the tasks finish, so that you can read their output, until you press `q`. The UI holds your keys, such as Ctrl+R to restart in `dotnet watch`. To send them to a task, select it, press Enter to show its output, then press `i`. Ctrl+C then goes to the task too, so stopping everything takes a second Ctrl+C. To skip the UI, so that your keys go straight to the host, pass `--no-tui`, as in `mise start --no-tui` or `npx nx start api --no-tui`.

`dotnet watch` may print `Failed to read '...staticwebassets.development.json'`. It doesn't affect hot reload, and nothing in this repository sets that path.

To debug instead, run the **app-host** configuration in VS Code's **Run and Debug** view, with F5. Ctrl+F5 runs it without debugging. `npx nx debug app-host` says the same, since a shell can't attach a .NET debugger without another tool.

Both check commands run through [Nx](https://nx.dev/docs), the same way locally and in CI. A check whose inputs haven't changed replays its result from the local Nx cache. `npx nx report` shows where the cache is.

**Sign in as a demo user:**

`mise start` seeds these demo users, each of whom has joined, with a personal team, so signing in as one lands on the landing view, without the join step:

| Email                | Name            |
| -------------------- | --------------- |
| `amara@example.test` | Amara Okafor    |
| `kenji@example.test` | Kenji Watanabe  |
| `lucia@example.test` | Lucía Hernández |

Open the web client from the Aspire dashboard, and continue with a demo user's email. Then open Mailpit's inbox, which the dashboard links to, at <http://localhost:8025>, and sign in with the email's link or code. No one can receive email at `example.test`, so the demo users' emails reach only Mailpit. They're defined in [DemoDataSet.cs](apps/db-seeder/DataSets/DemoDataSet.cs), with their BusinessItems, so update this section with it. Each demo user's team has the same four BusinessItems, such as `aurora-lamp`, which the web client shows at `/items/aurora-lamp`.

**Reapply the demo data:**

```sh
mise db-seed
```

While `mise start` runs, this runs the DB seeder again, through the Aspire CLI, and waits until it's done, such as after you've changed a demo user's records, or [a data set](apps/db-seeder/DataSets/IDataSet.cs). Each seeded record has a fixed key, and is upserted, so it puts back what's changed, and adds what's missing, but writes nothing that's already up to date, and leaves every other record alone. It fails if another identity has a demo user's email, such as one created by signing in with it before it was seeded, and names `mise db-reset` as the fix.

**Rebuild the local databases:**

```sh
mise db-reset
```

This deletes the volume that holds the local databases, then starts everything, as `mise start` does, which creates, migrates, and seeds them, so you lose everything but the demo data. Stop `mise start` first, with Ctrl+C, or it refuses, since the databases are in use. It accepts `--no-tui`, as `mise start` does. Run it too if the DB migrator fails with `password authentication failed`, which means that the AppHost's generated password, in its [user secrets](https://learn.microsoft.com/aspnet/core/security/app-secrets), no longer matches the one that the volume was created with. The cross-host tests don't touch this volume: each run gets an empty database of its own.

**Run quick checks:**

These checks run fast and are suitable to run frequently during development.

```sh
mise verify
```

This restores dependencies, then checks that every file parses, and that every Markdown link to a local file or heading resolves, and runs type-checking, linting, and building for every project, and every fast test suite: the unit tests, and the .NET component tests, which host a deployable in memory. They run together in Nx's terminal UI, where you can select a task to read its output. Press `q` to close the UI when they finish. Compiler and analyzer warnings stay warnings, so `CI=true mise verify` can still fail on one.

**Run all checks:**

These checks are more thorough, run more slowly, and are suitable to run before pushing.

```sh
CI=true mise verify
```

This runs everything CI runs, the same way, and needs Podman running, and `mise repo-wire` once. It reinstalls npm packages with `npm ci`, since `CI` is set. This includes the syntax and link checks, type-checking, linting and building that fail on any warning, the unit and component tests, with the .NET tests' coverage, the stories and the web client's component tests, which run in a browser, the database tests, which start PostgreSQL, the email library's SMTP tests, which start Mailpit, the cross-host tests, which start the AppHost, the end-to-end tests, which sign in through every host in a browser, checking that the API's OpenAPI documents and its generated client are committed, building each deployable's image and testing it, and the security scans (see [Uncommon tasks](#uncommon-tasks)). It restores NuGet packages in locked mode, so a stale `packages.lock.json` fails it too.

Format-checking is omitted, because formatting runs automatically on commit.

**Check without testing:**

```sh
npx nx check-syntax workspace
mise validate-links
npx nx run-many -t typecheck build
npx nx run-many -t lint build
```

| Nx targets        | Reports                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| `check-syntax`    | Any file that doesn't parse, through Prettier, `tofu fmt`, CSharpier, and Bash. Formatting aside. |
| `validate-links`  | Any broken Markdown link to a file or heading in the repository, through `remark-validate-links`  |
| `typecheck build` | Type errors, in TypeScript, Astro, and C#                                                         |
| `lint build`      | ESLint's rules and .NET's analyzers, which run only in a build                                    |

`validate-links` covers every `.md` and `.markdown` file that `.gitignore` doesn't exclude, including in hidden folders. It reads the `origin` remote to recognize GitHub URLs to this repository, and checks those as local files, so it fails in a checkout with no `origin`. It doesn't check external URLs, or file paths in plain text or code comments. If it fails in `mise verify`, run `mise validate-links` to print each broken link.

To print each task's warnings, which Nx otherwise hides when a task passes, add `--output-style=static`. A build of the API regenerates its OpenAPI documents (see [Uncommon tasks](#uncommon-tasks)). The checks that need Podman, such as `tflint`, are in `CI=true mise verify`.

**Audit and upgrade dependencies:**

```sh
mise deps-audit
mise deps-upgrade
```

`mise deps-audit` reports security advisories and outdated packages, from npm and NuGet, and changes nothing. It only reports, so it exits zero whatever it finds. The `scan-dependencies` target is what fails CI on an advisory.

`mise deps-upgrade` upgrades to the latest versions allowed, and updates the lockfiles, so review what changed in git and run `mise verify`. To move past what's allowed, such as to a new major version, change the version by hand, as [Uncommon tasks](#uncommon-tasks) describes.

- **npm's packages** move within the ranges in each `package.json`, such as `^10.0.1`. A package pinned to one exact version doesn't move, such as Prettier, or Nx and its plugins.
- **.NET's packages** move to the newest version in their major version, which matches `^`. A version in [Directory.Packages.props](Directory.Packages.props) is a minimum that NuGet resolves to itself, so it behaves as a pin until this changes it. .NET has no command for this, so [a script](tools/commands/src/dotnet-deps-upgrade.ts) does it.
- **Some .NET packages are held**, and the command says so when one has a newer version. Aspire's move with the Aspire SDK, and ASP.NET Core's move with the API's base image, as [Upgrade .NET or Aspire](#uncommon-tasks) describes.
- **CSharpier** doesn't move, since it's pinned exactly in [dotnet-tools.json](dotnet-tools.json), for the same reason as Prettier.

**Check that the checkout and the session are ready:**

```sh
npx nx repo-check commands
npx nx session-check commands
```

Each changes nothing, and each problem it reports names its fix, with a nonzero exit code. `repo-check` reports an untrusted HTTPS development certificate, though only on macOS, as off macOS `mise repo-wire` may be unable to fix that, and everything still runs. `session-check` reports a container runtime that isn't running.

**Stop the session:**

```sh
mise session-down
```

This stops the Podman machine, which ends the containers in it. It's safe to rerun, and does nothing on Linux, where Podman has no machine. It doesn't sign you out of AWS.

**Delete build output and clear caches:**

```sh
mise clean
```

This runs each project's `clean` Nx target, then `nx reset`, which clears the Nx cache and stops its daemon. It never deletes installed packages, the files in `envs/`, your notes in `.local/`, or OpenTofu's state or `.terraform/` folders. If Nx isn't installed, it fails, so run `mise deps-restore` first. It deletes each project's `obj/`, so the next command that builds restores .NET's packages again.

**Clear the Nx cache alone:**

```sh
npx nx reset
```

This also stops the Nx daemon. Use it when a cached result looks stale.

## Deployables

| Deployable         | Nx project       | Image                        | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------ | ---------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **API**            | `api`            | `b2c-starter-api`            | The product's HTTP API, built with ASP.NET Core Minimal APIs. For now, its health endpoints, `/health`, which covers the database, and `/alive`, the internal operations that join a user, under `/internal/join`, and accept a newer version of the terms or the privacy policy, `/internal/legal-acceptances`, an internal operation that says who's calling, in which team, and with which role, `/internal/me`, and the public operations that add a BusinessItem, `POST /business-items`, read one by its ID, `/business-items/{id}`, and find one by its canonical ID, `/business-items?canonicalId=…`. It accepts only the access tokens that the identity host issues for it, and every operation requires one, unless it's marked anonymous. Each product operation, such as `/internal/me`, also requires a caller who has joined, and accepted the current terms and privacy policy, and answers others with a `joinRequired` problem, and a role, in the team the caller acts in, that's granted the permission it names, and answers others with a `permissionDenied` problem. Deployed, it's reachable only from inside the environment's VPC, through the internal load balancer. |
| **DB migrator**    | `db-migrator`    | `b2c-starter-db-migrator`    | A small .NET program that applies the migrations in [libs/database](libs/database) and [libs/identity-store](libs/identity-store) with EF Core, creating the identity database if it doesn't exist, creates or updates the API's and the identity host's database roles, then exits. Deployed, it runs as a one-off task before each rollout, rather than as a service.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Identity**       | `identity`       | `b2c-starter-identity`       | The OIDC provider, on ASP.NET Core Identity and OpenIddict, with its own database. For now, under `mise start`, it publishes OIDC discovery and its signing keys, and supports the authorization code flow with PKCE, refresh tokens, and signing out. Its access tokens are for the API, and last five minutes. It serves its sign-in UI, a React SPA in the `identity-spa` Nx project, at `/sign-in`, where a signed-out request is sent. There, a visitor continues with their email, and proves it with the emailed link or code, which signs the browser in to the identity host, creating the email's identity if it's new. With no client to return to, it shows a "You're signed in" page. Its image is built, tested, and scanned, but not rolled out, until [sign-up and BusinessItems go live](docs/upcoming-epics.md#sign-up-and-businessitems-live).                                                                                                                                                                                                                                                                                                                                |
| **Public website** | `public-website` | `b2c-starter-public-website` | The product's public face, built with [Astro](https://docs.astro.build), and served by unprivileged nginx. For now, a placeholder homepage, and placeholder terms, at `/terms`, and privacy policy, at `/privacy`, each showing the version that the API's [appsettings.json](apps/api/appsettings.json) names.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Web client**     | `web-client`     | `b2c-starter-web-client`     | The end-user GUI: an ASP.NET Core BFF, and the React SPA it serves, in the `web-client-spa` Nx project. For now, under `mise start`, a signed-out visitor is sent to the identity host to sign in, and comes back to the join step, the first time, then to a landing view that greets them by name, as the API knows them, through the BFF, which calls it with their access token, and offers to sign out. Its image is built, tested, and scanned, but not rolled out, until [sign-up and BusinessItems go live](docs/upcoming-epics.md#sign-up-and-businessitems-live).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Each deployable's image is tagged with the full SHA of the commit it's built from. In each environment, the image is pushed to an ECR repository of the same name.

## Instances

| Environment | Base URI | AWS account | AWS CLI profile |
| ----------- | -------- | ----------- | --------------- |
| `dev`       | —        | —           | —               |

Nothing is deployed, and the [deploy workflow](#continuous-integration) is turned off. `dev` returns when [sign-up and BusinessItems go live](docs/upcoming-epics.md#sign-up-and-businessitems-live), on Hetzner-based infrastructure that an external repository provides, reachable only over Tailscale, and `prod` arrives on AWS, in its own account, with [production on AWS](docs/upcoming-epics.md#production-on-aws). The rest of this section describes an environment on AWS, as `dev` ran there, and as `prod` will.

Every host is served under the environment's base URI, the public website at the base URI itself, and each other host at a subdomain (see [Hostnames](docs/engineering/technical-spec.md#conventions-at-one-way-doors)). A host with no service yet answers with a `404`.

The API has no host yet, until [personal API keys](docs/upcoming-epics.md#personal-api-keys) arrive. In each environment, it's reachable only from inside the VPC, through the internal load balancer, at the `internal_load_balancer_dns_name` output of [its configuration](apps/api/infra), where the web client's BFF will call it. So `https://api.b2cstarter.drenner.tech` answers with a `404`. Its logs are in CloudWatch, in `/ecs/b2c-starter-dev-api`.

Each commit on `main` is rolled out to `dev` once its checks pass, by the [deploy workflow](#continuous-integration). Its infrastructure isn't: an operator applies it from their workstation, one OpenTofu configuration at a time, in order, as [docs/engineering/how-tos/infrastructure.md](docs/engineering/how-tos/infrastructure.md) describes. Apply a configuration again after a change to it lands on `main`.

`dev`'s database is an RDS for PostgreSQL instance, reachable only from the API's and the DB migrator's tasks. RDS keeps its master credentials in Secrets Manager, in the secret that `mise tofu infra/database output master_user_secret_arn` names. The API connects as its own role, `b2c_starter_api`, whose credentials are in the secret that `mise tofu infra/database output api_role_secret_arn` names. The identity host's database, `b2c_starter_identity`, is on the same instance, and the DB migrator creates it and its role, `b2c_starter_identity`, whose credentials are in the secret that `mise tofu infra/database output identity_role_secret_arn` names. Nothing uses them in `dev` until the identity host is rolled out. The DB migrator's logs are in CloudWatch, in `/ecs/b2c-starter-dev-db-migrator`.

Tear down `dev`'s NAT gateway, platform, and deployables' infrastructure when no one's using it, since they're charged by the hour, with `mise env-down dev`, and bring them back with `mise env-up dev` (see [Tearing down](docs/engineering/how-tos/infrastructure.md#tearing-down)). The database and the network it sits in stay up, so its data survives, and it goes on costing about $15 a month. The deployables come back with empty registries, so then roll out `main` again, with `gh workflow run deploy.yml --ref main`. Until then, the public website answers with a `503`. Each evening at 7 p.m. Central, an email reminds you if the NAT gateway or the load balancer is still up. It goes to the addresses in the secrets file of whoever last applied [infra/cost-alerts](infra/cost-alerts).

## Codebase tour

| Path                                                            | What's there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [.github/workflows/](.github/workflows)                         | The [CI and deploy workflows](#continuous-integration).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [apps/](apps)                                                   | Deployables, and the Aspire AppHost. One folder per Nx project, named for it, such as [apps/app-host/](apps/app-host), which holds `B2cStarter.AppHost`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| [apps/api/](apps/api)                                           | The API. [Program.cs](apps/api/Program.cs) composes it on the service defaults. [AccessTokens.cs](apps/api/AccessTokens.cs) accepts only the access tokens that the identity host issues for the API, and requires one for every operation not marked anonymous. [Callers.cs](apps/api/Callers.cs) says who's calling, and in which team. `Access/` decides who may use a product operation: [ProductAccess.cs](apps/api/Access/ProductAccess.cs) holds `RequireJoined`, which every product operation's route group calls, and `RequirePermission`, [Members.cs](apps/api/Access/Members.cs) resolves the team a request acts in, and sets it for the transaction in which `RequireJoined` runs the operation, and [PolicyCheck.cs](apps/api/Access/PolicyCheck.cs) is the one policy check. `Joining/` joins a user: [JoinEndpoints.cs](apps/api/Joining/JoinEndpoints.cs) maps the operations that a caller who hasn't joined may use, [JoinRules.cs](apps/api/Joining/JoinRules.cs) checks a request before it reaches the database, and [JoinedUsers.cs](apps/api/Joining/JoinedUsers.cs) stores it. `BusinessItems/` holds the exemplar of a business entity's operations: [BusinessItemEndpoints.cs](apps/api/BusinessItems/BusinessItemEndpoints.cs) maps them, in the `public` document, [BusinessItemContract.cs](apps/api/BusinessItems/BusinessItemContract.cs) says what they take and return, and [DeviceLabels.cs](apps/api/BusinessItems/DeviceLabels.cs) labels the device that writes an item. [FieldProblems.cs](apps/api/FieldProblems.cs) answers each field's errors, with a code for each. |
| [apps/api/openapi/](apps/api/openapi)                           | The API's `public` and `internal` OpenAPI documents, which the build writes. Commit them with the change that alters them. See [Uncommon tasks](#uncommon-tasks).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [apps/api/infra/](apps/api/infra)                               | What only the API needs: its registry, its service, and the internal load balancer, through which the environment's own hosts call it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| [apps/api-database-tests/](apps/api-database-tests)             | Tests of the API against a real PostgreSQL, in a container, migrated as the DB migrator would, through [ApiDatabaseFixture](apps/api-database-tests/ApiDatabaseFixture.cs), which connects the API as its own role, so that row-level security applies, and calls as a signed-in user with the component tests' [TestTokens](apps/api-tests/TestTokens.cs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| [apps/api-image-tests/](apps/api-image-tests)                   | Tests of the API's image, which run it with Podman against PostgreSQL, through [ApiContainerFixture](apps/api-image-tests/ApiContainerFixture.cs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| [apps/api-tests/](apps/api-tests)                               | Unit tests of the API's operations, and component tests of the API, in memory, with no database or identity host, which sign their own access tokens with [TestTokens](apps/api-tests/TestTokens.cs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [apps/db-migrator/](apps/db-migrator)                           | The DB migrator. [DatabaseMigration.cs](apps/db-migrator/DatabaseMigration.cs) applies the migrations, which are in [libs/database/](libs/database) and [libs/identity-store/](libs/identity-store), and [DatabaseRole.cs](apps/db-migrator/DatabaseRole.cs) creates or updates the API's and the identity host's roles.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| [apps/db-migrator/infra/](apps/db-migrator/infra)               | What only the DB migrator needs: its registry, its task definition's shape, and its access to the database.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| [apps/db-migrator-image-tests/](apps/db-migrator-image-tests)   | Tests of the DB migrator's image, which run it with Podman against PostgreSQL, through [MigratorEnvironmentFixture](apps/db-migrator-image-tests/MigratorEnvironmentFixture.cs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| [apps/db-seeder/](apps/db-seeder)                               | The DB seeder, which only a workstation runs, so it has no image. [DatabaseSeeding.cs](apps/db-seeder/DatabaseSeeding.cs) applies the data sets that `Seed__DataSets` names, and `DataSets/` holds them, such as [DemoDataSet.cs](apps/db-seeder/DataSets/DemoDataSet.cs), the demo users. [Upserts.cs](apps/db-seeder/Upserts.cs) writes a record whether or not it's there already.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [apps/db-seeder-database-tests/](apps/db-seeder-database-tests) | Tests of the DB seeder against a real PostgreSQL, in a container, migrated as the DB migrator would, through [SeederDatabaseFixture](apps/db-seeder-database-tests/SeederDatabaseFixture.cs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| [apps/identity/](apps/identity)                                 | The identity host. [OidcServer.cs](apps/identity/OidcServer.cs) sets up OpenIddict, [OidcEndpoints.cs](apps/identity/OidcEndpoints.cs) decides who's signed in at its authorization and token endpoints, and [OidcClientRegistration.cs](apps/identity/OidcClientRegistration.cs) registers the OIDC clients in its settings as it starts. `SignIn/` proves an email: [EmailSignIn.cs](apps/identity/SignIn/EmailSignIn.cs) sends the link and the code, and takes them back, [PendingSignInRules.cs](apps/identity/SignIn/PendingSignInRules.cs) says when they still work, [EmailSignInEndpoints.cs](apps/identity/SignIn/EmailSignInEndpoints.cs) is what the sign-in UI calls, under `/api/sign-in/`, and [SignInEmail.razor](apps/identity/SignIn/SignInEmail.razor) is the email. It serves its sign-in UI through [libs/spa-hosting/](libs/spa-hosting), at every path outside its OIDC endpoints' and `/api/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| [apps/identity-tests/](apps/identity-tests)                     | Unit tests of the identity host's sign-in rules, and component tests of the identity host, in memory, with no database.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [apps/identity-database-tests/](apps/identity-database-tests)   | Tests of the identity host against a real PostgreSQL, such as signing in with an email and the authorization code flow, through [IdentityDatabaseFixture](apps/identity-database-tests/IdentityDatabaseFixture.cs), which keeps the emails it sends, in [SentEmails](apps/identity-database-tests/SentEmails.cs), and whose clock a test can advance.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [apps/identity-image-tests/](apps/identity-image-tests)         | Tests of the identity host's image, which run it with Podman, through [IdentityContainerFixture](apps/identity-image-tests/IdentityContainerFixture.cs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| [apps/identity-spa/](apps/identity-spa)                         | The identity host's sign-in UI. Each file in `src/routes/` is a route, whose page is in `src/pages/`, as in the web client's SPA. TanStack Router's plugin writes `src/routeTree.gen.ts` from them, so commit it with the change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [apps/public-website/](apps/public-website)                     | The public website. Each file in `src/pages/` is a page, inside [the layout](apps/public-website/src/layouts/page.astro), which brings in Tailwind and `ui`'s design tokens, as the SPAs do, and styles the pages' headings. The terms' and the privacy policy's pages read their versions from the API's `appsettings.json`, so a change to a version rebuilds them. Its image is built from its `Containerfile`, with nginx's configuration in `nginx/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| [apps/public-website/infra/](apps/public-website/infra)         | What only the public website needs: its registry and its service.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [apps/web-client/](apps/web-client)                             | The web client's BFF. It serves the SPA through [libs/spa-hosting/](libs/spa-hosting). [UserSession.cs](apps/web-client/UserSession.cs) signs in through the identity host, keeps the session, and signs out. [ApiForwarder.cs](apps/web-client/ApiForwarder.cs) forwards the SPA's calls to the API, under the roots it lists, once [AntiforgeryProtection.cs](apps/web-client/AntiforgeryProtection.cs) has checked those that change state, and [ApiAccessToken.cs](apps/web-client/ApiAccessToken.cs) has attached the user's access token, refreshing it as it expires.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| [apps/web-client-spa/](apps/web-client-spa)                     | The web client's SPA. Each file in `src/routes/` is a route, whose page is in `src/pages/`. [signed-in-layout.tsx](apps/web-client-spa/src/signed-in-layout.tsx) sends a signed-out browser to sign in, from each route that needs it, and [join-gate.tsx](apps/web-client-spa/src/join-gate.tsx) shows the join step, in [join-page.tsx](apps/web-client-spa/src/pages/join-page.tsx), until the user has joined. A BusinessItem is added at `/items/new`, in [new-business-item-page.tsx](apps/web-client-spa/src/pages/new-business-item-page.tsx), which checks each field with the Zod schema in [business-item-form.ts](apps/web-client-spa/src/business-item-form.ts), and shown at `/items/{canonicalId}`. TanStack Router's plugin writes `src/routeTree.gen.ts` from them, so commit it with the change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| [apps/web-client-tests/](apps/web-client-tests)                 | Component tests of the BFF, in memory, with stand-ins for the SPA's build, the Vite dev server, the API, and the identity host, in [StandInIdentityProvider](apps/web-client-tests/StandInIdentityProvider.cs), which the BFF reaches through its backchannel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| [apps/web-client-e2e/](apps/web-client-e2e)                     | The end-to-end tests: Playwright tests of a visitor's journey through every host, in a browser, with axe's accessibility checks. See [Uncommon tasks](#uncommon-tasks).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [apps/web-client-image-tests/](apps/web-client-image-tests)     | Tests of the web client's image, which run it with Podman, through [WebClientContainerFixture](apps/web-client-image-tests/WebClientContainerFixture.cs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [libs/](libs)                                                   | Libraries shared by the apps, with the same layout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| [libs/api-client/](libs/api-client)                             | The API's TypeScript clients. [internal.gen.ts](libs/api-client/src/internal.gen.ts) and [public.gen.ts](libs/api-client/src/public.gen.ts) are generated from the API's `internal` and `public` OpenAPI documents, so commit them with the change. See [Uncommon tasks](#uncommon-tasks).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| [libs/email/](libs/email)                                       | Sending email: [IEmailSender](libs/email/IEmailSender.cs), which `AddEmail` registers, and [EmailLayout](libs/email/EmailLayout.razor), around each template. See [Uncommon tasks](#uncommon-tasks). Its tests are in `libs/email-tests/`, and its tests against Mailpit in [libs/email-smtp-tests/](libs/email-smtp-tests).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| [libs/database/](libs/database)                                 | The product's database: [ProductDbContext](libs/database/ProductDbContext.cs), with users, teams, memberships, each user's acceptances of the terms and the privacy policy, and BusinessItems, and its migrations, in `Migrations/`. [BusinessItemContent.cs](libs/database/BusinessItemContent.cs) checks what a BusinessItem may hold, for the API and the DB seeder alike. [Tenancy.cs](libs/database/Tenancy.cs) marks a team-owned entity, with `ITeamOwned`, and lists the team-independent tables.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [libs/identity-store/](libs/identity-store)                     | The identity host's database: [IdentityStoreDbContext](libs/identity-store/IdentityStoreDbContext.cs), with Identity's and OpenIddict's tables, the [pending sign-ins](libs/identity-store/PendingSignIn.cs) that prove an email, and its migrations, in `Migrations/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [libs/host-testing/](libs/host-testing)                         | What the .NET hosts' component tests share: [HostFactory](libs/host-testing/HostFactory.cs), which hosts a deployable in memory.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| [libs/ui/](libs/ui)                                             | Every GUI's shared parts: design tokens, in `src/styles/globals.css`, components, in `src/components/`, and Storybook, in `.storybook/`. See [Uncommon tasks](#uncommon-tasks).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| [libs/service-defaults/](libs/service-defaults)                 | What every .NET host shares: telemetry, `/health` and `/alive`, HTTP resilience, problem details with a stable `code`, security headers, the clock, and options validated at startup.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [libs/spa-hosting/](libs/spa-hosting)                           | How a .NET host serves a SPA, so that the browser talks only to that host: `AddSpaHosting` and `MapSpa`, in [SpaHostingExtensions.cs](libs/spa-hosting/SpaHostingExtensions.cs). Outside Development, [SpaBuild.cs](libs/spa-hosting/SpaBuild.cs) serves the production build, which [SpaBuild.targets](libs/spa-hosting/SpaBuild.targets) publishes into the image. In Development, [ViteDevServer.cs](libs/spa-hosting/ViteDevServer.cs) forwards to the Vite dev server. Its tests are in `libs/spa-hosting-tests/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [infra/](infra)                                                 | OpenTofu code for what's shared across deployables: one folder per configuration, each an Nx project named `infra-<folder>`, and TFLint's settings in [infra/.tflint.hcl](infra/.tflint.hcl). What only one deployable needs is in an `infra/` folder beside its code, an Nx project named `infra-<deployable>`. See [Where a resource belongs](docs/engineering/how-tos/infrastructure.md#where-a-resource-belongs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [infra/bootstrap/](infra/bootstrap)                             | CI's deploy role. An operator creates the state bucket by hand first. See [docs/engineering/how-tos/bootstrap.md](docs/engineering/how-tos/bootstrap.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [infra/cost-alerts/](infra/cost-alerts)                         | A nightly email while the environment's NAT gateway or load balancer is still up, and a daily budget.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [infra/database/](infra/database)                               | The environment's RDS for PostgreSQL instance, a security group that admits only what a deployable's configuration adds, and the secret that holds the API database role's credentials.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [infra/dns/](infra/dns)                                         | The environment's Route 53 zone for its base domain, and its certificate. See [docs/engineering/how-tos/infrastructure.md](docs/engineering/how-tos/infrastructure.md), which also lists the configurations that come after it, in order.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [infra/egress/](infra/egress)                                   | The environment's NAT gateway, and the private subnets' route to it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| [infra/network/](infra/network)                                 | The environment's VPC, and its public and private subnets.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| [infra/platform/](infra/platform)                               | The environment's ECS cluster and its load balancer, with its per-IP rate limit, and the DNS records that point the base domain and its subdomains at it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [tools/](tools)                                                 | Scripts behind Nx targets, such as [check-generated-files.sh](tools/check-generated-files.sh), behind the API's `check-openapi`, and the scripts that ready [cloud agent sessions](#cloud-agent-sessions).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| [tools/commands/](tools/commands)                               | The `commands` Nx project: the TypeScript scripts behind the mise tasks, such as [machine-check.ts](tools/commands/src/machine-check.ts), behind `mise machine-check`, the ones behind the `push-image` and `roll-out` targets, which the deploy workflow runs, and their tests. See [One-time workstation setup](#one-time-workstation-setup) and [Uncommon tasks](#uncommon-tasks).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [docs/](docs)                                                   | Product and engineering docs. [AGENTS.md](AGENTS.md) says when to read each.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| [BannedSymbols.txt](BannedSymbols.txt)                          | .NET APIs that fail the build, such as `DateTime.UtcNow`, each with what to use instead.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| [B2cStarter.slnx](B2cStarter.slnx)                              | The .NET solution. Add each new .NET project to it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| [Directory.Build.props](Directory.Build.props)                  | Compiler strictness and build settings for every .NET project.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| [Directory.Packages.props](Directory.Packages.props)            | Every NuGet package's version, through Central Package Management.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| [mise.toml](mise.toml)                                          | The pinned tools, and the mise tasks: the commands for the workstation and the repository as a whole, in the order that work happens. Run `mise tasks` to list them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| [nx.json](nx.json)                                              | Nx's settings, including the `@nx/dotnet` plugin, which infers each .NET project's targets.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| [project.json](project.json)                                    | The `workspace` Nx project's targets: the checks that cover the whole repository, such as linting and the security scans.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

Conventions:

- A .NET project's namespace starts with `B2cStarter`, such as `B2cStarter.Api`. Its Nx project is named for the deployable or library alone, such as `api`, by a `project.json` beside the `.csproj` that holds only `name` and any target overrides. See [Conventions at one-way doors](docs/engineering/technical-spec.md#conventions-at-one-way-doors).
- A .NET test project sits beside the project it tests, in a sibling folder named for the tested project with a `-tests` suffix, such as `apps/api-tests/` for `apps/api/`. Its project name ends in `.Tests`, such as `B2cStarter.Api.Tests`, which is what marks it as a test project (see [Directory.Build.props](Directory.Build.props)).
- A JavaScript project is an npm workspace, with its own `package.json`. Its Nx targets are in a `project.json` beside it, rather than inferred from its `package.json` scripts.
- A JavaScript test file ends in `.test.ts`. In an Astro project, tests live in its `test/` folder, since Astro would serve any file in `src/pages/` as a page.
- In a SPA, tests live in its `test/` folder too, since TanStack Router would take any file in `src/routes/` as a route. A `.test.ts` file is a unit test, in the `unit` Vitest project, which needs no browser, as [part-of-day.test.ts](apps/web-client-spa/test/part-of-day.test.ts) is. A `.test.tsx` file is a component test, in the `component` project, which runs in a real browser, and checks each screen with axe, as [landing-page.test.tsx](apps/web-client-spa/test/landing-page.test.tsx) does.
- In a SPA, a piece of user-facing text is a FormatJS message, with a stable, dotted `id`, such as `home.greeting`, and an English `defaultMessage`, as [landing-page.tsx](apps/web-client-spa/src/pages/landing-page.tsx) does. A link to one of its routes wraps a `ui` component with TanStack Router's `createLink`, as [not-found-page.tsx](apps/web-client-spa/src/pages/not-found-page.tsx) does, so that following it stays in the SPA, and its `to` is checked against the routes.
- In a SPA, data from the API comes through TanStack Query, from a `queryOptions` that calls the API client, as [me-query.ts](apps/web-client-spa/src/me-query.ts) does, and a page shows its loading and failed states, as [landing-page.tsx](apps/web-client-spa/src/pages/landing-page.tsx) does. A component test stands in for the BFF with [stubApi](apps/web-client-spa/test/support/stub-api.ts), which answers `/bff/user` as signed in unless the test says otherwise.
- In the web client's SPA, a route that needs sign-in is in a file named `_signed-in.*`, under the `_signed-in` layout route, as [\_signed-in.index.tsx](apps/web-client-spa/src/routes/_signed-in.index.tsx) is. Its page reads who's signed in with `useSignedInUser`, and shows only once the user has joined. A call to the API that changes state, such as a `POST`, goes through `internalApi`, which sends the BFF's antiforgery token with it, and a page reads its refusal with `attempt`, from [problem.ts](apps/web-client-spa/src/problem.ts), by its `code`, as [join-page.tsx](apps/web-client-spa/src/pages/join-page.tsx) does. A component test answers each call by its method and path with [stubApi](apps/web-client-spa/test/support/stub-api.ts), which answers the join status as joined unless the test says otherwise. Every other route, such as `/signed-out`, is open to anyone.
- A test that runs a deployable's image ends in `.image.test.ts`, which puts it in the `image` Vitest project, run by the `image-test` target, rather than the `unit` project, run by `test`.
- A .NET deployable's tests against a real database go in a sibling project named for it with a `-database-tests` suffix, such as `apps/api-database-tests/`, whose project name ends in `.Database.Tests`. Its test target is named `database-test`, rather than `test`, by its own `@nx/dotnet` plugin entry in [nx.json](nx.json), so it runs in `CI=true mise verify`, but not `mise verify`, which starts no container.
- A .NET library's tests against a real SMTP server go in a sibling project named for it with an `-smtp-tests` suffix, such as `libs/email-smtp-tests/`, whose project name ends in `.Smtp.Tests`. Its test target is named `smtp-test`, by its own `@nx/dotnet` plugin entry in [nx.json](nx.json), so it runs in `CI=true mise verify`, but not `mise verify`, as the database tests do.
- A .NET deployable's image tests go in a sibling project named for it with an `-image-tests` suffix, such as `apps/api-image-tests/`, whose project name ends in `.Image.Tests`. Its test target is named `image-test`, rather than `test`, by its own `@nx/dotnet` plugin entry in [nx.json](nx.json), so it runs in `CI=true mise verify`, but not `mise verify`. Its `project.json` makes it depend on the deployable's `package` target.
- A host has a `start` target, to start alone and reload on changes, and a `debug` target. A `start` target, and a `debug` target that starts the host, declares `machine-check`, `repo-check`, and `session-check` in its own `dependsOn`, and a test enforces that. A host that a shell can't debug declares `"debug": {}`, which takes the default in [nx.json](nx.json), to name its VS Code configuration, and has no checks, since it starts nothing.
- Every Nx project declares `"clean": {}`, which takes the default in [nx.json](nx.json), so `mise clean` reaches it, and a test enforces that. To clean a new kind of generated file, add it to that default.
- A suite in its own project has the real target. The project it tests gets a target of the same name, with the `nx:noop` executor, that depends on it, as [apps/api/project.json](apps/api/project.json) does, so that a project is always tested by its own name. The delegating target declares no checks, since it runs nothing, and the suite's target declares them.
- A mise task stays inline, in [mise.toml](mise.toml), until it needs real control flow, and then calls a TypeScript script in [tools/commands/src/](tools/commands/src), which Node runs directly, stripping its types. So a script uses only syntax that Node can erase, such as no enums or parameter properties, which `typecheck` enforces, and names the `.ts` file in a relative import. A script that may run before packages are installed, such as [machine-check.ts](tools/commands/src/machine-check.ts), imports only Node's built-in modules and its siblings, which [a test](tools/commands/src/bootstrap-scripts.test.ts) enforces. Its tests use Vitest, in a `.test.ts` file beside it, and replace the workstation with a fake.
- Most tasks that others depend on accept `--quiet`, which prints only warnings and problems, through a `usage` spec, so that `--help` describes it and a mistyped flag fails. A task's prerequisites are in its `depends`, with `--quiet`. mise runs those at once, so where order matters, such as in `prep`, a task runs its steps through a `run` list instead.
- A task's name is hyphenated rather than nested, such as `deps-restore`, and `mise.toml` lists the tasks in the order that work happens. A name can't be one of mise's own commands or their aliases, such as `doctor` or `dr`, since `mise <task>` would run that instead, which [a test](tools/commands/src/mise-tasks.test.ts) enforces.
- A UI component has a story, in a `.stories.tsx` file beside it, which is also its test, and an accessibility violation fails it. A test that isn't a story, in `libs/ui/test/`, ends in `.test.tsx`, and runs in a browser too.
- A test that checks a deployed environment ends in `.smoke.test.ts`, which puts it in the `smoke` Vitest project, run by the `smoke-test` target after each rollout.
- Every host is registered in the AppHost, in the same change that adds it, so `mise start` runs everything.
- Every .NET host calls `AddServiceDefaults` and `UseServiceDefaults`, as [the API's Program.cs](apps/api/Program.cs) does. A host binds its own settings with `AddValidatedOptions`, so that a missing one stops it at startup.
- Each API operation is mapped in a route group that names its OpenAPI document, with `WithGroupName(ApiDocuments.Public)` or `WithGroupName(ApiDocuments.Internal)`, as [Program.cs](apps/api/Program.cs) does. An operation with no group name is in neither document. Handlers return `TypedResults`, so their responses are in the documents too. An operation requires a signed-in caller, through `RequireAuthorization`, on it or its group, unless it allows anyone, through `AllowAnonymous`, and a test fails for an operation that does neither. A fallback policy requires a signed-in caller of any other path, so a signed-out caller gets a `401` problem, rather than a `404`, for a route that doesn't exist. A product operation is mapped in a route group that calls `RequireJoined`, as `/internal/me` is, so that it answers a caller who hasn't joined with a `joinRequired` problem, and takes the caller's user, and their membership in the team they act in, as a `CurrentMember` parameter. It names the permission it needs with `RequirePermission`, and a scope from [ProductScopes](apps/api/Access/Scope.cs), adding one there, with the lowest role it's granted to, for a new resource or action, so that a caller whose role is lower gets a `permissionDenied` problem. A test fails for an operation that's signed in, and neither requires a joined caller nor is one of the joining operations, and for one that requires a joined caller, and names no permission. An operation that decides a permission of its own, such as on one resource, asks [PolicyCheck](apps/api/Access/PolicyCheck.cs), rather than comparing roles itself. A public operation's path starts with its resource, such as `/business-items`, and names one of its entities by its `id`, never by an identifier that users choose, such as a canonical ID, which a list's filter finds instead. Add each new resource's root to `ForwardedPaths` in the BFF's [ApiForwarder.cs](apps/web-client/ApiForwarder.cs), so that the SPA can call it. An operation that refuses fields answers with `FieldProblems.Of`, whose `errorCodes` give each field's error a stable code, such as `taken`, which a client words in its user's language, as [business-item-form.ts](apps/web-client-spa/src/business-item-form.ts) does.
- A table that holds a team's data is team-owned. Its entity implements `ITeamOwned`, whose `TeamId` is a non-null `team_id`, which `ProductDbContext`'s `team` query filter limits each query by, and the migration that adds it enables row-level security on it, with a policy, as [IsolateTeams](libs/database/Migrations/20261117144806_IsolateTeams.cs) shows. An insert takes its `team_id` from `CurrentMember.Membership.TeamId`, never from the request. A table whose rows belong to no team, such as `users`, has no `team_id` column, and is on `Tenancy.TeamIndependentTables`, with why. A test fails for a table that's neither, and for a team-owned table without a policy. The team is set only for a transaction, so a product operation reads and writes in the one that `RequireJoined` opens, and a query outside a transaction finds no team's rows. Code that must reach across teams, as `Members` does to find the team, turns the filter off by name, with `IgnoreQueryFilters([Tenancy.TeamFilter])`, and the policy still decides what the database admits.
- Each email is a Razor component that derives from `EmailTemplate<TModel>`, renders its body inside an `EmailLayout`, and takes its copy from a `.resx` file beside it, through an injected `IStringLocalizer`, as [WelcomeEmail.razor](libs/email-smtp-tests/Templates/WelcomeEmail.razor) does. Its project sets `NeutralLanguage`, the language that the email declares.
- .NET code reads the clock only through an injected `TimeProvider`, so that tests can control time. The build fails on the static clocks, such as `DateTime.UtcNow`.
- A .NET test's name separates its subject, scenario, and outcome with underscores, such as `UnknownRoute_GetsANotFoundProblem`. A component test hosts its deployable with [HostFactory](libs/host-testing/HostFactory.cs), or a factory that derives from it, such as [ApiFactory](apps/api-tests/ApiFactory.cs), so that a host that fails to start, such as on an invalid setting, throws its own error from `CreateClient` every time, rather than sometimes an `ObjectDisposedException`. An API component test calls as a signed-in user with `ApiFactory.CreateSignedInClient`, whose access token [TestTokens](apps/api-tests/TestTokens.cs) signs with a key of the tests' own, which the factory has the API trust in place of the identity host's discovery.
- A user journey, through every host, in a browser, is a Playwright test in [apps/web-client-e2e/src/](apps/web-client-e2e/src), whose name ends in `.test.ts`. It finds elements by their role and accessible name, checks each page it visits with `expectNoAccessibilityViolations`, and signs in as an email that no other test uses, as [sign-in.test.ts](apps/web-client-e2e/src/sign-in.test.ts) does. Each story that adds to what a visitor or user can do extends a journey to cover it.
- A test of a behavior that spans hosts goes in [apps/app-host-tests/](apps/app-host-tests), where it starts the AppHost through [AppHostFixture](apps/app-host-tests/AppHostFixture.cs), as [ApiTests](apps/app-host-tests/ApiTests.cs) does. It calls each host's `http` endpoint, and so does each health check in the AppHost, since the HTTPS development certificate isn't trusted on Linux, such as on CI's runners.

## Target environment

Commands that act on deployed infrastructure act on the target environment. Each needs one selected, and fails without one, naming the fix:

```sh
mise session-up
mise env-show
mise env-switch prod
export DEPLOY_ENV=prod
```

`mise session-up` selects `dev` if none is selected, and says so. `mise env-switch` selects another, fails if `envs/<name>/` doesn't exist, and says how to set `AWS_PROFILE`, unless your shell already has that environment's profile. Each writes `DEPLOY_ENV` to `.env`, which git ignores, since a command can't change the variables of the shell that ran it, so the selection lasts until you change it. A `DEPLOY_ENV` that you export takes priority over that file, for that shell. In CI, the variable is the only source, and it never defaults.

Each environment has a folder in [envs/](envs), and these commands load what they need from it:

| File                           | Holds                                                                                       | Encrypted | Checked in |
| ------------------------------ | ------------------------------------------------------------------------------------------- | --------- | ---------- |
| `workstation-config.yaml`      | Your own settings, such as your AWS profile's name                                          | No        | No         |
| `workstation-secrets.enc.yaml` | Your own secrets, such as OpenTofu's state passphrase                                       | Yes       | No         |
| `live-config.yaml`             | Settings that aren't secret, such as the state bucket's name                                | No        | Yes        |
| `live-obfuscated.enc.yaml`     | What isn't secret, but shouldn't be readable at a glance, such as the alert email addresses | Yes       | Yes        |

[envs/example/](envs/example) shows each file, with made-up values. It can't be selected. To work on an environment that already has a folder, copy the example's `workstation-config.yaml` and `workstation-secrets.enc.yaml` into that folder, change their values, and encrypt the secrets, as [Secrets](#secrets) describes. To add an environment, copy all four, and check in the two `live-` files.

The unencrypted files use only a small part of YAML, `key: value` lines and comments, since the scripts that read them run before packages are installed. Anything else fails, naming its line. `live-config.yaml` holds what every OpenTofu configuration shares, such as the account ID and the region. What only one needs is in a `.tfvars` file beside it, such as [infra/network/dev.tfvars](infra/network/dev.tfvars).

To check that you can reach the target environment, run `npx nx ops-check commands`. It reports a folder that doesn't exist, no selection, a missing AWS CLI or SOPS, a missing or invalid file, and an expired sign-in, naming the fix for each. It doesn't look at your shell's `AWS_PROFILE`, since the repository's own commands find the profile themselves. The `plan`, `apply`, and `destroy` targets, `mise env-up`, and `mise env-down` run it first. Having a `workstation-config.yaml` is also what marks you as someone who deploys: without one, `mise session-up` and `mise session-down` leave AWS alone. In CI, it needs `DEPLOY_ENV`, the `live-config.yaml`, and the AWS CLI, and checks that the session is that environment's deploy role.

To change the shared infrastructure, see [Applying a configuration](docs/engineering/how-tos/infrastructure.md#applying-a-configuration). To run any other OpenTofu command on a configuration, with those same settings and secrets, use `mise tofu`, such as `mise tofu infra/dns output name_servers`.

## Secrets

Secrets never enter the repository in a readable form. A secret that a command on your workstation needs, such as the passphrase that encrypts OpenTofu's state, lives in `envs/<environment>/workstation-secrets.enc.yaml`, which git ignores. Values that aren't secret, but shouldn't be readable at a glance, such as the alert email addresses, live in `envs/<environment>/live-obfuscated.enc.yaml`, which is checked in, so hold nothing there that would hurt if it were decrypted.

Encrypt each file with [SOPS](https://getsops.io/docs/), using whichever key you like, such as [an age key in a macOS keychain](docs/engineering/how-tos/sops-age-setup.md) or a password manager's. How you configure SOPS is up to you, though to encrypt a new file, it needs a [creation rule](https://getsops.io/docs/#using-sops-yaml-conf-to-select-kms-pgp-and-age-for-new-files) that covers this repository. Every operator needs to be able to decrypt `live-obfuscated.enc.yaml`, so to give another operator access, add their key:

```sh
sops rotate --in-place --add-age <their-public-key> envs/dev/live-obfuscated.enc.yaml
```

Each file's keys are environment variables, such as `TF_VAR_state_passphrase`. The `plan`, `apply`, and `destroy` targets and `mise tofu` load them for you, and only `infra/cost-alerts` gets `live-obfuscated.enc.yaml`. To run anything else with them, run it through `sops exec-env`:

```sh
sops exec-env envs/dev/workstation-secrets.enc.yaml '<command>'
```

Commands read secrets only from environment variables, so anything that sets them works as well.

To encrypt a new copy, or change an encrypted file:

```sh
sops encrypt --in-place envs/dev/workstation-secrets.enc.yaml
sops edit envs/dev/workstation-secrets.enc.yaml
```

The docs for each command that needs a secret name its variable, and say where its value comes from. Keep a copy of any secret you can't regenerate, such as a passphrase, in your password manager, since your `workstation-` files live only on your workstation.

If you still have a `secrets/` folder, from before these folders existed, nothing reads it any more, so delete it once `npx nx plan infra-dns` works. Git goes on ignoring it until then.

## Continuous integration

The [CI workflow](.github/workflows/ci.yml) runs what `CI=true mise verify` runs, on every pull request, and on every commit to `main`. It splits the Nx targets into groups, such as the static checks, the browser tests, and the images, and runs each group at once, on a runner of its own, after `mise repo-wire` and `mise deps-restore`. A test in [nx-targets.test.ts](tools/commands/src/nx-targets.test.ts) fails if the workflow's targets and the recipe's differ, so when you add a target to `mise verify`, add it to a group in the workflow too. The **Verify** check passes once every group does, and it's the check to require, so that its name stays the same when the groups change.

The checkout includes every commit, since the secret scan covers the whole history.

When a browser test fails, such as with "The iframe … did not become ready", the failed task's output includes the browser's console, on lines with `INFO:CONSOLE`, each request that failed, on lines starting with `[PW Error]`, and when Vite pre-bundled dependencies, which reloads the page if it's partway through a run, on lines with `vite:deps`. CI and `CI=true mise verify` turn these on, by setting `DEBUG=pw:browser,vite:deps` and `VITEST_PW_DEBUG=1`. To see them locally, set the same variables for one target, such as `DEBUG=pw:browser,vite:deps VITEST_PW_DEBUG=1 npx nx story-test ui`. If a failed request says `net::ERR_NETWORK_CHANGED`, Chromium saw the machine's network change and dropped its open requests. When a group fails in CI, its "Show network changes" step lists each change to the runner's network interfaces, addresses, and routes, with the time it happened, to compare with the time of the failed request.

The [deploy workflow](.github/workflows/deploy.yml), which deploys to AWS, is turned off until `prod` runs there (see [Instances](#instances)). When it's on, it runs when CI passes for a commit on `main`. It builds, tests, scans, and pushes each deployable's image, runs the DB migrator as a one-off task, rolls out the other deployables to `dev`, and smoke-tests the public website. Rollouts run one at a time, in the order the commits landed. If the DB migrator fails, the workflow stops there, so no service changes, and the previous versions keep serving. If a rollout's tasks keep failing, ECS rolls the service back to the previous version, which keeps serving, and the workflow fails. To roll out `main` again, such as after `mise env-up dev`, run the workflow by hand: `gh workflow run deploy.yml --ref main`. Rolling out a commit that's already running changes nothing.

The deploy workflow signs in to AWS as the `dev` environment's deploy role, through GitHub's OIDC provider, so the repository holds no AWS keys. The role trusts only runs for `main`, and may only push images, run the DB migrator, and roll out services (see [infra/bootstrap/deploy_permissions.tf](infra/bootstrap/deploy_permissions.tf)).

Keep build logic out of workflows. A workflow step calls an npm script or an Nx target, so that the checks run the same way locally, and the workflows port to another CI service. Pin each action by its full commit SHA, with the release tag in a comment.

### One-time repository setup

An administrator requires the check before merging, in the repository's settings on GitHub. This is a manual step, since the setting isn't stored in the repository.

1. In **Settings** > **Rules** > **Rulesets**, create a branch ruleset targeting the default branch.
2. Turn on **Require status checks to pass**, and add the **Verify** check, from GitHub Actions.

A required check also rejects direct pushes to `main`, since a pushed commit has no result yet. Add anyone who still pushes directly to the ruleset's bypass list. Rulesets on a private repository need a paid GitHub plan.

See GitHub's [guide to creating rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).

An administrator also turns on push protection, so that GitHub rejects a push containing a known kind of secret before it reaches any branch. In **Settings** > **Advanced Security**, turn on **Secret Protection**, then **Push protection**. On a private repository, this needs GitHub Secret Protection, a paid add-on. See GitHub's [guide to enabling push protection](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/prevent-future-leaks/enable-push-protection).

## Uncommon Tasks

**Add a workstation tool:**

1. Add its command to `TOOLS` in [machine-check.ts](tools/commands/src/machine-check.ts), or, if only deploying needs it, to `LOCAL_TOOLS` in [ops-check.ts](tools/commands/src/ops-check.ts).
2. Add its command to the tests beside it, such as `EVERY_TOOL` in [machine-check.test.ts](tools/commands/src/machine-check.test.ts).
3. Add it to the table in [One-time workstation setup](#one-time-workstation-setup).

**Upgrade Prettier:**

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

**Type-check:**

```sh
npx nx typecheck workspace
```

This is performed as a part of `mise verify` and `CI=true mise verify`.

**Lint:**

```sh
npx nx lint workspace
```

This is performed as a part of `mise verify`.

Strict:

```sh
npx nx lint workspace --configuration ci
```

This is performed as a part of `CI=true mise verify`.

**Run a kind of test:**

Each kind of test is an Nx target, which you run by naming the project under test, whichever project holds its tests, so `npx nx test api` runs `api-tests`. `npx nx run-many -t <target>` runs every suite of that kind. It exits zero if no project has that target, so check that a mistyped name ran what you meant.

| Command                           | Runs                                               | Checks first                                   |
| --------------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| `npx nx test <project>`           | Unit and component tests                           | `machine-check`                                |
| `npx nx story-test <project>`     | Stories, as tests in a browser, and browser tests  | `machine-check`                                |
| `npx nx component-test <project>` | A SPA's component tests, in a browser              | `machine-check`                                |
| `npx nx database-test <project>`  | Tests against a real database                      | `machine-check`, `session-check`               |
| `npx nx smtp-test <project>`      | Tests against a real SMTP server, Mailpit          | `machine-check`, `session-check`               |
| `npx nx image-test <project>`     | Image tests                                        | `machine-check`, `session-check`               |
| `npx nx smoke-test <project>`     | Smoke tests, at `DEPLOYED_URL`                     | `machine-check`                                |
| `npx nx cross-host-test app-host` | Cross-host tests                                   | `machine-check`, `repo-check`, `session-check` |
| `npx nx e2e <project>`            | End-to-end tests, in a browser, through every host | `machine-check`, `repo-check`, `session-check` |

These don't restore dependencies, or start anything. If a check fails, it names the fix, such as `mise session-up`. After pulling or switching branches, run `mise catchup` first. The sections below say more about each kind.

**Run the unit and component tests:**

```sh
npx nx run-many -t test
npx nx test public-website
npx nx test api
npx nx test database
npx nx test identity
npx nx test email
```

These are performed as a part of `mise verify` and `CI=true mise verify`. In VS Code, the **Run and Debug** view has a configuration to debug each project's tests, and, for the public website, another for the test file open in the editor. To run or debug the test at the cursor, use the gutter icons from the Vitest extension, or from C# Dev Kit for .NET. C# Dev Kit's **Testing** view also runs or debugs a .NET test file.

With `-c ci`, as in `CI=true mise verify`, a .NET test project also writes its coverage, through [coverlet](https://github.com/coverlet-coverage/coverlet), as a Cobertura report in its `TestResults/` folder. Coverage is reported, not enforced.

```sh
npx nx test api -c ci
```

**Run the tests of the mise tasks' scripts:**

```sh
npx nx test commands
```

These are performed as a part of `mise verify` and `CI=true mise verify`. The tests replace the workstation with a fake, so they install nothing. In VS Code, the **commands: tests** configuration debugs them. To run or debug the test at the cursor, use the gutter icons from the Vitest extension.

**Work on the UI library:**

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

Review what it changes, since it may also add dependencies and tokens. The registry's `aria-vega` style doesn't cover every component the way React Aria's current API needs, such as its checkbox, which styles React Aria's deprecated `Checkbox` and draws its label inside its box, so check each in its story, and compose React Aria's parts with the registry's classes where it falls short, as [checkbox.tsx](libs/ui/src/components/checkbox.tsx) and [text-field.tsx](libs/ui/src/components/text-field.tsx) do. A GUI imports `@bryandrenner/ui/globals.css` once, from its own stylesheet, and each component from `@bryandrenner/ui/components/<component>`. To restyle the product, change the tokens in [globals.css](libs/ui/src/styles/globals.css), rather than a component.

**Work on the web client:**

`mise start` runs the BFF and the Vite dev server. Open the **web-client** resource's URL from the Aspire dashboard, rather than **web-client-spa**'s, so that you get the BFF's headers and cookies. The BFF forwards to Vite whatever it doesn't serve itself, including hot reload's WebSocket. A change to the SPA's code appears at once, and a change to the BFF's restarts it.

To sign in, open the web client, which sends you to the identity host. Continue with any email, and open the link, or enter the code, from the email in [Mailpit](#common-tasks). Once the identity host has signed you in, it sends you back to the route you opened. The first time, the web client asks you to join, with a name, an attestation that you're at least the minimum age, and the terms and the privacy policy, which link to the public website. To be asked to accept a newer version, change `Join__TermsVersion` or `Join__PrivacyPolicyVersion` in the API's [appsettings.json](apps/api/appsettings.json), and restart `mise start`. The BFF signs in as the identity host's `web-client` OIDC client, which the AppHost registers with a secret it generates, and keeps the tokens in its session cookie, which data protection encrypts, and which is HttpOnly, so no script on the page can read them. The session lasts until 14 days pass without using the web client. **Sign out** ends the BFF's session, then the identity host's, and lands on `/signed-out`.

The SPA learns who's signed in from `/bff/user`, which answers with the user's email and where to sign out, or with a `401` problem. A route that needs sign-in sends a signed-out browser to `/bff/sign-in?returnUrl=<route>`. `/bff/sign-out` signs out only when its `sessionId` names the session, as `/bff/user` gives it, so that another site can't sign anyone out by linking to it.

The SPA calls the API through the BFF, which forwards `/api/internal/{**path}` to the API's `/internal/{**path}`, and each public resource's root the same way, such as `/api/business-items/{**path}`, as the signed-in user. The BFF attaches their access token to each call, on the server, in place of any `Authorization` header from the browser, and the browser never sees it. Each access token lasts five minutes, so once one is within 30 seconds of expiring, the BFF redeems the refresh token for new tokens at the identity host first, and keeps them in its session cookie. If the identity host refuses the refresh token, such as once the identity is deleted, the session ends, and the call goes on without a token, as a signed-out browser's does, so the API answers with a `401` problem. If the identity host can't be reached, the BFF answers with a `502` problem, and keeps the session. Each call that changes state needs a token, which the SPA gets from `/bff/antiforgery-token`, and sends in the `X-XSRF-TOKEN` header. Without a valid one, the BFF answers with a `400` problem, whose `code` is `invalidAntiforgeryToken`, and forwards nothing. Each page load's call to the API shows in the Aspire dashboard's **Traces** view as one trace across the BFF and the API.

To run them without the AppHost, at `http://localhost:5200`:

```sh
npx nx start web-client-spa
npx nx start web-client
```

Each is a long-running command, so use two terminals. The BFF's [launch profile](apps/web-client/Properties/launchSettings.json) points it at Vite's default port, through `ViteDevServer__Url`, at the port in the API's launch profile, through `Api__Url`, and at the identity host's, through `Oidc__Authority`, each of which the AppHost sets when it runs them. It refuses to start without `Oidc__ClientSecret`, which isn't in the launch profile, since it's a secret. Set it, without committing it, to any value, and to sign in, [run the identity host alone](#uncommon-tasks) too, with the `web-client` client registered with the same secret, and with `https://localhost:7200/signin-oidc` and `https://localhost:7200/signout-callback-oidc` as its redirect URIs. Until you [run the API alone](#uncommon-tasks) too, the page shows that it couldn't load your account. To debug, run the **web-client** configuration in VS Code's **Run and Debug** view for the BFF, or **web-client-spa: browser** for the SPA, in Chrome, once both are running. `npx nx debug web-client` and `npx nx debug web-client-spa` say the same.

Outside Development, the BFF needs no Vite. It serves the production build from its web root, which `dotnet publish` fills from `apps/web-client-spa/dist/`, through [SpaBuild.targets](libs/spa-hosting/SpaBuild.targets), and stops at startup if that's missing. Any path that isn't a file gets the SPA's page, for its router to show or say isn't found, so that a route with a dot in it, such as a canonical ID, survives a reload. A missing file under `/assets/` is a `404`, since a stale page's script mustn't be answered with a page.

The page's Content Security Policy is in [PageSecurityHeaders.cs](libs/spa-hosting/PageSecurityHeaders.cs). What the dev server needs, such as inline scripts, applies in Development only, so a check of the policy itself takes the image:

```sh
npx nx package web-client
podman run --rm --publish 8080:8080 --env OTEL_SERVICE_NAME=web-client --env Api__Url=http://127.0.0.1:9 --env Oidc__Authority=https://auth.example.test --env Oidc__ClientId=web-client --env Oidc__ClientSecret=unused b2c-starter-web-client:$(git rev-parse HEAD)
```

The BFF refuses to start without `Api__Url` and the `Oidc__…` settings, and nothing listens at those, so a route that needs sign-in says it couldn't check who's signed in, after TanStack Query's retries, and `/signed-out` is the page to check. Browse to `http://localhost:8080/signed-out`, and look for violations in the browser's console. React Aria adds `style` elements as it runs, and gives them the nonce in the page's `csp-nonce` meta tag, which the BFF renews for each response.

**Run the SPAs' tests:**

```sh
npx nx test web-client-spa
npx nx component-test web-client-spa
npx nx component-test identity-spa
```

`test` is performed as a part of `mise verify` and `CI=true mise verify`. `component-test` is performed only as a part of `CI=true mise verify`, since it runs in a real browser, which `ui`'s `browsers` target installs. In VS Code, the **web-client-spa: tests**, **web-client-spa: component tests**, and **web-client-spa: tests in current file** configurations debug them, and the matching **identity-spa** ones debug the sign-in UI's. The sign-in UI has no unit tests yet, so it has no `test` target. To run or debug the test at the cursor, use the gutter icons from the Vitest extension.

In each SPA, a test, such as [react-compiler.test.tsx](apps/web-client-spa/test/react-compiler.test.tsx), fails if React Compiler stops compiling the pages. `eslint-plugin-react-hooks` reports code that the compiler can't compile.

**Run the API's database tests:**

```sh
npx nx database-test api
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, since each test starts PostgreSQL in a container, through Testcontainers. It's never cached. If it can't find a Docker endpoint, see [One-time workstation setup](#one-time-workstation-setup). In VS Code, the **api: database tests** configuration debugs it. To run or debug the test at the cursor, use C# Dev Kit's gutter icons.

**Run the identity host's database tests:**

```sh
npx nx database-test identity
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, as the API's are. Each test class starts PostgreSQL in a container, migrates it, and hosts the identity host against it, with a test client registered. A test signs a browser in as a visitor does, with `IdentityDatabaseFixture.SignInAsync`, which enters the code from the email that the fixture kept, rather than sent. The fixture's `Clock` stands in for the host's, so that a test can advance it past a link's lifetime. In VS Code, the **identity: database tests** configuration debugs it.

**Run the email library's SMTP tests:**

```sh
npx nx smtp-test email
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, since each test class starts Mailpit in a container, through Testcontainers. Each sends an email as a host would, through `AddEmail`, then reads it back through [Mailpit's API](https://mailpit.axllent.org/docs/api-v1/), with [MailpitFixture](libs/email-smtp-tests/MailpitFixture.cs). In VS Code, the **email: SMTP tests** configuration debugs it. What a caller gets when the server refuses an email, or doesn't answer, is tested without a container, in `npx nx test email`, against a stand-in server.

**Read the email that the hosts send:**

While `mise start` runs, every email the hosts send goes to Mailpit, which keeps it, rather than to anyone's inbox. Open the **mailpit** resource's **Inbox** link from the Aspire dashboard, which is always `http://localhost:8025`. Mailpit keeps nothing once the AppHost stops. The cross-host tests run a Mailpit of their own.

**Send an email:**

1. Add its template, a Razor component that derives from `EmailTemplate<TModel>`, where the model holds what varies from one email to the next, such as a link. Render its body inside an `EmailLayout`, in semantic HTML, such as a heading and paragraphs, and implement its `Subject` and `PlainText`, writing out each link in the plain text. See [WelcomeEmail.razor](libs/email-smtp-tests/Templates/WelcomeEmail.razor).
2. Put its copy in a `.resx` file of the same name beside it, and read it through an injected `IStringLocalizer` of the template's type. Say what each placeholder holds in the entry's comment.
3. In the host, call `builder.Services.AddEmail(builder.Configuration.GetSection(EmailOptions.SectionName))`, and give it `Email__SmtpHost`, `Email__SmtpPort`, `Email__SenderAddress`, and `Email__SenderName`, without which it stops at startup, naming the one that's missing. Locally, the AppHost points it at Mailpit's `smtp` endpoint, with `Email__SmtpSecurity=None`, since Mailpit offers no TLS. Elsewhere, leave it at its default, `StartTls`. `Email__Timeout` bounds how long a send takes, 10 seconds by default.
4. Send it with `IEmailSender.SendAsync<TTemplate, TModel>`, and answer `EmailSendResult.NotSent` with its problem, such as with `TypedResults.Problem(notSent.Problem)`. Nothing retries it. The sender has logged why, with a warning. It throws for an address that it can't send to, so check an address where it's entered with `EmailRecipients.CanSendTo`, as the identity host's [EmailAddress](apps/identity/SignIn/EmailAddress.cs) does.

**Run the cross-host tests:**

```sh
npx nx cross-host-test app-host
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, since it starts the AppHost, and every host it runs, which takes several seconds. It's never cached, since a host it starts, such as the public website, may have changed without changing the test project's inputs. In VS Code, the **app-host: cross-host tests** configuration debugs it. To run or debug the test at the cursor, use C# Dev Kit's gutter icons.

The AppHost's `dev-cert` target, which it runs first, creates the HTTPS development certificate if it's missing, without trusting it. Kestrel needs the certificate for each host's `https` endpoint.

Starting the AppHost another way, such as with `mise start`, or the end-to-end tests, stops every other instance of it, including those of cross-host tests that are running, which then fail. The Aspire CLI, through which `dotnet run` starts the AppHost, does this. So start `mise start` before the cross-host tests, rather than while they run. `CI=true mise verify` runs the end-to-end tests alone, for the same reason.

**Run the end-to-end tests:**

```sh
npx nx e2e web-client
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, since it runs every host, and a browser. Its [Playwright](https://playwright.dev/docs/intro) tests, in [apps/web-client-e2e/](apps/web-client-e2e), follow a visitor's journey through the hosts, as [sign-in.test.ts](apps/web-client-e2e/src/sign-in.test.ts) does, from the homepage, through signing in at the identity host, and joining, to the web client's landing view, reading the email from Mailpit's API. They check each page they visit with axe, through `expectNoAccessibilityViolations`. Each signs in as an email that no other test uses, so that it needn't start from an empty database.

They use the system that `mise start` is running, if the web client answers, and otherwise start the AppHost themselves, as `mise start` does, with the same database volume, and stop it once they're done. So they run fastest beside `mise start`. They find each host at the port that the AppHost fixes for it, in [system.ts](apps/web-client-e2e/src/support/system.ts): the homepage at `http://localhost:4321`, the web client at `https://localhost:7200`, and Mailpit at `http://localhost:8025`. They don't wait for the HTTPS development certificate to be trusted, since it isn't on Linux.

A failed test leaves a trace in `apps/web-client-e2e/test-results/`, which `npx playwright show-trace <path>` opens, and the page as axe or the assertion saw it, in `error-context.md`. In VS Code, the **web-client-e2e: end-to-end tests** and **web-client-e2e: end-to-end tests in current file** configurations debug them. To run or debug the test at the cursor, use the gutter icons from the Playwright extension.

They run in the browser that `ui`'s `browsers` target installs for the `playwright` package, so `@playwright/test` moves with it, at the same version, which [a test](tools/commands/src/playwright-version-pins.test.ts) checks.

**Run the API alone:**

```sh
ConnectionStrings__database='<connection string>' npx nx start api
```

This starts the API without the AppHost, at `https://localhost:7100`, so its telemetry goes nowhere, and applies hot reload when files change. Its launch profile has it accept the access tokens of the identity host at its own launch profile's port, through `Oidc__Authority`, and point to the public website's terms and privacy policy at Astro's port, through `Join__TermsUrl` and `Join__PrivacyPolicyUrl`, so to call an operation as a user, [run the identity host alone](#uncommon-tasks) too, and sign in through the web client. While `mise start` runs, the Aspire dashboard shows a connection string for the `database` resource, which connects as the master user, rather than the API's role. Without the variable, it stops at once, naming it. To debug it, set the variable in [its launch profile](apps/api/Properties/launchSettings.json), without committing it, then run the **api** configuration in VS Code's **Run and Debug** view.

The API, like every .NET host, refuses to start without `OTEL_SERVICE_NAME`, which names it in its telemetry. Aspire sets it, and so does the API's launch profile.

**Run the identity host alone:**

```sh
ConnectionStrings__identityDatabase='<connection string>' npx nx start identity
```

This starts the identity host without the AppHost, at `https://localhost:7300`, and applies hot reload when files change. Its launch profile sends sign-in email to an SMTP server at `localhost:1025`, Mailpit's own port, which nothing answers unless you run Mailpit there yourself, so asking for an email gets an `emailNotSent` problem. Under `mise start`, the AppHost points it at its Mailpit instead. While `mise start` runs, the Aspire dashboard shows a connection string for the `identity-database` resource. Without the variable, it stops at once, naming it. To debug it, set the variable in [its launch profile](apps/identity/Properties/launchSettings.json), without committing it, then run the **identity** configuration in VS Code's **Run and Debug** view.

It forwards its sign-in UI to the Vite dev server at port 5174, through `ViteDevServer__Url`, as the BFF does the web client's SPA. To see the UI, start that too, in another terminal, with `npx nx start identity-spa`, and browse to `/sign-in`. To debug the UI's code, run the **identity-spa: browser** configuration, in Chrome, once both are running. Outside Development, it serves the production build, which `dotnet publish` fills from `apps/identity-spa/dist/`.

Its discovery document is at `/.well-known/openid-configuration`. Its access tokens are JWTs for the API, whose audience is `api`, and last five minutes. They're signed, but not encrypted, so that the API validates them with the public keys from discovery alone. In Development, it signs and encrypts tokens with development certificates, which OpenIddict creates once in your user's certificate store, and it accepts plain HTTP, since the AppHost's health checks and the cross-host tests use each host's `http` endpoint. Outside Development, it refuses to start without `OidcCertificates__Signing` and `OidcCertificates__Encryption`, each a PKCS #12 file with its private key and no password, in base64, and it refuses OIDC requests over plain HTTP.

It registers each OIDC client in its settings as it starts, creating it or bringing it up to date, such as with `OidcClients__web-client__ClientSecret` and `OidcClients__web-client__RedirectUris__0` (see [OidcClientOptions.cs](apps/identity/OidcClientOptions.cs)). The AppHost registers the web client's BFF, as `web-client`, at both of its endpoints, with a secret that it generates and gives the BFF too. An end-session request, at `/connect/endsession`, signs the browser out only when its `id_token_hint` is an ID token of the identity that's signed in, so that another site can't sign anyone out by linking to it. Either way, it sends the browser back to the client's registered `post_logout_redirect_uri`.

**Change the API's contract:**

Every build of the API, such as in `mise verify`, regenerates its OpenAPI documents in [apps/api/openapi/](apps/api/openapi): `api_public.json`, for outside consumers, and `api_internal.json`, for the product's own clients. Review what changed in them, then commit them with the change. `CI=true mise verify` runs the `check-openapi` target, which fails if they differ from what git has staged.

```sh
npx nx check-openapi api
```

The web client's types come from both documents, through [libs/api-client/](libs/api-client). Typechecking the SPA, such as in `mise verify`, builds the API and regenerates them first, so it fails where the SPA uses what changed. Commit [internal.gen.ts](libs/api-client/src/internal.gen.ts) and [public.gen.ts](libs/api-client/src/public.gen.ts) with the change too. `CI=true mise verify` runs the `check-generated` target, which fails if either differs from what git has staged.

```sh
npx nx run api-client:generate
npx nx check-generated api-client
```

A change to the `public` document must stay backward compatible (see [Backward compatibility by default](docs/engineering/engineering-principles.md#backward-compatibility-by-default)). The `internal` document's consumers deploy with the API, so it can change in lockstep with them.

The documents are generated by [Microsoft.Extensions.ApiDescription.Server](https://learn.microsoft.com/aspnet/core/fundamentals/openapi/aspnetcore-openapi#generate-openapi-documents-at-build-time), which starts the API during the build, without the settings a running host gets. So `AddValidatedOptions` validates options when they're first used, rather than at startup, during that build step. Code in `Program.cs` that would reach a dependency, such as the database, at startup must skip that step too. Registering the database's context and its health check reaches nothing until they're used, so they needn't. See Microsoft's guide to [customizing build-time behavior](https://learn.microsoft.com/aspnet/core/fundamentals/openapi/aspnetcore-openapi#customize-run-time-behavior-during-build-time-document-generation).

**Add a database migration:**

1. Change the model, in [libs/database/](libs/database). Name tables and columns as PostgreSQL's own are, in lowercase with underscores, as [ProductDbContext](libs/database/ProductDbContext.cs) does. For the identity host's database, change [libs/identity-store/](libs/identity-store) instead, and use `--project libs/identity-store` below. Its context names its tables, and EFCore.NamingConventions names its columns.
2. Add the migration, named for what it does:

   ```sh
   dotnet ef migrations add AddBusinessItems --project libs/database
   ```

   It reaches no database. `mise catchup` installs `dotnet ef`. To undo a migration that you haven't applied or committed, run `dotnet ef migrations remove --project libs/database`.

3. Review what it wrote to `libs/database/Migrations/`, and commit it with the code that needs it. `npx nx test database` fails if the model has changed without a migration.
4. Restart `mise start`, which applies it. The AppHost runs the DB migrator once per start, so hot reload doesn't apply it.

The API's role, `b2c_starter_api`, can read and write a new table in the product's database without a grant of its own, and can't change the schema, and so can the identity host's role, `b2c_starter_identity`, in the identity database. Neither can read the other's. So a migration that a host's role shouldn't use in full revokes what it shouldn't have, and one that adds a team-owned table gives it its row-level security policy (see [Codebase tour](#codebase-tour)).

On `main`, the deploy workflow applies it before rolling out anything. During a rollout, the previous version runs against the new schema, so make each change in steps that both versions can run on, by expanding first, and contracting in a later commit, once nothing uses what's going (see [Backward compatibility by default](docs/engineering/engineering-principles.md#backward-compatibility-by-default)). Never change a migration that has reached `main`, since it won't run again. To correct one, add another.

**Run the DB migrator alone:**

```sh
ConnectionStrings__database='<connection string>' ConnectionStrings__identityDatabase='<connection string>' ApiDatabaseRole__Username=b2c_starter_api ApiDatabaseRole__Password='<password>' IdentityDatabaseRole__Username=b2c_starter_identity IdentityDatabaseRole__Password='<password>' npx nx run db-migrator:run
```

`mise start` already runs it, so you need this only to debug it. While `mise start` runs, the Aspire dashboard shows the connection strings for the `database` and `identity-database` resources, and the `api-database-role-password` and `identity-database-role-password` parameters. To debug it, set the variables in [its launch profile](apps/db-migrator/Properties/launchSettings.json), without committing them, then run the **db-migrator** configuration in VS Code's **Run and Debug** view. Without any one of them, it stops at once, naming it.

**Run the DB seeder alone:**

```sh
ConnectionStrings__database='<connection string>' ConnectionStrings__identityDatabase='<connection string>' Seed__DataSets__0=demo npx nx run db-seeder:run
```

`mise db-seed` runs it in the AppHost, so you need this only to debug it, against the same connection strings as the DB migrator's. To debug it, set them in [its launch profile](apps/db-seeder/Properties/launchSettings.json), which names the `demo` data set, without committing them, then run the **db-seeder** configuration in VS Code's **Run and Debug** view. It reads the minimum age and the current versions of the terms and the privacy policy from [the API's appsettings.json](apps/api/appsettings.json), which its build copies beside it, so the demo users have accepted what the API asks of them. A data set is a class that implements [IDataSet](apps/db-seeder/DataSets/IDataSet.cs), listed in `KnownDataSets`, built with the domain's types, so that a change to the model that breaks a seed fails the build. Give each record a fixed key, and write it with `UpsertAsync`, so that seeding again changes nothing, which [its database tests](apps/db-seeder-database-tests) check by each row's `xmin`.

**Run the public website alone:**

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

**Build, test, and scan a deployable's image:**

```sh
npx nx package public-website
npx nx image-test public-website
npx nx scan-image public-website

npx nx package api
npx nx image-test api
npx nx scan-image api

npx nx package db-migrator
npx nx image-test db-migrator
npx nx scan-image db-migrator

npx nx package web-client
npx nx image-test web-client
npx nx scan-image web-client

npx nx package identity
npx nx image-test identity
npx nx scan-image identity
```

These are performed as a part of `CI=true mise verify`, and need Podman running.

- `package` checks that the workstation is ready and that Podman is running, naming the fix if not, then builds the deployable, then its image, tagged with the full SHA of `HEAD`. Uncommitted changes are included, though the tag doesn't say so. The public website's image is built from its `Containerfile`. The API's, the DB migrator's, the web client's, and the identity host's are published by the .NET SDK, with `dotnet publish -t:PublishContainer`, straight to Podman, with no `Containerfile`. The web client's builds the SPA first, and holds its production build.
- `image-test` builds the image, runs it in a container, and tests it, such as that it runs as a non-root user. The public website's tests use Vitest, and the API's and the DB migrator's are in [apps/api-image-tests](apps/api-image-tests) and [apps/db-migrator-image-tests](apps/db-migrator-image-tests), which run them against PostgreSQL. The web client's are in [apps/web-client-image-tests](apps/web-client-image-tests), and the identity host's in [apps/identity-image-tests](apps/identity-image-tests), which run it with throwaway certificates. In VS Code, the **public-website: image tests**, **api: image tests**, **db-migrator: image tests**, **web-client: image tests**, and **identity: image tests** configurations build the image, then debug these tests.
- `scan-image` builds the image, then runs [OSV-Scanner](https://google.github.io/osv-scanner/) over the packages in it. It's defined once, in `targetDefaults` in [nx.json](nx.json).

To run an image yourself, and browse to `http://localhost:8080`:

```sh
podman run --rm --publish 8080:8080 b2c-starter-public-website:$(git rev-parse HEAD)
podman run --rm --publish 8080:8080 --env OTEL_SERVICE_NAME=api --env ConnectionStrings__database='<connection string>' --env Oidc__Authority=https://auth.example.test --env Join__TermsUrl=https://example.test/terms --env Join__PrivacyPolicyUrl=https://example.test/privacy b2c-starter-api:$(git rev-parse HEAD)
```

The API, like every .NET host, refuses to start without `OTEL_SERVICE_NAME`, and without `ConnectionStrings__database`, `Oidc__Authority`, and the `Join__…` URLs, though `/alive` answers whether or not that database is reachable. Its image runs as Production, so it sends HSTS, and has no shell, so `podman exec` can't open one in it.

Each base image is pinned by tag and digest, the public website's in its [Containerfile](apps/public-website/Containerfile), and the .NET hosts' in their project files, [the API's](apps/api/B2cStarter.Api.csproj), [the migrator's](apps/db-migrator/B2cStarter.DbMigrator.csproj), [the web client's](apps/web-client/B2cStarter.WebClient.csproj), and [the identity host's](apps/identity/B2cStarter.Identity.csproj), as `ContainerBaseImage`. To upgrade one, update both together. The public website's build also upgrades the base image's Alpine packages, so a fix that Alpine has published doesn't wait for nginx to republish its image. The API's base image is chiseled, with no package manager, so a fix in it waits for Microsoft to republish it.

The chiseled image has no ICU, so the DB migrator and the web client's BFF run in invariant globalization mode, set by `InvariantGlobalization` in their project files, locally too. If one needs culture data, such as to format a date for a locale, switch its base image to the `noble-chiseled-extra` variant, and remove `InvariantGlobalization`, as the identity host and the API do: the identity host compares emails after normalizing them to NFC, and the API normalizes what users type, such as display names, which does nothing in invariant mode, so each refuses to start without ICU.

**Push and roll out a deployable:**

```sh
npx nx push-image public-website --environment=dev
npx nx roll-out public-website --environment=dev
npx nx smoke-test public-website

npx nx push-image api --environment=dev
npx nx roll-out api --environment=dev

npx nx migrate-database db-migrator --environment=dev
```

The deploy workflow runs these, so you needn't, except to troubleshoot it. The first two need Podman running. They use the AWS profile in the environment's `workstation-config.yaml`, whatever `AWS_PROFILE` your shell has, and fail without one. In CI, they use the deploy role.

- `push-image` builds, tests, and scans the image, then pushes it to the deployable's registry, tagged with `HEAD`'s full SHA. It refuses to push uncommitted changes, or an image built for an architecture other than the services' `amd64`, such as on an Apple silicon Mac. If the tag is already pushed, it pushes nothing.
- `roll-out` pushes the image, then registers a revision of the deployable's task definition with only its image changed, points the deployable's service at it, and waits until the service is stable, which is once its new tasks pass their load balancer's health check. The API's checks `/health`, which covers the database. It fails if the rollout does, showing the service's latest events. If the service already runs that image, it changes nothing.
- `migrate-database` pushes the DB migrator's image, registers a revision of its task definition with only its image changed, runs it as a one-off task, in the private subnets, and waits until it stops. It fails unless the task exits with zero, naming where its output is. It stops a task that's still running after 15 minutes. Running it again for the same commit runs the task again, which applies nothing.
- `smoke-test` requests the homepage at `DEPLOYED_URL`, such as `DEPLOYED_URL=https://b2cstarter.drenner.tech npx nx smoke-test public-website`, and checks that it's served. In VS Code, the **public-website: smoke tests** configuration debugs it against `dev`. The API has no smoke test, since nothing outside the VPC can reach it, so its rollout's health check is its only check.

OpenTofu owns each task definition's shape, such as its CPU, memory, ports, and logging, in the deployable's `infra/` folder, such as [apps/public-website/infra](apps/public-website/infra). A change to it reaches the service with the next rollout after that configuration is applied.

**Check the infrastructure code:**

```sh
npx nx run-many -t tofu-check tflint --projects 'infra-*'
npx nx tofu-check infra-dns
npx nx tflint infra-dns
```

These are performed as a part of `CI=true mise verify`, and need Podman running.

- `tofu-check` runs `tofu fmt -check`, `tofu validate`, and `tofu test`, whose tests, in each configuration's `tests/` folder, plan against a mocked AWS provider, so they need no AWS credentials.
  Every configuration shares one copy of each provider, in the `b2c-starter-tofu-providers` volume, so the AWS provider is downloaded once, rather than once for each configuration. The check initializes in the container, rather than in the configuration's `.terraform` folder, so it leaves nothing there for your own `tofu` to trip on. To reclaim the space that old provider versions take, run `podman volume rm b2c-starter-tofu-providers`. The next check downloads what it needs again.
- `tflint` runs [TFLint](https://github.com/terraform-linters/tflint), with the AWS ruleset. It downloads the ruleset from GitHub, so set `GITHUB_TOKEN` if GitHub rate-limits you, such as with `GITHUB_TOKEN=$(gh auth token)`.

Both targets are defined once, in `targetDefaults` in [nx.json](nx.json), with their images pinned by tag and digest. Each configuration's `project.json` only declares them, so a new configuration's is a copy of [infra/dns/project.json](infra/dns/project.json) with its own name.

**Apply the infrastructure:**

An operator applies each OpenTofu configuration from their workstation, rather than CI. For the bootstrap, see [docs/engineering/how-tos/bootstrap.md](docs/engineering/how-tos/bootstrap.md). For the configurations after it, and the order to apply them in, see [docs/engineering/how-tos/infrastructure.md](docs/engineering/how-tos/infrastructure.md).

**Check formatting:**

```sh
npx prettier --check .
```

Formatting is performed automatically on commit.

**Scan for secrets and vulnerable dependencies:**

```sh
npx nx scan-secrets workspace
npx nx scan-dependencies workspace
```

These are performed as a part of `CI=true mise verify`, and need Podman running.

- `scan-secrets` runs [gitleaks](https://github.com/gitleaks/gitleaks) over every commit in the local repository, so it catches a secret that was committed and later deleted. It doesn't scan uncommitted changes.
- `scan-dependencies` runs [OSV-Scanner](https://google.github.io/osv-scanner/) over every lockfile that git doesn't ignore.

Neither is cached, because what they check isn't only in the working tree: the git history, and the advisory database, which changes daily.

Each scanner's image is pinned by digest in [project.json](project.json), and OSV-Scanner's again in the `scan-image` target's defaults, in [nx.json](nx.json). To upgrade one, update its tag and digest together, everywhere.

**Handle a scanner's false positive:**

Never disable a scan. Instead, add an allowlist entry that states why the finding is safe to ignore, and have it reviewed like any other change.

- For gitleaks, add the finding's `Fingerprint`, from the scan's output, to `.gitleaksignore`, with a comment above it giving the reason. See [gitleaks' docs on `.gitleaksignore`](https://github.com/gitleaks/gitleaks#gitleaksignore).
- For OSV-Scanner, add an `[[IgnoredVulns]]` entry to [osv-scanner.toml](osv-scanner.toml), with a `reason`, and an `ignoreUntil` date so it's reviewed again. See [OSV-Scanner's configuration docs](https://google.github.io/osv-scanner/configuration/).

> [!CAUTION]
> If gitleaks finds a real secret, revoke and replace the secret first. Deleting it from the repository, or even rewriting history, doesn't undo the leak.

**Format C# and MSBuild files:**

```sh
dotnet csharpier format .
```

CSharpier formats `.cs`, `.csproj`, `.props`, `.targets`, and `.slnx` files automatically on commit, as Prettier does the rest.

**Add or update a NuGet package:**

1. Set its version in [Directory.Packages.props](Directory.Packages.props), with a `PackageVersion` item.
2. Reference it, without a version, from each project that uses it, with a `PackageReference` item.
3. Run `mise verify`. Its restore updates each affected project's `packages.lock.json`. Commit those with the change, since CI restores in locked mode, and fails if they're stale.

**Upgrade a tool that mise installs:**

[mise.toml](mise.toml) pins each tool to one exact version, and [a test](tools/commands/src/mise-version-pins.test.ts) fails on a range. For Node, follow the next section instead, and for the .NET SDK, the one after it.

1. Update its version in [mise.toml](mise.toml). For OpenTofu, also update the tag and digest of the `tofu-check` target's image, in [nx.json](nx.json), together, since [a test](tools/commands/src/opentofu-version-pins.test.ts) fails if they differ.
2. Update [mise.lock](mise.lock), which records each platform's download and checksum, so that CI and every workstation get the same one. Commit it with the change.

   ```sh
   mise lock
   ```

3. After pulling the change, each contributor runs `mise install`, which `mise machine-check` names until they do.

To upgrade mise itself, update its `version` in [the setup action](.github/actions/setup/action.yml), which CI and cloud sessions install, and `min_version` in [mise.toml](mise.toml), together, since [a test](tools/commands/src/mise-version-pins.test.ts) fails if they differ. Then run `mise lock`, since a newer mise can write a lockfile that an older one can't read.

**Upgrade Node or npm:**

Workstations, CI, and images all use the exact version in [mise.toml](mise.toml), and [a test](tools/commands/src/node-version-pins.test.ts) fails if anything that names one disagrees.

1. Update `node` in [mise.toml](mise.toml), and run `mise lock`.
2. Update `engines` in [package.json](package.json), with the npm version that this Node includes, and run `npm install` to update the lockfile.
3. Update the tag and digest of each image with a Node base, together.
4. After pulling the change, each contributor runs `mise install`.

**Upgrade .NET or Aspire:**

- For the .NET SDK, update the version in [global.json](global.json), which mise reads too, and run `mise lock`. After pulling the change, each contributor runs `mise install`.
- For Aspire, update the version of `Aspire.AppHost.Sdk` in [the AppHost's project file](apps/app-host/B2cStarter.AppHost.csproj), and every `Aspire.*` package in [Directory.Packages.props](Directory.Packages.props), together. The SDK adds the matching `Aspire.Hosting.AppHost` package itself. The build fetches the matching Aspire CLI through `dnx`, for its orchestrator and dashboard, so the CLI needn't be installed.
- For the .NET runtime, update the tag and digest of `ContainerBaseImage` in [the API's project file](apps/api/B2cStarter.Api.csproj), and of `ContainerBaseImage` in [the DB migrator's](apps/db-migrator/B2cStarter.DbMigrator.csproj), [the web client's](apps/web-client/B2cStarter.WebClient.csproj), and [the identity host's](apps/identity/B2cStarter.Identity.csproj), whose `-extra` variant has a digest of its own, which [a test](tools/commands/src/database-version-pins.test.ts) keeps at the same runtime version, and the `Microsoft.AspNetCore.*`, `Microsoft.Extensions.ApiDescription.Server`, and `Microsoft.Extensions.Diagnostics.HealthChecks.EntityFrameworkCore` packages in [Directory.Packages.props](Directory.Packages.props), together, so that the API's packages and the runtime they ship on stay at one patch. `mise deps-upgrade` holds these, along with Aspire's.
- For EF Core, update every `Microsoft.EntityFrameworkCore.*` package in [Directory.Packages.props](Directory.Packages.props), and `dotnet-ef` in [dotnet-tools.json](dotnet-tools.json), together. `mise deps-upgrade` holds these too, and [a test](tools/commands/src/database-version-pins.test.ts) fails if they differ.

**Upgrade PostgreSQL:**

Locally, and in the tests that run it, PostgreSQL is the image pinned by tag and digest in [the AppHost](apps/app-host/AppHost.cs), [ApiDatabaseFixture](apps/api-database-tests/ApiDatabaseFixture.cs), [ApiContainerFixture](apps/api-image-tests/ApiContainerFixture.cs), [MigratorEnvironmentFixture](apps/db-migrator-image-tests/MigratorEnvironmentFixture.cs), [SeederDatabaseFixture](apps/db-seeder-database-tests/SeederDatabaseFixture.cs), and [IdentityDatabaseFixture](apps/identity-database-tests/IdentityDatabaseFixture.cs). In `dev`, it's `postgres_major_version` in [infra/database/dev.tfvars](infra/database/dev.tfvars). Update them together, and [a test](tools/commands/src/database-version-pins.test.ts) fails if their major versions differ. A new major version can't read the old one's data, so rebuild the local databases, with `mise db-reset`.

**Upgrade Mailpit:**

Mailpit's image is pinned by tag and digest in [the AppHost](apps/app-host/AppHost.cs) and [MailpitFixture](libs/email-smtp-tests/MailpitFixture.cs). Update them together, and [a test](tools/commands/src/mailpit-version-pins.test.ts) fails if they differ.

**Upgrade CSharpier:**

1. Upgrade CSharpier.

   ```sh
   dotnet tool update --local csharpier
   ```

2. Reformat all files, in a dedicated commit, as with [Prettier](#uncommon-tasks).

   ```sh
   dotnet csharpier format .
   ```

**Upgrade Nx:**

```sh
npx nx migrate latest
npx nx migrate --run-migrations
```

See [Nx's guide to updating dependencies](https://nx.dev/docs/features/automate-updating-dependencies). Nx and its plugins move together, only this way, since a new version may need its migrations. So `package.json` pins them all to one exact version, and [a test](tools/commands/src/nx-version-pins.test.ts) fails on a range, or on versions that differ. Then check whether `package.json` still needs its `overrides` entry for `undici`. Nx 24.0.2 pins a vulnerable `undici`, so the entry lifts it to a patched version. Once `npm ls undici` shows that Nx's own pin is patched, remove the entry.

`package.json` also overrides `eslint-plugin-jsx-a11y`'s peer dependency on ESLint, whose latest release declares support only up to ESLint 9. Once a release declares support for the ESLint in use, remove the entry. It overrides `openapi-typescript`'s peer dependency on TypeScript too, whose latest release declares support only up to TypeScript 5. Once a release declares support for the TypeScript in use, remove that entry.

Nx's install script is denied in `package.json`'s `allowScripts`. It only updates the Nx Cloud client, which this repository doesn't use.

**Respond to an install script warning:**

npm runs a package's install scripts only if `package.json`'s `allowScripts` allows them, and warns about any that it doesn't cover. Run `npm install-scripts ls` to review them, then allow or deny each in `allowScripts`, and say why in the commit. Deny a script that the package works without. For example, `fsevents` ships a prebuilt binary, so its script, which would only rebuild it, is denied. So is `esbuild`'s, which only checks the binary from its platform's package.
