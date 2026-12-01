# Proposal: Repository terminal commands

This proposal defines a small, consistent set of commands for each stage of a contributor's work in a repository, from checking a workstation to deploying. Commands are split between two tools by scope: Nx runs everything that acts on a project, and mise runs everything that acts on the workstation or the repository as a whole, as tasks. Names favor what a full-stack engineer fluent in npm and Nx conventions would type first.

## Contents

- [Proposal: Repository terminal commands](#proposal-repository-terminal-commands)
  - [Contents](#contents)
  - [Design principles](#design-principles)
  - [Command surfaces](#command-surfaces)
    - [Sequential composites](#sequential-composites)
  - [Commands project](#commands-project)
    - [Check targets](#check-targets)
      - [Ops targets](#ops-targets)
      - [Declaring checks](#declaring-checks)
    - [Scripts](#scripts)
  - [Command summary](#command-summary)
  - [Diagnose](#diagnose)
    - [`diagnose`](#diagnose)
  - [Machine and repository](#machine-and-repository)
    - [`machine-check`](#machine-check)
    - [`repo-wire`](#repo-wire)
  - [Dependencies](#dependencies)
    - [`deps-restore`](#deps-restore)
    - [`deps-audit`](#deps-audit)
    - [`deps-upgrade`](#deps-upgrade)
  - [Session](#session)
    - [`session-up`](#session-up)
    - [`session-down`](#session-down)
  - [Entry points](#entry-points)
    - [`catchup`](#catchup)
    - [`prep`](#prep)
  - [Workflows](#workflows)
    - [`verify`](#verify)
  - [Dev loop targets](#dev-loop-targets)
    - [`start`](#start)
    - [`debug`](#debug)
    - [`test`](#test)
    - [`image-test`, `smoke-test`, `cross-host-test`, `e2e`](#image-test-smoke-test-cross-host-test-e2e)
    - [`check-syntax`, `typecheck`, `lint`](#check-syntax-typecheck-lint)
  - [Build and package targets](#build-and-package-targets)
    - [`build`](#build)
    - [`package`](#package)
  - [Database targets](#database-targets)
  - [Deployment](#deployment)
    - [Target environment](#target-environment)
      - [Environment folders](#environment-folders)
      - [`env-show`](#env-show)
      - [`env-switch`](#env-switch)
    - [Foundation](#foundation)
      - [`plan`](#plan)
      - [`apply`](#apply)
      - [Foundation interface](#foundation-interface)
    - [Apps and services](#apps-and-services)
      - [`deploy`](#deploy)
      - [`undeploy`](#undeploy)
    - [State and tool ownership](#state-and-tool-ownership)
  - [Cleanup](#cleanup)
    - [`clean`](#clean)
    - [`nuke`](#nuke)
  - [Guardrails](#guardrails)
  - [Accepted trade-offs](#accepted-trade-offs)
  - [Open questions](#open-questions)
  - [Implementation notes](#implementation-notes)

## Design principles

- **Split by scope.** Work on a project is an Nx target. Work on the workstation or the repository as a whole is a mise task. package.json scripts are reserved for npm's own lifecycle. See [Command surfaces](#command-surfaces).
- **Least surprising names.** Nx targets are invoked as `nx <target> <project>`, and mise tasks as `mise <task>`, so a task's name must not be one of mise's own commands or their aliases, such as `doctor` or `dr`. Each name is what a newcomer would type first, such as `build`, `test`, `lint`, and `start`, and is invented only where no convention exists, such as `image-test`. Names of more than one word are hyphenated: `deps-restore`, `db-migrate`.
- **No aliases.** Each command has one name.
- **One meaning per verb.** `start` and `debug` start an app or service, and never run tests. Each kind of test has its own target.
- **Idempotent and convergent.** Every command is safe to rerun, so when in doubt, run it. For example, `db-create` creates the database only if it's missing, and seeds upsert rather than insert.
- **Prerequisites.** mise tasks run their own prerequisites; one that's already satisfied finishes quickly. Nx targets declare their prerequisites in `dependsOn`, including check targets in the [`commands` project](#commands-project) for the workstation tools and state they need, such as a CLI or a signed-in session. A check fails fast, naming the command that fixes it, and runs at most once per `nx` invocation. Workstation tools are installed by contributors themselves: `machine-check` reports what's missing.
- **Quiet prerequisites.** mise tasks that others depend on accept `--quiet`, which prints only warnings and problems, so a prerequisite that's already satisfied prints nothing.
- **Explicit destruction.** Commands that destroy say so: `db-drop`, `db-recreate`, `db-reset`, `destroy`, `undeploy`, `nuke`.
- **CI-aware.** Commands may behave differently when the `CI` environment variable is set, such as failing on warnings or never prompting. Each command's section says how.
- **Side effects are never cached.** Every target that changes or reads state outside the repository sets `cache: false`.

## Command surfaces

| Surface     | Owns                                                                                | Examples                                                                | Must not contain                                           |
| ----------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| Nx          | Every command that acts on a project, including deployment                          | `nx test web-ui`, `nx build api`, `nx deploy api`, `nx plan foundation` | —                                                          |
| mise tasks  | The workstation, the session, the target environment, and repository-wide workflows | `mise prep`, `mise session-up`, `mise env-switch`, `mise verify`        | A task that wraps a single `nx <target> <project>` command |
| npm scripts | npm lifecycle events only                                                           | `prepare`, `preinstall`, `postinstall`, `version`, `prepublishOnly`     | Custom verbs, or anything run as `npm run <custom>`        |

A task invokes Nx only for commands that compose many targets, such as `nx run-many` across several targets or projects. It never wraps `nx <target> <project>`; contributors run that directly. The one exception is [`mise start`](#mise-start), since starting the whole system is what a newcomer tries first, and which project does that is a detail they shouldn't need to know.

To see what's available:

- `mise tasks` lists every task, and `mise.toml` defines them in the order that work happens.
- `nx show project <project>` lists a project's targets.
- `nx show projects --with-target <target>` lists the projects that have a target.

A **project** is an app, service, library, test suite, or infrastructure module that Nx knows about. A **target** is a task a project can run. Unit tests are **fast**. Every other kind, such as image and end-to-end tests, is **slow**.

### Sequential composites

Where steps must run in order, and a chain of `dependsOn` can't express it, a target runs them as sequential Nx commands with `nx:run-commands`, `parallel: false`, and `NX_TUI` set to `false`. These are sequential composites, such as `db-reset`. They follow three rules:

- **Steps are leaf targets.** A composite never calls another composite, so every step it runs is visible in its own command list.
- **Steps skip their dependencies.** Each nested command passes `--exclude-task-dependencies`, so a nested invocation never reruns a check or a step the composite already runs.
- **The composite declares what its steps need.** Its own `dependsOn` includes every check its steps would have depended on, so those run once, before the first step.

`--exclude-task-dependencies` requires Nx 19.6 or later.

## Commands project

The `commands` project, in `tools/commands/`, holds the repository's own command tooling: the scripts behind complex mise tasks, the prerequisite checks, and the unit tests for both. Its scripts are linted, type-checked, and tested by the same targets as every other project, so `mise verify` covers them.

Each script is the single implementation of what it does. A mise task calls its script directly, rather than through Nx, and an Nx target in `commands` calls the same script. Neither wraps the other.

### Check targets

Other projects' targets depend on these to fail fast with a useful message. Nx runs each check at most once per invocation, however many targets depend on it. Checks read workstation state, so none is cached.

A check exists only where the failure it catches would otherwise surface late in a task graph or with an unclear error. For example, without `machine-check`, `nx deploy api` could build and package for minutes before failing on a missing CLI.

| Target          | Passes when                                                                                                                                                                                                                                                                                                                  | Fails naming                                                     | Targets that depend on it                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `machine-check` | mise is installed, has installed every tool that `mise.toml` and `global.json` pin, and is where the `PATH` finds each of their commands, and every CLI that mise doesn't install, such as Podman, is installed                                                                                                              | The missing or wrong tool                                        | Every target that runs a command, except [ops targets](#ops-targets) and checks                                |
| `repo-check`    | Dev certificates are trusted, on macOS, and local server routes are registered                                                                                                                                                                                                                                               | `mise repo-wire`                                                 | `dev`, `debug`, `cross-host-test`, `e2e`                                                                       |
| `session-check` | The container runtime is running, and any registry auth that local work needs is valid                                                                                                                                                                                                                                       | `mise session-up`                                                | `dev`, `debug`, `cross-host-test`, `e2e`, `image-test`, and `package` for projects that build container images |
| `ops-check`     | An environment is selected, and its folder in `envs/` exists, every CLI that deployment needs is installed, such as the AWS CLI and SOPS, the files that deployment needs exist and are valid, and the environment's AWS profile is signed in. In CI, `DEPLOY_ENV` is set, and the session is that environment's deploy role | The `ops` section to add, the missing tool, or `mise session-up` | Ops targets                                                                                                    |

`repo-check` requires a trusted certificate only on macOS. Elsewhere, trust varies by distribution, so `repo-wire` may be unable to provide it, and everything still runs, with the browser warning about the dashboard.

`ops-check` is separate from the others so that a contributor who never deploys can build, test, and run everything without deployment tools or AWS access. `machine-check` stays unaware of ops, so a contributor missing the AWS CLI can still run `nx test web-ui`. OpenTofu is the exception. It stays in `machine-check`, since the commit hook and `check-syntax` need it.

#### Ops targets

`plan`, `apply`, `destroy`, `deploy`, `undeploy`, `apply-infra`, and `deploy-code` are **ops targets**, and each depends on `ops-check`. A `deploy` that only composes other targets, with `nx:noop`, gets it through its steps. An ops target doesn't also need `session-check`: `package` declares it where an image is built.

#### Declaring checks

A target declares each check in its own `dependsOn`, even where that repeats across projects:

```json
"dependsOn": [{ "projects": ["commands"], "target": "machine-check" }]
```

> [!WARNING]
> Don't declare checks in `targetDefaults`. A project-level `dependsOn` replaces the one in `targetDefaults` instead of merging with it, so a project that adds its own dependencies would silently lose its checks. The [guardrails](#guardrails) verify each target's effective configuration.

### Scripts

Scripts are TypeScript, run directly by Node, which strips the types without compiling them. mise, which installs Node, is the repository's one root prerequisite: without Node, every command fails immediately, so no check is needed for its absence.

- **Node version.** Type stripping is on by default in Node 22.18 and 23.6 or later. `mise.toml` pins an exact version that supports it. On an older Node, a script fails with an unknown file extension error rather than `machine-check`'s message.
- **Erasable syntax only.** Node removes types but doesn't transform code, so scripts can't use enums, namespaces with runtime code, parameter properties, or import aliases. The project's `tsconfig.json` sets `erasableSyntaxOnly` and `verbatimModuleSyntax`, so `typecheck` catches these, and type-only imports use `import type`.
- **Explicit extensions.** Relative imports name the `.ts` file, such as `import { findCli } from './cli.ts'`, which `allowImportingTsExtensions` lets `tsc` accept.
- **Bootstrap scripts.** Scripts that run before `deps-restore`, such as `machine-check`, import only Node's built-in modules, since no packages are installed yet.
- **Testing.** Scripts are linted with ESLint, type-checked with `tsc --noEmit`, and unit-tested with Vitest, like every other TypeScript project.

`mise machine-check` runs `node tools/commands/src/machine-check.ts`, and the `commands` project's `machine-check` target runs the same file. `mise diagnose` runs each check's script for its matching scope.

## Command summary

**mise tasks**

| Command                          | Default    | Depends on                           |
| -------------------------------- | ---------- | ------------------------------------ |
| `diagnose [scope]`               | All scopes | —                                    |
| `machine-check`                  | —          | —                                    |
| `repo-wire`                      | —          | `machine-check`                      |
| `deps-restore`                   | —          | `machine-check`                      |
| `deps-audit`                     | —          | `deps-restore`                       |
| `deps-upgrade`                   | —          | `deps-restore`                       |
| `session-up`                     | —          | `machine-check`                      |
| `session-down`                   | —          | —                                    |
| `catchup`                        | —          | `deps-restore`, then all `db-prep`   |
| `prep`                           | —          | `catchup`, `repo-wire`, `session-up` |
| `verify`                         | —          | `deps-restore`                       |
| `start` (or `run`)               | —          | `deps-restore`                       |
| `env-show`                       | —          | —                                    |
| `env-switch <name>`              | —          | —                                    |
| `tofu <configuration> <command>` | —          | —                                    |
| `clean`                          | —          | —                                    |
| `nuke`                           | —          | `clean`, then all `db-drop`          |

**Nx targets**

| Target                                                      | Projects that have it                                        | Depends on                                | Checks                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------- | -------------------------------------------------------------- |
| `machine-check`, `repo-check`, `session-check`, `ops-check` | `commands`                                                   | —                                         | —                                                              |
| `start`, and a `debug` that starts something                | Apps and services                                            | —                                         | `machine-check`, `repo-check`, `session-check`                 |
| `test`                                                      | Projects with fast tests                                     | —                                         | `machine-check`                                                |
| `image-test`                                                | Deployables with image tests                                 | `package`                                 | `machine-check`, `session-check`                               |
| `smoke-test`                                                | Projects with smoke suites                                   | —                                         | `machine-check`                                                |
| `cross-host-test`, `e2e`                                    | Projects with that kind of suite                             | —                                         | `machine-check`, `repo-check`, `session-check`                 |
| `check-syntax`, `typecheck`, `lint`                         | Projects with source files; `check-syntax` is on `workspace` | —                                         | `machine-check`                                                |
| `build`                                                     | Projects that compile or transpile                           | `^build`                                  | `machine-check`                                                |
| `package`                                                   | Deployables and publishable libraries                        | `build`                                   | `machine-check`, plus `session-check` where it builds an image |
| `db-create`, `db-drop`, `db-migrate`, `db-seed`, `db-prep`  | Projects that own a database schema                          | See [Database targets](#database-targets) | `machine-check`                                                |
| `db-recreate`, `db-reset`                                   | Projects that own a database schema                          | Run other targets in sequence             | `machine-check`                                                |
| `plan`, `apply`, `destroy`                                  | Each shared root (`infra-*`)                                 | —                                         | `ops-check`                                                    |
| `deploy`                                                    | Apps and services                                            | `package`, `^deploy`                      | `ops-check`, directly or through its steps                     |
| `apply-infra`, `deploy-code`                                | Deployables that use two deployment tools                    | See [`deploy`](#deploy)                   | `ops-check`                                                    |
| `undeploy`                                                  | Apps and services                                            | —                                         | `ops-check`                                                    |
| `clean`                                                     | Projects with build output                                   | —                                         | —                                                              |

Every target needs `deps-restore`, since Nx loads its plugins from installed packages. Database targets need their database server running, and fail fast on their own without it. The mise tasks table omits `--quiet`, which [Design principles](#design-principles) describes.

## Diagnose

### `diagnose`

Reports whether each layer of the workstation and repository is ready, without changing anything. For each failed check, it names the command that fixes it, if there is one, and it exits nonzero if any check fails.

| Scope     | Checks                                                                  |
| --------- | ----------------------------------------------------------------------- |
| `machine` | Everything that `machine-check` checks                                  |
| `repo`    | Everything that `repo-check` checks                                     |
| `session` | Everything that `session-check` checks, and local databases are running |
| `deps`    | Installed runtimes and packages match the lockfiles                     |
| `db`      | Each database exists and has no pending migrations                      |
| `ops`     | Everything that `ops-check` checks                                      |
| `env`     | An environment is selected, and its foundation has no pending changes   |

Each scope runs a script in the [`commands` project](#commands-project). The `machine`, `repo`, `session`, and `ops` scopes run the same scripts as the [check targets](#check-targets).

- **Usage:** `mise diagnose [machine|repo|session|deps|db|ops|env]`
- **Default:** all scopes, except that `ops` and `env` run only when the target environment has a `workstation-config.yaml`
- **Similar:** .NET `dotnet --info`, `dotnet sdk check` · Node `npm doctor`, `npm ls` · Python `pip check` · Rust `rustup show` · Go `go env` · Other `brew doctor`, `flutter doctor`, `prisma migrate status`, `tofu plan -detailed-exitcode`

> [!NOTE]
> The `env` scope needs a valid session and can take noticeably longer than the other scopes.

## Machine and repository

### `machine-check`

Reports whether the workstation has the tools every contributor needs, without changing anything. mise installs every tool it can, at the versions that `mise.toml` and `global.json` pin, so that workstations, CI, and cloud sessions all run the same ones. Tools that only deployment needs are checked by `ops-check` too, for their presence.

| Finding                                                                                 | Severity | Exit code |
| --------------------------------------------------------------------------------------- | -------- | --------- |
| mise, or a tool it doesn't install, such as the container runtime, is unavailable       | Problem  | Nonzero   |
| mise can't read `mise.toml`, such as because it doesn't trust it                        | Problem  | Nonzero   |
| mise hasn't installed a pinned version of a tool                                        | Problem  | Nonzero   |
| The `PATH` finds a pinned tool's command somewhere other than mise                      | Problem  | Nonzero   |
| The container runtime is misconfigured, such as with too little memory for the workload | Problem  | Nonzero   |

It asks mise which tools it has installed, and where their commands are, and compares those with what the `PATH` finds first, through any links, so that a mise shim counts as mise's. So every pinned tool, Node included, is checked to the exact version. `engines` in `package.json` names Node's version too, so npm agrees, and a test keeps `engines` and every image with a Node base in step with `mise.toml`. Where a command fixes a finding, such as `mise install` or `mise trust`, the report names it.

It finds CLIs by looking them up on the `PATH` rather than running them, and asks mise only twice, so it stays quick enough to run at the head of every task graph. It reads the container runtime's configuration, which works while the runtime is stopped, and doesn't start it.

With `--quiet`, it prints only problems, so a healthy workstation prints nothing. Tasks that depend on it use this, and so does its target, so that it doesn't bury warnings in a run's output.

- **Usage:** `mise machine-check [--quiet]` · as a prerequisite: the `commands` project's `machine-check` target
- **Similar:** .NET `dotnet sdk check` · Node `npm doctor` · Rust `rustup show` · Go `go env` · Other `brew doctor`, `flutter doctor`

### `repo-wire`

Registers the repository with workstation-global setup and restores local-only files. Typical work includes trusting a dev certificate, registering local server or proxy routes that point into the repository, and restoring git-ignored secrets and env files.

With `--quiet`, it prints nothing if everything is already wired. It still explains a change it has to make, such as one that asks for a password.

- **Usage:** `mise repo-wire [--quiet]`
- **Depends on:** `machine-check`, because the repository's only wiring, trusting the dev certificate, needs just the .NET SDK
- **Similar:** .NET `dotnet dev-certs https --trust`, `dotnet user-secrets` · Node `mkcert -install` · Other `direnv allow`, `mise trust`

> [!IMPORTANT]
> If package installs need registry credentials stored in a static `.npmrc`, those credentials belong in `repo-wire`, and `repo-wire` must run before `deps-restore`. Credentials that expire belong in `session-up`.

## Dependencies

### `deps-restore`

Installs the packages recorded in the lockfiles. It finishes quickly when everything installed already matches. It changes a lockfile only when a project file no longer matches it. When `CI` is set, it fails on a stale lockfile instead.

It fails early if an incompatible runtime is active, before installing anything, because its prerequisite `machine-check` finds any tool that isn't the version mise pins. A command can't change the runtime of the shell that ran it, so it doesn't install one: installing a version would still leave the contributor's own commands on the wrong one, until mise's shell activation selects it. `.npmrc` also sets `engine-strict`, so npm commands run directly fail on an incompatible runtime too.

- **Usage:** `mise deps-restore [--quiet]`
- **Depends on:** `machine-check`
- **Similar:** .NET `dotnet restore` · Node `npm ci`, `npm install` · Python `uv sync`, `poetry install`, `pip install -r` · Rust `cargo fetch` · Go `go mod download` · Other `mise install`

### `deps-audit`

Reports security advisories and outdated dependencies, without changing anything. It only reports, so it exits zero whatever it finds. A scan in CI is what fails on an advisory.

- **Usage:** `mise deps-audit`
- **Depends on:** `deps-restore`
- **Similar:** .NET `dotnet list package --vulnerable`, `dotnet list package --outdated` · Node `npm audit`, `npm outdated` · Python `pip-audit`, `pip list --outdated` · Rust `cargo audit`, `cargo outdated` · Go `govulncheck`, `go list -u -m all`

### `deps-upgrade`

Upgrades dependencies to the latest versions allowed, and updates the lockfiles. It never moves past an npm range or an exact version. .NET's packages name a minimum that resolves to itself, so they have no range to follow, and .NET has no command to stay within one. So a script moves each to the newest version in its major version, which matches `^`, except for those that move in step with something else, which it reports and holds.

- **Usage:** `mise deps-upgrade`
- **Depends on:** `deps-restore`
- **Similar:** .NET `dotnet outdated --upgrade` · Node `npm update`, `npm-check-updates`, `nx migrate` · Python `uv lock --upgrade`, `poetry update` · Rust `cargo update`, `cargo upgrade` · Go `go get -u ./...`

## Session

### `session-up`

Starts everything that expires or stops at logout: authenticates cloud and registry CLIs, starts the container runtime, and starts local databases.

In this repository, it starts the Podman machine. It selects the `dev` [target environment](#target-environment) if none is selected, which it says even with `--quiet`. When the target environment has a `workstation-config.yaml`, which marks a contributor as one who deploys, it also signs in to that AWS profile. GitHub CLI isn't included, since its sign-in doesn't normally expire, and local databases won't be, since the Aspire AppHost starts them. When `CI` is set, it only verifies that credentials and the container runtime are available, since the pipeline provides them.

Nx targets that need a session don't run this. They depend on `session-check`, or `ops-check` for AWS, which fail fast with a message naming `mise session-up`.

- **Usage:** `mise session-up [--quiet]`
- **Depends on:** `machine-check`
- **Similar:** .NET Aspire AppHost · Other `aws sso login`, `az login`, `gcloud auth login`, `podman machine start`, `docker compose up -d`

### `session-down`

Stops local databases and the container runtime, and signs out of CLIs where supported, including the target environment's AWS profile.

- **Usage:** `mise session-down`
- **Similar:** `docker compose down`, `podman machine stop`, `aws sso logout`

## Entry points

### `catchup`

Brings dependencies and every database up to date after pulling or switching branches: runs `deps-restore`, then `nx run-many -t db-prep`. Until a project has a `db-prep` target, it only runs `deps-restore`.

`deps-restore` runs first so that an incompatible runtime stops the task before anything needs a database.

- **Usage:** `mise catchup [--quiet]`
- **Depends on:** `deps-restore`, then every project's `db-prep`
- **Similar:** Scripts to Rule Them All `script/update` · Python `uv sync` (dependencies only)

### `prep`

The one command to run after cloning and at the start of each day. It catches up, wires the repository, and starts the session. Catching up comes first so that an incompatible runtime stops it before anything asks the contributor to sign in.

- **Usage:** `mise prep`
- **Depends on:** `catchup`, `repo-wire`, `session-up`
- **Similar:** Scripts to Rule Them All `script/setup` · Rails `bin/setup` · Other `make setup`, `bootstrap`, `init`

## Workflows

Each workflow is a mise task that composes many Nx targets, or Nx and other steps, across the whole repository. To run one step for a single project, use its Nx target, such as `nx lint web-ui`.

### `mise start`

Starts every app and service, by restoring dependencies, then running [`nx start app-host`](#start). This is the one task that wraps a single Nx target, as [Command surfaces](#command-surfaces) explains. To start one project alone, use its `start` target.

- **Usage:** `mise start [--no-tui]`
- **Depends on:** `deps-restore`
- **Similar:** Node `npm start` · Other `docker compose up`, `foreman start`

### `verify`

The gate to pass before pushing. It runs `nx run-many -t check-syntax typecheck lint build test`, in one Nx run, so that they share one terminal UI. `check-syntax` asks each formatter to parse its files, and ignores whether they're formatted. `build` is included since .NET's compiler and analyzers run only in a build.

The CI pipeline runs it too. When `CI` is set, warnings are errors, and it adds what's slow or needs a container runtime: `cross-host-test`, `check-openapi`, `image-test`, `scan-image`, `tofu-check`, `tflint`, `scan-secrets`, and `scan-dependencies`. So `CI=true mise verify` reproduces the pipeline's verification locally, given a running session.

There are no separate `check` or `fix` tasks. To run one step, use its Nx target, and the commit hook formats files.

- **Usage:** `mise verify`
- **Depends on:** `deps-restore`
- **Similar:** GNU `make check` · Maven `verify` · Python `tox`, `nox` · Scripts to Rule Them All `script/cibuild` · Other `pre-commit run --all-files`

## Dev loop targets

### `start`

Starts an app or service, and reruns or hot-reloads it when files change, if the project supports that. There's no separate target to run a project without watching it.

In this repository, every app and service supports it. `nx start app-host` starts the Aspire AppHost, which starts every other app and service, so Nx builds what's needed and Aspire supervises what's running. So don't run `nx run-many -t start`, which would start each of them a second time.

- **Usage:** `nx start <project>`
- **Similar:** .NET `dotnet watch` · Node `npm run dev`, `nx serve` · Python `uvicorn --reload`, `flask run --debug` · Rust `bacon`, `cargo watch` · Go `air`

### `debug`

Starts an app or service with a debugger attached, or ready for one to attach. If it can't do that from a shell, it exits nonzero and says how to debug the project.

In this repository, `public-website` starts with the Node inspector on port 9229. `api` and `app-host` name their VS Code configuration, since a shell can't attach a .NET debugger without another tool, and they depend on no checks, since they start nothing. To debug tests, use the editor's gutter icons, or its Run and Debug configurations.

- **Usage:** `nx debug <project>`
- **Similar:** Node `node --inspect` · Python `python -m debugpy` · Rust `rust-lldb`, `rust-gdb` · Go `dlv debug`

### `test`

Runs a project's unit tests. In this repository, this includes .NET component tests, which host the app in memory, since they're as fast.

- **Usage:** `nx test <project>` · all: `nx run-many -t test` · changed: `nx affected -t test`
- **Similar:** .NET `dotnet test` · Node `npm test`, `vitest`, `jest` · Python `pytest` · Rust `cargo test`, `cargo nextest` · Go `go test ./...`

### `image-test`, `smoke-test`, `cross-host-test`, `e2e`

Each runs a project's slow tests of one kind. Nx fails if the project doesn't have the target, and `run-many` skips projects that don't.

| Target            | Tests                                    | Checks besides `machine-check` |
| ----------------- | ---------------------------------------- | ------------------------------ |
| `image-test`      | A deployable's image, in a container     | `session-check`                |
| `smoke-test`      | A deployment, at `DEPLOYED_URL`          | —                              |
| `cross-host-test` | Hosts together, as the AppHost runs them | `repo-check`, `session-check`  |
| `e2e`             | User journeys, in a browser              | `repo-check`, `session-check`  |

`e2e` keeps the name Nx's Playwright plugin gives it, since that's what Nx users expect.

- **Usage:** `nx <target> <project>` · all: `nx run-many -t <target>`
- **Similar:** .NET `dotnet test --filter` · Node `nx e2e`, `playwright test` · Other `cargo test --test`

A delegating target declares no checks, since it runs nothing. Its suite's target declares them, and they run all the same.

A suite that lives in its own project, such as `web-ui-e2e`, has the real target. The project it tests gets a target of the same name that delegates to it, so a project can always be tested by its own name:

```json
// apps/web-ui/project.json (excerpt)
"e2e": {
  "executor": "nx:noop",
  "dependsOn": [{ "projects": ["web-ui-e2e"], "target": "e2e" }]
}
```

### `check-syntax`, `typecheck`, `lint`

The steps of [`verify`](#verify) that read source files, without changing them. `check-syntax` covers the whole repository, from the `workspace` project.

- **Usage:** `nx check-syntax workspace` · `nx typecheck <project>` · `nx lint <project>`

## Build and package targets

### `build`

Compiles or transpiles a project, after building the projects it depends on.

- **Usage:** `nx build <project>` · all: `nx run-many -t build`
- **Depends on:** `^build`
- **Similar:** .NET `dotnet build` · Node `npm run build`, `tsc`, `nx build` · Rust `cargo build` · Go `go build`

### `package`

Creates a deployment artifact or a publishable package.

In this repository, each deployable's is its image, tagged with `HEAD`'s full SHA. The API's depends on `restore` rather than `build`, since `dotnet publish` compiles it again, in Release, and wouldn't use a Debug build.

- **Usage:** `nx package <project>` · all: `nx run-many -t package`
- **Depends on:** `build`, or `restore` where packaging compiles
- **Similar:** .NET `dotnet publish`, `dotnet pack` · Node `npm pack`, esbuild bundles · Python `python -m build`, `uv build` · Rust `cargo package` · Go `goreleaser` · Containers `podman build`, `docker build`

## Database targets

Each project that owns a database schema has these targets, so a second database needs no new commands. Each one needs its database server running, and fails fast with a message naming the command that starts it. None is cached.

| Target        | Does                                                                | Depends on   | Similar                                                                                                          |
| ------------- | ------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------- |
| `db-create`   | Creates the local database if it doesn't exist, with no schema      | —            | Postgres `createdb` · Rails `db:create` · Rust `sqlx database create`                                            |
| `db-drop`     | Deletes the local database                                          | —            | .NET `dotnet ef database drop` · Postgres `dropdb` · Rails `db:drop` · Rust `sqlx database drop`                 |
| `db-migrate`  | Applies pending schema migrations, keeping existing data            | `db-create`  | .NET `dotnet ef database update` · Node `prisma migrate deploy` · Python `alembic upgrade head` · Go `goose up`  |
| `db-seed`     | Loads development seed data, upserting so reruns never duplicate it | `db-migrate` | .NET EF Core `HasData` · Node `prisma db seed` · Python Django `loaddata` · Rails `db:seed`                      |
| `db-prep`     | Brings the database up to date: migrates, then seeds                | `db-seed`    | Rails `db:prepare`                                                                                               |
| `db-recreate` | Runs `db-drop`, then `db-create`                                    | —            | Postgres `dropdb` then `createdb` · Rails `db:drop db:create`                                                    |
| `db-reset`    | Runs `db-drop`, `db-create`, `db-migrate`, then `db-seed`           | —            | .NET `dotnet ef database drop` then `update` · Node `prisma migrate reset` · Rails `db:reset` · Go `goose reset` |

`db-recreate` and `db-reset` are [sequential composites](#sequential-composites). `dependsOn` only promises that prerequisites finish first, not an order among them, so they can't list their steps there: a drop and a create could run at the same time. Instead, each runs its steps as sequential Nx commands on the same project:

```json
// apps/api/project.json (excerpt)
"db-reset": {
  "executor": "nx:run-commands",
  "cache": false,
  "options": {
    "parallel": false,
    "env": { "NX_TUI": "false" },
    "commands": [
      "nx db-drop $NX_TASK_TARGET_PROJECT --exclude-task-dependencies",
      "nx db-create $NX_TASK_TARGET_PROJECT --exclude-task-dependencies",
      "nx db-migrate $NX_TASK_TARGET_PROJECT --exclude-task-dependencies",
      "nx db-seed $NX_TASK_TARGET_PROJECT --exclude-task-dependencies"
    ]
  }
}
```

- **Usage:** `nx <target> <project>` · every database: `nx run-many -t <target>`

## Deployment

Deployment has two tiers, which Nx treats differently.

| Tier              | What it holds                                                                                                                                  | Nx project                           | Targets              | Changes |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | -------------------- | ------- |
| Foundation        | AWS resources that two or more apps or services share, such as the network, IAM baseline, DNS, and the tagging and cost-allocation conventions | `foundation`, in `infra/foundation/` | `plan`, `apply`      | Rarely  |
| Apps and services | Independently deployable units, each owning its code and the resources only it uses                                                            | One project per app or service       | `deploy`, `undeploy` | Often   |

A resource that exactly one app or service uses belongs in that app's or service's own infrastructure, even if it feels like infrastructure.

### Target environment

Deployment targets act on the target environment, and each fails if none is selected, naming the fix. The selection is the `DEPLOY_ENV` environment variable, or else that line in the git-ignored `.env` file, which `session-up` and `env-switch` write, since a command can't change the variables of the shell that ran it. A `DEPLOY_ENV` that a contributor exports takes priority over the file, for that shell. CI has no such file, so the variable is its only source, and it never defaults.

#### Environment folders

Each deployment environment has a folder in `envs/`, such as `envs/dev/`, which holds what commands load for it. `envs/example/` shows each file, with made-up values, and can't be selected.

| File                           | Holds                                                                     | Encrypted | Checked in |
| ------------------------------ | ------------------------------------------------------------------------- | --------- | ---------- |
| `workstation-config.yaml`      | Each operator's own settings, such as the AWS profile's name              | No        | No         |
| `workstation-secrets.enc.yaml` | Each operator's own secrets, such as the state passphrase                 | Yes       | No         |
| `live-config.yaml`             | Settings that aren't secret, such as the state bucket's name              | No        | Yes        |
| `live-obfuscated.enc.yaml`     | What shouldn't be readable at a glance, such as the alert email addresses | Yes       | Yes        |

The plain files use a small part of YAML, read by a small reader using only Node's built-ins, since `diagnose` must work before anything is installed. A file that needs more fails, naming its line.

`live-config.yaml` holds what every OpenTofu configuration shares: the state bucket, the account ID, the region, and the base domain. They reach OpenTofu as `TF_VAR_*` variables, along with the folder's name as `environment`, and a `.tfvars` file beside a configuration holds only what that configuration needs. The bucket is a name, rather than an ARN, since that's what OpenTofu's S3 backend takes. These files may grow, split, or merge as they need to.

#### `env-show`

Shows the target environment.

- **Usage:** `mise env-show`
- **Similar:** Pulumi `pulumi stack` · Terraform `terraform workspace show` · Kubernetes `kubectl config current-context`

#### `tofu`

Runs any OpenTofu command on a configuration, with the target environment's settings and secrets, for what has no target, such as `output`, `-replace`, the bootstrap, and each deployable's configuration until it has `apply-infra`. It runs only what's named, so it doesn't initialize first.

- **Usage:** `mise tofu <configuration> <opentofu-command> [arguments...]`
- **Similar:** Terragrunt `terragrunt run`

#### `env-switch`

Selects the target environment, by setting `DEPLOY_ENV` in `.env`. It fails if the environment's folder doesn't exist.

- **Usage:** `mise env-switch <name>`
- **Similar:** Pulumi `pulumi stack select` · Terraform `terraform workspace select` · Kubernetes `kubectl config use-context`

### Foundation

The foundation is the tier of shared infrastructure. It's several OpenTofu root modules, each with its own state and Nx project, named `infra-*`, so that the layers charged by the hour can be destroyed without touching the rest. It isn't part of the deployment graph: no project depends on it, and it has no `deploy` target, so `nx run-many -t deploy` and `nx affected -t deploy` never include it. Its static checks, such as `check-syntax` and `lint`, run alongside every other project's.

Each root has the targets below, which run from a workstation. They run through one script, which initializes OpenTofu first, and passes the target environment's variables, and its secrets where the root needs them. It always passes `-reconfigure`, since without it OpenTofu refuses to run after a switch to another environment's bucket. It moves no state. `infra-bootstrap` has only `plan` and `apply`, since destroying the deploy role cuts CI off from AWS.

#### `plan`

Shows the changes `apply` would make to the target environment, without making them.

- **Usage:** `nx plan infra-dns`
- **Checks:** [`ops-check`](#ops-targets)
- **Similar:** OpenTofu `tofu plan` · Terraform `terraform plan` · Pulumi `pulumi preview` · AWS CDK `cdk diff`

#### `apply`

Applies a root to the target environment. It shows the plan and asks for confirmation, and nothing approves it automatically. Pass `--no-tui` to answer by typing. In Nx's terminal UI, which holds the keys, press Enter, then `i`, then answer. Where `CI` is set, it passes `-input=false`, so it fails rather than wait for an answer.

- **Usage:** `nx apply infra-dns --no-tui`
- **Checks:** [`ops-check`](#ops-targets)
- **Similar:** OpenTofu `tofu apply` · Terraform `terraform apply` · Pulumi `pulumi up`

#### `destroy`

Destroys a root's resources in the target environment. It asks first, as `apply` does.

- **Usage:** `nx destroy infra-network --no-tui`
- **Checks:** [`ops-check`](#ops-targets)
- **Similar:** OpenTofu `tofu destroy` · Terraform `terraform destroy` · Pulumi `pulumi destroy`

#### Foundation interface

The foundation exposes stable outputs only, such as network and subnet IDs, role ARNs, hosted zone IDs, and bucket names. Apps and services may read those outputs. They must not reference the foundation's internal state or resource names, or create or modify its resources. If the outputs are missing or unreadable, an app's or service's deployment fails fast with a message naming `nx apply foundation`.

The outputs are a versioned interface:

- Adding an output is always safe.
- Renaming or removing an output, or changing its meaning, takes three steps: add the new output, migrate every consumer, then remove the old one.

### Apps and services

#### `deploy`

Deploys an app's or service's infrastructure and code to the target environment in one step. Each target delegates to the real deployment tool, which remains responsible for drift detection, rollbacks, and secrets. Nx contributes ordering, composition, and change filtering. When `CI` is set, it never prompts.

When a project's infrastructure and code are deployed by one tool, `deploy` runs it directly. When they're deployed by two, the project splits the work into two targets, and `deploy` composes them:

```json
// apps/app-a/project.json (excerpt)
"targets": {
  "apply-infra": {
    "command": "tofu apply",
    "dependsOn": [{ "projects": ["commands"], "target": "ops-check" }],
    "cache": false
  },
  "deploy-code": {
    "command": "./scripts/deploy-code.sh",
    "dependsOn": [
      { "projects": ["commands"], "target": "ops-check" },
      "apply-infra"
    ],
    "cache": false
  },
  "deploy": {
    "executor": "nx:noop",
    "dependsOn": ["package", "deploy-code", "^deploy"],
    "cache": false
  }
}
```

`apply-infra` and `deploy-code` stay individually runnable, for work that needs a step between them, such as a data migration, or for inspecting drift.

A project that consumes another app or service at runtime declares it in `implicitDependencies`, and `^deploy` then deploys the provider first. Runtime dependencies usually aren't imports, so Nx can't infer them.

- **Usage:** `nx deploy <project>` · all: `nx run-many -t deploy` · changed: `nx affected -t deploy`
- **Depends on:** `package`, and `^deploy`
- **Checks:** [`ops-check`](#ops-targets)
- **Similar:** AWS CDK `cdk deploy` · SST `sst deploy` · Azure `azd deploy` · Serverless `serverless deploy` · Pulumi `pulumi up`

#### `undeploy`

Removes an app or service from the target environment. When `CI` is set, it never prompts.

- **Usage:** `nx undeploy <project>`
- **Checks:** [`ops-check`](#ops-targets)
- **Similar:** AWS CDK `cdk destroy` · SST `sst remove` · Azure `azd down` · Serverless `serverless remove` · Pulumi `pulumi destroy`

### State and tool ownership

- **One state per deployable unit.** The foundation has one state, and so does each app and service.
- **One tool per resource.** No resource is managed by two tools.
- **Tags at deploy time.** Each app or service applies the foundation's tagging and cost-allocation conventions to its own resources, which is where per-app cost visibility comes from.

## Cleanup

### `clean`

Deletes compiled and packaged build output, and clears tool caches: runs `nx run-many -t clean`, then `nx reset`. It has no options. Installed packages, Podman's images, and OpenTofu's `.terraform/` folders are untouched.

- **Usage:** `mise clean`
- **Similar:** .NET `dotnet clean` · Node `nx reset` · Rust `cargo clean` · Go `go clean -cache` · Git `git clean -X`

> [!CAUTION]
> `clean` never deletes local secret or env files. `git clean -X` does, because it deletes every ignored file, even with a glob pathspec.

### `nuke`

Returns the repository to nearly a fresh clone: runs `clean`, drops every local database with `nx run-many -t db-drop`, deletes all remaining generated files and installed packages, and unsets `core.hooksPath` if it's set. Otherwise, commits would run hooks whose packages it deleted. `deps-restore` sets it again, through husky's `prepare` script. Source files, uncommitted work, what `repo-wire` set up, the target environment selection, and anything deployed are untouched.

- **Usage:** `mise nuke`
- **Depends on:** `clean`, then every project's `db-drop`
- **Similar:** GNU `make distclean` · Git `git clean -fdx`, which also deletes untracked files

## Guardrails

| Risk                                                                            | Guardrail                                                                                                                                                           |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A side-effectful target is cached, including by a remote cache                  | A check verifies that every `plan`, `apply`, `deploy`, `undeploy`, `apply-infra`, `deploy-code`, `db-*`, `start`, `debug`, and `*-check` target sets `cache: false` |
| A target loses its prerequisite check, such as by overriding `targetDefaults`   | A check verifies each target's effective `dependsOn` against the [check targets](#check-targets) table                                                              |
| A sequential composite reruns dependencies or nests another composite           | A check fails if a composite's nested `nx` command omits `--exclude-task-dependencies` or names a composite                                                         |
| The foundation enters the deployment graph                                      | A check fails if `foundation` has a `deploy` target or any project depends on it                                                                                    |
| A custom npm script appears, and Nx silently turns it into a target             | A check fails if any package.json `scripts` key isn't an npm lifecycle event                                                                                        |
| A mise task, other than `start`, wraps a single `nx <target> <project>` command | Code review, against [Command surfaces](#command-surfaces)                                                                                                          |
| Interactive prompts break CI                                                    | Every command has a non-interactive path when `CI` is set                                                                                                           |
| Consumers deploy in the wrong order                                             | `^deploy`, with runtime dependencies declared in `implicitDependencies`                                                                                             |
| A resource is managed by two tools                                              | Code review, against [State and tool ownership](#state-and-tool-ownership)                                                                                          |

The checks run in `verify`.

## Accepted trade-offs

- **Two command surfaces instead of one.** Contributors type `nx` for project work and `mise` for everything else. Nx alone can't express workstation and repository work ergonomically, and mise tasks alone would duplicate Nx's graph, caching, and change filtering.
- **Nx targets don't run workstation prerequisites.** `nx deploy api` doesn't sign in for the contributor; its `session-check` says to run `mise session-up`.
- **Checks add latency.** A check runs on every invocation of a target that depends on it, so even `nx test web-ui` starts Node once more for `machine-check`. Checks look up CLIs rather than running them, to keep that cost small.
- **Checks repeat across projects.** Each target declares its checks in its own `dependsOn`, since `targetDefaults` can't hold them safely. The guardrails catch a missing one.
- **TypeScript instead of a scripting language.** Ops tooling is more often Python or shell, but TypeScript adds no language or runtime the repository doesn't already have, and reuses its lint, type-check, and test setup.
- **Sequential composites repeat their steps.** `db-reset` lists the migrate and seed steps that `db-prep` also reaches through its chain, so a step added to one must be added to the other. In exchange, every composite's full sequence is visible in one place.
- **Some repository-wide runs are longer to type.** All unit tests is `nx run-many -t test`. It's standard Nx, and `nx affected` usually serves better anyway.
- **Delegating test targets are declared by hand.** A suite in its own project needs a delegating target in the project it tests. If enough of these accumulate, an Nx inference plugin can create them from the naming convention instead.
- **Foundation changes ripple slowly.** Nothing makes consumers redeploy after a foundation change. Consumers that need a new output are redeployed deliberately.
- **`deploy` composes infrastructure and code.** That's correct for most deployments. Projects needing an ordered step between them run `apply-infra` and `deploy-code` separately.

## Open questions

`[QUESTION]` Will CI assume a deployment role through OIDC, or use a machine-scoped secret, and does that choice change any target's script?

## Implementation notes

**mise tasks.** Keep the tasks inline in `mise.toml`, in the order of this proposal's sections, with hyphenated names, and a `description` for each, which `mise tasks` lists. mise has no groups, so the shared prefixes, such as `deps-` and `env-`, keep each stage together. Declare flags and arguments in a `usage` spec, and read them as `usage_*` variables. List prerequisites in `depends`, with arguments, such as `"deps-restore --quiet"`, which mise runs at most once per invocation. mise runs `depends` at once, so where steps must run in order, list them in `run`, as `{ task = "…" }` entries. Set `raw = true`, so that tasks run one at a time, connected to the terminal, for prompts and Nx's terminal UI, and `task.quiet`, so that mise doesn't echo each command. A task that wraps another CLI, such as `tofu`, sets `raw_args`, so that every argument reaches it. Read `CI` in shell, with `${CI:-}`. `run` is a Tera template, so wrap a literal `{{` in `{% raw %}`.

**Nx target names.** `nx <target> <project>` works only when the target's name isn't an Nx command. That's why the dev loop target is `start` rather than `run`, there's no `format` target, and database targets are prefixed (`db-migrate`, not `migrate`). Avoid `run`, `format`, `migrate`, `watch`, `show`, `reset`, `release`, `graph`, and `exec`, among others. Where a plugin infers a target under another name, set the plugin's target name option to match this proposal.

**Nx caching.** Since Nx 17, a target is cached only when `cache: true` is set, directly or through `targetDefaults`. Setting `cache: false` on side-effectful targets protects them from a future default.

**Nx sequencing.** `dependsOn` promises that prerequisites finish first, not an order among them. Where order matters, either chain the dependencies, as `deploy-code` depends on `apply-infra`, or write a [sequential composite](#sequential-composites).

**Nx version.** This proposal requires Nx 19.6 or later, for `--exclude-task-dependencies`.

**Node and TypeScript.** Scripts in the `commands` project need Node 22.18, or 23.6 or later, for type stripping. Node ignores `tsconfig.json` when it runs them, so the project's `tsconfig.json` exists only for `typecheck`. It sets `noEmit`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, and `allowImportingTsExtensions`, with TypeScript 5.8 or later. The project's `package.json` sets `"type": "module"`, so scripts use `import` syntax.

**npm scripts.** Commands aren't exposed as package.json scripts. Running them through npm adds `npm run` and its output noise, mixes them with the scripts npm runs automatically during its lifecycle, and Nx would infer each one as a duplicate target. Keep lifecycle scripts trivial, such as `prepare` running husky.
