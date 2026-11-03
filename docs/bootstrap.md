# Bootstrapping an environment

How an operator prepares an environment's AWS account so that OpenTofu and CI can manage it. The steps use the `dev` environment as their example. Another environment repeats them with its own name.

> [!NOTE]
> Until AWS allows another account in the organization, `dev` lives temporarily in the management account. See the [account split plan](account-split-plan.md) for how these steps differ until then.

- [What the bootstrap creates](#what-the-bootstrap-creates)
- [When to run it](#when-to-run-it)
- [Before you start](#before-you-start)
- [1. Create the environment's AWS account](#1-create-the-environments-aws-account)
- [2. Give yourself access through IAM Identity Center](#2-give-yourself-access-through-iam-identity-center)
- [3. Sign in from the AWS CLI](#3-sign-in-from-the-aws-cli)
- [4. Add GitHub's OIDC provider, if the account lacks it](#4-add-githubs-oidc-provider-if-the-account-lacks-it)
- [5. Create the state passphrase](#5-create-the-state-passphrase)
- [6. Name the account in the configuration](#6-name-the-account-in-the-configuration)
- [7. Apply the bootstrap, with local state](#7-apply-the-bootstrap-with-local-state)
- [8. Move the state into the bucket](#8-move-the-state-into-the-bucket)
- [9. Confirm that a second apply changes nothing](#9-confirm-that-a-second-apply-changes-nothing)
- [Changing the bootstrap later](#changing-the-bootstrap-later)
- [Troubleshooting](#troubleshooting)

## What the bootstrap creates

The OpenTofu configuration in [infra/bootstrap/](../infra/bootstrap) creates, in the environment's account:

- **The state bucket,** `b2c-starter-<environment>-opentofu-state-<account ID>`, which holds the OpenTofu state of the environment's configurations, including the bootstrap's own. OpenTofu locks each state with a lock object in the bucket, and encrypts it client-side with a passphrase, so the bucket only holds ciphertext.
- **The deploy role,** `b2c-starter-<environment>-deploy`, which only workflow runs for commits on this repository's `main` branch may assume, signing in through GitHub's OIDC provider with short-lived tokens, so CI holds no long-lived AWS keys. It has only the permissions that the deploy workflow's steps need, scoped to the environment's own resources: pushing images to the product's registries, registering task definitions, rolling out the environment's services, and passing their task execution roles to ECS. They're in [deploy_permissions.tf](../infra/bootstrap/deploy_permissions.tf).

Some things are created by hand instead:

- **The account itself, and your own access to it,** in steps 1 and 2, since OpenTofu needs them to run at all.
- **GitHub's OIDC provider,** in step 4. An account has only one, which every repository that deploys to the account from GitHub Actions shares, so no one repository's OpenTofu owns it. The bootstrap looks it up, and fails if it's missing.

## When to run it

- Once, when an environment is created.
- Whenever the deploy role's permissions change. CI can't change its own permissions, so an operator applies them (see [Changing the bootstrap later](#changing-the-bootstrap-later)). Apply them before the change that needs them is merged, or the deploy workflow fails with `AccessDenied` until they're applied.
- To rebuild an environment from nothing.

## Before you start

On your workstation, install:

- [The AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), version 2.
- [OpenTofu](https://opentofu.org/docs/intro/install/). See `required_version` in [versions.tf](../infra/bootstrap/versions.tf).
- [SOPS](https://getsops.io/docs/), configured with a key of your choice, if you keep secrets the way [CONTRIBUTING.md](../CONTRIBUTING.md#secrets) recommends.

[`just machine-check`](../CONTRIBUTING.md#one-time-workstation-setup) reports any that are unavailable.

You'll also need administrator access to the AWS account that manages your organization, or that will.

## 1. Create the environment's AWS account

Each environment has its own AWS account, so it can't affect any other account's resources, permissions, or bill. AWS Organizations creates the account. Both are free.

1. Sign in to the [AWS console](https://console.aws.amazon.com/) as an administrator of the account that will manage your organization. If it already belongs to an organization, sign in to that organization's management account.
2. Open **AWS Organizations**. If it offers **Create an organization**, choose it. The account you're signed in to becomes the organization's management account.
3. Choose **Add an AWS account**, then **Create an AWS account**:
   - **AWS account name:** `b2c-starter-dev`
   - **Email address of the account's owner:** an address that no other AWS account uses. If your mail provider supports subaddressing, one such as `you+b2c-starter-dev@example.com` works.
   - **IAM role name:** leave the default, `OrganizationAccountAccessRole`.
4. Choose **Create AWS account**. Creation takes a minute or two. When it's done, note the new account's 12-digit ID, from the list of accounts.

Optionally, but recommended: so that the new account's root user can't be signed in to at all, open **IAM** > **Root access management** in the management account, and turn on **Root credentials management**. See AWS's [guide to centralizing root access](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_root-user.html#id_root-user-access-management).

## 2. Give yourself access through IAM Identity Center

IAM Identity Center signs you in to the environment's account with short-lived credentials, behind MFA, so your workstation holds no long-lived AWS keys. If your organization already uses Identity Center, skip the steps that are already done.

1. In the management account, open **IAM Identity Center**, in the environment's region, such as `us-east-1`. If it offers **Enable**, choose it, and enable it for your organization. Its region becomes Identity Center's home region.
2. In **Settings** > **Authentication**, under **Multi-factor authentication**, choose **Configure**, and require MFA **Every time they sign in**.
3. In **Users**, choose **Add user**, and create a user for yourself, with your own email address. Accept the invitation email, set a password, and register an MFA device.
4. In **Multi-account permissions** > **Permission sets**, choose **Create permission set**, then **Predefined permission set** and **AdministratorAccess**. Set a **Session duration**, such as 4 hours, and create it.
5. In **Multi-account permissions** > **AWS accounts**, select `b2c-starter-dev`, then **Assign users or groups**. Choose your user, then the `AdministratorAccess` permission set, and submit.
6. In **Settings**, note the **AWS access portal URL**, such as `https://d-1234567890.awsapps.com/start`.

## 3. Sign in from the AWS CLI

1. Create a profile for the environment's account:

   ```sh
   aws configure sso
   ```

   Answer its prompts:
   - **SSO session name:** `b2c-starter`
   - **SSO start URL:** the AWS access portal URL, from step 2
   - **SSO region:** Identity Center's home region, such as `us-east-1`
   - **SSO registration scopes:** leave the default

   It opens your browser to sign in. Then choose the `b2c-starter-dev` account and the `AdministratorAccess` role, and answer the remaining prompts:
   - **Default client Region:** the environment's region, such as `us-east-1`
   - **CLI default output format:** `json`
   - **Profile name:** `b2c-starter-dev`

2. Confirm that the profile reaches the new account:

   ```sh
   aws sts get-caller-identity --profile b2c-starter-dev
   ```

   To use this profile through the repository's commands, name it in the environment's `workstation-config.yaml`, as [Target environment](../CONTRIBUTING.md#target-environment) describes.

   Its `Account` should be the new account's ID.

When your session expires, sign in again with `aws sso login --sso-session b2c-starter`.

The remaining steps assume this profile, so set it in your shell:

```sh
export AWS_PROFILE=b2c-starter-dev
```

## 4. Add GitHub's OIDC provider, if the account lacks it

GitHub Actions workflows sign in to AWS through the account's OIDC provider for GitHub. Other repositories that deploy to the account may already use it, so check before creating it, and never delete it while any role trusts it.

1. List the account's OIDC providers:

   ```sh
   aws iam list-open-id-connect-providers
   ```

2. If none of their ARNs ends in `token.actions.githubusercontent.com`, create GitHub's:

   ```sh
   aws iam create-open-id-connect-provider \
     --url https://token.actions.githubusercontent.com \
     --client-id-list sts.amazonaws.com
   ```

3. If it was already there, check that its client IDs include `sts.amazonaws.com`, which the deploy role requires as the token's audience:

   ```sh
   aws iam get-open-id-connect-provider --open-id-connect-provider-arn <its ARN>
   ```

   If `ClientIDList` lacks it, add it. Adding a client ID doesn't affect the provider's other users.

   ```sh
   aws iam add-client-id-to-open-id-connect-provider --open-id-connect-provider-arn <its ARN> --client-id sts.amazonaws.com
   ```

## 5. Create the state passphrase

OpenTofu encrypts the state of each of the environment's configurations, starting with the bootstrap's, with one passphrase, which it reads from the `TF_VAR_state_passphrase` environment variable. The bootstrap itself doesn't care where the variable comes from. The steps below keep it the way [CONTRIBUTING.md](../CONTRIBUTING.md#secrets) recommends, in the environment's SOPS-encrypted secrets file.

> [!CAUTION]
> Losing the passphrase loses the state. Keep a copy in your password manager, since that file is git-ignored, and lives only on your workstation. Every operator of the environment needs the same passphrase.

1. Generate a passphrase:

   ```sh
   openssl rand -base64 32
   ```

2. Add it to the environment's `workstation-secrets.enc.yaml`, in its folder in `envs/`. To start a new file, copy [the example](../envs/example/workstation-secrets.enc.yaml), change its value, and encrypt it with `sops encrypt --in-place`. To change an existing one:

   ```sh
   sops edit envs/dev/workstation-secrets.enc.yaml
   ```

   ```yaml
   TF_VAR_state_passphrase: <the passphrase>
   ```

3. Save a copy in your password manager.

## 6. Name the account in the configuration

In [infra/bootstrap/dev.tfvars](../infra/bootstrap/dev.tfvars), set `aws_account_id` to the new account's ID. The AWS provider refuses to change any other account, so a stale profile can't apply the bootstrap to the wrong one.

In the same file, set `github_subject_prefix` to the start of the `sub` claim in the repository's OIDC tokens, which the deploy role trusts. Ask GitHub for it, with your repository's owner and name:

```sh
gh api repos/<owner>/<name>/actions/oidc/customization/sub --jq .sub_claim_prefix
```

With [immutable subjects](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims), it includes the owner's and the repository's numeric IDs, such as `repo:octo-org@123/octo-repo@456`, so a repository deleted and recreated with the same name can't assume the role. Without them, it's `repo:<owner>/<name>`. If GitHub's answer has no `sub_claim_prefix`, use that form.

Commit the file.

## 7. Apply the bootstrap, with local state

The bootstrap's state belongs in the bucket that the bootstrap creates, so the first apply keeps its state on your workstation, and step 8 moves it.

1. From the repository's root, override the backend with a local one. Files ending in `_override.tf` are git-ignored.

   ```sh
   printf 'terraform {\n  backend "local" {}\n}\n' > infra/bootstrap/backend_override.tf
   ```

2. Initialize, then apply:

   ```sh
   sops exec-env envs/dev/workstation-secrets.enc.yaml 'tofu -chdir=infra/bootstrap init -var-file=dev.tfvars'
   sops exec-env envs/dev/workstation-secrets.enc.yaml 'tofu -chdir=infra/bootstrap apply -var-file=dev.tfvars'
   ```

   Review the plan, then answer `yes`. It creates the state bucket and its settings, and the deploy role.

## 8. Move the state into the bucket

1. Remove the override, then initialize again, migrating the state:

   ```sh
   rm infra/bootstrap/backend_override.tf
   sops exec-env envs/dev/workstation-secrets.enc.yaml 'tofu -chdir=infra/bootstrap init -var-file=dev.tfvars -migrate-state'
   ```

   Answer `yes` to copy the existing state to the new backend.

2. Confirm that the bucket holds the state:

   ```sh
   aws s3 ls s3://b2c-starter-dev-opentofu-state-<account ID>/
   ```

   It lists `bootstrap.tfstate`.

3. Delete the local copies, which the new backend no longer reads:

   ```sh
   rm infra/bootstrap/terraform.tfstate infra/bootstrap/terraform.tfstate.backup
   ```

## 9. Confirm that a second apply changes nothing

```sh
sops exec-env envs/dev/workstation-secrets.enc.yaml 'tofu -chdir=infra/bootstrap plan -var-file=dev.tfvars -detailed-exitcode'
```

It reports `No changes`, and exits with `0`. Exit code `2` means the plan has changes, and the bootstrap isn't idempotent, which is a bug to fix.

## Changing the bootstrap later

After a change to [infra/bootstrap/](../infra/bootstrap) lands on `main`, an operator applies it:

```sh
aws sso login --sso-session b2c-starter
export AWS_PROFILE=b2c-starter-dev
sops exec-env envs/dev/workstation-secrets.enc.yaml 'tofu -chdir=infra/bootstrap init -var-file=dev.tfvars'
sops exec-env envs/dev/workstation-secrets.enc.yaml 'tofu -chdir=infra/bootstrap apply -var-file=dev.tfvars'
```

## Troubleshooting

- **`AccessDenied` or `ExpiredToken`:** your Identity Center session has expired. Sign in again with `aws sso login --sso-session b2c-starter`.
- **An error reading the IAM OIDC provider, such as none found:** the account lacks GitHub's OIDC provider. Add it (see step 4).
- **`account ID not allowed`:** `AWS_PROFILE` names a different account than `aws_account_id` in the `.tfvars` file. Check `aws sts get-caller-identity`.
- **`Unable to use unencrypted method` or a decryption error:** `TF_VAR_state_passphrase` isn't set, or isn't the passphrase that encrypted the state. Check that the command runs through `sops exec-env`, with the environment's `workstation-secrets.enc.yaml`.
- **The passphrase is lost:** the state can't be decrypted. Re-create it by importing each resource into a fresh state, with [OpenTofu's `import` blocks](https://opentofu.org/docs/language/import/), under a new passphrase.
