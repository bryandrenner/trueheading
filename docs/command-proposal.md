# Command Proposal

This proposal defines a small, consistent set of commands for each stage of a contributor's work in a repository, from checking a workstation to deploying a personal environment. Names favor what a full-stack engineer fluent in npm conventions would expect. The commands are implemented with a command runner such as just, or with plain scripts.

## Contents

- [Command Proposal](#command-proposal)
  - [Contents](#contents)
  - [Design principles](#design-principles)
  - [Command summary](#command-summary)
  - [Diagnose](#diagnose)
    - [`doctor`](#doctor)
  - [Machine and repository](#machine-and-repository)
    - [`machine check`](#machine-check)
    - [`repo wire`](#repo-wire)
  - [Dependencies](#dependencies)
    - [`deps restore`](#deps-restore)
    - [`deps audit`](#deps-audit)
    - [`deps upgrade`](#deps-upgrade)
  - [Session](#session)
    - [`session up`](#session-up)
    - [`session down`](#session-down)
  - [Database](#database)
    - [`db create`](#db-create)
    - [`db drop`](#db-drop)
    - [`db recreate`](#db-recreate)
    - [`db migrate`](#db-migrate)
    - [`db seed`](#db-seed)
    - [`db prep`](#db-prep)
    - [`db reset`](#db-reset)
  - [Entry points](#entry-points)
    - [`catchup`](#catchup)
    - [`prep`](#prep)
  - [Dev loop](#dev-loop)
    - [`run`](#run)
    - [`debug`](#debug)
    - [`unit-test`](#unit-test)
    - [`image-test`, `smoke-test`, `cross-host-test`, `e2e-test`](#image-test-smoke-test-cross-host-test-e2e-test)
    - [`check`](#check)
    - [`fix`](#fix)
    - [`verify`](#verify)
  - [Build and package](#build-and-package)
    - [`build`](#build)
    - [`package`](#package)
  - [Environments and deployment](#environments-and-deployment)
    - [`env show`](#env-show)
    - [`env switch`](#env-switch)
    - [`deploy`](#deploy)
    - [`undeploy`](#undeploy)
  - [Cleanup](#cleanup)
    - [`clean`](#clean)
    - [`nuke`](#nuke)
  - [Implementation notes](#implementation-notes)

## Design principles

- **Grammar.** Commands that act on a category of resource are `noun verb` (`db migrate`, `deps restore`, `env switch`). Frequent dev-loop commands are bare verbs (`run`, `check`). A bare noun runs its default verb.
- **One meaning per verb.** `run` and `debug` start an app or service, and never run tests. Each `*-test` command runs one kind of test. `check` reads and reports. `fix` changes files.
- **Idempotent and convergent.** Every command is safe to rerun, so when in doubt, run it. For example, `db create` creates the database only if it's missing, and seeds upsert rather than insert.
- **Self-sufficient.** Each command runs its own prerequisites. A prerequisite that's already satisfied finishes quickly. The exception is workstation tools, which contributors install themselves: `machine check` stops the command and reports what's missing.
- **Quiet prerequisites.** Most commands that others depend on accept `--quiet`, which prints only warnings and problems, so a prerequisite that's already satisfied prints nothing. Commands run their prerequisites this way.
- **Explicit destruction.** Commands that destroy say so: `drop`, `recreate`, `reset`, `undeploy`, `nuke`.
- **Few aliases.** An alias exists only when it's what a newcomer would type first and it means the same thing everywhere.
- **Local scope.** Commands do what's meaningful on a workstation. Shared environments are deployed by CI/CD.

A **target** names what a command acts on, such as `web-ui`, whichever project holds its code or its tests. So `unit-test web-ui` works whether the tests are in `web-ui` or `web-ui-tests`. Unit tests are **fast**. Every other kind, such as image and end-to-end tests, is **slow**.

## Command summary

| Command                        | Aliases                      | Default                             | Depends on                           |
| ------------------------------ | ---------------------------- | ----------------------------------- | ------------------------------------ |
| `doctor [scope]`               | —                            | All scopes                          | —                                    |
| `machine check`                | —                            | —                                   | —                                    |
| `repo wire`                    | —                            | —                                   | `machine check`                      |
| `deps restore`                 | `deps`, `deps install`       | Bare `deps` runs `restore`          | `machine check`                      |
| `deps audit`                   | —                            | —                                   | `deps restore`                       |
| `deps upgrade`                 | —                            | —                                   | `deps restore`                       |
| `session up`                   | `session`                    | Bare `session` runs `up`            | `machine check`                      |
| `session down`                 | —                            | —                                   | —                                    |
| `db create`                    | —                            | —                                   | `session up`                         |
| `db drop`                      | —                            | —                                   | `session up`                         |
| `db recreate`                  | —                            | —                                   | `db drop`, `db create`               |
| `db migrate`                   | `migrate`                    | —                                   | `db create`, `deps restore`          |
| `db seed`                      | `seed`                       | —                                   | `db migrate`                         |
| `db prep`                      | —                            | —                                   | `db seed`                            |
| `db reset`                     | —                            | —                                   | `db recreate`, `db prep`             |
| `catchup`                      | —                            | —                                   | `deps restore`, `db prep`            |
| `prep`                         | —                            | —                                   | `catchup`, `repo wire`, `session up` |
| `run [target]`                 | `start`, `dev`               | All apps and services               | `deps restore`                       |
| `debug <target>`               | —                            | Target required                     | `deps restore`                       |
| `unit-test [target]`           | `test`                       | All fast suites                     | `deps restore`                       |
| `image-test [target]`          | —                            | All image suites                    | `deps restore`, `session up`         |
| `smoke-test [target]`          | —                            | All smoke suites                    | `deps restore`                       |
| `cross-host-test [target]`     | —                            | All cross-host suites               | `deps restore`                       |
| `e2e-test [target]`            | —                            | All end-to-end suites               | `deps restore`                       |
| `check [scope]`                | `lint`                       | Syntax, types, and static analysis  | `deps restore`                       |
| `fix`                          | `format`                     | —                                   | `deps restore`                       |
| `verify`                       | —                            | —                                   | `check`, `test`                      |
| `build [target]`               | `compile`                    | All projects                        | `deps restore`                       |
| `package [target]`             | `pack`, `bundle`             | All packageable projects            | `build`                              |
| `env show`                     | `env`, `stack`, `stack show` | Bare `env` runs `show`              | —                                    |
| `env switch <name> [--create]` | `stack switch`               | —                                   | —                                    |
| `deploy [target]`              | —                            | `env`, then all deployable projects | `session up`, `package`              |
| `undeploy <target>`            | `teardown`                   | Target required                     | `session up`                         |
| `clean`                        | —                            | —                                   | —                                    |
| `nuke`                         | —                            | —                                   | `clean`, `db drop`                   |

Targets that need a database or container also depend on `session up`. The table omits `--quiet`, which [Design principles](#design-principles) describes.

## Diagnose

### `doctor`

Reports whether each layer of the workstation and repository is ready, without changing anything. For each failed check, it names the command that fixes it, if there is one, and it exits nonzero if any check fails.

| Scope     | Checks                                                                                  |
| --------- | --------------------------------------------------------------------------------------- |
| `machine` | Everything that `machine check` checks                                                  |
| `repo`    | Dev certificates, local server routes, and local secret files are in place              |
| `session` | Cloud and registry auth is valid; the container runtime and local databases are running |
| `deps`    | Installed runtimes and packages match the lockfiles                                     |
| `db`      | The database exists and has no pending migrations                                       |
| `env`     | The selected environment exists and has no pending infrastructure changes               |

- **Usage:** `doctor [machine|repo|session|deps|db|env]`
- **Default:** all scopes
- **Similar:** .NET `dotnet --info`, `dotnet sdk check` · Node `npm doctor`, `npm ls` · Python `pip check` · Rust `rustup show` · Go `go env` · Other `brew doctor`, `flutter doctor`, `prisma migrate status`, `pulumi preview --expect-no-changes`

> [!NOTE]
> The `env` scope needs a valid session and can take noticeably longer than the other scopes.

## Machine and repository

### `machine check`

Reports whether the workstation has the tools the repository needs, without changing anything. There are too many reasonable ways to install each tool for the repository to choose one, so contributors install them however they like. Specific runtime versions are pinned in the repository and checked by `deps restore`.

| Finding                                                                                 | Severity | Exit code  |
| --------------------------------------------------------------------------------------- | -------- | ---------- |
| A CLI or container runtime (for example, gh, the AWS CLI, or Podman) is unavailable     | Problem  | Nonzero    |
| The container runtime is misconfigured, such as with too little memory for the workload | Problem  | Nonzero    |
| No runtime version manager (for example, nvm or mise) was found                         | Warning  | Unaffected |

A missing version manager is only a warning, since a contributor may use one the check doesn't recognize, or manage the runtime some other way. Where a command fixes a finding, the report names it.

With `--quiet`, it prints only warnings and problems, so a healthy workstation prints nothing. Commands that depend on it use this.

- **Usage:** `machine check [--quiet]`
- **Similar:** .NET `dotnet sdk check` · Node `npm doctor` · Rust `rustup show` · Go `go env` · Other `brew doctor`, `flutter doctor`

### `repo wire`

Registers the repository with workstation-global setup and restores local-only files. Typical work includes trusting a dev certificate, registering local server or proxy routes that point into the repository, and restoring git-ignored secrets and env files.

With `--quiet`, it prints nothing if everything is already wired. It still explains a change it has to make, such as one that asks for a password.

- **Usage:** `repo wire [--quiet]`
- **Depends on:** `machine check`, because the repository's only wiring, trusting the dev certificate, needs just the .NET SDK
- **Similar:** .NET `dotnet dev-certs https --trust`, `dotnet user-secrets` · Node `mkcert -install` · Other `direnv allow`, `mise trust`

> [!IMPORTANT]
> If package installs need registry credentials stored in a static `.npmrc`, those credentials belong in `repo wire`, and `repo wire` must run before `deps restore`. Credentials that expire belong in `session up`.

## Dependencies

### `deps restore`

Installs the packages recorded in the lockfiles. It finishes quickly when everything installed already matches. It changes a lockfile only when a project file no longer matches it, and CI fails on a stale lockfile.

It fails early if an incompatible runtime is active, before installing anything. A command can't change the runtime of the shell that ran it, so it doesn't select one: installing a version would still leave the contributor's own commands on the wrong one. In this repository, npm does this check, because `.npmrc` sets `engine-strict`.

- **Usage:** `deps restore [--quiet]`
- **Aliases:** `deps`, `deps install`
- **Default:** bare `deps` runs `deps restore`
- **Depends on:** `machine check`
- **Similar:** .NET `dotnet restore` · Node `npm ci`, `npm install` · Python `uv sync`, `poetry install`, `pip install -r` · Rust `cargo fetch` · Go `go mod download` · Other `mise install`

### `deps audit`

Reports security advisories and outdated dependencies, without changing anything.

- **Depends on:** `deps restore`
- **Similar:** .NET `dotnet list package --vulnerable`, `dotnet list package --outdated` · Node `npm audit`, `npm outdated` · Python `pip-audit`, `pip list --outdated` · Rust `cargo audit`, `cargo outdated` · Go `govulncheck`, `go list -u -m all`

### `deps upgrade`

Upgrades dependencies and updates the lockfiles.

- **Depends on:** `deps restore`
- **Similar:** .NET `dotnet outdated --upgrade` · Node `npm update`, `npm-check-updates`, `nx migrate` · Python `uv lock --upgrade`, `poetry update` · Rust `cargo update`, `cargo upgrade` · Go `go get -u ./...`

## Session

### `session up`

Starts everything that expires or stops at logout: authenticates cloud and registry CLIs, starts the container runtime, and starts local databases.

In this repository, it starts the Podman machine, and signs in to AWS, if the contributor has the profile. GitHub CLI isn't included, since its sign-in doesn't normally expire, and local databases won't be, since the Aspire AppHost starts them.

- **Usage:** `session up [--quiet]`
- **Aliases:** `session`
- **Default:** bare `session` runs `session up`
- **Depends on:** `machine check`
- **Similar:** .NET Aspire AppHost · Other `aws sso login`, `az login`, `gcloud auth login`, `podman machine start`, `docker compose up -d`

### `session down`

Stops local databases and the container runtime, and signs out of CLIs where supported.

- **Similar:** `docker compose down`, `podman machine stop`, `aws sso logout`

## Database

### `db create`

Creates the local database if it doesn't exist, with no schema.

- **Depends on:** `session up`
- **Similar:** Postgres `createdb` · Rails `db:create` · Rust `sqlx database create`

### `db drop`

Deletes the local database.

- **Depends on:** `session up`
- **Similar:** .NET `dotnet ef database drop` · Postgres `dropdb` · Rails `db:drop` · Rust `sqlx database drop`

### `db recreate`

Drops the local database and creates an empty one.

- **Depends on:** `db drop`, `db create`
- **Similar:** Postgres `dropdb` then `createdb` · Rails `db:drop db:create`

### `db migrate`

Applies pending schema migrations, keeping existing data.

- **Aliases:** `migrate`
- **Depends on:** `db create`, and `deps restore` because migration tools are usually dev dependencies
- **Similar:** .NET `dotnet ef database update` · Node `prisma migrate deploy`, `knex migrate:latest`, `drizzle-kit migrate` · Python `alembic upgrade head`, Django `migrate` · Rust `sqlx migrate run`, `diesel migration run` · Go `migrate up`, `goose up`

### `db seed`

Loads development seed data. Seeds upsert, so rerunning them never duplicates data.

- **Aliases:** `seed`
- **Depends on:** `db migrate`
- **Similar:** .NET EF Core `HasData` · Node `prisma db seed`, `knex seed:run` · Python Django `loaddata` · Rails `db:seed`

### `db prep`

Brings the database up to date: migrates, then seeds.

- **Depends on:** `db seed`
- **Similar:** Rails `db:prepare`

### `db reset`

Rebuilds the database from scratch: recreates it, then migrates and seeds.

- **Depends on:** `db recreate`, `db prep`
- **Similar:** .NET `dotnet ef database drop` then `dotnet ef database update` · Node `prisma migrate reset` · Rails `db:reset` · Rust `sqlx database reset` · Go `goose reset`

## Entry points

### `catchup`

Brings dependencies and the database up to date after pulling or switching branches. Until `db prep` exists, it only runs `deps restore`.

`deps restore` stays listed before `db prep`. `db prep` depends on `session up`, so listing it first would ask the contributor to sign in before an incompatible runtime stops the command.

- **Usage:** `catchup [--quiet]`
- **Depends on:** `deps restore`, `db prep`
- **Similar:** Scripts to Rule Them All `script/update` · Python `uv sync` (dependencies only)

### `prep`

The one command to run after cloning and at the start of each day. It catches up, wires the repository, and starts the session. Catching up comes first so that an incompatible runtime stops it before anything asks the contributor to sign in.

- **Depends on:** `catchup`, `repo wire`, `session up`
- **Similar:** Scripts to Rule Them All `script/setup` · Rails `bin/setup` · Other `make setup`, `bootstrap`, `init`

## Dev loop

### `run`

Starts an app or service, and reruns or hot-reloads it when files change, if the target supports that. There's no separate command to run a target without watching it.

In this repository, every target supports it, and each runs through Nx. `run <target>` runs the target's `dev` Nx target, so a new host needs no registration. Bare `run` runs `nx run-many -t start`. Only the Aspire AppHost has that target, and it starts every other app and service, so Nx builds what's needed and Aspire supervises what's running.

- **Usage:** `run [target]`
- **Aliases:** `start`, `dev`
- **Default:** all apps and services
- **Depends on:** `deps restore`
- **Similar:** .NET `dotnet watch` · Node `npm run dev`, `nx serve` · Python `uvicorn --reload`, `flask run --debug` · Rust `bacon`, `cargo watch` · Go `air`

### `debug`

Starts an app or service with a debugger attached, or ready for one to attach. If it can't do that from a shell, it exits nonzero and says how to debug the target.

In this repository, `debug <target>` runs the target's `debug` Nx target. `public-website` starts with the Node inspector on port 9229. `api` and `app-host` name their VS Code configuration, since a shell can't attach a .NET debugger without another tool. To debug tests, use the editor's gutter icons, or its Run and Debug configurations.

- **Usage:** `debug <target>`
- **Default:** none; a target is required
- **Depends on:** `deps restore`
- **Similar:** Node `node --inspect` · Python `python -m debugpy` · Rust `rust-lldb`, `rust-gdb` · Go `dlv debug`

### `unit-test`

Runs a target's unit tests, so an app can be tested by its own name. In this repository, this includes .NET component tests, which host the app in memory, since they're as fast.

- **Usage:** `unit-test [target]`
- **Aliases:** `test`
- **Default:** all fast suites in the repository
- **Depends on:** `deps restore`
- **Similar:** .NET `dotnet test` · Node `npm test`, `nx test` · Python `pytest` · Rust `cargo test`, `cargo nextest` · Go `go test ./...`

### `image-test`, `smoke-test`, `cross-host-test`, `e2e-test`

Each runs a target's tests of that kind, and fails if the target has none. Without a target, each runs every suite of its kind. In this repository, it finds a target's tests by project name, in `X`, `X-tests`, `X-image-tests`, or `X-e2e-tests`, so a new suite needs no registration.

| Command           | Tests                                                          | Also needs   |
| ----------------- | -------------------------------------------------------------- | ------------ |
| `image-test`      | A deployable's image, in a container                           | `session up` |
| `smoke-test`      | A deployment, at `DEPLOYED_URL`                                | —            |
| `cross-host-test` | Hosts together, as the AppHost runs them                       | —            |
| `e2e-test`        | User journeys, in a browser. Fails until its first test exists | —            |

- **Usage:** `<kind>-test [target]`
- **Depends on:** `deps restore`, plus `session up` for suites that need it
- **Similar:** .NET `dotnet test --filter` · Node `nx e2e`, `playwright test` · Other `cargo test --test`

### `check`

Reports problems without changing files: syntax errors, type errors, and violations of the repository's static analysis rules.

| Scope    | Checks                                 |
| -------- | -------------------------------------- |
| `syntax` | Files parse                            |
| `types`  | Type checking passes                   |
| `lint`   | Opinionated static analysis rules pass |

- **Usage:** `check [syntax|types|lint]`
- **Aliases:** `lint`
- **Default:** all scopes
- **Depends on:** `deps restore`
- **Similar:** .NET `dotnet build`, Roslyn analyzers · Node `tsc --noEmit`, `eslint`, `biome lint` · Python `python -m py_compile`, `mypy`, `pyright`, `ruff check` · Rust `cargo check`, `cargo clippy` · Go `go build ./...`, `go vet`, `golangci-lint`

> [!NOTE]
> Other ecosystems use `check` more narrowly or more broadly: `cargo check` only type-checks, and GNU `make check` runs the test suite.

In this repository, each scope runs Nx targets. `syntax` runs `check-syntax`, which asks each formatter to parse its files, and ignores whether they're formatted. `types` runs `typecheck` and `build`, and `lint` runs `lint` and `build`, since .NET's compiler and analyzers run only in a build. A build of the API regenerates its OpenAPI documents, so that's the one source file `check` can change. Checks that need Podman, such as `tflint`, stay in `npm run ci`, since `check` doesn't depend on `session up`.

### `fix`

Formats files and applies safe automatic fixes.

- **Aliases:** `format`
- **Depends on:** `deps restore`
- **Similar:** .NET `dotnet format` · Node `prettier --write`, `eslint --fix`, `biome check --write` · Python `ruff format`, `ruff check --fix` · Rust `cargo fmt`, `cargo clippy --fix` · Go `go fmt`, `goimports -w`

### `verify`

The fast gate to pass before pushing: runs every check and every fast test suite. In this repository, warnings stay warnings, as they do in `npm test`, whereas `npm run ci` fails on them.

- **Depends on:** `check`, `test`
- **Similar:** GNU `make check` · Maven `verify` · Python `tox`, `nox` · Other `pre-commit run --all-files`

## Build and package

### `build`

Compiles or transpiles projects.

- **Usage:** `build [target]`
- **Aliases:** `compile`
- **Default:** all projects
- **Depends on:** `deps restore`
- **Similar:** .NET `dotnet build` · Node `npm run build`, `tsc`, `nx build` · Rust `cargo build` · Go `go build`

### `package`

Creates a deployment artifact or a publishable package.

- **Usage:** `package [target]`
- **Aliases:** `pack`, `bundle`
- **Default:** all packageable projects
- **Depends on:** `build`
- **Similar:** .NET `dotnet publish`, `dotnet pack` · Node `npm pack`, esbuild bundles · Python `python -m build`, `uv build` · Rust `cargo package` · Go `goreleaser` · Containers `podman build`, `docker build`

## Environments and deployment

Each contributor deploys to a personal or per-story environment. The selected environment is stored locally and isn't committed. Permissions limit deployment to environments the contributor owns.

> [!IMPORTANT]
> Shared environments, such as staging and production, are deployed only by CI/CD.

### `env show`

Shows the selected environment and whether it exists.

- **Aliases:** `env`, `stack`, `stack show`
- **Default:** bare `env` or `stack` runs `env show`
- **Similar:** Pulumi `pulumi stack` · Terraform `terraform workspace show` · Azure `azd env list` · Kubernetes `kubectl config current-context`

### `env switch`

Selects the environment that `deploy`, `undeploy`, and `doctor env` act on. With `--create`, it creates the environment if it doesn't exist.

- **Usage:** `env switch <name> [--create]`
- **Aliases:** `stack switch`
- **Similar:** Pulumi `pulumi stack select --create` · Terraform `terraform workspace select` · Azure `azd env select` · Kubernetes `kubectl config use-context` · SST `--stage`

### `deploy`

Deploys a target to the selected environment. `deploy env` deploys the environment's infrastructure. `deploy <project>` deploys that project into the environment.

- **Usage:** `deploy [env|<project>]`
- **Default:** `env`, then all deployable projects
- **Depends on:** `session up`, and `package` for project targets
- **Similar:** Pulumi `pulumi up` · AWS CDK `cdk deploy` · SST `sst deploy` · Terraform `terraform apply` · Azure `azd up`, `azd deploy` · Serverless `serverless deploy`

> [!NOTE]
> `env` is a reserved target name, so no project can be named `env`.

### `undeploy`

Removes a deployed project from the selected environment. `undeploy env` destroys the environment and everything in it.

- **Usage:** `undeploy <env|project>`
- **Aliases:** `teardown`
- **Default:** none; a target is required
- **Depends on:** `session up`
- **Similar:** Pulumi `pulumi destroy` · AWS CDK `cdk destroy` · SST `sst remove` · Terraform `terraform destroy` · Azure `azd down` · Serverless `serverless remove`

## Cleanup

### `clean`

Deletes compiled and packaged build output, and clears tool caches, such as the Nx cache. It has no options.

In this repository, it runs the `clean` Nx target of every project, then `nx reset`. If Nx isn't installed, it fails. Installed packages, Podman's images, and OpenTofu's `.terraform/` folders are untouched.

- **Usage:** `clean`
- **Similar:** .NET `dotnet clean` · Node `nx reset` · Rust `cargo clean` · Go `go clean -cache` · Git `git clean -X`

> [!CAUTION]
> `clean` never deletes local secret or env files. `git clean -X` does, because it deletes every ignored file, even with a glob pathspec.

### `nuke`

Returns the repository to nearly a fresh clone: deletes all generated files and installed packages, drops the local database, and unsets `core.hooksPath` if it's set. Otherwise, commits would run hooks whose packages it deleted. `deps restore` sets it again, through husky's `prepare` script. Source files, uncommitted work, what `repo wire` set up, and the deployed environment are untouched.

- **Depends on:** `clean`, `db drop`
- **Similar:** GNU `make distclean` · Git `git clean -fdx`, which also deletes untracked files

## Implementation notes

**just.** Use modules for noun groups, so `db migrate` runs as `just db migrate`. This requires just 1.47 or later. Use `alias` for aliases, and recipe dependencies for prerequisites, which just runs at most once per invocation.

A recipe can't depend on a recipe in a sibling module, so a module that needs one also declares that module as a `[private]` submodule. just treats each declaration as a separate recipe, so "at most once" doesn't hold across them: if `repo wire` and `deps restore` both depend on `machine check`, a command that depends on both runs it twice. Keep prerequisites that are shared this way quick.

**npm scripts.** The commands aren't exposed as package.json scripts. Running them through npm adds `npm run` and its output noise, and mixes them with the scripts npm runs automatically during its lifecycle, such as `install` and `prepare`. Keep package.json scripts limited to what npm's own lifecycle needs.
