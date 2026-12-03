# Account split plan

Each environment belongs in its own AWS account (see [Environments](../technical-spec.md#infrastructure-and-delivery)). `dev` was bootstrapped in the organization's management account instead, while AWS Organizations' account quota didn't allow creating another account. `dev` is now torn down, with deploys paused, and nothing of it is left in the management account, as steps 2 to 4 of [carrying out the split](#carrying-out-the-split) do. Step 5 still applies. `dev` won't return to AWS: it moves to Hetzner-based infrastructure that an external repository provides, with [sign-up and BusinessItems (live)](../../upcoming-epics.md#epic-9-sign-up-and-businessitems-live). AWS is for `prod`, as [Then production](#then-production) describes, so steps 6 to 9 don't apply.

This document is for operators. It records what's temporary, the rules that keep it easy to undo, and how to move `dev` into its own account. When the split is done, delete this document.

- [What's temporary](#whats-temporary)
- [Bootstrapping dev in the management account](#bootstrapping-dev-in-the-management-account)
- [Rules until the split](#rules-until-the-split)
- [Footprint log](#footprint-log)
- [Carrying out the split](#carrying-out-the-split)
- [Then production](#then-production)

## What's temporary

The configuration still treats `dev` as an environment with its own account. Only these things point at the management account:

- `awsAccountId` and `stateBucket` in [envs/dev/live-config.yaml](../../../envs/dev/live-config.yaml).
- Your IAM Identity Center assignment of `AdministratorAccess` on the management account, and the `b2c-starter-dev` AWS CLI profile that uses it.
- The bootstrap's resources: the state bucket and the deploy role.
- GitHub's OIDC provider, created by hand (see the [footprint log](#footprint-log)).
- Everything that later stories add to `dev`, such as its Route 53 zone, certificate, network, cluster, registries, load balancer, web ACL, database, and Grafana stack.

There's no production environment until it can have its own account. Don't create an `envs/prod/` folder before then.

## Bootstrapping dev in the management account

Follow [docs/engineering/how-tos/bootstrap.md](../how-tos/bootstrap.md), with these differences:

1. **Skip step 1.** There's no new account. The management account's ID stands in for it.
2. **In step 2,** assign your user and the `AdministratorAccess` permission set to the management account.
3. **In step 3,** choose the management account. Still name the profile `b2c-starter-dev`.
4. **In step 4,** if you create GitHub's OIDC provider, add it to the [footprint log](#footprint-log).

## Rules until the split

These keep `dev`'s footprint in the management account easy to find and remove, and keep it from affecting what else lives there.

- **Every resource is defined in OpenTofu,** other than the state bucket, which the footprint log records, and every configuration's AWS provider sets `default_tags` with `Project = "b2c-starter"` and `Environment = "dev"`, as [the bootstrap's](../../../infra/bootstrap/providers.tf) does. The bucket's commands set the same tags.
- **Change no account-wide settings,** such as S3's account-level public access block, EBS encryption by default, ECS account settings, ECR's registry settings, GuardDuty, Security Hub, or the IAM password policy. If a story can't avoid one, record it in the footprint log.
- **Keep the deploy role's permissions scoped to `dev`'s own resources,** such as by the `b2c-starter-dev` name prefix. Never grant it Organizations, Identity Center, or wildcard IAM actions. Service control policies don't restrict the management account, so nothing else would limit them.
- **Keep nothing in `dev` worth keeping.** The split rebuilds it from nothing.

## Footprint log

Anything a story creates or changes in the management account that `tofu destroy` won't remove. Add a row when it happens.

| What                                                            | Created by                                                                                                                                                                                                                  | How to undo                                                                                                                                                                       |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The state bucket, `b2c-starter-dev-opentofu-state-<account ID>` | The bootstrap, by hand, in [bootstrap.md](../how-tos/bootstrap.md) step 7.                                                                                                                                                  | Empty it, including every object version, such as with **Empty** in the S3 console, since a versioned bucket can't be deleted until it's empty. Then: `aws s3 rb s3://<its name>` |
| GitHub's OIDC provider, `token.actions.githubusercontent.com`   | Story 9, by hand, in [bootstrap.md](../how-tos/bootstrap.md) step 4. The account had none.                                                                                                                                  | Once no role in the account trusts it: `aws iam delete-open-id-connect-provider --open-id-connect-provider-arn <its ARN>`                                                         |
| Task definition revisions, registered by each rollout           | The deploy workflow, from story 12. Each family's revisions outlive `tofu destroy`, which deregisters only the revision that OpenTofu registered. They're tagged `Project` `b2c-starter` and `ManagedBy` `deploy-workflow`. | Deregister, then delete, each revision in the `b2c-starter-dev-*` families, with `aws ecs deregister-task-definition` and `aws ecs delete-task-definitions`.                      |
| The `Project` cost allocation tag, turned on                    | The cost alerts, by hand, in [infrastructure.md](../how-tos/infrastructure.md#4-turn-on-the-project-cost-allocation-tag). It applies to the whole organization.                                                             | If nothing else in the organization uses it: `aws ce update-cost-allocation-tags-status --cost-allocation-tags-status TagKey=Project,Status=Inactive`                             |

Expect service-linked roles that AWS creates on first use, such as `AWSServiceRoleForECS`, `AWSServiceRoleForElasticLoadBalancing`, and `AWSServiceRoleForRDS`. Delete each only if nothing else in the account uses its service.

## Carrying out the split

Once the quota allows another account:

1. **Create the `dev` account, and give yourself access to it,** following [bootstrap.md](../how-tos/bootstrap.md) steps 1 and 2.
2. **Pause deploys,** so that no workflow run deploys to the old account or a half-built new one:

   ```sh
   gh workflow disable deploy.yml
   ```

3. **Tear down `dev` in the management account,** while `envs/dev/live-config.yaml` and the `b2c-starter-dev` profile still point to it.
   Destroy each environment configuration, including the bootstrap, in the reverse of [their order](../how-tos/infrastructure.md#the-configurations), with `mise tofu <configuration> destroy`.

4. **Undo each row of the footprint log,** which removes the state bucket. Then confirm that nothing is left: in the management account, [Tag Editor](https://docs.aws.amazon.com/tag-editor/latest/userguide/find-resources-to-tag.html) finds no resources tagged `Project` `b2c-starter` in any region. Check IAM by hand for roles and policies named `b2c-starter-dev-*`, and watch Cost Explorer for charges over the following days.
5. **Remove your `AdministratorAccess` assignment on the management account** in Identity Center. If you administer the organization from the CLI, keep an assignment under a separate profile, such as `management`, rather than `b2c-starter-dev`.
6. **Point the `b2c-starter-dev` profile at the new account,** by running `aws configure sso` again with the same profile name. Confirm it with `aws sts get-caller-identity --profile b2c-starter-dev`.
7. **Bootstrap the new account.** Set its ID, and the new state bucket's name, in [live-config.yaml](../../../envs/dev/live-config.yaml), remove the comment that points here, and follow [bootstrap.md](../how-tos/bootstrap.md) steps 4 to 9. A fresh passphrase is fine, since the old state is gone.
8. **Rebuild `dev`.**
   1. Apply each environment configuration again, in [order](../how-tos/infrastructure.md#the-configurations).
   2. The new Route 53 zone has new name servers. Replace the `b2cstarter` NS records in Cloudflare with them, and wait for the certificate, as in [Setting up DNS for the first time](../how-tos/infrastructure.md#setting-up-dns-for-the-first-time), steps 2 to 4. The configurations after `dns` fail to plan until the certificate is issued.
   3. Update the deploy role's ARN in [the deploy workflow](../../../.github/workflows/deploy.yml), since it includes the account ID.
   4. Re-enable deploys with `gh workflow enable deploy.yml`, and roll out `main`'s latest commit with `gh workflow run deploy.yml --ref main`. The new registries are empty, so it builds and pushes every image.
9. **Verify:** each deployed host loads under the base domain, and a second `plan` of each configuration reports `No changes`.
10. **Remove the temporary notes,** each of which links here: in [bootstrap.md](../how-tos/bootstrap.md), the [technical spec](../technical-spec.md), and the Instances section of [CONTRIBUTING.md](../../../CONTRIBUTING.md#instances). Then delete this document, and fix each link to it that `mise validate-links` reports.

## Then production

When production gets its account, bootstrap it like any other environment: follow [bootstrap.md](../how-tos/bootstrap.md) with a new `envs/prod/` folder. The epic that adds it is [production on AWS](../../upcoming-epics.md#epic-21-production-on-aws), which also removes this document.
