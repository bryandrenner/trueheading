# Applying an environment's infrastructure

How an operator checks, applies, and tears down an environment's OpenTofu configurations on AWS, after its [bootstrap](bootstrap.md). Nothing is deployed now. `prod` comes to AWS with [epic 21](../../upcoming-epics.md#epic-21-production-on-aws).

The examples use `dev`, at `b2cstarter.drenner.tech`. Run the `aws` commands through `mise aws`, or with the environment's profile in `AWS_PROFILE`.

## The configurations

Each configuration is a layer with its own lifecycle and state. Apply them in this order, and destroy them in reverse. Each one's README says what it holds, and its `versions.tf` says why it's separate.

| Order | Configuration                                                   | What it holds                                       |
| ----- | --------------------------------------------------------------- | --------------------------------------------------- |
| 1     | [infra/bootstrap](../../../infra/bootstrap)                     | CI's deploy role (see [bootstrap.md](bootstrap.md)) |
| 2     | [infra/cost-alerts](../../../infra/cost-alerts)                 | A nightly teardown reminder, and a daily budget     |
| 3     | [infra/dns](../../../infra/dns)                                 | The base domain's zone and certificate              |
| 4     | [infra/network](../../../infra/network)                         | The VPC and its subnets                             |
| 5     | [infra/database](../../../infra/database)                       | The RDS instance, and its roles' secrets            |
| 6     | [infra/egress](../../../infra/egress)                           | The NAT gateway                                     |
| 7     | [infra/platform](../../../infra/platform)                       | The ECS cluster, the public load balancer, and WAF  |
| 8     | [apps/api/infra](../../../apps/api/infra)                       | The API's service, and the internal load balancer   |
| 8     | [apps/db-migrator/infra](../../../apps/db-migrator/infra)       | The DB migrator's one-off task                      |
| 8     | [apps/public-website/infra](../../../apps/public-website/infra) | The public website's service                        |

