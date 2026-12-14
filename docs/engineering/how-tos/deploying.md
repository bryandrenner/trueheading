# Deploying

How deployment works, and how to get access to deploy. You don't need any of this to run, check, or change the product.

## What's deployed

[Status](../../../README.md#status), in the README, says what's deployed now, and what comes next.

The AWS layer is frozen until [epic 21](../../upcoming-epics.md#epic-21-production-on-aws) builds `prod` from it. These change only to keep their checks passing, such as when a tool is upgraded, or to revive them:

- [infra/](../../../infra), and each deployable's `infra/` folder, such as [apps/api/infra/](../../../apps/api/infra)
- [envs/](../../../envs)
- The [deploy workflow](../../../.github/workflows/deploy.yml)
- The scripts in [tools/commands/](../../../tools/commands) that act on a deploy environment, such as [deploy.ts](../../../tools/commands/src/deploy.ts) and [tofu.ts](../../../tools/commands/src/tofu.ts), and the mise tasks and Nx targets that run them

This guide, [Infrastructure](infrastructure.md), and [Bootstrap](bootstrap.md) describe an environment on AWS, as `dev` ran there, and as `prod` will. In such an environment, the public website is served at the base domain, and each other host at a subdomain (see [Hostnames](../technical-spec.md#hostnames)). The API is reachable only from inside the environment's network. Each deployable's image is tagged with the full SHA of its commit, and pushed to a registry of the same name.

## Get operator access

1. Set up SOPS, as the handbook's [SOPS workstation setup guide](https://github.com/bryandrenner/dev-handbook/blob/main/handbook/engineering/technologies/sops/workstation-setup.md) describes. mise installs SOPS, but not age, so install age yourself, such as with `brew install age`. Your key can live wherever SOPS can use it, such as in a macOS keychain or a password manager.
1. Follow the handbook's [SOPS post-clone steps](https://github.com/bryandrenner/dev-handbook/blob/main/handbook/engineering/technologies/sops/post-clone-steps.md).
1. Have an operator who already deploys give you access to each environment's shared secrets, as [Secrets](#secrets) describes.
1. Create an AWS CLI profile for the environment, through IAM Identity Center, as [Bootstrap](bootstrap.md) describes.
1. For each environment you'll deploy to, copy `workstation-config.yaml` from [envs/example/](../../../envs/example) into its folder, and change its values. Then select the environment, check your config, create your secrets file, and sign in to AWS. Each command says what to fix or fill in:

   ```sh
   mise select-deploy-env dev
   mise prep-configs
   mise prep-secrets
   mise prep-session
   ```

`mise prep` does none of this, since only deploying needs it. When your AWS session expires, run `mise prep-session` again. `mise stop-session` signs you out. To run an AWS CLI command as that profile, use `mise aws`, such as `mise aws sts get-caller-identity`. `mise check-deploy-env` checks that you can act on the selected environment, and names the fix for each problem. Every command that acts on an environment runs it first.

## Deploy environments

Commands that act on deployed infrastructure act on the selected deploy environment. It's `DEPLOY_ENV`, in your `.env`. None is selected until you select one:

```sh
mise select-deploy-env dev
mise show-deploy-env
```

A `DEPLOY_ENV` that you export overrides `.env` for that shell. In CI, the variable is required.

Each environment has a folder in [envs/](../../../envs):

| File | Holds | Encrypted | Checked in |
| --- | --- | --- | --- |
| `workstation-config.yaml` | Your own settings, such as your AWS profile's name | No | No |
| `workstation-secrets.enc.yaml` | Your own secrets, such as OpenTofu's state passphrase | Yes | No |
| `live-config.yaml` | The settings every OpenTofu configuration shares, such as the account ID and region | No | Yes |
| `live-obfuscated.enc.yaml` | Values that aren't secret, but shouldn't be readable at a glance, such as the alert email addresses | Yes | Yes |

[envs/example/](../../../envs/example) shows each file, with made-up values, and can't be selected. To add an environment, copy all four files into a new folder, and check in the two `live-` files. The unencrypted files allow only `key: value` lines and comments, since scripts that run before packages are installed read them. What only one OpenTofu configuration needs is in a `.tfvars` file beside it, such as [infra/network/dev.tfvars](../../../infra/network/dev.tfvars).

To run any OpenTofu command on a configuration, with the environment's settings and secrets, use `mise tofu`, such as `mise tofu infra/dns output name_servers`. [Infrastructure](infrastructure.md) says how to apply a change.

## Secrets

Secrets never enter the repository in a readable form. Your own secrets for an environment are in its `workstation-secrets.enc.yaml`, which Git ignores, and live only on your workstation. So keep a copy of any secret you can't regenerate, such as the state passphrase, in your password manager. `live-obfuscated.enc.yaml` is checked in, so hold nothing there that would hurt if it were decrypted.

Each file's keys are environment variables, such as `TF_VAR_state_passphrase`. The infrastructure targets and `mise tofu` load them for you. To run anything else with them:

```sh
sops exec-env envs/dev/workstation-secrets.enc.yaml '<command>'
```

To change an encrypted file, or to encrypt a new one:

```sh
sops edit envs/dev/workstation-secrets.enc.yaml
sops encrypt --in-place envs/dev/workstation-secrets.enc.yaml
```

To encrypt a new file, SOPS needs a [creation rule](https://getsops.io/docs/#using-sops-yaml-conf-to-select-kms-pgp-and-age-for-new-files) that covers this repository. Every operator needs to decrypt `live-obfuscated.enc.yaml`, so to give another operator access, add their public key:

```sh
sops rotate --in-place --add-age <their-public-key> envs/dev/live-obfuscated.enc.yaml
```

## CI and deploy workflows

[Status](../../../README.md#status), in the README, says whether the workflows are on. To turn one on, run `gh workflow enable ci.yml`, or `deploy.yml`.

- The [CI workflow](../../../.github/workflows/ci.yml) runs what `CI=true mise verify` runs, on every pull request and every commit to `main`. It splits the Nx targets into groups that run at once, on runners of their own. When you add a target to `mise verify`, add it to a group in the workflow too, or [a test](../../../tools/commands/config-tests/nx-targets.test.ts) fails. The **Verify** check passes once every group does, so it's the check to require.
- The [deploy workflow](../../../.github/workflows/deploy.yml) runs when CI passes for a commit on `main`. It publishes each deployable's image, runs the DB migrator, rolls out the other deployables, and smoke-tests the public website. Rollouts run one at a time, in the order the commits landed. If the DB migrator fails, nothing rolls out. If a rollout's tasks keep failing, ECS rolls back to the previous version, and the workflow fails. To roll out `main` again, such as after `mise provision-deploy-env`, run `gh workflow run deploy.yml --ref main`.
- The deploy workflow signs in to AWS as the environment's deploy role, through GitHub's OIDC provider, so the repository holds no AWS keys. The role trusts only runs for `main`, and may only push images, run the DB migrator, and roll out services (see [deploy_permissions.tf](../../../infra/bootstrap/deploy_permissions.tf)).
- Keep build logic out of workflows. A step calls an Nx target or a mise task, so that the checks run the same way locally. Pin each action by its full commit SHA, with its release tag in a comment.

## Publish and roll out by hand

The deploy workflow runs these, so you need them only to troubleshoot it:

```sh
nx publish public-website
nx deploy public-website
nx smoke-test public-website
nx deploy api
nx migrate-database db-migrator
```

Each acts on the selected deploy environment, as the AWS profile in your `workstation-config.yaml`. All but `smoke-test` need Podman running.

- `publish` builds, tests, and scans the image, then pushes it, tagged with the full SHA of `HEAD`. It refuses to push uncommitted changes, or an image built for an architecture other than `amd64`, such as on an Apple silicon Mac.
- `deploy` publishes the image, asks you to confirm the environment, then rolls out the image, and waits until the service is stable. If the service already runs that image, it changes nothing.
- `migrate-database` publishes the DB migrator's image, asks you to confirm the environment, then runs it as a one-off task, and fails unless it exits with zero.
- `smoke-test` checks that the public website's homepage is served at the environment's base domain, or at `DEPLOYED_URL`.

To answer the confirmation by typing, pass `--no-tui`, as in `nx deploy api --no-tui`. In CI, nothing asks.

OpenTofu owns each task definition's shape, such as its CPU, memory, and ports, in the deployable's `infra/` folder. A change to it reaches the service with the next rollout after that configuration is applied.

## One-time repository setup

An administrator makes these settings on GitHub, since they aren't stored in the repository:

1. In **Settings** > **Rules** > **Rulesets**, create a branch ruleset for the default branch. Turn on **Require status checks to pass**, and add the **Verify** check. A required check also rejects direct pushes to `main`, so add anyone who still pushes directly to the ruleset's bypass list. See GitHub's [guide to creating rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).
1. In **Settings** > **Advanced Security**, turn on **Secret Protection**, then **Push protection**, so that GitHub rejects a push that contains a known kind of secret. See GitHub's [guide to enabling push protection](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/prevent-future-leaks/enable-push-protection).

On a private repository, rulesets need a paid GitHub plan, and push protection needs GitHub Secret Protection, a paid add-on.
