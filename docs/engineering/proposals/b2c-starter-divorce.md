# Proposal: Divorce from B2C Starter

Trueheading is forked from B2C Starter, and merges its improvements, as [Merging from B2C Starter](../../../CONTRIBUTING.md#merging-from-b2c-starter) describes. To keep those merges easy, it kept B2C Starter's names in its code, and some of its docs. This lists what's left to separate the two, in the order to do it. Delete this proposal when it's done.

## When

- **Before Trueheading's first deployment of any environment,** even if merges continue, [rename the one-way identifiers](#rename-the-one-way-identifiers). Once an environment has them, renaming one means recreating what it names, and moving the data.
- **When merges from B2C Starter stop,** do the rest. Before then, each rename conflicts on most merges, and breaks silently where a new upstream file uses an old name, such as a namespace that no longer exists.

Give each section below a commit of its own, and run `CI=true mise verify` before each push.

## Stop merging

1. Merge one last time with `tools/merge-upstream.sh`, then commit and push.
2. Remove the remote: `git remote remove upstream`.
3. Delete [tools/merge-upstream.sh](../../../tools/merge-upstream.sh), CONTRIBUTING.md's "Merging from B2C Starter" section, and README.md's sentence about merging. Keep a credit to B2C Starter if you like.
4. In [.remarkrc.json](../../../.remarkrc.json), replace the `remark-validate-links` entry and its `skipPathPatterns` with the plain `"remark-validate-links"`. Then run `nx validate-links workspace`, and fix each link that it reports into B2C Starter's deleted docs, `docs/upcoming-*.md`, `docs/product/`, and its proposals. They're in [debt.md](../debt.md), the [deploying](../how-tos/deploying.md) and [infrastructure](../how-tos/infrastructure.md) how-tos, and wherever merges have added more.
5. In the [technical spec](../technical-spec.md#decisions), "Planned" means that B2C Starter plans it. Make each planned decision Trueheading's, or delete it, and change the legend to say so.

## Rename the display name

Users see "B2C Starter" in the GUIs, the emails, and the OpenAPI documents. [The display name](../how-tos/reskinning.md#the-display-name), in the reskinning how-to, lists where.

1. In VS Code's Search (⇧⌘F), find `B2C Starter`, with **Match Case** on, and Match Whole Word and Regular Expression off. Replace it with `Trueheading`, with Files to exclude set to `docs/engineering/proposals/b2c-starter-divorce.md`. That also updates the tests, about 45 assertions, and a Storybook story.
2. Run `nx build api`, which regenerates [the OpenAPI documents](../../../apps/api/openapi) from the new titles, and commit them.
3. Reword the comments that address a product built on B2C Starter, which `git grep -n -i -E 'built on this foundation|product org'` finds, such as in each SPA's `product.ts`.

## Rename the .NET namespace

`B2cStarter` names the .NET namespaces, the project and solution files, and each project in every `packages.lock.json`, as `b2cstarter.*`. Renaming it reaches only telemetry once deployed, such as the logs' categories.

1. Rename the files:

   ```sh
   for f in $(git ls-files '*B2cStarter*'); do git mv "$f" "${f//B2cStarter/Trueheading}"; done
   ```

2. In VS Code's Search, find `B2cStarter`, with **Match Case** on, and replace it with `Trueheading`, with Files to exclude set to `*.lock.json, docs/engineering/proposals/b2c-starter-divorce.md`. That covers the code, the `.csproj` and `.slnx` paths in `mise.toml`, `.vscode/launch.json`, `aspire.config.json`, the cloud session scripts, and the config tests.
3. Rewrite the lockfiles: `dotnet restore Trueheading.slnx --force-evaluate`.
4. In the technical spec's [Names](../technical-spec.md#names), change the namespace's bullet, and delete the **Why** about capitalizing "B2C".
5. Each migration names the namespace, so `check-migrations` fails until the rename is on `main`. Check that the namespace is the only change in each migration: `git diff --word-diff -- 'libs/*/Migrations/2*.cs' | grep -v -E 'B2cStarter|Trueheading|^(diff|index|---|\+\+\+|@@)'` prints nothing.

## Rename the one-way identifiers

Rename these before Trueheading's first deployment. In VS Code's Search, with **Match Case** on and Regular Expression off, replace each form, and exclude `*.lock.json, docs/engineering/proposals/b2c-starter-divorce.md`:

| Find | Replace with | What it names |
| --- | --- | --- |
| `b2c_starter` | `trueheading` | The databases, `b2c_starter` and `b2c_starter_identity`, and the PostgreSQL roles that the API and the identity host connect as |
| `b2c-starter` | `trueheading` | Image repositories, cloud resources' names and their `Project` tag, the OpenTofu state's bucket, the deploy role, the local PostgreSQL volume, the tool caches, the test email domain `b2c-starter.test`, and the AWS profile and SSO session in [the bootstrap how-to](../how-tos/bootstrap.md) |
| `b2cstarter` | `trueheading` | Each environment's base domain, `baseDomain` in `envs/*/live-config.yaml`, and the example domains in the OpenTofu tests, smoke tests, and `.vscode/launch.json` |
| `B2CStarter` | `Trueheading` | The OpenTofu tests that check that an uppercase base domain is refused. Keep a capital letter. |

Then:

1. **Before the rename,** run `mise drop-db`, since a renamed local volume starts empty, and the old one would stay. The next `mise start` creates, migrates, and seeds the new one.
2. **Choose the real base domain** for each environment, rather than `trueheading.drenner.tech`, which the replacement gives `dev`. [Hostnames](../technical-spec.md#hostnames) says what's served at it.
3. **Point the deploy role at this repository.** `github_subject_prefix`, in [infra/bootstrap/dev.tfvars](../../../infra/bootstrap/dev.tfvars), names `b2c-starter` and its repository ID. Replace the ID with Trueheading's, from `gh api repos/bryandrenner/trueheading --jq .id`. The owner's ID stays.
4. **Give Trueheading its own AWS accounts.** `envs/dev/live-config.yaml` and the deploy workflow name account `227855172567`, which is B2C Starter's, and the organization's management account, as the [debt](../debt.md#devs-aws-settings-point-at-the-management-account) says. Prepare an account for each environment with [the bootstrap how-to](../how-tos/bootstrap.md), and replace the account ID.
5. **Clean up your workstation:** `podman volume rm b2c-starter-postgres-data b2c-starter-tofu-providers`, `rm -rf ~/.cache/b2c-starter`, and rename the `b2c-starter` profiles and SSO session in `~/.aws/config`.

## Clean up the inherited docs

What's left mentions B2C Starter's plans, which Trueheading doesn't keep.

- `git grep -n -i -E '\bepics?\b|upcoming-(epics|stories)|product-vision|stor(y|ies)\b'` finds the code comments and docs that name B2C Starter's epics or stories. Among them are `apps/api/infra/service.tf`, `infra/database/instance.tf`, and `infra/egress/nat.tf`, and "the live epic", in the identity host's comments. Reword each to say what's planned, or why, without the epic.
- Delete [Rename the product](../how-tos/reskinning.md#rename-the-product), in the reskinning how-to, once nothing's left for it to rename.
- In the technical spec's [Names](../technical-spec.md#names), delete "Its code keeps B2C Starter's names, below, since it merges from B2C Starter."
- Delete the debt's [The code and inherited docs still say B2C Starter](../debt.md#the-code-and-inherited-docs-still-say-b2c-starter).

## Check that it's done

```sh
git grep -n -i -E 'b2c.?starter'   # nothing, but a credit you chose to keep
mise drop-db && mise start         # signs in, and sends email, as Trueheading
CI=true mise verify
```

For the one-way identifiers, `nx run-many -t tofu-check` passes, and no environment exists yet whose resources a plan would replace.
