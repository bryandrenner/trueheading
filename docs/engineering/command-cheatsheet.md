# b2c-starter command cheatsheet

Nov 1, 2026 · @William Bryan Drenner

Every command here comes from the repository's docs, except rows marked **(likely)**, which are undocumented but follow from how the repo works. Run them from the repository root unless a row says otherwise.

Sources: [CONTRIBUTING.md](../../CONTRIBUTING.md), [docs/engineering/how-tos/bootstrap.md](how-tos/bootstrap.md), [docs/engineering/how-tos/infrastructure.md](how-tos/infrastructure.md), [docs/engineering/proposals/account-split-plan.md](proposals/account-split-plan.md), [nx.json](../../nx.json), [.vscode/launch.json](../../.vscode/launch.json), [mise.toml](../../mise.toml), and [package.json](../../package.json).

## Setup

A workstation needs mise, which installs the tools it pins, Podman, and the rest of [One-time workstation setup](../../CONTRIBUTING.md#one-time-workstation-setup). mise installs any pinned tool that's missing before a task runs, and `mise prep` reports on Podman. It's meant to work on Linux too, but only macOS is tested.

### Once per workstation

| Command                                                                                   | What it does                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brew install mise`                                                                       | Installs mise, which installs every other tool at the version the repository pins                                                                                                       |
| `eval "$(mise activate bash)"`                                                            | Activates mise, in your shell's profile, so the repository's pinned tools, and `node_modules/.bin`, are on the `PATH`                                                                   |
| `mise trust`                                                                              | Trusts `mise.toml`, so its tasks run. The first task you run, such as `mise prep`, installs Node, the .NET SDK, OpenTofu, the AWS CLI, SOPS, and the GitHub CLI, as `mise.lock` records |
| `mise tasks`                                                                              | Lists the mise tasks you'd run yourself; `--hidden` adds those that other tasks run. `mise <task> --help` shows a task's options                                                        |
| `mise check-host`                                                                         | Reports an untrusted HTTPS dev cert on macOS, naming the fix                                                                                                                            |
| `mise check-session`                                                                      | Reports Podman that's unavailable, a Podman machine that's missing or has too little memory, on macOS, and a container runtime that isn't running, naming the fix                       |
| `mise prep-host --quiet`                                                                  | Prints nothing if the HTTPS dev cert is already trusted                                                                                                                                 |
| `podman machine init --memory 4096`                                                       | Creates the Podman VM with enough memory (macOS)                                                                                                                                        |
| `podman machine stop` then `podman machine set --memory 4096` then `podman machine start` | Gives an existing VM more memory; the default 2 GiB makes OpenTofu checks die silently                                                                                                  |
| `mise prep-host`                                                                          | Creates and trusts the HTTPS dev cert for Aspire and its hosts, unless it's already trusted                                                                                             |
| `aws configure sso`                                                                       | Creates the `b2c-starter-dev` profile; SSO session name `b2c-starter`                                                                                                                   |
| `gh auth login` **(likely)**                                                              | Lets `GITHUB_TOKEN=$(gh auth token)` lift TFLint's GitHub rate limit                                                                                                                    |

### Secrets with SOPS

How you configure SOPS is up to you. See the Secrets section of CONTRIBUTING.md.

| Command                                                           | What it does                                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `sops edit envs/dev/workstation-secrets.enc.yaml`                 | Changes your secrets for an environment; `live-obfuscated.enc.yaml` holds what's checked in |
| `sops exec-env envs/dev/workstation-secrets.enc.yaml '<command>'` | Runs a command with the file's keys as environment variables                                |
| `openssl rand -base64 32`                                         | Generates the state passphrase, `TF_VAR_state_passphrase`                                   |

### After cloning, at the start of each day, and after switching commits

| Command                                   | What it does                                                                                                                                                                                                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mise prep`                               | Runs each of the `prep-` commands below in turn, stopping at anything that needs you, and saying what to do. mise first installs any tool whose pin in `mise.toml`, `mise.lock`, or `global.json` changed                                                           |
| `mise prep-deps`                          | Checks Podman, then runs `npm install`, which installs the Husky commit hook, then restores .NET tools and NuGet packages. With `CI=true`, `npm ci` and a locked restore                                                                                            |
| `mise prep-configs`                       | Creates `.env` from `example.env` if it's missing, which selects `dev`, then checks it, and your `workstation-config.yaml`, if you have one                                                                                                                         |
| `mise prep-secrets`                       | If you deploy, creates your `workstation-secrets.enc.yaml` from the example's, encrypted, if it's missing, then checks that you've changed its values, and that you can decrypt `live-obfuscated.enc.yaml`                                                          |
| `mise prep-session`                       | Starts the Podman VM (macOS), and signs in to the deploy environment's AWS profile if you have a `workstation-config.yaml` and your session has expired, then checks that containers can run. Says how to set `AWS_PROFILE` if your shell doesn't have that profile |
| `mise show-deploy-env`                    | Shows the deploy environment, and where it comes from                                                                                                                                                                                                               |
| `mise select-deploy-env dev`              | Selects the deploy environment, in `.env`; fails if `envs/dev/` doesn't exist. Says how to set `AWS_PROFILE` if your shell doesn't have that environment's profile                                                                                                  |
| `mise tofu infra/dns output`              | Runs any OpenTofu command on a configuration, with the deploy environment's settings and secrets                                                                                                                                                                    |
| `mise aws sts get-caller-identity`        | Runs any AWS CLI command with `AWS_PROFILE` set to the deploy environment's AWS profile                                                                                                                                                                             |
| `mise stop-session`                       | Signs out of AWS, and stops the Podman VM (macOS), which ends the containers in it                                                                                                                                                                                  |
| `aws sso login --sso-session b2c-starter` | Signs in again when your AWS session has expired                                                                                                                                                                                                                    |
| `export AWS_PROFILE=b2c-starter-dev`      | Points AWS CLI commands at `dev`; `mise aws`, `mise tofu`, and Nx don't need it                                                                                                                                                                                     |

## Everyday development

Run `mise verify` often and `CI=true mise verify` before pushing; both go through Nx and replay unchanged results from its cache.

### Run

| Command                                                                                                                                                                                                                                                                                                               | What it does                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `mise start`                                                                                                                                                                                                                                                                                                          | Builds and starts the Aspire AppHost and every host, reloading on changes. Ctrl+C stops it.                       |
| `ConnectionStrings__database='<connection string>' nx start api`                                                                                                                                                                                                                                                      | The API alone, without the AppHost, at `https://localhost:7100`, reloading on changes; its telemetry goes nowhere |
| `nx storybook ui`                                                                                                                                                                                                                                                                                                     | Storybook, the component catalog, at `http://localhost:6006`; `mise start` doesn't start it                       |
| `nx start public-website`                                                                                                                                                                                                                                                                                             | Astro's dev server alone, without the AppHost                                                                     |
| `nx start web-client-spa`                                                                                                                                                                                                                                                                                             | The Vite dev server alone, without the AppHost                                                                    |
| `nx start web-client`                                                                                                                                                                                                                                                                                                 | The web client's BFF alone, at `http://localhost:5200`, forwarding to Vite's default port and the API's           |
| `ConnectionStrings__identityDatabase='<connection string>' nx start identity`                                                                                                                                                                                                                                         | The identity host alone, at `https://localhost:7300`                                                              |
| `mise start --no-tui`, `nx start api --no-tui`                                                                                                                                                                                                                                                                        | Without Nx's terminal UI, so that keys such as Ctrl+R go straight to the host                                     |
| `nx debug public-website`                                                                                                                                                                                                                                                                                             | Astro's dev server with the Node inspector on port 9229; attach with `public-website: attach`                     |
| `nx debug api`, `nx debug app-host`                                                                                                                                                                                                                                                                                   | Names the VS Code config to use, since a shell can't attach a .NET debugger; exits nonzero                        |
| `ConnectionStrings__database='<connection string>' ConnectionStrings__identityDatabase='<connection string>' ApiDatabaseRole__Username=b2c_starter_api ApiDatabaseRole__Password='<password>' IdentityDatabaseRole__Username=b2c_starter_identity IdentityDatabaseRole__Password='<password>' nx run db-migrator:run` | The DB migrator alone; `mise start` already runs it                                                               |
| `ConnectionStrings__database='<connection string>' ConnectionStrings__identityDatabase='<connection string>' Seed__DataSets__0=demo nx run db-seeder:run`                                                                                                                                                             | The DB seeder alone; `mise start` and `mise seed-db` already run it                                               |
| `ConnectionStrings__database='<connection string>' nx run api:run`                                                                                                                                                                                                                                                    | The API alone, without reloading                                                                                  |
| `npx astro dev stop`                                                                                                                                                                                                                                                                                                  | Stops a background Astro server; agents running `astro dev` directly pass `--ignore-lock` instead                 |
| `nx build public-website`                                                                                                                                                                                                                                                                                             | Builds the static site into `apps/public-website/dist/`                                                           |
| `nx build web-client-spa`                                                                                                                                                                                                                                                                                             | Builds the SPA into `apps/web-client-spa/dist/`                                                                   |
| `podman run --rm --publish 8080:8080 b2c-starter-public-website:$(git rev-parse HEAD)`                                                                                                                                                                                                                                | Runs the website's built image at `http://localhost:8080`                                                         |
| `podman run --rm --publish 8080:8080 --env OTEL_SERVICE_NAME=api --env ConnectionStrings__database='<connection string>' b2c-starter-api:$(git rev-parse HEAD)`                                                                                                                                                       | Runs the API's built image at `http://localhost:8080`; it won't start without `OTEL_SERVICE_NAME`                 |

In VS Code, F5 debugs `app-host` and Ctrl+F5 runs it without debugging. Other configs: `ui: Storybook`, `ui: story tests`, `ui: story tests in current file`, `web-client`, `web-client: tests`, `web-client: image tests`, `web-client-spa`, `web-client-spa: browser`, `web-client-spa: tests`, `web-client-spa: component tests`, `web-client-spa: tests in current file`, `api`, `api: tests`, `api: database tests`, `api: image tests`, `app-host: cross-host tests`, `db-migrator`, `database: tests`, `db-migrator: image tests`, `identity`, `identity: tests`, `identity: database tests`, `identity: image tests`, `identity-store: tests`, `email: tests`, `email: SMTP tests`, `service-defaults: tests`, `public-website`, `public-website: attach`, `public-website: tests`, `public-website: image tests`, `public-website: smoke tests`, `public-website: tests in current file`, `commands: tests`. To run or debug the test at the cursor, use the gutter icons from the Vitest extension, from C# Dev Kit for .NET, or from the Python extension for the scripts in `commands/dev_loop/`.

### Check and test

| Command                                                 | What it does                                                                                                                                                                                                                                                         |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mise verify`                                           | Every file parses and Markdown's local links resolve, then typecheck, lint, build, and every fast test suite, in Nx's terminal UI                                                                                                                                    |
| `mise check`                                            | Every file parses and Markdown's local links resolve, then typecheck, lint, and build; `CI=true` adds the slow checks and scans                                                                                                                                      |
| `mise test`                                             | Every fast test suite: all unit and component tests; `CI=true` adds the slow suites                                                                                                                                                                                  |
| `nx check-syntax workspace`                             | Every file parses; formatting aside                                                                                                                                                                                                                                  |
| `nx validate-links workspace`                           | Every Markdown link to a file or heading in the repository resolves                                                                                                                                                                                                  |
| `nx run-many -t typecheck lint build`                   | Type-checks, lints, and builds; warnings stay warnings                                                                                                                                                                                                               |
| `CI=true mise verify`                                   | All checks, as CI runs them: warnings fail, plus test coverage, story tests, the SPA's component tests, database tests, SMTP tests, cross-host tests, the OpenAPI and generated client checks, image builds and tests, OpenTofu checks, security scans. Needs Podman |
| `nx typecheck workspace`                                | Type-checks the workspace's TypeScript                                                                                                                                                                                                                               |
| `nx typecheck public-website` **(likely)**              | Runs `astro check` on the website                                                                                                                                                                                                                                    |
| `nx lint workspace`                                     | Lints with ESLint                                                                                                                                                                                                                                                    |
| `nx lint workspace --configuration ci`                  | Lints with zero warnings allowed                                                                                                                                                                                                                                     |
| `nx test public-website`                                | One project's unit tests                                                                                                                                                                                                                                             |
| `nx test web-client-spa`                                | The SPA's unit tests                                                                                                                                                                                                                                                 |
| `nx component-test web-client-spa`                      | The SPA's component tests, in a browser, which fail on an accessibility violation                                                                                                                                                                                    |
| `nx test web-client`                                    | The BFF's component tests, which host it in memory                                                                                                                                                                                                                   |
| `nx test api`                                           | The API's component tests, which host it in memory                                                                                                                                                                                                                   |
| `nx test database`                                      | The database library's tests, which fail if the model has changed without a migration                                                                                                                                                                                |
| `nx test identity`                                      | The identity host's component tests, which host it in memory, with no database                                                                                                                                                                                       |
| `nx test identity-store`                                | The identity store library's tests                                                                                                                                                                                                                                   |
| `nx test email`                                         | The email library's tests: rendering, settings, and what a caller gets when the SMTP server refuses or doesn't answer                                                                                                                                                |
| `nx test service-defaults`                              | The service defaults' tests                                                                                                                                                                                                                                          |
| `nx test commands`                                      | Tests of the mise tasks' TypeScript scripts, against a fake workstation                                                                                                                                                                                              |
| `nx test api -c ci`                                     | Also writes a Cobertura coverage report to the test project's `TestResults/`                                                                                                                                                                                         |
| `nx story-test ui`                                      | Each story, as a test in a browser, which fails on an accessibility violation                                                                                                                                                                                        |
| `nx database-test api`                                  | The API's tests against a real PostgreSQL, through Testcontainers; never cached                                                                                                                                                                                      |
| `nx database-test identity`                             | The identity host's tests against a real PostgreSQL, such as the authorization code flow; never cached                                                                                                                                                               |
| `nx smtp-test email`                                    | The email library's tests against Mailpit, through Testcontainers; never cached                                                                                                                                                                                      |
| `nx cross-host-test app-host`                           | Cross-host tests, which start the AppHost; never cached                                                                                                                                                                                                              |
| `nx check-openapi api`                                  | Fails if the API's generated OpenAPI documents differ from what git has staged                                                                                                                                                                                       |
| `nx run api-client:generate`                            | Builds the API, then regenerates its TypeScript client's types from the `internal` OpenAPI document                                                                                                                                                                  |
| `nx check-generated api-client`                         | Fails if the API client's generated types differ from what git has staged                                                                                                                                                                                            |
| `npx vitest run test/<file>.test.ts` **(likely)**       | One test file, from `apps/public-website/`                                                                                                                                                                                                                           |
| `npx vitest --project unit` **(likely)**                | Unit tests in watch mode, from `apps/public-website/`                                                                                                                                                                                                                |
| `nx affected -t typecheck lint build test` **(likely)** | Quick checks for only the projects your branch changes                                                                                                                                                                                                               |
| `nx show projects` **(likely)**                         | Lists the Nx projects, such as `api`, `public-website`, and `infra-dns`                                                                                                                                                                                              |
| `nx show project api` **(likely)**                      | Lists a project's targets, including those `@nx/dotnet` infers                                                                                                                                                                                                       |
| `nx reset`                                              | Clears the Nx cache and stops its daemon when a result looks stale                                                                                                                                                                                                   |
| `mise clean`                                            | Deletes build output through every project's `clean` target, then runs `nx reset`                                                                                                                                                                                    |
| `mise nuke`                                             | Once you type `nuke`, does what `mise clean` does, then deletes every `node_modules` and `.terraform` folder, and lists what Git still ignores, such as your configs and secrets, which it leaves                                                                    |
| `nx report`                                             | Shows Nx's versions and where its cache is                                                                                                                                                                                                                           |

Every build of the API regenerates `apps/api/openapi/api_public.json` and `api_internal.json`. Review and commit them with the change that alters them, along with `libs/api-client/src/internal.gen.ts` and `public.gen.ts`, which typechecking the SPA regenerates.

### Images and scans

| Command                                                         | What it does                                                                                                                                 |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `nx package public-website`                                     | Builds the image, tagged with `HEAD`'s full SHA; uncommitted changes are included                                                            |
| `nx run-many -t image-test`                                     | Builds, runs, and tests every deployable's image; needs Podman running                                                                       |
| `nx image-test public-website`                                  | Builds, runs, and tests the image with Vitest                                                                                                |
| `nx scan-image public-website`                                  | Builds the image and scans its packages with OSV-Scanner                                                                                     |
| `nx package web-client`                                         | Builds the SPA, then the web client's image, which isn't rolled out yet                                                                      |
| `nx image-test web-client`                                      | Builds, runs, and tests the web client's image                                                                                               |
| `nx scan-image web-client`                                      | Builds the web client's image and scans its packages                                                                                         |
| `nx package identity`                                           | Builds the identity host's image with the .NET SDK, which isn't deployed yet                                                                 |
| `nx image-test identity`                                        | Builds, runs, and tests the identity host's image                                                                                            |
| `nx scan-image identity`                                        | Builds the identity host's image and scans its packages                                                                                      |
| `nx publish public-website`                                     | Builds, tests, scans, and pushes the image to the deploy environment's ECR registry                                                          |
| `nx deploy public-website`                                      | Publishes the image, asks you to confirm the deploy environment, rolls it out there, and waits until it's stable                             |
| `nx smoke-test public-website`                                  | Checks that the deploy environment serves the homepage, at its base domain, or at `DEPLOYED_URL` if that's set                               |
| `nx package api`                                                | Builds the API's image in Podman with the .NET SDK, tagged with `HEAD`'s full SHA                                                            |
| `nx image-test api`                                             | Builds, runs, and tests the API's image                                                                                                      |
| `nx scan-image api`                                             | Builds the API's image and scans its packages with OSV-Scanner                                                                               |
| `nx publish api`                                                | Builds, tests, scans, and pushes the API's image to the deploy environment's ECR registry                                                    |
| `nx deploy api`                                                 | Publishes the API's image, asks you to confirm the deploy environment, rolls it out there, and waits until `/health` passes                  |
| `nx package db-migrator`                                        | Builds the DB migrator's image in Podman with the .NET SDK, tagged with `HEAD`'s full SHA                                                    |
| `nx image-test db-migrator`                                     | Builds the DB migrator's image, and tests it against PostgreSQL                                                                              |
| `nx migrate-database db-migrator`                               | Publishes the DB migrator's image, asks you to confirm the deploy environment, runs it as a one-off task there, and fails unless it succeeds |
| `nx scan-secrets workspace`                                     | gitleaks over every commit (not uncommitted changes)                                                                                         |
| `nx scan-dependencies workspace`                                | OSV-Scanner over every tracked lockfile                                                                                                      |
| `podman images --filter reference='b2c-starter-*'` **(likely)** | Lists built images                                                                                                                           |
| `podman image prune` **(likely)**                               | Frees disk from old untagged images                                                                                                          |

### Database

| Command                                                     | What it does                                                                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `dotnet ef migrations add <Name> --project libs/database`   | Adds a migration; reaches no database. `mise start` applies it when restarted                                      |
| `dotnet ef migrations remove --project libs/database`       | Undoes the last migration, if it hasn't been applied or committed                                                  |
| `mise seed-db`                                              | Runs the DB seeder again, while `mise start` runs, reapplying the demo users                                       |
| `mise drop-db`                                              | Deletes the local databases, once `mise start` is stopped; the next `mise start` creates, migrates, and seeds them |
| `aws logs tail /ecs/b2c-starter-dev-db-migrator --since 1h` | Shows what the DB migrator's task logged in `dev`                                                                  |

### Format

The commit hook runs `npx lint-staged`, which formats staged files with Prettier, CSharpier, and `tofu fmt`.

| Command                  | What it does                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| `npx prettier --check .` | Checks formatting                                                                                      |
| `mise format`            | Reformats everything, through Prettier, CSharpier, and `tofu fmt`, such as after a formatter's upgrade |

### Dependencies and upgrades

| Command                                                | What it does                                                                        |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `mise audit-deps`                                      | Reports advisories in npm and NuGet packages; only reports                          |
| `mise show-outdated-deps`                              | Lists outdated npm and NuGet packages; only reports                                 |
| `mise upgrade-deps`                                    | Upgrades npm within its ranges and .NET within each major; holds what moves in step |
| `npm install --save-dev --save-exact prettier@latest`  | Upgrades Prettier; reformat in the same dedicated commit                            |
| `dotnet tool update --local csharpier`                 | Upgrades CSharpier; reformat in the same dedicated commit                           |
| `nx migrate latest` then `nx migrate --run-migrations` | Upgrades Nx                                                                         |
| `npm install-scripts ls`                               | Reviews install scripts that `allowScripts` doesn't cover                           |
| `dotnet list package --outdated` **(likely)**          | Lists NuGet packages with newer versions                                            |
| `npm ci` **(likely)**                                  | Clean install from the lockfile, as CI does                                         |

To add a NuGet package, set its version in `Directory.Packages.props`, reference it without a version, then run `mise verify` and commit the updated `packages.lock.json` files.

## Bootstrap

The bootstrap runs once per environment, when the deploy role's permissions change, or to rebuild from nothing. An operator creates the state bucket by hand, and OpenTofu creates the deploy role. Full steps: docs/engineering/how-tos/bootstrap.md.

### Check the account

| Command                                                                                                                        | What it does                                                  |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `aws sts get-caller-identity --profile b2c-starter-dev`                                                                        | Confirms which account the profile reaches                    |
| `aws iam list-open-id-connect-providers`                                                                                       | Looks for GitHub's OIDC provider                              |
| `aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com` | Creates it if missing                                         |
| `aws iam get-open-id-connect-provider --open-id-connect-provider-arn <arn>`                                                    | Checks its client IDs include `sts.amazonaws.com`             |
| `aws iam add-client-id-to-open-id-connect-provider --open-id-connect-provider-arn <arn> --client-id sts.amazonaws.com`         | Adds the missing client ID                                    |
| `gh api repos/<owner>/<name>/actions/oidc/customization/sub --jq .sub_claim_prefix`                                            | Gets `github_subject_prefix` for `infra/bootstrap/dev.tfvars` |

### Create the state bucket, by hand

The bucket's settings are in docs/engineering/how-tos/bootstrap.md, step 7.

```sh
aws sts get-caller-identity --query Account --output text   # confirm the account first
aws s3 mb "s3://<bucket>" --region <region>
# set the bucket's tags, public access block, ownership, encryption, versioning, lifecycle, and policy
```

### Apply the deploy role

```sh
nx provision-infra infra-bootstrap --no-tui
mise tofu infra/bootstrap output deploy_role_arn   # for role-to-assume in deploy.yml
mise tofu infra/bootstrap plan -detailed-exitcode
```

The last plan must exit `0`; exit `2` means the bootstrap isn't idempotent.

### Later changes

After a change to `infra/bootstrap/` lands on `main`, run `nx preview-infra infra-bootstrap`, then `nx provision-infra infra-bootstrap --no-tui`.

## Environment infrastructure

Apply configurations in order — bootstrap, cost-alerts, dns, network, platform — and destroy in reverse. Run OpenTofu through `mise tofu`, or the Nx targets below, since each needs the settings in `envs/dev/live-config.yaml`. Full steps: docs/engineering/how-tos/infrastructure.md.

### Daily operator commands

| Command                                                                                                  | What it does                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mise destroy-deploy-env`                                                                                | Destroys each deployable's configuration, then `platform`, then `egress` (saves about $3 a day). Keeps `database` and its data, and `network`. Asks you to confirm the deploy environment, then OpenTofu asks before each destroy |
| `mise provision-deploy-env`                                                                              | Applies `egress`, then `platform`, then each deployable's configuration; then roll out `main`, as below                                                                                                                           |
| `gh workflow run deploy.yml --ref main`                                                                  | Rolls out `main` to `dev`, the API then the website, such as after `mise provision-deploy-env`                                                                                                                                    |
| `gh run watch "$(gh run list --workflow deploy.yml --limit 1 --json databaseId --jq '.[0].databaseId')"` | Watches the latest rollout                                                                                                                                                                                                        |
| `aws sso login --sso-session b2c-starter`                                                                | Signs in; needed before `mise provision-deploy-env` or `mise destroy-deploy-env` once a session expires                                                                                                                           |
| `aws logs tail /ecs/b2c-starter-dev-api --since 1h`                                                      | A deployable's task output; the website's is `/ecs/b2c-starter-dev-public-website`                                                                                                                                                |

### Any configuration (`dns` as the example)

`infra-dns`, `infra-cost-alerts`, `infra-network`, `infra-database`, `infra-egress`, and `infra-platform` have these targets. They use the deploy environment, and its folder in `envs/`: the state bucket, your AWS profile, and the secrets. Provisioning and destroying ask you to type the deploy environment's name, then OpenTofu asks `yes`. `--no-tui` lets you answer the prompts by typing. In the terminal UI, press Enter, then `i`, first.

```sh
mise check-deploy-env
nx preview-infra infra-dns
nx provision-infra infra-dns --no-tui
nx destroy-infra infra-dns --no-tui
```

Every configuration, with `mise tofu`, which runs only what you name, so run `init` first:

```sh
mise tofu infra/dns init
mise tofu infra/dns plan -detailed-exitcode   # 0 = no changes, 2 = changes
mise tofu infra/dns apply
mise tofu infra/dns output name_servers
mise tofu infra/dns destroy
```

| Command                                  | What it does                                                          |
| ---------------------------------------- | --------------------------------------------------------------------- |
| `mise tofu infra/<config> state list`    | Lists what a configuration manages                                    |
| `mise tofu infra/<config> init -upgrade` | Upgrades providers within their constraints, refreshing the lock file |

### Checks without AWS credentials

| Command                                                 | What it does                                                                                |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `nx run-many -t tofu-check tflint --projects 'infra-*'` | `tofu fmt -check`, `validate`, and mocked `tofu test`, plus TFLint, for every configuration |
| `nx tofu-check infra-dns`                               | The same for one configuration                                                              |
| `nx tflint infra-dns`                                   | TFLint for one configuration                                                                |
| `GITHUB_TOKEN=$(gh auth token) nx tflint infra-dns`     | Avoids GitHub's rate limit on TFLint's ruleset download                                     |
| `podman volume rm b2c-starter-tofu-providers`           | Discards the providers that `tofu-check` keeps, such as old versions                        |

### DNS and certificate

```sh
dig +short NS b2cstarter.drenner.tech
dig +short NS b2cstarter.drenner.tech @$(dig +short NS drenner.tech | head -1)
aws acm list-certificates --query "CertificateSummaryList[?DomainName=='b2cstarter.drenner.tech'].[CertificateArn,Status]" --output text
aws acm describe-certificate --certificate-arn <arn> --query 'Certificate.DomainValidationOptions[0].ResourceRecord'
dig +short CNAME <the validation record's name>
mise tofu infra/dns apply -replace=aws_acm_certificate.base_domain
```

The last line replaces a certificate stuck in `VALIDATION_TIMED_OUT` or `FAILED`, after the delegation is fixed.

### Cost alerts

```sh
sops edit envs/dev/live-obfuscated.enc.yaml   # add TF_VAR_alert_emails: '["you@example.com"]'
mise tofu infra/cost-alerts apply '-replace=aws_sns_topic_subscription.teardown_reminder["you@example.com"]'
aws ce list-cost-allocation-tags --tag-keys Project
aws ce update-cost-allocation-tags-status --cost-allocation-tags-status TagKey=Project,Status=Active
aws stepfunctions start-execution --state-machine-arn "$(mise tofu infra/cost-alerts output -raw teardown_reminder_state_machine_arn)"
```

The `-replace` line resends an expired subscription confirmation. The last line tests the nightly reminder now.

### Confirm the load balancer

| Command                                                       | Expected                                 |
| ------------------------------------------------------------- | ---------------------------------------- |
| `curl --head http://b2cstarter.drenner.tech`                  | `301` redirect to HTTPS                  |
| `curl --include https://no-such-host.b2cstarter.drenner.tech` | `HTTP/2 404`, with a trusted certificate |
| `curl --include https://b2cstarter.drenner.tech`              | `HTTP/2 200`, with the homepage          |

### Confirm the API is healthy, and private

From docs/engineering/how-tos/infrastructure.md:

```sh
target_group=$(aws ecs describe-services --cluster b2c-starter-dev --services b2c-starter-dev-api --query 'services[0].loadBalancers[0].targetGroupArn' --output text)
aws elbv2 describe-target-health --target-group-arn "$target_group" --query 'TargetHealthDescriptions[].TargetHealth.State'   # ["healthy"]
dig +short "$(mise tofu apps/api/infra output -raw internal_load_balancer_dns_name)"   # private addresses only
curl --include https://api.b2cstarter.drenner.tech/health   # HTTP/2 404: no public host
```

### Check the per-IP rate limit

From docs/engineering/how-tos/infrastructure.md, in order:

```sh
mise tofu infra/platform apply -var=rate_limit_per_ip=10
for i in $(seq 90); do echo "$(date +%T) $(curl --silent --output /dev/null --write-out '%{http_code}' https://b2cstarter.drenner.tech)"; sleep 2; done   # 200s, then 429s
aws wafv2 get-rate-based-statement-managed-keys --scope REGIONAL --web-acl-name b2c-starter-dev --rule-name rate-limit-per-ip --web-acl-id "$(aws wafv2 list-web-acls --scope REGIONAL --query "WebACLs[?Name=='b2c-starter-dev'].Id" --output text)"
curl https://checkip.amazonaws.com   # your address, to find in ManagedKeysIPV4
# from CloudShell: curl --include https://b2cstarter.drenner.tech gets a 200; wait about 6 minutes, then yours does too
aws cloudwatch get-metric-statistics --namespace AWS/WAFV2 --metric-name BlockedRequests --statistics Sum --period 3600 --dimensions Name=WebACL,Value=b2c-starter-dev Name=Region,Value=us-east-1 Name=Rule,Value=b2c-starter-dev-rate-limit-per-ip --start-time "$(date -u -v-1H +%Y-%m-%dT%H:%M:%SZ)" --end-time "$(date -u +%Y-%m-%dT%H:%M:%SZ)"   # the last hour's 429s (macOS date)
mise tofu infra/platform apply   # restore the limit
```

### Moving dev out of the management account

From docs/engineering/proposals/account-split-plan.md, in order:

```sh
gh workflow disable deploy.yml
# destroy every configuration, in reverse order, ending with:
mise tofu infra/bootstrap destroy
# undo each row of the footprint log, such as:
# empty the state bucket, including every version, then:
aws s3 rb s3://<bucket>
aws iam delete-open-id-connect-provider --open-id-connect-provider-arn <arn>
aws ce update-cost-allocation-tags-status --cost-allocation-tags-status TagKey=Project,Status=Inactive
aws configure sso   # same profile name, new account
aws sts get-caller-identity --profile b2c-starter-dev
# bootstrap the new account, apply every configuration, update the deploy role's ARN in deploy.yml, then:
gh workflow enable deploy.yml
gh workflow run deploy.yml --ref main
```

Each rollout's task definition revisions outlive `tofu destroy`. Deregister, then delete, those in the `b2c-starter-dev-*` families with `aws ecs deregister-task-definition` and `aws ecs delete-task-definitions`.

## Git and GitHub

CI is turned off for now, so run `CI=true mise verify` before pushing. When it's on, it runs what `CI=true mise verify` runs, in groups that run at once, on every pull request and every commit to `main`. The **Verify** check passes once every group does; a ruleset can require it before merging. Once it passes on `main`, the deploy workflow rolls the commit out to `dev`.

| Command                                      | What it does                                                                       |
| -------------------------------------------- | ---------------------------------------------------------------------------------- |
| `git rev-parse HEAD`                         | The full SHA that tags each image                                                  |
| `gh auth token`                              | A token for `GITHUB_TOKEN`, for TFLint's rate limit                                |
| `gh workflow disable <workflow>`             | Pauses a workflow, such as deploys during the account split                        |
| `gh workflow enable ci.yml`                  | Turns CI back on                                                                   |
| `git switch -c <branch>` **(likely)**        | Starts a branch; follow with `mise prep` when it changes tool pins or dependencies |
| `npx lint-staged` **(likely)**               | Runs the commit hook's formatters by hand on staged files                          |
| `gh pr create --fill` **(likely)**           | Opens a pull request from the branch                                               |
| `gh pr checks --watch` **(likely)**          | Watches the current PR's checks                                                    |
| `gh run list --workflow ci.yml` **(likely)** | Lists recent CI runs                                                               |
| `gh run list --workflow deploy.yml`          | Lists recent rollouts to `dev`                                                     |
| `gh run view --log-failed` **(likely)**      | Shows the failed steps' logs of a CI run                                           |

## Troubleshooting

Most failures trace to an expired AWS session, a missing file in `envs/`, a missing secret, or Podman not running or short on memory.

| Symptom                                                                       | Command                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `AccessDenied` or `ExpiredToken`                                              | `aws sso login --sso-session b2c-starter`                                                   |
| `account ID not allowed`                                                      | `aws sts get-caller-identity`, then fix `awsProfile` in `envs/dev/workstation-config.yaml`  |
| OpenTofu prompts for `var.aws_account_id`, `var.environment`, or `var.region` | Ctrl+C, then rerun through `mise tofu`                                                      |
| Decryption or `Unable to use unencrypted method` error                        | Rerun through `mise tofu`, and check `envs/dev/workstation-secrets.enc.yaml`                |
| An `CI=true mise verify` check dies with no error                             | `podman machine set --memory 4096` (with the machine stopped)                               |
| Podman commands can't connect **(likely)**                                    | `podman machine list`, then `podman machine start`                                          |
| A cached Nx result looks stale                                                | `nx reset`                                                                                  |
| `mise verify` or a restore in CI fails on a stale lockfile                    | `mise prep-deps`, then commit the updated `package-lock.json` or `packages.lock.json` files |
| `check-openapi` fails                                                         | Review, then stage and commit, the changes in `apps/api/openapi/`                           |
| A .NET host refuses to start, asking for `OTEL_SERVICE_NAME`                  | Set it, as in the API's `podman run` above; Aspire sets it for you                          |
| A plan of `platform` fails with `no matching EC2 VPC found`                   | Apply `network` first                                                                       |
| A plan of `platform` fails with `reading ACM Certificates: empty result`      | Wait for the certificate, as in DNS and certificate above                                   |
| The deploy workflow fails with `AccessDenied`                                 | Apply the bootstrap, then run the workflow again                                            |
| A rollout fails, or the service rolled back                                   | `aws logs tail /ecs/b2c-starter-dev-<deployable> --since 1h`                                |
| The deploy workflow says there's no service                                   | `mise provision-deploy-env`                                                                 |
| The public website answers `503`                                              | `gh workflow run deploy.yml --ref main`                                                     |
| Requests get `429`, `Too many requests`                                       | Wait about 5 minutes; raise `rate_limit_per_ip` if real use hits it                         |
| Browser warns about the Aspire dashboard                                      | `mise prep-host`                                                                            |
| Which Node or .NET is active **(likely)**                                     | `node --version` and `dotnet --info`                                                        |
| A port is already in use **(likely)**                                         | `lsof -i :<port>` to find the process                                                       |

For a scanner's false positive, never disable the scan: add the gitleaks `Fingerprint` to `.gitleaksignore`, or an `[[IgnoredVulns]]` entry with `reason` and `ignoreUntil` to `osv-scanner.toml`. If gitleaks finds a real secret, revoke and replace it first.
