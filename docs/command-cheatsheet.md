# b2c-starter-repo command cheatsheet

Oct 29, 2026 · @William Bryan Drenner

Every command here comes from the repository's docs, except rows marked **(likely)**, which are undocumented but follow from how the repo works. Run them from the repository root unless a row says otherwise.

Sources: [CONTRIBUTING.md](https://github.com/bryandrenner/b2c-starter/blob/main/CONTRIBUTING.md), [docs/bootstrap.md](https://github.com/bryandrenner/b2c-starter/blob/main/docs/bootstrap.md), [docs/infrastructure.md](https://github.com/bryandrenner/b2c-starter/blob/main/docs/infrastructure.md), [docs/how-tos/sops-age-setup.md](https://github.com/bryandrenner/b2c-starter/blob/main/docs/how-tos/sops-age-setup.md), [infra/environment.sh](https://github.com/bryandrenner/b2c-starter/blob/main/infra/environment.sh), and [package.json](https://github.com/bryandrenner/b2c-starter/blob/main/package.json).

## Setup

A workstation needs Node, Podman, the .NET SDK and a trusted dev certificate; operators also need the AWS CLI, OpenTofu, and SOPS.

### Once per workstation

| Command                                                                                   | What it does                                                                         |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `nvm install` **(likely)**                                                                | Installs the Node version in `.nvmrc`, before `nvm use` can select it                |
| `brew install podman`                                                                     | Installs Podman, which runs the scanners and OpenTofu checks in `npm run ci`         |
| `podman machine init --memory 4096`                                                       | Creates Podman's VM with 4 GiB; the default 2 GiB makes OpenTofu checks die silently |
| `podman machine stop` then `podman machine set --memory 4096` then `podman machine start` | Gives an existing VM more memory                                                     |
| `brew install --cask dotnet-sdk`                                                          | Installs the .NET SDK (version in `global.json`)                                     |
| `dotnet dev-certs https --trust`                                                          | Creates and trusts the HTTPS dev cert for Aspire and its hosts                       |
| `dotnet dev-certs https --check --trust`                                                  | Confirms the cert is trusted                                                         |
| `brew install opentofu`                                                                   | Needed by the commit hook's `tofu fmt` if you change `infra/`                        |
| `brew install awscli opentofu sops`                                                       | Operator tooling for applying infrastructure                                         |
| `brew install sops age`                                                                   | SOPS plus age, for the keychain-backed key setup                                     |
| `aws configure sso`                                                                       | Creates the `b2c-starter-repo-dev` profile; SSO session name `b2c-starter-repo`      |
| `gh auth login` **(likely)**                                                              | Lets `GITHUB_TOKEN=$(gh auth token)` lift TFLint's GitHub rate limit                 |

### Secrets with SOPS and age (macOS)

From docs/how-tos/sops-age-setup.md. Put the first line in `~/.zshrc`, then create the identity and its keychain once.

```sh
export SOPS_AGE_KEY_CMD='sh -c "security find-generic-password -a \"$USER\" -s sops-age-identity -w $HOME/Library/Keychains/*$SOPS_AGE_RECIPIENT.keychain-db"'

AGE_IDENTITY=$(age-keygen | grep '^AGE-SECRET-KEY-')
RECIPIENT=$(printf '%s' "$AGE_IDENTITY" | age-keygen -y)
KEYCHAIN=b2c-starter-repo.$RECIPIENT.keychain-db
security create-keychain $KEYCHAIN
security add-generic-password -a "$USER" -s sops-age-identity -T /usr/bin/security -w "$AGE_IDENTITY" $KEYCHAIN
unset AGE_IDENTITY
security set-keychain-settings -lut 600 $KEYCHAIN   # optional: relock after 10 minutes
```

Then map the repo's path to the recipient in `~/.sops.yaml` under `creation_rules`.

| Command                                                                          | What it does                                                       |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `security unlock-keychain b2c-starter-repo.<recipient>.keychain-db` **(likely)** | Unlocks the keychain once per login so SOPS can decrypt unattended |
| `sops edit secrets/dev.enc.yaml`                                                 | Creates or changes an environment's secrets file                   |
| `sops exec-env secrets/dev.enc.yaml '<command>'`                                 | Runs a command with the file's keys as environment variables       |
| `openssl rand -base64 32`                                                        | Generates the state passphrase, `TF_VAR_state_passphrase`          |

### After switching to a different commit

| Command                                        | What it does                                                      |
| ---------------------------------------------- | ----------------------------------------------------------------- |
| `nvm use`                                      | Selects the Node version in `.nvmrc`                              |
| `podman machine start`                         | Starts the Podman VM if it's stopped (macOS)                      |
| `npm install`                                  | Restores npm dependencies and installs the Husky commit hook      |
| `dotnet tool restore`                          | Restores .NET tools such as CSharpier, which the commit hook runs |
| `aws sso login --sso-session b2c-starter-repo` | Signs in again when your AWS session has expired                  |
| `export AWS_PROFILE=b2c-starter-repo-dev`      | Points AWS CLI and OpenTofu commands at `dev`                     |

## Everyday development

Run `npm test` often and `npm run ci` before pushing; both go through Nx and replay unchanged results from its cache.

### Run

| Command                                                                                     | What it does                                                                                      |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm start`                                                                                 | Builds and starts the Aspire AppHost and every host; opens the dashboard. Ctrl+C stops it         |
| `npx nx dev public-website`                                                                 | Astro's dev server alone, without the AppHost                                                     |
| `npm run dev --workspace apps/public-website` **(likely)**                                  | The same server without Nx, as the VS Code `public-website` config runs it                        |
| `npx astro dev stop`                                                                        | Stops a background Astro server; agents running `astro dev` directly pass `--ignore-lock` instead |
| `npx nx build public-website`                                                               | Builds the static site into `apps/public-website/dist/`                                           |
| `podman run --rm --publish 8080:8080 b2c-starter-repo-public-website:$(git rev-parse HEAD)` | Runs the built image at `http://localhost:8080`                                                   |

In VS Code, F5 debugs `app-host` and Ctrl+F5 runs it without debugging. Other configs: `public-website`, `public-website: tests`, `public-website: image tests`, `public-website: tests in current file`.

### Check and test

| Command                                                     | What it does                                                                                                           |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `npm test`                                                  | Quick checks: typecheck, lint, build, unit tests; warnings stay warnings                                               |
| `npm run ci`                                                | All checks, as CI runs them: warnings fail, plus image builds and tests, OpenTofu checks, security scans. Needs Podman |
| `npx nx typecheck workspace`                                | Type-checks the workspace's TypeScript                                                                                 |
| `npx nx typecheck public-website` **(likely)**              | Runs `astro check` on the website                                                                                      |
| `npx nx lint workspace`                                     | Lints with ESLint                                                                                                      |
| `npx nx lint workspace --configuration ci`                  | Lints with zero warnings allowed                                                                                       |
| `npx nx run-many -t test`                                   | Every project's unit tests                                                                                             |
| `npx nx test public-website`                                | One project's unit tests                                                                                               |
| `npx vitest run test/<file>.test.ts` **(likely)**           | One test file, from `apps/public-website/`                                                                             |
| `npx vitest --project unit` **(likely)**                    | Unit tests in watch mode, from `apps/public-website/`                                                                  |
| `npx nx affected -t typecheck lint build test` **(likely)** | Quick checks for only the projects your branch changes                                                                 |
| `npx nx show projects` **(likely)**                         | Lists the Nx projects, such as `public-website` and `infra-dns`                                                        |
| `npx nx show project public-website` **(likely)**           | Lists a project's targets                                                                                              |
| `npx nx reset`                                              | Clears the Nx cache and stops its daemon when a result looks stale                                                     |
| `npx nx report`                                             | Shows Nx's versions and where its cache is                                                                             |

### Images and scans

| Command                                                                         | What it does                                                                         |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `npx nx image public-website`                                                   | Builds the image, tagged with `HEAD`'s full SHA; uncommitted changes are included    |
| `npx nx test-image public-website`                                              | Builds, runs, and tests the image with Vitest                                        |
| `npx nx scan-image public-website`                                              | Builds the image and scans its packages with OSV-Scanner                             |
| `npx nx push-image public-website`                                              | Builds, tests, scans, and pushes the image to ECR; needs AWS credentials             |
| `npx nx roll-out public-website --environment=dev`                              | Pushes the image, rolls it out to `dev`, and waits until it's stable                 |
| `DEPLOYED_URL=https://b2cstarter.drenner.tech npx nx smoke-test public-website` | Checks that the deployed homepage is served                                          |
| `npx nx image api`                                                              | Publishes the API's image to Podman with the .NET SDK, tagged with `HEAD`'s full SHA |
| `npx nx test-image api-image-tests`                                             | Builds, runs, and tests the API's image                                              |
| `npx nx roll-out api --environment=dev`                                         | Pushes the API's image, rolls it out to `dev`, and waits until it's healthy          |
| `npx nx scan-secrets workspace`                                                 | gitleaks over every commit (not uncommitted changes)                                 |
| `npx nx scan-dependencies workspace`                                            | OSV-Scanner over every tracked lockfile                                              |
| `podman images --filter reference='b2c-starter-repo-*'` **(likely)**            | Lists built images                                                                   |
| `podman image prune` **(likely)**                                               | Frees disk from old untagged images                                                  |

### Format

The commit hook runs `npx lint-staged`, which formats staged files with Prettier, CSharpier, and `tofu fmt`.

| Command                                  | What it does                                           |
| ---------------------------------------- | ------------------------------------------------------ |
| `npx prettier --check .`                 | Checks formatting                                      |
| `npx prettier --write .`                 | Reformats everything, such as after a Prettier upgrade |
| `dotnet csharpier format .`              | Formats C# and MSBuild files                           |
| `tofu fmt -recursive infra` **(likely)** | Formats all OpenTofu files                             |

### Dependencies and upgrades

| Command                                                        | What it does                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------- |
| `npm install --save-dev --save-exact prettier@latest`          | Upgrades Prettier; reformat in the same dedicated commit            |
| `npx nx migrate latest` then `npx nx migrate --run-migrations` | Upgrades Nx                                                         |
| `npm ls undici`                                                | Checks whether Nx's `undici` pin is patched, so the override can go |
| `npm install-scripts ls`                                       | Reviews install scripts that `allowScripts` doesn't cover           |
| `npm outdated` **(likely)**                                    | Lists npm packages with newer versions                              |
| `dotnet list package --outdated` **(likely)**                  | Lists NuGet packages with newer versions                            |
| `npm ci` **(likely)**                                          | Clean install from the lockfile, as CI does                         |

To add a NuGet package, set its version in `Directory.Packages.props`, reference it without a version, then run `npm test` and commit the updated `packages.lock.json` files.

## Bootstrap

The bootstrap runs once per environment, when the deploy role's permissions change, or to rebuild from nothing. Every `tofu` command below runs through `sops exec-env secrets/dev.enc.yaml '…'` with `AWS_PROFILE=b2c-starter-repo-dev`. Full steps: docs/bootstrap.md.

### Check the account

| Command                                                                                                                        | What it does                                      |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `aws sts get-caller-identity --profile b2c-starter-repo-dev`                                                                   | Confirms which account the profile reaches        |
| `aws iam list-open-id-connect-providers`                                                                                       | Looks for GitHub's OIDC provider                  |
| `aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com` | Creates it if missing                             |
| `aws iam get-open-id-connect-provider --open-id-connect-provider-arn <arn>`                                                    | Checks its client IDs include `sts.amazonaws.com` |
| `aws iam add-client-id-to-open-id-connect-provider --open-id-connect-provider-arn <arn> --client-id sts.amazonaws.com`         | Adds the missing client ID                        |

### First apply, then move state into the bucket

```sh
printf 'terraform {\n  backend "local" {}\n}\n' > infra/bootstrap/backend_override.tf
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/bootstrap init -var-file=dev.tfvars'
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/bootstrap apply -var-file=dev.tfvars'

rm infra/bootstrap/backend_override.tf
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/bootstrap init -var-file=dev.tfvars -migrate-state'
aws s3 ls s3://b2c-starter-repo-dev-opentofu-state-<account ID>/
rm infra/bootstrap/terraform.tfstate infra/bootstrap/terraform.tfstate.backup

sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/bootstrap plan -var-file=dev.tfvars -detailed-exitcode'
```

The last plan must exit `0`; exit `2` means the bootstrap isn't idempotent.

### Later changes

After a change to `infra/bootstrap/` lands on `main`, run its `init` and `apply` as above, without the override.

## Environment infrastructure

Apply configurations in order — bootstrap, cost-alerts, dns, network, platform — and destroy in reverse. Pass `-var-file=dev.tfvars` to every `tofu` command, including `init` and `output`. Full steps: docs/infrastructure.md.

### Daily operator commands

| Command                                        | What it does                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| `infra/environment.sh down dev`                | Destroys `platform`, then `network` (about $2 a day). Asks before each destroy |
| `infra/environment.sh up dev`                  | Applies `network`, then `platform`; then roll out `main`, as below             |
| `gh workflow run deploy.yml --ref main`        | Rolls out `main` to `dev`, such as after `environment.sh up`                   |
| `aws sso login --sso-session b2c-starter-repo` | Signs in; needed before `environment.sh` once a session expires                |

### Any configuration (`dns` as the example)

```sh
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns init -var-file=dev.tfvars'
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns plan -var-file=dev.tfvars -detailed-exitcode'   # 0 = no changes, 2 = changes
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns apply -var-file=dev.tfvars'
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns output -var-file=dev.tfvars name_servers'
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns destroy -var-file=dev.tfvars'
```

| Command (inside `sops exec-env …`)                                           | What it does                                                                                                                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tofu -chdir=infra/<config> state list -var-file=dev.tfvars` **(likely)**    | Lists what a configuration manages. `state` subcommands may not take `-var-file`; if not, export the `TF_VAR_*` values from `dev.tfvars` instead |
| `tofu -chdir=infra/<config> init -upgrade -var-file=dev.tfvars` **(likely)** | Upgrades providers within their constraints, refreshing the lock file                                                                            |

### Checks without AWS credentials

| Command                                                     | What it does                                                                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `npx nx run-many -t tofu-check tflint --projects 'infra-*'` | `tofu fmt -check`, `validate`, and mocked `tofu test`, plus TFLint, for every configuration |
| `npx nx tofu-check infra-dns`                               | The same for one configuration                                                              |
| `npx nx tflint infra-dns`                                   | TFLint for one configuration                                                                |
| `GITHUB_TOKEN=$(gh auth token) npx nx tflint infra-dns`     | Avoids GitHub's rate limit on TFLint's ruleset download                                     |

### DNS and certificate

```sh
dig +short NS b2cstarter.drenner.tech
dig +short NS b2cstarter.drenner.tech @$(dig +short NS drenner.tech | head -1)
aws acm list-certificates --query "CertificateSummaryList[?DomainName=='b2cstarter.drenner.tech'].[CertificateArn,Status]" --output text
aws acm describe-certificate --certificate-arn <arn> --query 'Certificate.DomainValidationOptions[0].ResourceRecord'
dig +short CNAME <the validation record's name>
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns apply -var-file=dev.tfvars -replace=aws_acm_certificate.base_domain'
```

The last line replaces a certificate stuck in `VALIDATION_TIMED_OUT` or `FAILED`, after the delegation is fixed.

### Cost alerts

```sh
sops edit secrets/dev.enc.yaml   # add TF_VAR_alert_emails: '["you@example.com"]'
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/cost-alerts apply -var-file=dev.tfvars -replace='\''aws_sns_topic_subscription.teardown_reminder["you@example.com"]'\'''
aws ce list-cost-allocation-tags --tag-keys Project
aws ce update-cost-allocation-tags-status --cost-allocation-tags-status TagKey=Project,Status=Active
aws stepfunctions start-execution --state-machine-arn "$(sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/cost-alerts output -var-file=dev.tfvars -raw teardown_reminder_state_machine_arn')"
```

The `-replace` line resends an expired subscription confirmation; its quoting is mine, so check it before running. The last line tests the nightly reminder now.

### Confirm the load balancer

| Command                                                       | Expected                                 |
| ------------------------------------------------------------- | ---------------------------------------- |
| `curl --head http://b2cstarter.drenner.tech`                  | `301` redirect to HTTPS                  |
| `curl --include https://no-such-host.b2cstarter.drenner.tech` | `HTTP/2 404`, with a trusted certificate |

### Check the per-IP rate limit

From docs/infrastructure.md, in order:

```sh
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/platform apply -var-file=dev.tfvars -var=rate_limit_per_ip=10'
for i in $(seq 90); do echo "$(date +%T) $(curl --silent --output /dev/null --write-out '%{http_code}' https://b2cstarter.drenner.tech)"; sleep 2; done   # 200s, then 429s
aws wafv2 get-rate-based-statement-managed-keys --scope REGIONAL --web-acl-name b2c-starter-repo-dev --rule-name rate-limit-per-ip --web-acl-id "$(aws wafv2 list-web-acls --scope REGIONAL --query "WebACLs[?Name=='b2c-starter-repo-dev'].Id" --output text)"
# from CloudShell: curl --include https://b2cstarter.drenner.tech gets a 200; wait about 6 minutes, then yours does too
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/platform apply -var-file=dev.tfvars'   # restore the limit
```

### Moving dev out of the management account

From docs/account-split-plan.md, in order:

```sh
gh workflow disable deploy.yml
# destroy every configuration except bootstrap, in reverse order, then:
printf 'terraform {\n  backend "local" {}\n}\n' > infra/bootstrap/backend_override.tf
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/bootstrap init -var-file=dev.tfvars -migrate-state'
# empty the state bucket, including every version, then:
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/bootstrap destroy -var-file=dev.tfvars'
rm infra/bootstrap/backend_override.tf infra/bootstrap/terraform.tfstate infra/bootstrap/terraform.tfstate.backup
rm -r infra/bootstrap/.terraform
aws configure sso   # same profile name, new account
```

## Git and GitHub

CI runs `npm run ci` as the **Verify** check on every pull request and every commit to `main`; a ruleset can require it before merging. Once it passes on `main`, the deploy workflow rolls the commit out to `dev`.

| Command                                      | What it does                                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `git rev-parse HEAD`                         | The full SHA that tags each image                                                                         |
| `gh auth token`                              | A token for `GITHUB_TOKEN`, for TFLint's rate limit                                                       |
| `gh workflow disable <workflow>`             | Pauses a workflow, such as deploys during the account split                                               |
| `git switch -c <branch>` **(likely)**        | Starts a branch; follow with `nvm use`, `npm install`, `dotnet tool restore` when it changes dependencies |
| `npx lint-staged` **(likely)**               | Runs the commit hook's formatters by hand on staged files                                                 |
| `gh pr create --fill` **(likely)**           | Opens a pull request from the branch                                                                      |
| `gh pr checks --watch` **(likely)**          | Watches the **Verify** check on the current PR                                                            |
| `gh run list --workflow ci.yml` **(likely)** | Lists recent CI runs                                                                                      |
| `gh run list --workflow deploy.yml`          | Lists recent rollouts to `dev`                                                                            |
| `gh run view --log-failed` **(likely)**      | Shows the failed steps' logs of a CI run                                                                  |

## Troubleshooting

Most failures trace to an expired AWS session, a missing `-var-file`, a missing secret, or Podman not running or short on memory.

| Symptom                                                                       | Command                                                                |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `AccessDenied` or `ExpiredToken`                                              | `aws sso login --sso-session b2c-starter-repo`                         |
| `account ID not allowed`                                                      | `aws sts get-caller-identity`, then fix `AWS_PROFILE`                  |
| OpenTofu prompts for `var.aws_account_id`, `var.environment`, or `var.region` | Ctrl+C, then rerun with `-var-file=dev.tfvars`                         |
| Decryption or `Unable to use unencrypted method` error                        | Rerun through `sops exec-env secrets/dev.enc.yaml '…'`                 |
| SOPS can't decrypt **(likely)**                                               | `security unlock-keychain b2c-starter-repo.<recipient>.keychain-db`    |
| An `npm run ci` check dies with no error                                      | `podman machine set --memory 4096` (with the machine stopped)          |
| Podman commands can't connect **(likely)**                                    | `podman machine list`, then `podman machine start`                     |
| A cached Nx result looks stale                                                | `npx nx reset`                                                         |
| Restore fails in CI on a stale lock file                                      | `npm test` locally, then commit the updated `packages.lock.json` files |
| Browser warns about the Aspire dashboard                                      | `dotnet dev-certs https --trust`                                       |
| Which Node or .NET is active **(likely)**                                     | `node --version` and `dotnet --info`                                   |
| A port is already in use **(likely)**                                         | `lsof -i :<port>` to find the process                                  |

For a scanner's false positive, never disable the scan: add the gitleaks `Fingerprint` to `.gitleaksignore`, or an `[[IgnoredVulns]]` entry with `reason` and `ignoreUntil` to `osv-scanner.toml`. If gitleaks finds a real secret, revoke and replace it first.
