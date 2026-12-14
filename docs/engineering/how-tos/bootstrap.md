# Bootstrapping an environment

How an operator prepares an environment's AWS account for OpenTofu and CI. Nothing runs on AWS now. `prod` follows these steps with [epic 21](../../upcoming-epics.md#epic-21-production-on-aws). The examples use `dev`.

## What the bootstrap creates

[infra/bootstrap/](../../../infra/bootstrap) creates the deploy role, `b2c-starter-<environment>-deploy`. Only workflow runs on `main` may assume it, through GitHub's OIDC provider, so CI holds no AWS keys. Its permissions are in [deploy_permissions.tf](../../../infra/bootstrap/deploy_permissions.tf).

An operator creates the rest by hand:

- The account, and their access to it.
- GitHub's OIDC provider, which every repository that deploys to the account shares. The bootstrap only looks it up.
- The state bucket, which OpenTofu needs before it can keep state. No configuration manages it, so nothing reports drift in its settings.

## When to run it

- Once, when an environment is created, or to rebuild one from nothing.
- When the deploy role's permissions change (see [Changing the bootstrap later](#changing-the-bootstrap-later)).

## Before you start

- Set up your workstation, as [Workstation prerequisites](../../../CONTRIBUTING.md#workstation-prerequisites) describes, so that mise installs the AWS CLI, OpenTofu, the GitHub CLI, and SOPS.
- Set up SOPS, as [Get operator access](deploying.md#get-operator-access) describes.
- Have administrator access to your organization's AWS management account.

## 1. Create the environment's AWS account

Each environment's own account keeps it from affecting another's resources, permissions, or bill.

1. Sign in to the [AWS console](https://console.aws.amazon.com/) as an administrator of the management account.
2. In **AWS Organizations**, choose **Create an organization**, if it's offered.
3. Choose **Add an AWS account**, then **Create an AWS account**. Name it `b2c-starter-dev`, with an owner email address that no other AWS account uses, such as `you+b2c-starter-dev@example.com`. Keep the default IAM role name.
4. Note the new account's 12-digit ID.

Optionally, turn on **IAM** > **Root access management** > **Root credentials management**, so that no one can sign in as the account's root user (see [AWS's guide](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_root-user.html#id_root-user-access-management)).

## 2. Give yourself access through IAM Identity Center

Identity Center gives you short-lived credentials, behind MFA. Skip any step that's already done.

1. In the management account, enable **IAM Identity Center** in the environment's region, such as `us-east-1`. That becomes its home region.
2. In **Settings** > **Authentication**, require MFA **Every time they sign in**.
3. In **Users**, add yourself. Accept the invitation, and register an MFA device.
4. In **Permission sets**, create the predefined **AdministratorAccess** set, with a session duration such as 4 hours.
5. In **AWS accounts**, assign your user and that permission set to `b2c-starter-dev`.
6. In **Settings**, note the **AWS access portal URL**.

## 3. Sign in from the AWS CLI

```sh
aws configure sso
```

Name the SSO session `b2c-starter`, and give it the portal URL and Identity Center's home region. Choose the `b2c-starter-dev` account, the `AdministratorAccess` role, and the environment's region. Name the profile `b2c-starter-dev`.

```sh
aws sts get-caller-identity --profile b2c-starter-dev
export AWS_PROFILE=b2c-starter-dev
```

Its `Account` is the new account's ID. Name the profile in the environment's `workstation-config.yaml` (see [Deploy environments](deploying.md#deploy-environments)). When the session expires, run `aws sso login --sso-session b2c-starter`.

## 4. Add GitHub's OIDC provider, if the account lacks it

Other repositories may already use it, so never delete it while any role trusts it.

```sh
aws iam list-open-id-connect-providers
```

If no ARN ends in `token.actions.githubusercontent.com`, create it:

```sh
aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com
```

If it exists, but `aws iam get-open-id-connect-provider` shows no `sts.amazonaws.com` in its `ClientIDList`, add it. The deploy role requires it, and it doesn't affect the provider's other users.

```sh
aws iam add-client-id-to-open-id-connect-provider --open-id-connect-provider-arn <its ARN> --client-id sts.amazonaws.com
```

## 5. Create the state passphrase

OpenTofu encrypts every configuration's state with one passphrase, from `TF_VAR_state_passphrase`. Generate it, then set it in the environment's `workstation-secrets.enc.yaml`, starting from [the example](../../../envs/example/workstation-secrets.enc.yaml) if need be (see [Secrets](deploying.md#secrets)).

```sh
openssl rand -base64 32
sops edit envs/dev/workstation-secrets.enc.yaml
```

> [!CAUTION]
>
> Losing the passphrase loses the state. Keep a copy in your password manager. Every operator of the environment needs it.

## 6. Name the account in the configuration

In the environment's `live-config.yaml`, copied from [the example](../../../envs/example/live-config.yaml) if need be, set `awsAccountId`, `stateBucket` (`b2c-starter-dev-opentofu-state-<account ID>`), `region`, and `baseDomain`. The AWS provider refuses any other account, so a stale profile can't apply to the wrong one.

In [infra/bootstrap/dev.tfvars](../../../infra/bootstrap/dev.tfvars), set `github_subject_prefix`, the start of the OIDC token's `sub` claim that the deploy role trusts:

```sh
gh api repos/<owner>/<name>/actions/oidc/customization/sub --jq .sub_claim_prefix
```

With [immutable subjects](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims), it has numeric IDs, such as `repo:octo-org@123/octo-repo@456`, so a recreated repository can't assume the role. Without them, use `repo:<owner>/<name>`.

Commit both files, then run `mise select-deploy-env dev`.

## 7. Create the state bucket

Nothing here refuses the wrong account, so check that this prints `awsAccountId` first:

```sh
aws sts get-caller-identity --query Account --output text
```

Then create the bucket, using the values in `live-config.yaml`:

```sh
environment=dev
bucket=<stateBucket>
region=<region>

aws s3 mb "s3://${bucket}" --region "${region}"

aws s3api put-bucket-tagging --bucket "${bucket}" \
  --tagging "TagSet=[{Key=Environment,Value=${environment}},{Key=ManagedBy,Value=operator},{Key=Project,Value=b2c-starter},{Key=Stack,Value=bootstrap}]"

aws s3api put-public-access-block --bucket "${bucket}" \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

aws s3api put-bucket-ownership-controls --bucket "${bucket}" \
  --ownership-controls 'Rules=[{ObjectOwnership=BucketOwnerEnforced}]'

aws s3api put-bucket-encryption --bucket "${bucket}" \
  --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'

aws s3api put-bucket-versioning --bucket "${bucket}" \
  --versioning-configuration Status=Enabled

aws s3api put-bucket-lifecycle-configuration --bucket "${bucket}" \
  --lifecycle-configuration '{"Rules":[{"ID":"expire-old-versions","Status":"Enabled","Filter":{},"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":7},"NoncurrentVersionExpiration":{"NoncurrentDays":90}}]}'

aws s3api put-bucket-policy --bucket "${bucket}" --policy "$(cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::${bucket}", "arn:aws:s3:::${bucket}/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
EOF
)"
```

The `ManagedBy` tag says that no configuration owns the bucket. Versioning, with old versions kept for 90 days, lets you recover from a bad apply. The policy refuses requests that aren't over TLS.

## 8. Apply the deploy role

```sh
mise prep-configs
mise prep-secrets
mise prep-session
nx provision-infra infra-bootstrap --no-tui
mise tofu infra/bootstrap output deploy_role_arn
```

Type the environment's name, review the plan, then answer `yes`. Set the role's ARN as `role-to-assume` in [the deploy workflow](../../../.github/workflows/deploy.yml).

## 9. Confirm that a second apply changes nothing

```sh
mise tofu infra/bootstrap plan -detailed-exitcode
```

It exits with `0`. Exit code `2` means the bootstrap isn't idempotent, which is a bug to fix.

## Changing the bootstrap later

CI can't change its own permissions. So merge a change to the deploy role on its own, and apply it before merging what needs it, or the deploy workflow fails with `AccessDenied`:

```sh
mise prep-session
nx preview-infra infra-bootstrap
nx provision-infra infra-bootstrap --no-tui
```

## Troubleshooting

- **`AccessDenied` or `ExpiredToken`:** run `aws sso login --sso-session b2c-starter`.
- **An error reading the IAM OIDC provider:** the account lacks it (see [step 4](#4-add-githubs-oidc-provider-if-the-account-lacks-it)).
- **`account ID not allowed`:** the profile's account isn't `awsAccountId`. Check `aws sts get-caller-identity`.
- **`Unable to use unencrypted method`, or a decryption error:** `TF_VAR_state_passphrase` is missing or wrong. Run OpenTofu through `mise tofu` or an Nx target, and check the environment's `workstation-secrets.enc.yaml`.
- **The passphrase is lost:** import each resource into a fresh state, under a new passphrase, with [`import` blocks](https://opentofu.org/docs/language/import/).
