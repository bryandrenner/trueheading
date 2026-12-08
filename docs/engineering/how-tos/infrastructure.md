# Applying an environment's infrastructure

How an operator applies, changes, and tears down an environment's OpenTofu configurations, after its AWS account is [bootstrapped](bootstrap.md). The steps use the `dev` environment as their example.

- [The configurations](#the-configurations)
  - [Where a resource belongs](#where-a-resource-belongs)
  - [Adding a deployable](#adding-a-deployable)
- [How the configurations connect](#how-the-configurations-connect)
- [Applying a configuration](#applying-a-configuration)
- [Setting up DNS for the first time](#setting-up-dns-for-the-first-time)
  - [1. Apply the DNS configuration](#1-apply-the-dns-configuration)
  - [2. Delegate the base domain from the parent domain](#2-delegate-the-base-domain-from-the-parent-domain)
  - [3. Confirm the delegation](#3-confirm-the-delegation)
  - [4. Wait for the certificate](#4-wait-for-the-certificate)
  - [5. Confirm that a second apply changes nothing](#5-confirm-that-a-second-apply-changes-nothing)
- [Setting up the cost alerts](#setting-up-the-cost-alerts)
  - [1. Add the alert addresses to the environment's obfuscated file](#1-add-the-alert-addresses-to-the-environments-obfuscated-file)
  - [2. Apply the cost alerts](#2-apply-the-cost-alerts)
  - [3. Confirm each address's subscription](#3-confirm-each-addresss-subscription)
  - [4. Turn on the `Project` cost allocation tag](#4-turn-on-the-project-cost-allocation-tag)
  - [5. Test the reminder](#5-test-the-reminder)
- [Standing up the network and platform](#standing-up-the-network-and-platform)
  - [1. Apply the network, then the database](#1-apply-the-network-then-the-database)
  - [2. Apply egress, the platform, then each deployable's configuration](#2-apply-egress-the-platform-then-each-deployables-configuration)
  - [3. Roll out the deployables](#3-roll-out-the-deployables)
  - [4. Confirm that the load balancer answers](#4-confirm-that-the-load-balancer-answers)
  - [5. Confirm that the API is healthy, and private](#5-confirm-that-the-api-is-healthy-and-private)
  - [6. Confirm that the database is private, encrypted, and backed up](#6-confirm-that-the-database-is-private-encrypted-and-backed-up)
  - [7. Confirm that a second apply of each changes nothing](#7-confirm-that-a-second-apply-of-each-changes-nothing)
  - [8. Confirm that the database is migrated](#8-confirm-that-the-database-is-migrated)
- [Checking the per-IP rate limit](#checking-the-per-ip-rate-limit)
  - [1. Lower the limit](#1-lower-the-limit)
  - [2. Exceed it from your address](#2-exceed-it-from-your-address)
  - [3. Confirm that other addresses are unaffected](#3-confirm-that-other-addresses-are-unaffected)
  - [4. Confirm that your address recovers](#4-confirm-that-your-address-recovers)
  - [5. Find the blocked requests in WAF's metrics](#5-find-the-blocked-requests-in-wafs-metrics)
  - [6. Restore the limit](#6-restore-the-limit)
- [Tearing down](#tearing-down)
- [Cost](#cost)
- [Troubleshooting](#troubleshooting)

## The configurations

An environment's infrastructure is split into layers by lifecycle: how often each changes, and what it costs to destroy and recreate. Each layer is its own configuration, with its own state. What's shared is in a folder in [infra/](../../../infra), and what only one deployable needs is in an `infra/` folder beside its code. Apply them in this order, and destroy them in the reverse order. They all keep their state in the bucket that an operator creates by hand, in the [bootstrap](bootstrap.md).

| Order | Configuration                                        | What it holds                                                                                 | Why it's separate                                                                                                                                                                                     |
| ----- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | [bootstrap](../../../infra/bootstrap)                | CI's deploy role                                                                              | Its permissions change with the deploy workflow, rather than with any one layer. See [bootstrap.md](bootstrap.md).                                                                                    |
| 2     | [cost-alerts](../../../infra/cost-alerts)            | A nightly reminder while the NAT gateway or load balancer is up, and a daily budget           | It must outlive teardowns of the layers that cost the most, so that it can remind you to tear them down.                                                                                              |
| 3     | [dns](../../../infra/dns)                            | The Route 53 zone for the base domain, and its ACM certificate                                | Recreating the zone gives it new name servers, which means redoing the manual delegation. It stays when the layers after it are torn down.                                                            |
| 4     | [network](../../../infra/network)                    | The VPC, its subnets, and their route tables                                                  | It rarely changes, and everything after it sits in it. Nothing in it is charged by the hour, and the database keeps it in use, so it stays when the layers after the database are torn down.          |
| 5     | [database](../../../infra/database)                  | The RDS instance, a security group that admits nothing by itself, and the API role's secret   | It holds data, so no other layer's plan or destroy can touch it. It stays when the layers after it are torn down, so its data survives.                                                               |
| 6     | [egress](../../../infra/egress)                      | The NAT gateway, its IP address, and the private subnets' route to it                         | The NAT gateway is one of the environment's largest fixed costs, so it's torn down apart from the network that the database needs.                                                                    |
| 7     | [platform](../../../infra/platform)                  | The ECS cluster, the public ALB, and the web ACL                                              | Every deployable builds on it, and it outlives any one of them. The ALB is the other large fixed cost.                                                                                                |
| 8     | [api](../../../apps/api/infra)                       | The API's ECR repository, its service, its access to the database, and the internal ALB       | Only the API needs them. It's applied after the database, which its security group rules reference.                                                                                                   |
| 8     | [db-migrator](../../../apps/db-migrator/infra)       | The DB migrator's ECR repository, its task definition's shape, and its access to the database | Only the DB migrator needs them. It's applied after the database, which it looks up. It costs nothing by the hour, but goes with the other deployables', so that its registry doesn't outlive theirs. |
| 8     | [public-website](../../../apps/public-website/infra) | The public website's ECR repository, and its service                                          | Only the public website needs them.                                                                                                                                                                   |

The layers that later stories add are named here so that each story knows where its resources go. Where the Grafana stack goes is decided with [production on AWS](../../upcoming-epics.md#epic-21-production-on-aws). Since it's built from upstream images, with no project in this repository to live in, it belongs in `infra/`.

### Where a resource belongs

If its deployable were deleted, would the resource still be needed? If not, it belongs in that deployable's configuration, so that deleting the deployable's folder deletes it too, and `nx affected` reports a change to it against that deployable's configuration. That includes a rule on a shared resource, such as the egress rule on the load balancer's security group that lets it reach the public website's tasks. If it would still be needed, it belongs in `infra/`.

### Adding a deployable

1. Copy [apps/public-website/infra](../../../apps/public-website/infra) to an `infra/` folder beside the deployable's code.
2. In it, name the Nx project `infra-<deployable>` in `project.json`, and set the state's `key` in `versions.tf` and the `Stack` tag in `providers.tf`.
3. Keep the names that the deploy workflow expects: the service and the task definition's family, `b2c-starter-<environment>-<deployable>`, the registry, `b2c-starter-<deployable>`, and the container, `<deployable>`. The task execution role's name must end in `-task-execution`, the only roles the deploy role may pass to ECS.
4. Leave `priority` unset on a rule on the shared HTTPS listener. Each deployable's rule comes from its own configuration, so nothing would catch two choosing the same one before an apply.
5. Add the folder to `HOURLY_CHARGED_CONFIGURATIONS` in [environment-up-down.ts](../../../tools/commands/src/environment-up-down.ts), after `infra/platform`, and to `APPLY_ORDER` in its test, and add a row to the table above.
6. For a .NET host, exclude `infra/**` from the default items in its `.csproj`, as [the API's](../../../apps/api/B2cStarter.Api.csproj) does, to keep the folder's files out of its image. For an image built from a `Containerfile`, check its `.containerignore`.

## How the configurations connect

- **Each keeps its state in the environment's state bucket,** under a key named for the configuration, such as `dns.tfstate`.
- **They share the environment's state passphrase,** `TF_VAR_state_passphrase`, from [bootstrap step 5](bootstrap.md#5-create-the-state-passphrase).
- **A configuration finds another's resources with data sources,** by name, such as the zone by the base domain, rather than by reading the other's state. So none needs to decrypt another's state, and one that's applied out of order fails at plan time, saying what's missing.
- **Each may have a `.tfvars` file per environment,** such as `infra/network/dev.tfvars`, for what only it needs. What several configurations need, such as the account ID and the region, is in the environment's `live-config.yaml`, in `envs/`.

## Checking the configurations

```sh
nx run-many -t tofu-check tflint --projects 'infra-*'
nx tofu-check infra-dns
nx tflint infra-dns
```

These are performed as a part of `CI=true mise verify`, and need Podman running.

- `tofu-check` runs `tofu fmt -check`, `tofu validate`, and `tofu test`, whose tests, in each configuration's `tests/` folder, plan against a mocked AWS provider, so they need no AWS credentials.
  Every configuration shares one copy of each provider, in the `b2c-starter-tofu-providers` volume, so the AWS provider is downloaded once, rather than once for each configuration. The check initializes in the container, rather than in the configuration's `.terraform` folder, so it leaves nothing there for your own `tofu` to trip on. To reclaim the space that old provider versions take, run `podman volume rm b2c-starter-tofu-providers`. The next check downloads what it needs again.
- `tflint` runs [TFLint](https://github.com/terraform-linters/tflint), with the AWS ruleset. It downloads the ruleset from GitHub, so set `GITHUB_TOKEN` if GitHub rate-limits you, such as with `GITHUB_TOKEN=$(gh auth token)`.

Both targets are defined once, in `targetDefaults` in [nx.json](../../../nx.json), with their images pinned by tag and digest. Each configuration's `project.json` only declares them, so a new configuration's is a copy of [infra/dns/project.json](../../../infra/dns/project.json) with its own name.

## Applying a configuration

Apply a configuration the first time, and again after a change to it lands on `main`. First, check that the [deploy environment's](../../../CONTRIBUTING.md#deploy-environment) folder in `envs/` has your `workstation-config.yaml`, then run `mise prep`, which selects `dev` if none is selected, creates and checks your secrets, and signs you in. Then, using `dns` as the example:

```sh
nx preview-infra infra-dns
nx provision-infra infra-dns --no-tui
```

First it asks you to confirm the deploy environment, by typing its name. Then review the plan, and answer `yes`. Anything else cancels either. `dns`, `cost-alerts`, `network`, `database`, `egress`, and `platform` each have `preview-infra`, `provision-infra`, and `destroy-infra` targets, on the projects `infra-dns`, `infra-cost-alerts`, `infra-network`, `infra-database`, `infra-egress`, and `infra-platform`. `bootstrap` has only `preview-infra` and `provision-infra`, on `infra-bootstrap`, since destroying the deploy role cuts CI off from AWS. Each checks that you can reach the environment first, naming the fix if not, then initializes OpenTofu, and passes the settings in the environment's `live-config.yaml`, any `.tfvars` file beside the configuration, and the secrets. Nothing approves a change for you, except in CI, where no one can answer, so a change goes ahead without asking.

> [!IMPORTANT]
> `--no-tui` lets you answer the prompts by typing. Without it, Nx's terminal UI holds your keys, so typing does nothing, and the prompt waits. In the UI, select the task, press Enter to show its output, press `i`, then answer. Press `q` to close the UI afterward.

Each deployable's configuration has no targets yet, so use `mise tofu` for those, or for anything else, such as `output` or `-replace`. It loads the same settings and secrets, and runs only what you name, so run `init` first:

```sh
mise tofu apps/api/infra init
mise tofu apps/api/infra apply
```

Each configuration's backend reads the state bucket from those settings, so run OpenTofu through one of these, rather than directly. To check that a configuration matches what's deployed, plan it with `mise tofu <configuration> plan -detailed-exitcode`: it exits with `0` when there are no changes, and `2` when there are.

## Setting up DNS for the first time

The environment's base domain, such as `b2cstarter.drenner.tech`, is served from a Route 53 zone in the environment's account. Its parent domain, such as `drenner.tech`, may be registered and hosted elsewhere, such as in Cloudflare, so it delegates the base domain to the zone by hand, with NS records. Only the base domain is delegated. The parent's other subdomains are left alone, so other products can use them, each delegating its own subdomain the same way.

The base domain is `baseDomain` in the environment's [live-config.yaml](../../../envs/dev/live-config.yaml).

### 1. Apply the DNS configuration

Apply `dns`, as in [Applying a configuration](#applying-a-configuration). It creates the zone, the certificate, and the record that validates the certificate, and outputs the zone's name servers:

```text
name_servers = tolist([
  "ns-123.awsdns-45.com",
  "ns-678.awsdns-90.net",
  ...
])
```

It doesn't wait for the certificate, which can't be issued until the delegation is in place.

To show the name servers again later:

```sh
mise tofu infra/dns output name_servers
```

### 2. Delegate the base domain from the parent domain

Where the parent domain is hosted, add one NS record for each of the zone's four name servers. In Cloudflare:

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/), and choose the parent domain, such as `drenner.tech`.
2. Open **DNS** > **Records**, and choose **Add record**.
3. Fill in the record:
   - **Type:** `NS`
   - **Name:** the base domain's label below the parent, such as `b2cstarter`
   - **Nameserver:** the first name server, such as `ns-123.awsdns-45.com`
   - **TTL:** `Auto`
4. Choose **Save**.
5. Repeat for each of the other three name servers, with the same name.

Cloudflare won't add the NS records if the parent has any other record with the same name, such as an `A` record for `b2cstarter`. Delete that record first. See Cloudflare's [guide to delegating a subdomain](https://developers.cloudflare.com/dns/manage-dns-records/how-to/subdomains-outside-cloudflare/).

### 3. Confirm the delegation

```sh
dig +short NS b2cstarter.drenner.tech
```

It lists the zone's four name servers, in any order, each with a trailing dot, such as `ns-123.awsdns-45.com.`. The dot marks a fully qualified name, and is expected. If it lists nothing, your resolver may still be caching the answer from before the delegation, for up to 30 minutes for `drenner.tech`. To confirm that the parent's own name servers already answer, ask one directly:

```sh
dig +short NS b2cstarter.drenner.tech @$(dig +short NS drenner.tech | head -1)
```

### 4. Wait for the certificate

ACM issues the certificate once it can resolve the validation record through the delegation, usually within half an hour of the delegation working.

```sh
aws acm list-certificates --query "CertificateSummaryList[?DomainName=='b2cstarter.drenner.tech'].[CertificateArn,Status]" --output text
```

Its status becomes `ISSUED`. Until then, it's `PENDING_VALIDATION`. The configurations that use the certificate fail to plan until it's issued.

### 5. Confirm that a second apply changes nothing

```sh
nx preview-infra infra-dns
```

It reports `No changes`.

## Setting up the cost alerts

The NAT gateway and the platform's load balancer are charged by the hour, whether or not anyone uses `dev`. So `cost-alerts` emails a list of addresses in two cases:

- **Each evening,** at the hour and in the time zone set in its `.tfvars` file, if the NAT gateway or the load balancer is still up. It doesn't look for the database, which stays up on purpose through a teardown. A schedule starts a Step Functions state machine, which looks for each by name, and emails through SNS. If the check itself fails, it emails that instead.
- **When the project's costs for a day pass the daily budget,** through AWS Budgets, as a backstop for anything the nightly check doesn't look for. Billing data arrives 8 to 24 hours late, so this alert can come the next day. Daily budgets can't alert on forecast costs.

Set it up after the [bootstrap](bootstrap.md), and before the configurations after `dns`, so that the reminder is in place before anything costly exists.

### 1. Add the alert addresses to the environment's obfuscated file

They aren't secret, but they shouldn't be readable at a glance. In the environment's `live-obfuscated.enc.yaml` (see [Secrets](../../../CONTRIBUTING.md#secrets)), add `TF_VAR_alert_emails`, as a list in OpenTofu's syntax, with up to 10 addresses:

```sh
sops edit envs/dev/live-obfuscated.enc.yaml
```

```yaml
TF_VAR_alert_emails: '["alice@example.com", "bob@example.com"]'
```

### 2. Apply the cost alerts

Apply `cost-alerts`, as in [Applying a configuration](#applying-a-configuration):

```sh
nx provision-infra infra-cost-alerts --no-tui
```

If it asks for `var.alert_emails`, that file is missing `TF_VAR_alert_emails` (see [step 1](#1-add-the-alert-addresses-to-the-environments-obfuscated-file)).

### 3. Confirm each address's subscription

SNS emails each address once, from `AWS Notifications`, asking it to confirm its subscription to the topic. An address gets no reminders until it does, and an unconfirmed subscription expires after 3 days. To send a fresh request, apply again with `-replace` for that address's subscription, such as `mise tofu infra/cost-alerts apply '-replace=aws_sns_topic_subscription.teardown_reminder["alice@example.com"]'`.

The budget's alerts need no confirmation.

### 4. Turn on the `Project` cost allocation tag

The budget counts only resources tagged `Project` `b2c-starter`, which needs `Project` turned on as a cost allocation tag. It's a billing setting for the whole organization, so it's done by hand, and recorded in the [account split plan's footprint log](../proposals/account-split-plan.md#footprint-log). Until it's on, the budget counts nothing, and never alerts.

A tag can only be turned on once it appears in billing data, up to 24 hours after a resource with it is first charged. Check:

```sh
aws ce list-cost-allocation-tags --tag-keys Project
```

Once it's listed, as `Inactive`, turn it on:

```sh
aws ce update-cost-allocation-tags-status --cost-allocation-tags-status TagKey=Project,Status=Active
```

It counts costs from then on, not before.

### 5. Test the reminder

Start the check by hand, rather than waiting for the evening:

```sh
aws stepfunctions start-execution --state-machine-arn "$(mise tofu infra/cost-alerts output -raw teardown_reminder_state_machine_arn)"
```

If the NAT gateway or the load balancer is up, each confirmed address gets a reminder within a minute. If neither is, no email comes, and the execution ends in `AllTornDown`, in the Step Functions console.

## Standing up the network and platform

The network is a VPC across two availability zones, each with a public and a private subnet. The load balancer and the NAT gateway sit in the public subnets, and tasks, the internal load balancer, and the database sit in the private ones. Tasks reach ECR, Secrets Manager, and the rest of the internet through the NAT gateway, which is in the `egress` configuration, so that it can be torn down while the network stays.

The platform is the ECS cluster, and the load balancer, which every host under the base domain shares. The platform points the base domain, and a wildcard for its subdomains, at the load balancer. The load balancer redirects HTTP to HTTPS, and routes each HTTPS request by its host. Each deployable's configuration has its ECR repository, its service, and a rule for its host. A request for any other host gets a `404`. Before any rule, the load balancer's WAF web ACL limits how many requests each IP address may make, across every host, and answers an address that's over the limit with a `429` (see [Checking the per-IP rate limit](#checking-the-per-ip-rate-limit)).

The API's configuration also has an internal load balancer, reachable only from inside the VPC, through which the environment's own hosts, such as the web client's BFF, call the API. It's there, rather than in the platform, since the API is its only host. It listens for plain HTTP, since its traffic never leaves the VPC, and forwards every request to the API. Each API task takes requests only once it passes the load balancer's health check, on `/health`, so a rollout completes only once the API reports healthy. It's a load balancer of its own, rather than a listener on the public one, since a task calling the public one would reach it through the NAT gateway, from an address that the public one's security group can't tell apart from the internet's.

The database is an RDS for PostgreSQL instance in the private subnets, with no public address. RDS generates its master credentials, and keeps them in Secrets Manager, so they're never in OpenTofu's state or outputs. Its security group admits nothing by itself. A deployable that uses the database adds an ingress rule from its tasks' security group, in its own configuration, so the API's and the DB migrator's tasks can reach it, and the public website's can't. RDS refuses connections without TLS, through its default `rds.force_ssl` parameter.

The API connects as its own role, `b2c_starter_api`, rather than the master user, so that row-level security applies to it. The `database` configuration keeps its credentials in a secret, `b2c-starter-<environment>-api-database-role`, as long-lived as the role, and with its password generated so that it's in neither OpenTofu's state nor a plan. To change the password, raise `api_role_password_version` in [api_role.tf](../../../infra/database/api_role.tf), apply `database`, then roll out `main`. Until the rollout, the API's running tasks keep their old password, and the role does too.

The DB migrator is a one-off task, with no service. Before each rollout, the deploy workflow runs it, and goes on only if it exits with zero. It applies the migrations, then creates the API's role, or brings it up to date. ECS reads the master credentials from their secret when each task starts, so a rotated password needs no change anywhere.

Each deployable's configuration owns its service, and its task definition's shape, such as its CPU, memory, ports, and logging. The [deploy workflow](../../../CONTRIBUTING.md#continuous-integration) owns which image runs: each rollout registers a revision of the task definition with only the image changed. So a change to a task definition's shape reaches its service with the next rollout after the configuration is applied. Each task's output goes to a CloudWatch log group named for its service, such as `/ecs/b2c-starter-dev-public-website`, for 7 days.

Both need the [DNS](#setting-up-dns-for-the-first-time) set up first, with its certificate issued.

### 1. Apply the network, then the database

Apply `network`, as in [Applying a configuration](#applying-a-configuration), with `nx provision-infra infra-network --no-tui`.

Then apply `database`, with `nx provision-infra infra-database --no-tui`. It looks up the VPC and its subnets by name, so it fails to plan until `network` is applied. Creating the instance usually takes 5 to 15 minutes.

These two stay up when `dev` is [torn down](#tearing-down), so you apply them only the first time, and again after a change to them lands on `main`.

### 2. Apply egress, the platform, then each deployable's configuration

Apply `egress`, with `nx provision-infra infra-egress --no-tui`. It looks up the public subnets and the private route table by name, so it fails to plan until `network` is applied. It takes a few minutes, mostly for the NAT gateway.

Apply `platform` the same way, with `nx provision-infra infra-platform --no-tui`. It looks up the VPC and its subnets by name, and the zone and the issued certificate by the base domain. So it fails to plan until `dns` and `network` are applied, and the certificate is issued.

Then apply each deployable's configuration with `tofu`, as [Applying a configuration](#applying-a-configuration) shows, for `apps/db-migrator/infra`, `apps/api/infra`, and `apps/public-website/infra`. Each looks up the network by name, the public website and the API also look up the cluster, the public website also looks up the load balancer, the API also looks up the database, its security group, and the API role's secret, and the DB migrator looks up the same three, and the identity role's secret. So each fails to plan until what it looks up is applied.

### 3. Roll out the deployables

A newly applied deployable has an empty registry, and its service starts on a placeholder image, which no build pushes. So its tasks fail to start, and the public website answers with a `503`, until a rollout. The deploy workflow runs the DB migrator, then rolls out the API, then the public website. Roll out `main`:

```sh
gh workflow run deploy.yml --ref main
gh run watch "$(gh run list --workflow deploy.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
```

The first time, or after a change to [infra/bootstrap/deploy_permissions.tf](../../../infra/bootstrap/deploy_permissions.tf), apply the [bootstrap](bootstrap.md#changing-the-bootstrap-later) first, so that the deploy role has the permissions the rollout needs.

### 4. Confirm that the load balancer answers

The new records can take a minute to resolve. Then HTTP redirects to HTTPS:

```sh
curl --head http://b2cstarter.drenner.tech
```

It answers `HTTP/1.1 301 Moved Permanently`, with `Location: https://b2cstarter.drenner.tech:443/`.

A host that no deployable serves gets a `404` over HTTPS, with a certificate that `curl` trusts:

```sh
curl --include https://no-such-host.b2cstarter.drenner.tech
```

It answers `HTTP/2 404`, with `Not found`.

The base domain serves the homepage:

```sh
curl --include https://b2cstarter.drenner.tech
```

It answers `HTTP/2 200`, with the placeholder homepage.

### 5. Confirm that the API is healthy, and private

The API's target group has one healthy target, its task, which the internal load balancer reaches from inside the VPC:

```sh
target_group=$(aws ecs describe-services --cluster b2c-starter-dev --services b2c-starter-dev-api --query 'services[0].loadBalancers[0].targetGroupArn' --output text)
aws elbv2 describe-target-health --target-group-arn "$target_group" --query 'TargetHealthDescriptions[].TargetHealth.State'
```

It answers `["healthy"]`, which means that the API's `/health` reports healthy, so its role can reach the database. The internal load balancer's name resolves only to private addresses, in the VPC's range, so nothing outside the VPC can reach it:

```sh
dig +short "$(mise tofu apps/api/infra output -raw internal_load_balancer_dns_name)"
```

And the API has no public host:

```sh
curl --include https://api.b2cstarter.drenner.tech/health
```

It answers `HTTP/2 404`, with `Not found`, from the public load balancer.

### 6. Confirm that the database is private, encrypted, and backed up

```sh
aws rds describe-db-instances --db-instance-identifier b2c-starter-dev \
  --query 'DBInstances[0].{Version:EngineVersion,Public:PubliclyAccessible,Encrypted:StorageEncrypted,BackupDays:BackupRetentionPeriod,Status:DBInstanceStatus}'
```

It answers with the major version in [infra/database/dev.tfvars](../../../infra/database/dev.tfvars), `Public` as `false`, `Encrypted` as `true`, `BackupDays` as `7`, and `Status` as `available`. The API's and the DB migrator's tasks are the only things its security group admits:

```sh
database_group=$(aws ec2 describe-security-groups --filters Name=group-name,Values=b2c-starter-dev-database --query 'SecurityGroups[0].GroupId' --output text)
aws ec2 describe-security-group-rules --filters Name=group-id,Values="$database_group" \
  --query 'SecurityGroupRules[?!IsEgress].{Port:FromPort,From:ReferencedGroupInfo.GroupId,Description:Description}'
```

It answers with two rules, each on port `5432`, described as `PostgreSQL from the API tasks.` and `PostgreSQL from the DB migrator tasks.`. And the master credentials are in the secret that RDS manages, which this shows without revealing them:

```sh
aws secretsmanager describe-secret --secret-id "$(mise tofu infra/database output -raw master_user_secret_arn)" --query '{Name:Name,OwningService:OwningService,RotationEnabled:RotationEnabled}'
```

Its `OwningService` is `rds`. The API's role has a secret of its own, which isn't RDS's, and this shows that it has a value, without revealing it:

```sh
aws secretsmanager list-secret-version-ids --secret-id "$(mise tofu infra/database output -raw api_role_secret_arn)" --query 'Versions[?contains(VersionStages, `AWSCURRENT`)].CreatedDate'
```

### 7. Confirm that a second apply of each changes nothing

Plan each, as in [DNS step 5](#5-confirm-that-a-second-apply-changes-nothing), or with `-detailed-exitcode` for each deployable's configuration. Each reports `No changes`.

### 8. Confirm that the database is migrated

Nothing outside the VPC can reach the database, so read what the DB migrator's task logged:

```sh
aws logs tail /ecs/b2c-starter-dev-db-migrator --since 1h
```

The first run says `Applying migration`, naming each one, and a later run says `No migrations were applied. The database is already up to date.`. Each ends with `The database is up to date.`, by which point the API's role is up to date too.

## Checking the per-IP rate limit

The platform's web ACL counts each IP address's requests to any host under the base domain, over the last 5 minutes. While an address's count is over `rate_limit_per_ip`, a variable in [infra/platform/variables.tf](../../../infra/platform/variables.tf), its requests get a `429` with `Too many requests`, and other addresses' requests are unaffected. The limit is generous by default, so to see it work, lower it for a while, then restore it. The steps take about 15 minutes.

WAF counts approximately, so it starts and stops blocking an address a little after the address crosses the limit, usually within 30 seconds, but sometimes after several minutes. See [WAF's caveats for rate-based rules](https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based-caveats.html).

### 1. Lower the limit

Apply `platform` with WAF's lowest limit, 10 requests in 5 minutes:

```sh
mise tofu infra/platform apply -var=rate_limit_per_ip=10
```

The plan changes only the web ACL, in place. It shows the rule removed and added back, since the web ACL's rules are a set, but only `limit` differs. Changing the limit resets WAF's counts and pauses the rule for up to a minute, so wait a minute before the next step.

### 2. Exceed it from your address

Request the homepage every 2 seconds for 3 minutes:

```sh
for i in $(seq 90); do echo "$(date +%T) $(curl --silent --output /dev/null --write-out '%{http_code}' https://b2cstarter.drenner.tech)"; sleep 2; done
```

The first requests answer `200`, and later ones `429`, once WAF catches up. To see the body that a blocked request gets:

```sh
curl --include https://b2cstarter.drenner.tech
```

It answers `HTTP/2 429`, with `Too many requests`. WAF lists the addresses it's blocking:

```sh
aws wafv2 get-rate-based-statement-managed-keys --scope REGIONAL --web-acl-name b2c-starter-dev --rule-name rate-limit-per-ip \
  --web-acl-id "$(aws wafv2 list-web-acls --scope REGIONAL --query "WebACLs[?Name=='b2c-starter-dev'].Id" --output text)"
```

Your public address is under `ManagedKeysIPV4`, such as `203.0.113.7/32`. `curl https://checkip.amazonaws.com` shows your address.

### 3. Confirm that other addresses are unaffected

While your address is blocked, request the homepage from another network. [AWS CloudShell](https://console.aws.amazon.com/cloudshell/home), in the console, has its own public address:

```sh
curl --include https://b2cstarter.drenner.tech
```

It answers `HTTP/2 200`, with the homepage. A phone off Wi-Fi works too.

### 4. Confirm that your address recovers

Stop sending requests, and wait about 6 minutes, for your requests to leave the 5-minute window. Then, from your workstation:

```sh
curl --include https://b2cstarter.drenner.tech
```

It answers `HTTP/2 200` again, and the list from [step 2](#2-exceed-it-from-your-address) no longer has your address.

### 5. Find the blocked requests in WAF's metrics

Until the Grafana stack exists, blocked requests show only in WAF's own CloudWatch metrics. In the console, open **WAF & Shield** > **Web ACLs**, choose the `US East (N. Virginia)` region, then `b2c-starter-dev`. **Traffic overview** charts the rule's blocked requests, and **Sampled requests** lists some of them. Or, on macOS, sum the last hour's blocked requests:

```sh
aws cloudwatch get-metric-statistics --namespace AWS/WAFV2 --metric-name BlockedRequests --statistics Sum --period 3600 \
  --dimensions Name=WebACL,Value=b2c-starter-dev Name=Region,Value=us-east-1 Name=Rule,Value=b2c-starter-dev-rate-limit-per-ip \
  --start-time "$(date -u -v-1H +%Y-%m-%dT%H:%M:%SZ)" --end-time "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
```

Its `Sum` counts the `429`s from [step 2](#2-exceed-it-from-your-address). The metrics can lag by a few minutes.

### 6. Restore the limit

Apply `platform` again, without `-var`, as in [Applying a configuration](#applying-a-configuration), then confirm that a second plan changes nothing, as in [step 7 of standing up the platform](#7-confirm-that-a-second-apply-of-each-changes-nothing).

## Tearing down

Destroy configurations in the reverse of the order in [The configurations](#the-configurations), each with `nx destroy-infra <project> --no-tui`, such as `nx destroy-infra infra-platform --no-tui`, or `mise tofu <configuration> destroy` where there's no target. Each asks you to confirm the deploy environment, then OpenTofu shows what it would destroy, and asks first.

To cut `dev`'s cost while no one's using it, destroy each deployable's configuration, `platform`, and `egress`, and keep the rest: `dns`, so the delegation and the certificate survive, `cost-alerts`, so the reminders do too, and `database`, so its data survives, with the `network` it sits in. Destroying a deployable's configuration deletes its ECR repository with its images, which the deploy workflow rebuilds from their commits. After bringing them back, roll out `main` again, as in [step 3 of standing them up](#3-roll-out-the-deployables).

The database goes on costing about $15 a month while `dev` is down, and AWS won't delete the network while the database is using it.

> [!CAUTION]
> Destroying `database` by hand deletes the instance's data and its automated backups, with no final snapshot, so keep nothing there that you can't lose. An environment with real users' data needs the opposite, which [launch readiness](../../upcoming-epics.md#epic-22-launch-readiness) decides.

`mise destroy-deploy-env` does this in one command, for the selected deploy environment, destroying each deployable's configuration, then `platform`, then `egress`. It asks you to confirm the deploy environment once, up front, then OpenTofu still shows each plan, and asks before destroying anything:

```sh
mise prep
mise destroy-deploy-env
```

To bring them back, applying `egress`, then `platform`, then each deployable's configuration, then roll out `main`:

```sh
mise provision-deploy-env
gh workflow run deploy.yml --ref main
```

It uses the AWS profile in the environment's `workstation-config.yaml`.

If you do destroy `dns`, remove the base domain's NS records from the parent domain too. Applying it again creates a zone with new name servers, which needs [step 2](#2-delegate-the-base-domain-from-the-parent-domain) again.

## Cost

- **A Route 53 hosted zone** costs about $0.50 a month, plus a small charge per million queries. See [Route 53's pricing](https://aws.amazon.com/route53/pricing/).
- **Public ACM certificates** are free when used with AWS services, such as a load balancer.
- **The NAT gateway** costs about $33 a month, plus about $0.045 for each gigabyte it processes. Downloads from S3, such as ECR's image layers, skip it through a free gateway endpoint. See [VPC's pricing](https://aws.amazon.com/vpc/pricing/).
- **The two load balancers,** public, in `platform`, and internal, in the API's configuration, cost about $16 a month each, plus a small charge for their capacity units. See [Elastic Load Balancing's pricing](https://aws.amazon.com/elasticloadbalancing/pricing/).
- **The web ACL** costs about $6 a month: $5 for the web ACL, and $1 for its one rule, both by the hour, plus $0.60 for each million requests it inspects. Its CloudWatch metrics are free. See [WAF's pricing](https://aws.amazon.com/waf/pricing/).
- **Public IPv4 addresses** cost about $3.60 a month each. `dev` has three: the NAT gateway's, and the load balancer's, one per availability zone.
- **The RDS instance,** a `db.t4g.micro` in one availability zone, costs about $12 a month, by the hour, and its 20 GB of gp3 storage about $2.30. Automated backups are free up to the size of its storage. See [RDS for PostgreSQL's pricing](https://aws.amazon.com/rds/postgresql/pricing/).
- **The two database secrets,** the master credentials' and the API role's, cost about $0.40 a month each. See [Secrets Manager's pricing](https://aws.amazon.com/secrets-manager/pricing/).
- **The ECS cluster** is free. Its tasks are charged by the second, from [Fargate's pricing](https://aws.amazon.com/fargate/pricing/). The public website's and the API's tasks, one each, with 0.25 vCPU and 0.5 GB of memory on x86-64, cost about $9 a month each. The DB migrator's task, the same size, runs for under a minute per rollout, or a small fraction of a cent.
- **CloudWatch Logs** charges about $0.50 for each gigabyte of the tasks' output, which it keeps for 7 days. At `dev`'s traffic, that's a few cents a month. See [CloudWatch's pricing](https://aws.amazon.com/cloudwatch/pricing/).
- **ECR** charges about $0.10 a month for each gigabyte of images stored.

So `dev`'s fixed cost is about $115 a month, or about $3.80 a day. About $101 of that is in `egress`, `platform`, and each deployable's configuration, which is why the [cost alerts](#setting-up-the-cost-alerts) remind you to tear them down. Torn down, `dev` costs about $16 a month, for the database, its secrets, and the zone. The alerts themselves cost nothing at this scale: one schedule and a few state transitions a night, a few emails, and a budget without automated actions are all within AWS's free tiers.

## Troubleshooting

- **`AccessDenied`, `ExpiredToken`, `account ID not allowed`, or a decryption error:** see the [bootstrap's troubleshooting](bootstrap.md#troubleshooting), which applies to every configuration.
- **OpenTofu asks for `var.aws_account_id`, `var.environment`, `var.region`, or `var.state_bucket`:** the command is running `tofu` directly. Press Ctrl+C, rather than typing the values, and run it through `mise tofu` (see [Applying a configuration](#applying-a-configuration)).
- **The certificate stays `PENDING_VALIDATION`:** check the delegation with [step 3](#3-confirm-the-delegation). Then check that the validation record resolves, using the record's name from the certificate:

  ```sh
  aws acm describe-certificate --certificate-arn <its ARN> --query 'Certificate.DomainValidationOptions[0].ResourceRecord'
  dig +short CNAME <the record's name>
  ```

- **The certificate's status is `VALIDATION_TIMED_OUT` or `FAILED`:** ACM stops checking 72 hours after the certificate is requested. Fix the delegation, then replace the certificate, which creates a new validation record too:

  ```sh
  mise tofu infra/dns apply -replace=aws_acm_certificate.base_domain
  ```

- **A plan of `platform` fails with `no matching EC2 VPC found`:** apply `network` first.
- **A plan of `platform` fails with `reading ACM Certificates: empty result`:** the certificate isn't issued yet. See [step 4 of setting up DNS](#4-wait-for-the-certificate).
- **A plan of `database` or `egress` fails with `no matching EC2 VPC found`, or can't find a route table:** apply `network` first.
- **An apply of `egress` fails with `RouteAlreadyExists`:** the private route table still has a route to the internet, such as from before the NAT gateway moved out of `network`. Apply `network` first, which removes it.
- **`mise provision-deploy-env` fails, saying it can't find the database's security group:** `database` isn't applied, since `mise provision-deploy-env` leaves it alone. Apply it, as in [step 1 of standing up the network](#1-apply-the-network-then-the-database), then run `mise provision-deploy-env` again.
- **Destroying `network` fails, saying a subnet or the VPC has dependencies:** the database is using them. `mise destroy-deploy-env` leaves both up, so this comes only from destroying `network` by hand. Destroy `database` first, which deletes its data.
- **A plan of a deployable's configuration fails, saying it can't find the cluster, the load balancer, or a security group:** apply `platform` and `database` first. If they're applied, check that the name in the configuration's `lookups.tf` still matches the platform's. Their tests run against mocks, so a rename in one doesn't fail the other's.
- **No reminder comes, though `dev` is up:** check that the address confirmed its subscription, in the SNS console, under the `b2c-starter-dev-teardown-reminder` topic. Then check the state machine's latest execution, in the Step Functions console. A schedule that couldn't start it shows in the schedule's `TargetErrorCount` metric, in CloudWatch.
- **The deploy workflow fails with `AccessDenied`:** the deploy role lacks a permission that the rollout needs. Apply the [bootstrap](bootstrap.md#changing-the-bootstrap-later), which holds the role's permissions, then run the workflow again.
- **The deploy workflow fails, saying the rollout failed, or the service rolled back:** the new tasks failed to start, or failed the load balancer's health check, so ECS rolled back to the previous version, which kept serving. The workflow's log shows the service's latest events, which say which. A task's own output is in its CloudWatch log group, such as `/ecs/b2c-starter-dev-public-website`, or `/ecs/b2c-starter-dev-api`:

  ```sh
  aws logs tail /ecs/b2c-starter-dev-public-website --since 1h
  ```

- **The API's rollout fails, with events saying its tasks failed the load balancer's health checks:** the API started, but `/health` didn't answer `200`, such as because a dependency it checks is unreachable. Its log group shows which check failed. The image can't run a shell, so there's no `ecs execute-command` into it; reproduce it locally with the image instead (see [Build, test, and scan a deployable's image](images-and-rollouts.md#build-test-and-scan-a-deployables-image)).
- **The API's tasks stop at once, with `Set OTEL_SERVICE_NAME` or `Set ConnectionStrings__database`** in their log group: its task definition lost the variable, or hasn't gained it, which [apps/api/infra/service.tf](../../../apps/api/infra/service.tf) sets. Apply that configuration, then roll out again.
- **The DB migrator stops at once, with `Set ApiDatabaseRole__Username` or `Set ApiDatabaseRole__Password`** in its log group: its task definition hasn't gained the secret, which [apps/db-migrator/infra/task.tf](../../../apps/db-migrator/infra/task.tf) injects. Apply `database`, then that configuration, then roll out again.
- **The API's log group shows `password authentication failed for user "b2c_starter_api"`:** the role's password differs from the one that the tasks read, such as after raising `api_role_password_version`, or restoring the database. Roll out `main`, which runs the DB migrator, then starts new tasks.
- **The API's tasks keep being replaced while the database is down:** the load balancer's check of `/health` fails, and ECS replaces a task that fails it. That's the price of having that check gate each rollout, since a chiseled image can't run a container health check of its own. The tasks recover once the database does.
- **A plan of `apps/api/infra` or `apps/db-migrator/infra` fails, saying it can't find the secret:** apply `database` first.
- **The deploy workflow fails at `Migrate the database`, saying the DB migrator failed:** a migration failed, or the task couldn't reach the database, so no service changed, and the previous versions keep serving. The workflow's log says where its output is, in its log group, `/ecs/b2c-starter-dev-db-migrator`. Each migration runs in its own transaction, so the database stays at the last one that succeeded. Fix the migration in a new commit, and it runs when that commit lands. If a migration that failed had changes that PostgreSQL can't run in a transaction, check what it left, first. If the password is rejected, `apps/db-migrator/infra` may have been applied before the database was replaced: apply it again.
- **The DB migrator's log shows `Failed executing DbCommand`, for `__EFMigrationsHistory`, though it exited with zero:** EF Core looks for its history table before creating it, so this comes once, on an empty database's first run, and is harmless.
- **The deploy workflow fails at `Migrate the database`, saying the DB migrator's task stopped without running it:** ECS couldn't start the container, such as because it can't pull the image or read the secret, which `egress` being torn down would explain. Its reason is in the workflow's log.
- **The deploy workflow fails with `Unable to describe task definition`, or finds no security group, for the DB migrator:** apply `apps/db-migrator/infra`, as in [step 2 of standing up the platform](#2-apply-egress-the-platform-then-each-deployables-configuration).
- **A plan of `apps/db-migrator/infra` fails, saying it can't find the database:** apply `database` first.
- **The deploy workflow fails, saying there's no service:** the deployable's configuration isn't applied, or was torn down. Bring it back, as in [Tearing down](#tearing-down).
- **The public website answers with a `503`:** its service has no healthy task, such as after its configuration is applied, before a rollout. Roll out `main`, as in [step 3 of standing up the platform](#3-roll-out-the-deployables).
- **Requests get a `429`, with `Too many requests`:** their IP address passed the platform's per-IP rate limit, and is blocked until its rate drops, within about 5 minutes. [Step 2 of checking the rate limit](#2-exceed-it-from-your-address) lists the addresses being blocked. If real use passes the limit, such as from many people behind one address, raise it by setting `rate_limit_per_ip` in the platform's `.tfvars` file, and apply the platform.
- **A plan of `dns` would replace the zone:** a replaced zone gets new name servers, which breaks the delegation until [step 2](#2-delegate-the-base-domain-from-the-parent-domain) is redone. Don't apply it unless you mean to redo it.
