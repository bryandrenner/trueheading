# Applying an environment's infrastructure

How an operator applies, changes, and tears down an environment's OpenTofu configurations, after its AWS account is [bootstrapped](bootstrap.md). The steps use the `dev` environment as their example.

- [The configurations](#the-configurations)
- [How the configurations connect](#how-the-configurations-connect)
- [Applying a configuration](#applying-a-configuration)
- [Setting up DNS for the first time](#setting-up-dns-for-the-first-time)
  - [1. Apply the DNS configuration](#1-apply-the-dns-configuration)
  - [2. Delegate the base domain from the parent domain](#2-delegate-the-base-domain-from-the-parent-domain)
  - [3. Confirm the delegation](#3-confirm-the-delegation)
  - [4. Wait for the certificate](#4-wait-for-the-certificate)
  - [5. Confirm that a second apply changes nothing](#5-confirm-that-a-second-apply-changes-nothing)
- [Tearing down](#tearing-down)
- [Cost](#cost)
- [Troubleshooting](#troubleshooting)

## The configurations

An environment's infrastructure is split into layers by lifecycle: how often each changes, and what it costs to destroy and recreate. Each layer is its own configuration, in its own folder in [infra/](../infra), with its own state. Apply them in this order, and destroy them in the reverse order.

| Order | Configuration                   | What it holds                                                   | Why it's separate                                                                                                                          |
| ----- | ------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | [bootstrap](../infra/bootstrap) | The state bucket, and CI's deploy role                          | Everything else keeps its state in its bucket. See [bootstrap.md](bootstrap.md).                                                           |
| 2     | [dns](../infra/dns)             | The Route 53 zone for the base domain, and its ACM certificate  | Recreating the zone gives it new name servers, which means redoing the manual delegation. It stays when the layers after it are torn down. |
| 3     | `network` (story 11)            | The VPC, its subnets, and the NAT gateway                       | It rarely changes, and both the cluster and the database sit in it. The NAT gateway is one of the environment's largest fixed costs.       |
| 4     | `platform` (stories 11 and 13)  | The ECS cluster, the ECR repositories, the ALB, and the web ACL | It changes as hosts are added. The ALB is the other large fixed cost.                                                                      |
| 5     | `database` (story 18)           | The RDS instance                                                | It holds data, so no other layer's plan or destroy can touch it.                                                                           |

The layers that later stories add are named here so that each story knows where its resources go. Where the Grafana stack goes is decided with [story 26](upcoming-stories.md#26-run-the-grafana-stack-in-dev).

## How the configurations connect

- **Each keeps its state in the environment's state bucket,** under a key named for the configuration, such as `dns.tfstate`.
- **They share the environment's state passphrase,** `TF_VAR_state_passphrase`, from [bootstrap step 5](bootstrap.md#5-create-the-state-passphrase).
- **A configuration finds another's resources with data sources,** by name, such as the zone by the base domain, rather than by reading the other's state. So none needs to decrypt another's state, and one that's applied out of order fails at plan time, saying what's missing.
- **Each has a `.tfvars` file per environment,** such as `infra/dns/dev.tfvars`. Values that several configurations need, such as the account ID and the region, are repeated in each.

## Applying a configuration

Apply a configuration the first time, and again after a change to it lands on `main`. From the repository's root, using `dns` as the example:

```sh
aws sso login --sso-session b2c-starter-repo
export AWS_PROFILE=b2c-starter-repo-dev
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns init -var-file=dev.tfvars'
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns apply -var-file=dev.tfvars'
```

Review the plan, then answer `yes`. To check that a configuration matches what's deployed, plan it with `-detailed-exitcode`: it exits with `0` when there are no changes, and `2` when there are.

## Setting up DNS for the first time

The environment's base domain, such as `b2cstarter.drenner.tech`, is served from a Route 53 zone in the environment's account. Its parent domain, such as `drenner.tech`, may be registered and hosted elsewhere, such as in Cloudflare, so it delegates the base domain to the zone by hand, with NS records. Only the base domain is delegated. The parent's other subdomains are left alone, so other products can use them, each delegating its own subdomain the same way.

The base domain is `base_domain` in the configuration's `.tfvars` file, such as [infra/dns/dev.tfvars](../infra/dns/dev.tfvars).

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
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns output name_servers'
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
sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns plan -var-file=dev.tfvars -detailed-exitcode'
```

It reports `No changes`, and exits with `0`.

## Tearing down

Destroy configurations in the reverse of the order in [The configurations](#the-configurations), each with `tofu destroy -var-file=dev.tfvars`, through `sops exec-env` as above.

To cut `dev`'s cost while no one's using it, destroy only the most expensive layers, and keep `dns`, so the delegation and the certificate survive. Apply them again, in order, to bring `dev` back.

If you do destroy `dns`, remove the base domain's NS records from the parent domain too. Applying it again creates a zone with new name servers, which needs [step 2](#2-delegate-the-base-domain-from-the-parent-domain) again.

## Cost

- **A Route 53 hosted zone** costs about $0.50 a month, plus a small charge per million queries. See [Route 53's pricing](https://aws.amazon.com/route53/pricing/).
- **Public ACM certificates** are free when used with AWS services, such as a load balancer.

## Troubleshooting

- **`AccessDenied`, `ExpiredToken`, `account ID not allowed`, or a decryption error:** see the [bootstrap's troubleshooting](bootstrap.md#troubleshooting), which applies to every configuration.
- **The certificate stays `PENDING_VALIDATION`:** check the delegation with [step 3](#3-confirm-the-delegation). Then check that the validation record resolves, using the record's name from the certificate:

  ```sh
  aws acm describe-certificate --certificate-arn <its ARN> --query 'Certificate.DomainValidationOptions[0].ResourceRecord'
  dig +short CNAME <the record's name>
  ```

- **The certificate's status is `VALIDATION_TIMED_OUT` or `FAILED`:** ACM stops checking 72 hours after the certificate is requested. Fix the delegation, then replace the certificate, which creates a new validation record too:

  ```sh
  sops exec-env secrets/dev.enc.yaml 'tofu -chdir=infra/dns apply -var-file=dev.tfvars -replace=aws_acm_certificate.base_domain'
  ```

- **A plan of `dns` would replace the zone:** a replaced zone gets new name servers, which breaks the delegation until [step 2](#2-delegate-the-base-domain-from-the-parent-domain) is redone. Don't apply it unless you mean to redo it.
