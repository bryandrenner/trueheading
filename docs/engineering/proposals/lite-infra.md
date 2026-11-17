---
updated: 2026-11-04T19:41
targetAudience: a contributor or operator of this repository who knows its AWS setup, and is new to Hetzner, Coolify, Ansible, and Tailscale
---

# Proposal: Lite infrastructure strategy

Every environment today is the full AWS stack. `dev` alone costs about $101 a month, before it has a database (see [Cost](../how-tos/infrastructure.md#cost)). This proposal adds a second infrastructure strategy, `lite`: every deployable, service, and database runs in a container on one small Hetzner server, reachable only over a private Tailscale network (a tailnet), for about €7 a month. `full` stays, for production parity.

Each environment names its strategy with `infraStrategy` in its `live-config.yaml`. Nothing here is built yet. The [suggested changesets](#suggested-changesets) build it in steps, with `dev` deploying throughout. The server's design borrows from `self-hosting-experiment`, a separate, private spike of a similar setup.

|                  | `full`                                   | `lite`                                                 |
| ---------------- | ---------------------------------------- | ------------------------------------------------------ |
| Hosting          | AWS: ECS on Fargate, RDS, load balancers | One Hetzner server, with containers managed by Coolify |
| Who can reach it | The public                               | Only devices on the tailnet                            |
| Monthly cost     | About $101 today, and rising             | About €7, nearly flat                                  |
| OpenTofu state   | An S3 bucket                             | A Scaleway bucket                                      |
| Environment      | `dev`, later renamed `prod`              | `devlite`, later renamed `dev`                         |

## Contents

- [Decisions](#decisions)
- [How it fits together](#how-it-fits-together)
- [Repository layout](#repository-layout)
- [`infraStrategy` and validation](#infrastrategy-and-validation)
- [Who owns what](#who-owns-what)
- [The server](#the-server)
- [Replacing the server](#replacing-the-server)
- [DNS and certificates](#dns-and-certificates)
- [OpenTofu state](#opentofu-state)
- [Deployables on lite](#deployables-on-lite)
- [Pipelines](#pipelines)
- [From AWS to lite](#from-aws-to-lite)
- [Cost](#cost)
- [Recorded decisions this changes](#recorded-decisions-this-changes)
- [Suggested changesets](#suggested-changesets)
- [Proving it works](#proving-it-works)
- [Renaming the environments later](#renaming-the-environments-later)
- [Risks and open questions](#risks-and-open-questions)

## Decisions

| Concern                | Decision                                                                                                                                  | Why                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Environment            | `devlite`, at `b2cstarter.drenner.engineering`. `dev` stays on AWS for now.                                                               | Renaming `dev` to `prod` today would rebuild all of AWS, and `envs/prod/` has to wait for its own AWS account. See [Renaming the environments later](#renaming-the-environments-later).                                                                                                                                                                                                                                   |
| Server                 | Debian 13 on a Hetzner CX23 (2 vCPU, 4 GB of memory, 40 GB of disk). Move to a CX33 (8 GB) when memory runs short.                        | The smallest plan that meets Coolify's minimum of 2 CPUs and 2 GB. It's x86, since [push-image.ts](../../../tools/commands/src/push-image.ts) refuses any other image.                                                                                                                                                                                                                                                    |
| Persistence            | One Hetzner volume, at `/data`, holds everything worth keeping, including certificates.                                                   | The server is disposable, and can be replaced at any time.                                                                                                                                                                                                                                                                                                                                                                |
| Container management   | Coolify, at a pinned version, with auto-updates off.                                                                                      | It runs containers, routes, certificates, and scheduled database dumps, and has a REST API.                                                                                                                                                                                                                                                                                                                               |
| Server configuration   | Ansible, from an operator's workstation, over the tailnet. cloud-init only joins the tailnet.                                             | Changing `user_data` replaces the server, and Hetzner serves it to anything running on the server, so it holds as little as possible.                                                                                                                                                                                                                                                                                     |
| Proxy and certificates | Coolify's default proxy, Traefik, using Let's Encrypt's DNS-01 challenge. No Caddy.                                                       | Coolify runs one proxy, and that proxy obtains the certificates. [Its docs](https://coolify.io/docs/core/networking/proxy/overview) say to "Use Traefik unless you already have a reason to use Caddy." Traefik's DNS-01 [needs no custom image](https://coolify.io/docs/core/networking/proxy/traefik/dns-challenge), and Caddy's would. Let's Encrypt's other challenges can't reach a tailnet-only server.             |
| Access                 | SSH, HTTP, and HTTPS only over the tailnet. Hetzner's firewall admits no public TCP. SSH is OpenSSH with keys, rather than Tailscale SSH. | This strategy isn't for serving the public. Coolify needs OpenSSH anyway, to manage its own server, and it leaves less tied to Tailscale.                                                                                                                                                                                                                                                                                 |
| Joining the tailnet    | On apply, OpenTofu creates a single-use, pre-authorized, tagged key, and passes it through cloud-init.                                    | The key is worthless once used, which makes it the one secret that may sit in `user_data`.                                                                                                                                                                                                                                                                                                                                |
| DNS                    | Cloudflare records in the `drenner.engineering` zone, managed by OpenTofu, pointing at the server's tailnet addresses.                    | The zone is already in Cloudflare, so there's nothing to delegate, and `self-hosting-experiment` already shows the pattern.                                                                                                                                                                                                                                                                                               |
| OpenTofu state         | A versioned Scaleway bucket, with `use_lockfile` and the client-side encryption that `full` uses.                                         | Hetzner Object Storage was the first choice. But [one team reports](https://github.com/tropicast/tc-dashboard/pull/52) that it accepts a second `If-None-Match: *` write, which would make `use_lockfile` useless, and its €6.49 monthly minimum is more than the server. Scaleway [documents conditional writes](https://www.scaleway.com/en/docs/object-storage/api-cli/using-conditional-writes/), and charges by use. |
| Deployables in Coolify | One OpenTofu configuration per deployable, using the generic `Mastercard/restapi` provider against Coolify's REST API.                    | It keeps `plan`, `apply`, separate state, and mocked `tofu test`. The community Coolify provider's last release was August 2025, and it states compatibility only up to v4.0.0-beta.418, while Coolify is at v4.6.0.                                                                                                                                                                                                      |
| Images                 | Private GHCR.                                                                                                                             | [Container storage and bandwidth are currently free](https://docs.github.com/en/billing/concepts/product-billing/github-packages), and CI can push with its own token.                                                                                                                                                                                                                                                    |
| Backups                | Coolify's nightly `pg_dump`, to a second Scaleway bucket.                                                                                 | Hetzner [offers no backups or snapshots of volumes](https://docs.hetzner.com/cloud/volumes/overview). Replacing the server is safe, but losing the volume isn't.                                                                                                                                                                                                                                                          |
| Pipelines              | `deploy-lite.yml` runs on merge to `main`. `deploy-full.yml` runs on a push to a new `prod` branch, which `just promote` fast-forwards.   | Every merge reaches the inexpensive environment. AWS runs only what's been promoted, so a torn-down `dev` can't fail every merge.                                                                                                                                                                                                                                                                                         |

## How it fits together

Everyone and everything reaches the server over the tailnet. Traefik receives each HTTPS request, and forwards it to the right container. CI joins the tailnet for the length of a job, and asks Coolify's API to roll out a new image. Nothing on the server accepts a connection from the public internet, though the server makes outbound connections, such as to pull images and to answer Let's Encrypt's challenges through Cloudflare.

```mermaid
flowchart LR
  contributor[Contributor's browser] -- HTTPS --> traefik
  ci[GitHub Actions] -- Coolify API, HTTPS --> traefik
  operator[Operator's workstation] -- SSH --> sshd
  subgraph server[Hetzner server, tailnet only]
    traefik[Traefik] --> deployables[Deployables]
    traefik --> coolify[Coolify]
    deployables --> postgres[PostgreSQL]
    coolify -- SSH to itself --> sshd[OpenSSH]
  end
  traefik -. DNS-01 .-> cloudflare[Cloudflare]
  deployables -. images .-> ghcr[GHCR]
  postgres -. nightly dump .-> scaleway[Scaleway bucket]
```

## Repository layout

```text
infra/
├── full/                # Today's infra/, moved
│   ├── .tflint.hcl      # With the AWS ruleset
│   ├── bootstrap/
│   ├── cost-alerts/
│   ├── dns/
│   ├── network/
│   └── platform/
└── lite/
    ├── .tflint.hcl      # Without it
    ├── storage/         # The volume
    ├── server/          # The firewall, tailnet key, server, and DNS records
    ├── ansible/         # What runs on the server
    ├── coolify/         # Coolify's project, and what deployables look up
    └── database/        # PostgreSQL and its backups, with story 18
apps/<deployable>/infra/
├── full/                # Today's infra/ folder, moved
└── lite/                # The deployable's resource in Coolify
envs/
├── dev/                 # infraStrategy: full
├── devlite/             # infraStrategy: lite
├── example-full/
└── example-lite/
.github/workflows/
├── ci.yml
├── deploy-full.yml      # On a push to `prod`
└── deploy-lite.yml      # After CI, on `main`
```

Nx projects are named for their path: `infra-full-dns`, `infra-lite-server`, `infra-full-api`, `infra-lite-api`.

The two strategies share nothing in OpenTofu, and each keeps its state in its own bucket. Each configuration's state `key` stays what it is today, such as `dns.tfstate`, so moving a folder moves no state. Run `init` again after the move, since `.terraform/` is local to each path.

## `infraStrategy` and validation

`infraStrategy` is required in every environment's `live-config.yaml`, with no default. It decides which other settings are valid:

| Setting           | `full`   | `lite`   | Holds                                             |
| ----------------- | -------- | -------- | ------------------------------------------------- |
| `infraStrategy`   | Required | Required | `full` or `lite`                                  |
| `stateBucket`     | Required | Required | The bucket that holds the environment's state     |
| `baseDomain`      | Required | Required | The environment's base domain                     |
| `awsAccountId`    | Required | Rejected | The environment's AWS account                     |
| `region`          | Required | Rejected | The AWS region that holds the environment         |
| `stateRegion`     | Rejected | Required | The Scaleway region that holds the bucket         |
| `hetznerLocation` | Rejected | Required | The Hetzner location of the server and its volume |
| `cloudflareZone`  | Rejected | Required | The Cloudflare zone that holds the base domain    |
| `imageRegistry`   | Rejected | Required | Where images go, such as `ghcr.io/<owner>`        |

So `envs/devlite/live-config.yaml` looks like this:

```yaml
infraStrategy: lite
stateBucket: b2c-starter-devlite-opentofu-state-<a unique suffix>
stateRegion: fr-par
hetznerLocation: fsn1
baseDomain: b2cstarter.drenner.engineering
cloudflareZone: drenner.engineering
imageRegistry: ghcr.io/bryandrenner
```

[environment-files.ts](../../../tools/commands/src/environment-files.ts) changes like this:

- `LiveConfig` becomes a union, discriminated on `infraStrategy`, so the compiler makes each consumer say which strategy it handles.
- `loadLiveConfig` validates `infraStrategy` first, then the rest against that strategy's schema. So `awsAccountId` in a lite environment fails with `isn't a known setting`.
- [json-schema.ts](../../../tools/commands/src/json-schema.ts) gains the `enum` keyword. Its test that pins `enum` as refused picks another keyword.
- `workstation-config.yaml` still requires `awsProfile` on `full`. On `lite`, it requires nothing and rejects `awsProfile`, but it's still what marks you as someone who deploys.
- The reader still takes only flat `key: value` lines, and the scripts still import only Node's built-in modules.

Validation runs where each file exists. CI checks every environment's `live-config.yaml`, and both example folders. The `workstation-` files are git-ignored, so only `ops-check` sees them. It also reports a key missing from `workstation-secrets.enc.yaml`, by name, without decrypting anything, since SOPS leaves key names readable. That takes a small scan of the file's top-level keys, since the flat reader refuses SOPS's nested `sops:` block. A lite operator's file holds:

| Key                                                                        | For                                                              |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `TF_VAR_state_passphrase`                                                  | State encryption, as on `full`                                   |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`                               | Scaleway's keys, which the `s3` backend reads                    |
| `TF_VAR_hcloud_token`                                                      | The Hetzner project                                              |
| `TF_VAR_tailscale_oauth_client_id`, `TF_VAR_tailscale_oauth_client_secret` | Creating tailnet keys, and deleting devices                      |
| `TF_VAR_cloudflare_api_token`                                              | DNS records                                                      |
| `TF_VAR_coolify_api_token`                                                 | The deployables' configurations, and rollouts from a workstation |
| `ROOT_USERNAME`, `ROOT_USER_EMAIL`, `ROOT_USER_PASSWORD`                   | Coolify's installer, for its root user                           |
| `GHCR_PULL_TOKEN`                                                          | `docker login` on the server                                     |
| `GITHUB_TOKEN`                                                             | Pushing images from a workstation                                |

A lite environment has no `live-obfuscated.enc.yaml`, since the cost alerts' addresses are all that file holds today.

The other tools branch on the strategy too:

| Tool                                                                                                               | `full`                                                     | `lite`                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tofu.ts](../../../tools/commands/src/tofu.ts)                                                                     | Sets `AWS_PROFILE`, and passes `full`'s settings           | Clears `AWS_*` from the shell, and points the AWS config files at `/dev/null`, so the backend can use only Scaleway's keys. Passes `lite`'s settings.                                                                                                                 |
| [ops-check.ts](../../../tools/commands/src/ops-check.ts)                                                           | `aws`, `sops`, signed in or the deploy role                | `sops`, `tofu`, `ansible-playbook`, `tailscale`, and connected to the tailnet                                                                                                                                                                                         |
| [aws-session.ts](../../../tools/commands/src/aws-session.ts)                                                       | Signs in and out                                           | `just session-up` reports whether the tailnet is connected, here rather than in `session-check`, which CI also runs. `just session-down` still signs out of AWS if you have a `full` environment's config, since that session isn't tied to the selected environment. |
| [deploy-runner.ts](../../../tools/commands/src/deploy-runner.ts)                                                   | Passes an AWS profile, or the process's credentials in CI  | Passes Coolify's and GHCR's tokens: from the secrets file on a workstation, through a helper shared with `tofu.ts`, or from the process's environment in CI                                                                                                           |
| [aws-command.ts](../../../tools/commands/src/aws-command.ts)                                                       | Runs the AWS CLI with the environment's profile            | Refuses, since the environment has no AWS account                                                                                                                                                                                                                     |
| [target-environment.ts](../../../tools/commands/src/target-environment.ts)                                         | Says how to set `AWS_PROFILE`                              | Says nothing about AWS                                                                                                                                                                                                                                                |
| [environment-up-down.ts](../../../tools/commands/src/environment-up-down.ts)                                       | `network`, `platform`, and each deployable's configuration | Only `server`, then Ansible. Everything else lives on the volume, so a deployable comes back without a rollout.                                                                                                                                                       |
| [roll-out.ts](../../../tools/commands/src/roll-out.ts), [push-image.ts](../../../tools/commands/src/push-image.ts) | ECS and ECR                                                | Coolify and GHCR                                                                                                                                                                                                                                                      |

The deploy scripts read the strategy from their `--environment` argument, which the workflows pass, rather than from `DEPLOY_ENV`, which they don't set.

`tofu.ts` also refuses a configuration whose path names a different strategy from the environment's, such as `infra/lite/server` with `dev` selected. Hetzner has nothing like `allowed_account_ids`. But its token reaches only one project, it comes from the environment's secrets file, and `infra/lite/server` looks up the volume by label, so a token for the wrong project fails at plan time.

## Who owns what

| Owner                         | Owns                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| By hand, once per environment | The Hetzner project, the Scaleway projects and buckets, the tailnet's policy and credentials, Cloudflare tokens, and the GHCR pull token                         |
| OpenTofu                      | The volume, firewall, tailnet key, server, and DNS records; Coolify's project, the database, and each deployable's resource                                      |
| cloud-init                    | Joining the tailnet, and nothing else                                                                                                                            |
| Ansible                       | Everything else on the server: the volume's mount, hardening, Docker, and installing Coolify                                                                     |
| By hand, once per volume      | In Coolify's dashboard: turning on its API, creating its tokens, its proxy's DNS-01 settings, its own domain, and the backup bucket. They persist on the volume. |
| Coolify                       | Running the containers, routes, certificates (through Traefik), and scheduled dumps                                                                              |
| The rollout                   | Which image each deployable runs, as on ECS                                                                                                                      |

The dashboard steps are an exception to "tasks run through command-line tools", since [API tokens are created only there](https://coolify.io/docs/core/security/credentials/api-tokens), and Coolify's API is off by default. They happen once, are documented, and survive replacing the server. Scripting them through `php artisan tinker` in Coolify's container would rely on its internals, so this proposal doesn't.

The tailnet's policy file is by hand too. A tailnet has exactly one, which other products may share, so this repository can't own it. It needs these entries, for the environment's tag and for CI's:

```json
"tagOwners": {
  "tag:b2c-starter-devlite": ["autogroup:admin"],
  "tag:ci": ["autogroup:admin"]
},
"grants": [
  { "src": ["autogroup:admin"], "dst": ["tag:b2c-starter-devlite"], "ip": ["tcp:22"] },
  { "src": ["autogroup:member"], "dst": ["tag:b2c-starter-devlite"], "ip": ["tcp:80", "tcp:443"] },
  { "src": ["tag:ci"], "dst": ["tag:b2c-starter-devlite"], "ip": ["tcp:443"] }
]
```

OpenTofu's OAuth client needs the `auth_keys` and `devices:core` scopes, and permission to assign the environment's tag.

Apply in this order, and destroy in the reverse. Each self-hosted service, when it arrives, gets its own configuration in `infra/lite`, as it does in `infra/full`:

| Order | Configuration                  | Holds                                                           | Why it's separate                                                     |
| ----- | ------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------------- |
| 1     | `infra/lite/storage`           | The volume, with `prevent_destroy` and `delete_protection`      | It holds the data, so no plan that touches the server can destroy it. |
| 2     | `infra/lite/server`            | The firewall, tailnet key, server, attachment, and DNS records  | It's the part that gets replaced.                                     |
| 3     | `infra/lite/ansible`           | Not OpenTofu: what runs on the server. Run with `just ansible`. | It corrects drift on every run.                                       |
| 4     | `infra/lite/coolify`           | Coolify's project, and what other configurations look up        | It needs Coolify's API, which the dashboard steps turn on.            |
| 5     | `infra/lite/database`          | PostgreSQL, and its backup schedule (story 18)                  | It holds data, as `infra/full/database` does.                         |
| 6     | `apps/<deployable>/infra/lite` | The deployable's resource in Coolify                            | Deleting the deployable deletes it.                                   |

## The server

**cloud-init** only joins the tailnet. It uses Tailscale's apt repository, with its signing key checked into the repository, rather than `curl | sh`:

```yaml
#cloud-config
ssh_pwauth: false
apt:
  sources:
    tailscale:
      source: 'deb [signed-by=$KEY_FILE] https://pkgs.tailscale.com/stable/debian $RELEASE main'
      key: |
        ${indent(8, tailscale_apt_key)}
packages:
  - tailscale
runcmd:
  - [
      tailscale,
      up,
      '--auth-key=${tailscale_auth_key}',
      '--hostname=${hostname}',
    ]
```

**The tailnet key** is single-use, pre-authorized, and tagged `tag:b2c-starter-<environment>`, and expires after an hour if nothing uses it:

```hcl
# Whatever would replace the server also replaces its key, since a replacement
# with a used key would never join the tailnet. So this holds every input that
# forces a replacement, other than the key itself.
resource "terraform_data" "server_inputs" {
  input = {
    apt_key    = filesha256("${path.module}/tailscale-archive-keyring.asc")
    cloud_init = filesha256("${path.module}/cloud-init.yaml.tftpl")
    hostname   = local.name_prefix
    image      = var.image
    location   = data.hcloud_volume.data.location
  }
}

resource "tailscale_tailnet_key" "server" {
  description         = local.name_prefix
  ephemeral           = false
  expiry              = 3600
  preauthorized       = true
  recreate_if_invalid = "never"
  reusable            = false
  tags                = ["tag:${local.name_prefix}"]

  lifecycle {
    replace_triggered_by = [terraform_data.server_inputs]
  }
}
```

The key is in `user_data`, so a new key replaces the server. `recreate_if_invalid = "never"` keeps a used key from doing that on every plan. OpenTofu's state holds the key, which the state's encryption covers.

**Operators' SSH keys** are in `admin_ssh_public_keys`, in `infra/lite/server/devlite.tfvars`, as in `self-hosting-experiment`. Hetzner needs at least one when it creates a server, or it sets a root password and emails it. The server ignores later changes to the list (`lifecycle.ignore_changes`), since they'd otherwise replace it, and Ansible keeps `authorized_keys` in step with it instead.

**The firewall** admits only UDP 41641, for direct Tailscale connections instead of relays. A `tofu test` asserts that it has no TCP rule. Port 41641 reveals little, since WireGuard ignores anything unauthenticated. This configuration's tests only plan (`command = plan`), since `tofu test` would run the destroy provisioner below when it cleaned up an apply.

**Ansible** does the rest, over the tailnet. It runs from the operator's workstation rather than a container, since it needs the tailnet and an SSH agent, so `ops-check` checks for `ansible-playbook`, and `ansible-lint` runs in `CI=true just verify` from an upstream image pinned by digest, like TFLint. Each run:

1. Mounts the volume at `/data`, with `nofail`, and grows its filesystem if the volume has grown.
2. Sets key-only SSH, with `PermitRootLogin prohibit-password`, [which Coolify needs](https://coolify.io/docs/knowledge-base/server/openssh), and each operator's key. It adds unattended-upgrades, and a swap file.
3. Adds a host firewall that repeats the gate, in case Hetzner's is ever detached. It drops new connections arriving on the public interface, including to Docker's published ports, and stops containers from reaching Hetzner's metadata endpoint.
4. Installs Docker Engine, from Docker's repository, with its `data-root` at `/data/docker` and containerd's `root` at `/data/containerd`, set before either first starts. Docker 29 keeps images and containers' layers in containerd's directory, which [`data-root` doesn't move](https://docs.docker.com/engine/daemon/). Both services get `RequiresMountsFor=/data`, so that neither starts without the volume.
5. On a volume with no Coolify yet, runs Coolify's installer at the pinned version, with `AUTOUPDATE=false`.
6. Adds Coolify's public key to root's `authorized_keys`, since the installer does that only when it generates the key.
7. Runs `docker login ghcr.io` with the pull token.

**Memory** is the constraint. These are estimates, to replace with `docker stats`:

| Workload                                                       | Rough memory |
| -------------------------------------------------------------- | ------------ |
| Coolify, its database, cache, and realtime server, and Traefik | 1 GB         |
| PostgreSQL, the API, and the public website                    | 0.5 GB       |
| Identity, the web client, the staff console, and the worker    | 0.6 GB       |
| Weblate and the Grafana stack, when they arrive                | 2 GB or more |

Each Coolify resource sets a memory limit, so one runaway can't take down the rest. To move to a CX33, set `server_type` in `infra/lite/server/devlite.tfvars`, and apply. Hetzner powers the server off briefly, but doesn't replace it, and `keep_disk = true` lets it move back. Do this when less than about 500 MB stays available, or swap stays in use, and before adding Weblate or the Grafana stack.

## Replacing the server

The server is disposable. Replacing it takes two commands, and loses nothing:

```sh
just tofu infra/lite/server apply -replace=tailscale_tailnet_key.server
just ansible
```

1. A new key changes `user_data`, so OpenTofu replaces the server. Changing any other input does the same, through `terraform_data.server_inputs`.
2. A destroy provisioner stops Docker and unmounts the volume over SSH, since OpenTofu detaches the volume while the server is still running. So PostgreSQL stops cleanly first. If the server is already gone, the apply carries on (`on_failure = continue`).
3. Another destroy provisioner deletes the old device from the tailnet, so that the new one joins under the same name, rather than `<name>-1`.
4. The new server boots and joins. `data.tailscale_device` waits up to 10 minutes for it, then OpenTofu points the DNS records at its new tailnet addresses, and attaches the volume.
5. Ansible mounts the volume and installs Docker, which starts the containers it finds on the volume. It then restores what lived on the old disk.

If the apply waits the full 10 minutes and fails, the new server's key was already used or has expired, such as when someone deleted the server by hand, or an apply is retried after more than an hour. Run the first command again.

| What                                      | Where                                    | After replacement                                                                |
| ----------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------- |
| Certificates                              | `/data/coolify/proxy/acme.json`          | Reused, so Let's Encrypt's rate limits don't apply                               |
| Coolify's settings, tokens, and `APP_KEY` | `/data/coolify`, and its database volume | Unchanged                                                                        |
| PostgreSQL's data, and every image        | `/data/docker`, and `/data/containerd`   | Unchanged                                                                        |
| Tailnet identity and addresses            | The old disk                             | New, and the DNS records follow                                                  |
| SSH host keys                             | The old disk                             | New. Ansible doesn't pin them, since WireGuard already authenticates the server. |
| `authorized_keys`, and the GHCR login     | The old disk                             | Restored by Ansible                                                              |

`just env-down devlite` destroys only the server, and `just env-up devlite` brings it back and runs Ansible.

## DNS and certificates

`infra/lite/server` manages A and AAAA records for the base domain and `*.<base domain>`, DNS-only, pointing at the server's tailnet addresses. The records are public, but their addresses work only on the tailnet, so a device off the tailnet resolves the name, then can't connect. The hostnames follow the [existing convention](../technical-spec.md#conventions-at-one-way-doors): the public website at the apex, and `api.`, `app.`, and so on as subdomains. Coolify's own dashboard gets `coolify.`.

`self-hosting-experiment` uses Let's Encrypt's HTTP-01 challenge, which needs public port 80. Lite can't, so it follows Coolify's [DNS challenge guide](https://coolify.io/docs/core/networking/proxy/traefik/dns-challenge). In **Servers > your server > Proxy > Configuration**, remove the two `httpchallenge` flags, and add:

```yaml
environment:
  - CF_DNS_API_TOKEN=<a Cloudflare token>
command:
  - '--certificatesresolvers.letsencrypt.acme.dnschallenge.provider=cloudflare'
  - '--certificatesresolvers.letsencrypt.acme.dnschallenge.delaybeforecheck=0'
```

Traefik's certificates live in `/data/coolify/proxy/acme.json`, on the volume.

There are two Cloudflare tokens, each with **Zone > DNS > Edit** on `drenner.engineering`: one in the operator's secrets, for OpenTofu, and one on the server, for Traefik. Cloudflare can't limit a token to individual records, so a compromised server could edit any record in that zone.

Some routers and resolvers drop answers in Tailscale's address range, as [DNS rebinding protection](https://tailscale.com/kb/1195/dns-rebinding). So the bootstrap sets the tailnet's split DNS to send the base domain to a public resolver.

## OpenTofu state

Each lite configuration uses the same `encryption` block as `full`, and this backend, from `self-hosting-experiment`:

```hcl
backend "s3" {
  bucket       = var.state_bucket
  key          = "server.tfstate"
  region       = var.state_region
  use_lockfile = true

  endpoints = {
    s3 = "https://s3.${var.state_region}.scw.cloud"
  }

  # Scaleway speaks only the S3 API, so skip what's specific to AWS.
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_region_validation      = true
  skip_requesting_account_id  = true
  skip_s3_checksum            = true
}
```

Keeping state off Hetzner also means losing the Hetzner project leaves a complete map of what existed. An operator creates the bucket by hand, with versioning on, as on `full`. Set the API key's preferred project to the bucket's project, since Scaleway runs S3 requests there.

Backups go to a second bucket in a second Scaleway project, whose key is the only one on the server, so that a compromised server can't reach the state.

## Deployables on lite

Coolify's words collide with this repository's. Its "application" is a deployable here, and its "environment" has nothing to do with `envs/`. Each lite environment has one Coolify project, holding one Coolify environment.

`apps/<deployable>/infra/lite` is an OpenTofu configuration, like its `full` sibling, and owns the deployable's shape. This is a sketch, since [the first changeset](#suggested-changesets) tests it against Coolify's API:

```hcl
provider "restapi" {
  uri                  = "https://coolify.${var.base_domain}/api/v1"
  write_returns_object = true

  headers = {
    Authorization = "Bearer ${var.coolify_api_token}"
  }
}

locals {
  api_shape = {
    docker_registry_image_name = "${var.image_registry}/b2c-starter-api"
    domains                    = "https://api.${var.base_domain}"
    health_check_enabled       = false
    limits_memory              = "256m"
    ports_exposes              = "8080"
  }
}

resource "restapi_object" "api" {
  create_path       = "/applications/dockerimage"
  id_attribute      = "uuid"
  ignore_changes_to = ["docker_registry_image_tag"]
  path              = "/applications"
  update_method     = "PATCH"

  data = jsonencode(merge(local.api_shape, {
    docker_registry_image_tag = "not-yet-deployed"
    # ...and the project, server, and Coolify environment, which only creating accepts
  }))

  # Coolify's PATCH refuses those fields, and the rollout owns the tag.
  update_data = jsonencode(local.api_shape)
}
```

**A rollout** is the same command as on `full`, and reads the environment's strategy to decide what to do. `npx nx roll-out api --environment=devlite`:

1. Pushes the image to `ghcr.io/<owner>/b2c-starter-<deployable>:<full SHA>`, unless it's already there.
2. Notes the running tag, sets the new one with `PATCH /applications/{uuid}`, and deploys.
3. Polls the deployment until it finishes.
4. Polls the deployable's health over HTTPS, until it's healthy, or the time runs out.
5. If it never gets healthy, puts the previous tag back, deploys again, and fails, as ECS's circuit breaker does.

Rolling out a commit that's already running changes nothing.

**Health checks need care.** Coolify runs its HTTP check [from inside the container, with curl or wget](https://coolify.io/docs/applications/configuration/health-checks). The API's chiseled image has neither, nor a shell, so the API runs with Coolify's check off, and step 4 is what gates its rollout. The public website's image has `wget`, so it keeps Coolify's check, and a [rolling update](https://coolify.io/docs/applications/deployments/rolling-updates) keeps the old container if the new one is unhealthy.

**The API gets a route on lite.** On `full`, it's reachable only from inside the VPC. On lite, `api.<base domain>` reaches it, so that step 4 can check it, but only from the tailnet. The API has no authentication yet, so everyone on the tailnet can call it. That's accepted for this environment.

[Where a resource belongs](../how-tos/infrastructure.md#where-a-resource-belongs) still applies: what only one deployable needs goes beside its code. Adding a deployable now means adding both its `infra/full` and its `infra/lite`.

## Pipelines

| Workflow          | Runs                                                             | Rolls out to            | Signs in with                                                                         |
| ----------------- | ---------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------- |
| `ci.yml`          | On pull requests and `main`, and when `deploy-full.yml` calls it | Nothing                 | Nothing                                                                               |
| `deploy-lite.yml` | After CI passes on `main`, or by hand                            | `devlite`               | Tailscale's federated OIDC identity, `COOLIFY_API_TOKEN`, and `GITHUB_TOKEN` for GHCR |
| `deploy-full.yml` | On a push to `prod`, after `ci.yml` passes, or by hand           | `dev`, until the rename | GitHub's OIDC provider, for the deploy role, as today                                 |

Both keep calling the same Nx targets, so they differ only in how they sign in. As today, build logic stays out of them.

`deploy-lite.yml` joins the tailnet with [Tailscale's action](https://tailscale.com/kb/1276/tailscale-github-action), as an ephemeral `tag:ci` device. The tailnet's policy lets `tag:ci` reach only port 443 on the server. `COOLIFY_API_TOKEN` is this repository's first stored deploy secret. It's useless off the tailnet, and goes only to the steps that need it. GitHub doesn't document the OIDC subject of a `workflow_run`, so its first such run confirms the subject that the tailnet's credential expects.

**The `prod` branch.** `deploy-full.yml` runs on a push to `prod`, and calls `ci.yml` as its first job, through `workflow_call`, so a rollout still waits for that commit's checks. A manual run uses `--ref prod`. The deploy role moves from trusting `refs/heads/main` to trusting only `refs/heads/prod`, in [its trust policy](../../../infra/bootstrap/github.tf).

That move matters because both workflows need `id-token: write`, and the role checks only the token's audience and subject. While it trusts `main`, `deploy-lite.yml` could assume it. Once it trusts only `prod`, code on `main` can't reach AWS until it's promoted.

**Promoting.** `just promote <commit>` fast-forwards `prod` to a commit, after checking that the commit is on `main`, and that `deploy-lite.yml` succeeded for it. So every commit on `prod` has already run on `devlite`. It doesn't use a pull request, since GitHub's merge buttons all make a new commit, which would need a new image. A ruleset, if the GitHub plan allows one on a private repository, limits who can push, and blocks force pushes and deletion.

`deploy-full.yml` still builds its own image for ECR, since `push-image` depends on `image-test` and `scan-image` ([nx.json](../../../nx.json)). So one commit gets built twice for now, against [build once, deploy many](../engineering-principles.md#build-once-deploy-many). Copying the image from GHCR to ECR would fix that, in a later change.

## From AWS to lite

| Need              | `full`                                  | `lite`                                                                                                |
| ----------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Containers        | ECS on Fargate                          | Docker, managed by Coolify                                                                            |
| Images            | ECR                                     | Private GHCR                                                                                          |
| Routing           | ALB, by host                            | Traefik, by host. HTTP redirects to HTTPS, and an unknown host gets a `404`.                          |
| Certificates      | ACM                                     | Let's Encrypt, through Traefik                                                                        |
| DNS               | Route 53, delegated from Cloudflare     | Cloudflare                                                                                            |
| Per-IP rate limit | WAF                                     | None. The tailnet is the "related or additional protective practice" that the vision allows.          |
| The API's privacy | The internal ALB, inside the VPC        | Reachable only from the tailnet                                                                       |
| Database          | RDS, with story 18                      | PostgreSQL in Coolify, on the volume, at the same major version                                       |
| Runtime secrets   | Secrets Manager                         | Coolify's environment variables, set by OpenTofu, whose state is encrypted                            |
| Email             | SES, when email arrives                 | Mailpit, since no one off the tailnet could follow a link anyway                                      |
| Logs              | CloudWatch                              | Docker's rotated logs, in Coolify's log view                                                          |
| Telemetry         | The Grafana stack, with the fast-follow | The same stack, on a CX33. Hosts already skip exporting while `OTEL_EXPORTER_OTLP_ENDPOINT` is unset. |
| Rollback          | ECS's circuit breaker                   | The rollout restores the previous tag                                                                 |
| Cost alerts       | A nightly reminder, and a daily budget  | None. The cost is nearly flat.                                                                        |

The application code needs no change: it uses no cloud SDK, and reads its settings from environment variables.

## Cost

Monthly, excluding VAT. Check each in its console before relying on it, since Hetzner raised its prices in 2026.

| Item                                                              | Cost                                  |
| ----------------------------------------------------------------- | ------------------------------------- |
| Hetzner CX23, with its IPv4 address                               | About €6                              |
| Hetzner volume, 20 GB, at about €0.057 a GB                       | About €1.15                           |
| Scaleway storage, at about €0.015 a GB                            | A few cents for state and small dumps |
| Hetzner firewall, Cloudflare DNS, Tailscale's Personal plan, GHCR | Free                                  |
| **Total**                                                         | **About €7**                          |

A CX33 adds about €3. For comparison, `dev` on AWS costs about $101 a month, without RDS, the web client, or the Grafana stack. Lite's cost doesn't rise as those arrive, until memory forces a larger server.

## Recorded decisions this changes

Each changeset updates what it changes, as [AGENTS.md](../../../AGENTS.md) requires:

- **[Technical spec](../technical-spec.md#infrastructure-and-delivery):** the Infrastructure as code, Hosting, Environments, DNS, Images, Deployment, Secrets, Cost alerts, and CI rows each gain lite's answer, as does self-hosted services' "on the same ECS cluster". The Images row's "never rebuilds" stops being true between `devlite` and `dev`, until `deploy-full.yml` copies images instead of building them, so it records that gap.
- **[Accepted risks](../technical-spec.md#accepted-risks):** each new tool needs its license, its governance, and an exit path:

  | Tool                             | Risk                                     | Exit path                                            |
  | -------------------------------- | ---------------------------------------- | ---------------------------------------------------- |
  | Coolify (Apache-2.0)             | Small vendor, with an unpinned installer | The same containers under Docker Compose             |
  | Tailscale                        | Proprietary coordination server          | Headscale, with the same clients                     |
  | Hetzner, Scaleway, Cloudflare    | Proprietary services                     | Any Debian VPS with cloud-init, S3 API, and DNS host |
  | Traefik (MIT), Ansible (GPL-3.0) | Single vendors: Traefik Labs, Red Hat    | Caddy; shell scripts                                 |

- **[Sign-up and BusinessItems (live)](../../upcoming-epics.md#sign-up-and-businessitems-live):** its rule that infrastructure is defined only in OpenTofu gains Ansible for what runs on a lite server. A story that adds infrastructure adds it to both strategies. Stories 18 to 20 and 25 to 27 gain lite's acceptance.
- **[Epics](../../upcoming-epics.md):** "A merge to `main` reaches `dev`" becomes `devlite` until the rename.
- **[Account split plan](account-split-plan.md):** its rules still bind `dev`. Its references to `deploy.yml` and to folder paths change.
- **[CONTRIBUTING.md](../../../CONTRIBUTING.md):** Instances, Target environment, Continuous integration, the codebase tour, and Secrets.
- **How-tos:** `bootstrap.md` and `infrastructure.md` stay about `full`. New `bootstrap-lite.md` and `infrastructure-lite.md` sit beside them, each with a row in [AGENTS.md](../../../AGENTS.md).

## Suggested changesets

Build lite before story 18, since every story after it adds more to move and more to build twice. Each changeset is atomic, and passes `CI=true just verify`. Each merge to `main` keeps deploying to `dev` as it does today, until changeset 9.

1. **Spike on a throwaway server, and update this proposal.** Nothing merges but the findings. Answer the [open questions](#risks-and-open-questions) about ordering a CX23 with the `debian-13` image, `use_lockfile` on Scaleway, DNS-01 over the tailnet, Cloudflare accepting tailnet addresses, Ansible owning Coolify's proxy settings, and `restapi` against Coolify's API. Also confirm that a replaced server finds its images with containerd's `root` on the volume.
2. **Move the paths, with no change in behavior.** `infra/*` to `infra/full/*`, `apps/*/infra` to `apps/*/infra/full`, and `deploy.yml` to `deploy-full.yml`, still triggered by `main`. Update Nx project names, each `project.json`'s `$schema` path, TFLint's path in `nx.json`, the project globs in `nx-targets.test.ts`, the configuration lists in `tofu.ts` and `environment-up-down.ts`, each README's relative links, and the docs, including every mention of `deploy.yml`. No state moves.
3. **Add the strategy seam, with `full` the only implementation.** A required `infraStrategy`, with `dev: full`, a schema per strategy, `envs/example-full/`, and the wrong-strategy guard. Treat `example-*` as templates in `knownEnvironments`, in `.gitignore`'s exception for `workstation-*`, and in `environment-files.test.ts`. Move AWS out of what [deploy-runner.ts](../../../tools/commands/src/deploy-runner.ts), `ops-check.ts`, `aws-session.ts`, and `environment-up-down.ts` share.
4. **Add the environment, the volume, and the server.** `envs/devlite/`, `envs/example-lite/`, `infra/lite/storage`, `infra/lite/server`, `infra/lite/.tflint.hcl`, `bootstrap-lite.md`, and the mocked `tofu test`s, including the firewall's. After this, an operator can apply them, and SSH in over the tailnet.
5. **Configure the server.** `infra/lite/ansible`, `just ansible`, `ansible-lint`, and `just env-up` and `just env-down` for lite. After this, Coolify runs, and serves its dashboard with a real certificate over the tailnet.
6. **Add the deployables.** `infra/lite/coolify`, and `apps/*/infra/lite`.
7. **Roll out to lite, by hand.** `push-image` and `roll-out` branch on the strategy, and `deploy-lite.yml` runs only through `workflow_dispatch`. After this, a commit can reach `devlite`, and pass its smoke test.
8. **Add the `prod` path beside `main`.** `ci.yml` gains `workflow_call`, `deploy-full.yml` also runs on a push to `prod`, and the deploy role trusts both branches. Add `just promote`, create `prod` at `main`, with its ruleset, and promote a commit, to confirm that the role and the rollout work from `prod`. Rollouts are idempotent, so running from both changes nothing.
9. **Move the triggers.** `deploy-lite.yml` runs on `main`. Drop `main` from `deploy-full.yml` and from the deploy role's trust, and update the docs and [environment-up-down.ts](../../../tools/commands/src/environment-up-down.ts)'s reminder to say `--ref prod`. Do this only once changeset 7 has proved itself, and you've [proved replacing the server](#proving-it-works).
10. **Add the database, with story 18.** `infra/full/database` and `infra/lite/database`, including nightly dumps, and a restore drill.

## Proving it works

- **The gate.** From a device off the tailnet, connecting to the server's public address on ports 22, 80, 443, 8000, 6001, and 6002 all time out, and `https://b2cstarter.drenner.engineering` doesn't load. From a device on the tailnet, it loads with a trusted certificate, `http://` redirects to `https://`, and an unknown host gets a `404`.
- **Repeatable.** A second `plan` of each configuration reports `No changes`, and a second `just ansible` reports `changed=0`.
- **Locking.** While one `plan` holds the lock, a second one, with `-lock-timeout=0`, fails with a lock error.
- **Validation.** `awsAccountId` in `envs/devlite/live-config.yaml` fails `just verify`, and so does a missing `infraStrategy`. With `dev` selected, `just tofu infra/lite/server plan` refuses to run.
- **Deploying.** A merge to `main` rolls out to `devlite`, and its smoke test passes, without `deploy-full.yml` running. `just promote` refuses a commit that isn't on `main`, or hasn't run on `devlite`. Promoting a good commit runs `deploy-full.yml`. A job on `main` can't assume the deploy role.
- **Failing safely.** An image that never reports healthy fails its rollout, and the previous tag serves again.
- **Replacing the server.** Before replacing it, note the certificate's serial number, and a row in the database. After [the two commands](#replacing-the-server), with no dashboard steps, the site serves the same certificate and the same row, `tailscale status` shows the same name with no `-1`, and a second `plan` reports `No changes`.
- **Resizing.** Moving to a CX33 and back keeps everything serving afterward.
- **Backups.** Last night's dump restores into a scratch database.

## Renaming the environments later

Renaming `dev` to `prod` isn't worth doing now. Most AWS resources' names include the environment (through `name_prefix`), so a rename destroys and recreates them, and [the account split plan](account-split-plan.md#whats-temporary) forbids `envs/prod/` until production has its own AWS account. That split already tears down and rebuilds everything, so do the rename then, for almost no extra work:

1. **Follow the split's steps 1 to 6,** which tear down `dev`, and point the AWS profile at the new account. Name the new profile `b2c-starter-prod`.
2. **Rename `dev` to `prod` in the repository:** `git mv envs/dev envs/prod`, and rename `dev.tfvars` to `prod.tfvars` in each of `infra/full`'s configurations. In `deploy-full.yml`, change `--environment`, the role's ARN, and the smoke test's URL. Name the new state bucket `b2c-starter-prod-opentofu-state-<account ID>`.
3. **Rename `devlite` to `dev` in the same pull request,** since the name can't be in use twice: `git mv envs/devlite envs/dev`, rename each `devlite.tfvars`, and change `deploy-lite.yml`'s `--environment`. Add the tailnet tag `tag:b2c-starter-dev`, and let the OAuth client assign it.
4. **Copy lite's state** into a bucket with the new name, or leave the old name, since nothing depends on it.
5. **Apply lite again, and replace its server,** which gives it the new tag and name. Hetzner renames the rest in place. The base domain stays, and so do the data and certificates on the volume.
6. **Finish the split's steps,** applying `full` under its new name, then update the docs. `DEFAULT_ENVIRONMENT` stays `dev`, which is now lite.

To keep this cheap, only `envs/devlite/`, `devlite.tfvars`, and `deploy-lite.yml` name `devlite`. Everything else comes from `var.environment`.

## Risks and open questions

| Question or risk                                            | What's known                                                                                                                                                                                                                  | What to do                                                                                                                                               |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Can a CX23 be ordered?                                      | On 2026-11-04, [Hetzner's page](https://www.hetzner.com/cloud/cost-optimized/) marked every plan "currently unavailable", and a third party has reported the same since September. It's a snapshot, and may vary by location. | Check the console in each location, which must match the volume's. `server_type` is a `.tfvars` value. The next option that fits is a CPX22 (about €20). |
| Does `use_lockfile` work on Scaleway?                       | Scaleway's docs describe it, and another project's probe got a `412`. An older Reddit report says otherwise, and it hasn't been tested here.                                                                                  | Test it in the spike. If it fails, turn it off, and allow one operator at a time. CI never applies.                                                      |
| Can Ansible own Coolify's proxy settings?                   | Coolify [overwrites disk edits](https://coolify.io/docs/core/networking/proxy/traefik/overview) once a configuration is saved in its dashboard.                                                                               | Try writing the file before the first save. If that fails, they stay a dashboard step.                                                                   |
| Does `restapi` fit Coolify's API?                           | v3.0.0 moved to the Plugin Framework, so `update_data`, `ignore_changes_to`, and `update_method` need confirming in it. Coolify's API is young, and its environment variables have a separate bulk endpoint.                  | Test it in the spike. The fallback is a small script in `tools/commands/` that applies a JSON file through the API.                                      |
| Does Cloudflare accept tailnet addresses?                   | Unconfirmed for DNS-only A records in `100.64.0.0/10`.                                                                                                                                                                        | Test it in the spike. The fallback is a split-DNS resolver on the tailnet.                                                                               |
| How does a one-off migrator run? (story 19)                 | Coolify runs long-lived containers, and its pre-deployment command needs a shell, which the chiseled images lack.                                                                                                             | Decide in story 19. Candidates: a short-lived resource in Coolify, or a `docker run` from the rollout over SSH.                                          |
| The installer isn't fully pinned                            | Its version argument pins Coolify's image, but it fetches its Compose files from the CDN's channel, with no version.                                                                                                          | Run it only on a new volume, or to upgrade, and read the release notes first.                                                                            |
| A token on the server can edit all of `drenner.engineering` | Cloudflare tokens can't be limited to records.                                                                                                                                                                                | Accept it, or keep only this product's records in that zone.                                                                                             |
| The GHCR token reaches every private package you can read   | GitHub [requires a classic token](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry) to pull from outside Actions, and Docker stores it unencrypted.            | Accept it for now. A machine user with access to only these packages narrows it.                                                                         |
| The volume isn't encrypted at rest                          | Story 18 asks for encrypted storage on RDS. Encrypting the volume with LUKS needs a key at each boot, which works against replacing the server freely.                                                                        | Accept it on an environment with no real users' data.                                                                                                    |
| `full` can drift                                            | With AWS rolling out only from `prod`, only mocked tests cover most merges.                                                                                                                                                   | Move `prod` regularly while AWS is up, and before launch.                                                                                                |
| Tailscale's Personal plan                                   | [Its terms](https://tailscale.com/pricing) make it non-commercial, with up to 6 users.                                                                                                                                        | A product org built on this starter needs a paid plan, or Headscale.                                                                                     |
| Lite can't serve the public                                 | That's the design. So a product org can't launch on it, and third-party webhooks can't reach it.                                                                                                                              | Out of scope. Opening it later is a firewall rule and DNS records pointing at a public address, since DNS-01 keeps working.                              |