Each is an Nx project, named `infra-<folder>` or `infra-<deployable>`. A configuration finds the others' resources by name, in its `lookups.tf`, never through their state. So one applied out of order fails at plan time, naming what's missing. Their settings come from the environment's folder in `envs/`, and each one's `<environment>.tfvars` (see [Deploy environments](deploying.md#deploy-environments)).

### Where a resource belongs

If a resource would go when its deployable does, such as the load balancer's egress rule to the public website's tasks, it belongs in that deployable's configuration. Then deleting the deployable deletes it. Anything else belongs in `infra/`, including a stack built from upstream images, such as Grafana's.

### Adding a deployable

1. Copy [apps/public-website/infra](../../../apps/public-website/infra) beside the deployable's code. Rename its Nx project, its state's `key`, in `versions.tf`, and its `Stack` tag, in `providers.tf`.
2. Keep the names that the deploy workflow expects: `b2c-starter-<environment>-<deployable>` for the service and the task definition's family, `b2c-starter-<deployable>` for the registry, and `<deployable>` for the container. End the task execution role's name with `-task-execution`, or the deploy role can't pass it to ECS.
3. Leave `priority` unset on its listener rule, since nothing catches a clash before an apply.
4. Add the folder to `HOURLY_CHARGED_CONFIGURATIONS` in [environment-up-down.ts](../../../tools/commands/src/environment-up-down.ts), after `infra/platform`, to `APPLY_ORDER` in its test, and to the table above.
5. Keep the folder out of the image, as [the API's `.csproj`](../../../apps/api/B2cStarter.Api.csproj) does, or with a `.containerignore`.

## Checking the configurations

```sh
nx run-many -t tofu-check tflint --projects 'infra-*'
nx tofu-check infra-dns
```

`tofu-check` runs `tofu fmt`, `tofu validate`, and `tofu test`, whose tests plan against a mocked AWS provider. `tflint` runs TFLint's AWS ruleset. Both need Podman, and `CI=true mise verify` runs them.

- If GitHub rate-limits TFLint's ruleset download, set `GITHUB_TOKEN=$(gh auth token)`.
- To reclaim old providers' space, run `podman volume rm b2c-starter-tofu-providers`.

## Applying a configuration

Apply a configuration the first time, and after each change to it lands on `main`. For `dns`:

1. Check that the environment's folder in `envs/` has your `workstation-config.yaml` (see [Deploy environments](deploying.md#deploy-environments)). Then run `mise prep`, which selects the environment, checks your secrets, and signs you in.
2. Preview the change, with `nx preview-infra infra-dns`.
3. Apply it, with `nx provision-infra infra-dns --no-tui`. Type the environment's name, review the plan, then answer `yes`. Without `--no-tui`, Nx's terminal UI holds your keys.

`infra-bootstrap` has no `destroy-infra`, which would cut CI off from AWS. The deployables' configurations have no `*-infra` targets. For those, and for any other OpenTofu command, use `mise tofu`, which loads the same settings and secrets. Never run `tofu` directly.

```sh
mise tofu apps/api/infra init
mise tofu apps/api/infra apply
```

`mise tofu <configuration> plan -detailed-exitcode` exits with `2` if what's deployed has drifted. A change to a task definition reaches its service with the next rollout.

## Setting up the cost alerts

`cost-alerts` emails a list of addresses each evening while the NAT gateway or the load balancer is up, and when a day's costs pass the daily budget. Set it up right after the bootstrap, before anything costly exists.

1. Add up to 10 addresses to the environment's obfuscated file (see [Secrets](deploying.md#secrets)), with `sops edit envs/dev/live-obfuscated.enc.yaml`:

   ```yaml
   TF_VAR_alert_emails: '["alice@example.com", "bob@example.com"]'
   ```

2. Apply it, with `nx provision-infra infra-cost-alerts --no-tui`.
3. Have each address confirm the email from `AWS Notifications` within 3 days. To resend one, replace its subscription:

   ```sh
   mise tofu infra/cost-alerts apply '-replace=aws_sns_topic_subscription.teardown_reminder["alice@example.com"]'
   ```

4. Turn on the `Project` cost allocation tag, without which the budget counts nothing. It's an organization-wide billing setting, so no configuration owns it. The tag is listed, as `Inactive`, within 24 hours of a tagged resource's first charge.

   ```sh
   aws ce list-cost-allocation-tags --tag-keys Project
   aws ce update-cost-allocation-tags-status --cost-allocation-tags-status TagKey=Project,Status=Active
   ```

5. Test the reminder. If the NAT gateway or the load balancer is up, each address gets an email within a minute. Otherwise, the execution ends in `AllTornDown`.

   ```sh
   aws stepfunctions start-execution --state-machine-arn "$(mise tofu infra/cost-alerts output -raw teardown_reminder_state_machine_arn)"
   ```

## Setting up DNS for the first time

The parent domain, such as `drenner.tech`, delegates only the base domain, `baseDomain` in [live-config.yaml](../../../envs/dev/live-config.yaml), to the environment's Route 53 zone.

1. Apply `dns`, with `nx provision-infra infra-dns --no-tui`. It outputs the zone's four name servers, which `mise tofu infra/dns output name_servers` shows again.
2. Where the parent domain is hosted, add an NS record for each, named for the base domain's label, such as `b2cstarter`. In Cloudflare, delete any other record with that name first (see its [guide](https://developers.cloudflare.com/dns/manage-dns-records/how-to/subdomains-outside-cloudflare/)).
3. Confirm that `dig +short NS b2cstarter.drenner.tech` lists them. Your resolver may cache the old answer for up to 30 minutes, so ask the parent's name server if need be: `dig +short NS b2cstarter.drenner.tech @$(dig +short NS drenner.tech | head -1)`.
4. Wait for the certificate's status to be `ISSUED`, usually within half an hour. The configurations that use it fail to plan until then.

   ```sh
   aws acm list-certificates --query "CertificateSummaryList[?DomainName=='b2cstarter.drenner.tech'].[CertificateArn,Status]" --output text
   ```

5. Confirm that `nx preview-infra infra-dns` reports `No changes`.

## Standing up the network and platform

Start once the certificate is issued.

1. Apply the network, then the database, which takes 5 to 15 minutes. Both stay up through a [teardown](#tearing-down).

   ```sh
   nx provision-infra infra-network --no-tui
   nx provision-infra infra-database --no-tui
   ```

2. Apply egress, the platform, and each deployable's configuration, with `mise provision-deploy-env`.
3. Turn on the [deploy workflow](deploying.md#ci-and-deploy-workflows), then roll out `main`, with `gh workflow run deploy.yml --ref main`, and watch it with `gh run watch`. If [deploy_permissions.tf](../../../infra/bootstrap/deploy_permissions.tf) changed, [apply the bootstrap](bootstrap.md#changing-the-bootstrap-later) first. The rollout succeeds only once the API's `/health`, which covers the database, passes. Until then, the public website answers with a `503`.
4. Confirm that the load balancer answers, once the records resolve:
   - `curl --head http://b2cstarter.drenner.tech` answers `301`, to HTTPS.
   - `curl --include https://no-such-host.b2cstarter.drenner.tech` answers `404`, with a trusted certificate.
   - `curl --include https://b2cstarter.drenner.tech` answers `200`, with the homepage.
5. Confirm that the API is private. The first command lists only private addresses, and the second answers `404`.

   ```sh
   dig +short "$(mise tofu apps/api/infra output -raw internal_load_balancer_dns_name)"
   curl --include https://api.b2cstarter.drenner.tech/health
   ```

6. Confirm that the database is private, encrypted, and backed up. It shows `false`, `true`, `7`, and `available`.

   ```sh
   aws rds describe-db-instances --db-instance-identifier b2c-starter-dev --query 'DBInstances[0].[PubliclyAccessible,StorageEncrypted,BackupRetentionPeriod,DBInstanceStatus]'
   ```

7. Confirm that `aws logs tail /ecs/b2c-starter-dev-db-migrator --since 1h` ends with `The database is up to date.`.
8. Confirm that a second plan of each configuration changes nothing.

### Checking the per-IP rate limit

The web ACL answers an IP address with a `429` while its requests in the last 5 minutes exceed `rate_limit_per_ip`. To see it work, lower the limit to WAF's lowest, with `mise tofu infra/platform apply -var=rate_limit_per_ip=10`, and wait a minute. Then request the homepage every few seconds. After a lag, since WAF counts approximately, you get `429`, while another network, such as [AWS CloudShell](https://console.aws.amazon.com/cloudshell/home), still gets `200`. Restore the limit with `nx provision-infra infra-platform --no-tui`.

## Tearing down

To cut cost while no one's using the environment, destroy what's charged by the hour: each deployable's configuration, the platform, and egress. `mise destroy-deploy-env` confirms the environment once, then OpenTofu asks before each destroy.

```sh
mise prep
mise destroy-deploy-env
```

`dns`, `cost-alerts`, `database`, and the `network` it sits in stay up, so the delegation, the reminders, and the data survive. To bring the rest back, with empty registries, run `mise provision-deploy-env`, then roll out `main`.

To destroy anything else, go in the reverse of [the configurations' order](#the-configurations), with `nx destroy-infra <project> --no-tui` or `mise tofu <configuration> destroy`.

> [!CAUTION]
>
> Destroying `database` deletes its data and its backups, with no final snapshot. [Epic 22](../../upcoming-epics.md#epic-22-launch-readiness) decides how to keep real users' data.

If you destroy `dns`, remove the NS records from the parent domain. A new zone has new name servers, so [delegate](#setting-up-dns-for-the-first-time) it again.

## Cost

While it's up, `dev` costs about $115 a month. The NAT gateway costs $33, plus $0.045 a GB, the two load balancers $16 each, the API's and the public website's Fargate tasks $9 each, the RDS instance $14, the web ACL $6, and the three public IPv4 addresses $3.60 each. The rest costs a few dollars. Torn down, it costs about $16, for the database, its secrets, and the zone.

## Troubleshooting

- **`AccessDenied`, `ExpiredToken`, `account ID not allowed`, or a decryption error:** see the [bootstrap's troubleshooting](bootstrap.md#troubleshooting).
- **OpenTofu asks for `var.aws_account_id`:** you ran `tofu` directly. Use `mise tofu`.
- **A plan can't find a resource:** apply the configuration that creates it, or wait for the certificate. If it's applied, check the names in `lookups.tf`, since the tests mock the other configurations.
- **The certificate isn't issued:** check the delegation. If its status is `VALIDATION_TIMED_OUT` or `FAILED`, ACM gave up after 72 hours, so then run `mise tofu infra/dns apply -replace=aws_acm_certificate.base_domain`.
- **No reminder comes:** check the address's subscription, the state machine's latest execution, and the schedule's `TargetErrorCount` metric.
- **The deploy workflow fails with `AccessDenied`:** [apply the bootstrap](bootstrap.md#changing-the-bootstrap-later).
- **The deploy workflow finds no service, task definition, or security group:** apply that deployable's configuration.
- **A rollout fails, and ECS rolls back:** the previous version keeps serving. The workflow's log shows the service's events. Each task's output is in `/ecs/<service>`, such as with `aws logs tail /ecs/b2c-starter-dev-api --since 1h`. The images have no shell, so reproduce a failure locally (see [Publish and roll out by hand](deploying.md#publish-and-roll-out-by-hand)).
- **A task stops at once, logging `Set <variable>`:** apply `database`, then the deployable's configuration, then roll out again.
- **The API logs `password authentication failed`:** its role's password changed. Roll out `main`, which runs the DB migrator first.
- **The deploy workflow fails at `Migrate the database`:** no service changed. The DB migrator's log names a failed migration. Each runs in its own transaction, so fix it in a new commit. If its password is rejected, apply `apps/db-migrator/infra` again. If the task never ran, check that `egress` is up.
- **Requests get a `429`:** the address passed the per-IP rate limit, for about 5 minutes. If real use passes it, raise `rate_limit_per_ip` in the platform's `.tfvars` file.
