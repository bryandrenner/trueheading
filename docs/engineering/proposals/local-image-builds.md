---
updated: 2026-11-03T13:51
targetAudience: a contributor who builds images locally, and is new to Podman, Alpine, and DNS
---

# Proposal: Reliable local image builds

Two problems can make the public website's image behave differently on a workstation than in CI. Both came up on one Mac, on 2026-11-03, while testing `nx package` and `nx scan-image`. This document records what was seen, how to reproduce it, and what to change.

| Problem                                               | What you see                                                                   | How sure we are                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| [DNS failure](#dns-failure)                           | An image build stops with `DNS: transient error`                               | The failure is confirmed, and restarting the Podman machine may clear it. Its cause isn't confirmed. |
| [Stale-layer scan failure](#stale-layer-scan-failure) | `scan-image` fails on an advisory that a fresh build has already fixed locally | Confirmed locally. That CI avoids it is inferred from its workflows, not seen on GitHub's runners.   |

## Contents

- [The problems](#the-problems)
  - [DNS failure](#dns-failure)
  - [Stale-layer scan failure](#stale-layer-scan-failure)
  - [How they're connected](#how-theyre-connected)
- [Steps to reproduce](#steps-to-reproduce)
  - [Reproduce the DNS failure](#reproduce-the-dns-failure)
  - [Reproduce the stale layer](#reproduce-the-stale-layer)
- [Plain explanations](#plain-explanations)
- [Proposed changes](#proposed-changes)
- [Open questions](#open-questions)

## The problems

### DNS failure

While it was happening, `apk upgrade` couldn't find Alpine's package server from inside a container, so the build stopped:

```text
WARNING: fetching https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/APKINDEX.tar.gz: DNS: transient error (try again later)
ERROR: Not continuing due to stale/unavailable repositories. Use --force-missing-repositories to continue.
```

Inside a container, at that time:

| Check                                          | Result                                   |
| ---------------------------------------------- | ---------------------------------------- |
| IPv4 (`A`) lookup, default resolver            | Answered                                 |
| IPv6 (`AAAA`) lookup, default resolver         | Timed out: `no servers could be reached` |
| `wget` to the package server                   | `bad address`                            |
| `apk` with `--dns=1.1.1.1`                     | Worked                                   |
| `podman build --network=host`, without `--dns` | Failed the same way                      |

Outside a container, `getent hosts` in the Podman machine still answered, and its only resolver, `192.168.127.1`, is the same one that containers fall back on.

**Restarting the Podman machine may have cleared it.** It failed for roughly 15 minutes of testing, and the `AAAA` lookup was still timing out at the last check before `podman machine stop` and `podman machine start`. At the first check after them, every default-resolver check above passed. That's only one before and after, so the timing could be a coincidence. Nor has it been seen coming back, so a passing check doesn't show that it's gone for good.

**The likely cause isn't confirmed.** Alpine's C library, musl, may be asking for both kinds of address and giving up when one of them times out. That would explain why an IPv4 answer didn't help. Where the timeout came from is unknown. The restart points toward the Podman machine or its network proxy, which restart together, so it can't separate those two. It doesn't rule out the Mac's DNS or the network either, since neither was tested during the failure.

CI shouldn't be affected, since its runners don't use a Podman machine or its proxy.

### Stale-layer scan failure

The [Containerfile](../../../apps/public-website/Containerfile) runs `apk upgrade`, so that the image picks up Alpine's patches. But Podman reuses a cached result of that step for as long as the step's text and the layers beneath it are unchanged. It never asks whether Alpine has published anything new.

So a local image can keep old packages indefinitely. On 2026-11-03:

- Seven commits' local images were all one image, three days old, with `libexpat` 2.9.0.
- Alpine's package index had 2.10.0.
- `scan-image` failed, with 4 high advisories in 2.9.0.
- A build without the cache logged `Upgrading libexpat (2.9.0-r0 -> 2.10.0-r0)`, and the scan then found no issues.

That has three consequences:

- A local scan can fail on something that CI wouldn't.
- Local image tests can run against older packages than the ones deployed.
- A commit's local image and its CI image can differ, since `apk upgrade` installs whatever is newest at build time.

CI should build fresh each time, since neither [ci.yml](../../../.github/workflows/ci.yml) nor [deploy.yml](../../../.github/workflows/deploy.yml) restores a Podman layer cache.

### How they're connected

The obvious fix for a stale layer is an uncached build, and an uncached build is what runs `apk upgrade` for real, which needs DNS. While DNS is failing, that fix fails too.

It can also leave things worse than it found them. During this testing, a failed uncached build replaced the newest base layer, and the normal `nx package` that had worked moments before began failing the same way, since it no longer had a cached `apk upgrade` above that layer.

## Steps to reproduce

Run these from the repository's root, with the Podman machine running. Each one is safe to repeat, and only the step marked with a caution affects the image cache.

### Reproduce the DNS failure

There's no known way to trigger this failure, so run these when a build has just failed with `DNS: transient error`, and before restarting anything. None of them builds anything, so none affects the cache.

1. **Choose the image.** Use the base image's tag from the Containerfile.

   ```sh
   IMAGE=docker.io/nginxinc/nginx-unprivileged:1.31.7-alpine
   HOST=dl-cdn.alpinelinux.org
   ```

2. **Look up both kinds of address, in a container.**

   ```sh
   podman run --rm --entrypoint sh $IMAGE -c "nslookup -type=A $HOST"
   podman run --rm --entrypoint sh $IMAGE -c "nslookup -type=AAAA $HOST"
   ```

   While failing, the first prints an address, and the second prints `connection timed out; no servers could be reached`. While healthy, both print addresses.

3. **Try what the build does.**

   ```sh
   podman run --rm --user root --entrypoint sh $IMAGE -c 'apk update'
   ```

   While failing, this prints `DNS: transient error`. While healthy, it prints `OK:` and a package count.

4. **Confirm that a public resolver gets past it.**

   ```sh
   podman run --rm --dns=1.1.1.1 --user root --entrypoint sh $IMAGE -c 'apk update'
   ```

5. **Test the likely cause,** which wasn't run while the failure was happening. If this fails while step 2's `A` lookup passes, musl giving up on the failed `AAAA` lookup is the likely explanation.

   ```sh
   podman run --rm --entrypoint sh $IMAGE -c "getent hosts $HOST"
   ```

6. **Find where the timeout starts,** by asking from each level.

   ```sh
   # The Mac
   dig +time=3 +tries=1 AAAA $HOST

   # The Podman machine, through the resolver that containers use
   podman machine ssh "dig +time=3 +tries=1 @192.168.127.1 AAAA $HOST"
   ```

   | Mac     | Podman machine | Points to                                |
   | ------- | -------------- | ---------------------------------------- |
   | Fails   | Fails          | The Mac's DNS, or the network            |
   | Answers | Fails          | Podman's network proxy                   |
   | Answers | Answers        | Something inside the container's network |

7. **Restart the Podman machine,** which is what preceded the recovery on 2026-11-03. Do this last, since a restart destroys the evidence. Then repeat step 2.

   ```sh
   podman machine stop
   podman machine start
   ```

To get past the failure and build anyway, see [Proposed changes](#proposed-changes).

### Reproduce the stale layer

1. **See the cache keep an old result,** with a throwaway image that doesn't touch the repository's layers.

   ```sh
   DEMO=$(mktemp -d)
   printf 'FROM docker.io/nginxinc/nginx-unprivileged:1.31.7-alpine\nRUN date > /tmp/built-at\n' > "$DEMO/Containerfile"

   podman build --tag layer-cache-demo "$DEMO"
   podman run --rm --entrypoint cat layer-cache-demo /tmp/built-at

   podman build --tag layer-cache-demo "$DEMO"
   podman run --rm --entrypoint cat layer-cache-demo /tmp/built-at

   podman build --no-cache --tag layer-cache-demo "$DEMO"
   podman run --rm --entrypoint cat layer-cache-demo /tmp/built-at

   podman image rm layer-cache-demo
   ```

   The second build prints `Using cache`, and the same time as the first, however long you wait between them. The third prints a new time.

2. **Check the repository's image for packages it could upgrade.**

   ```sh
   npx nx package public-website
   podman run --rm --dns=1.1.1.1 --user root --entrypoint sh \
     b2c-starter-public-website:$(git rev-parse HEAD) \
     -c 'apk update >/dev/null; apk list --upgradable'
   ```

   Each line it prints is a package that's stale in your image. No output means that it's current, as a layer built today would be. Run it again after Alpine next publishes a patch, or on any older tag from `podman images`, to see a stale result. An older image printed this on 2026-11-03:

   ```text
   libexpat-2.10.0-r0 aarch64 {expat} (MIT) [upgradable from: libexpat-2.9.0-r0]
   ```

3. **See the scan fail.** If step 2 lists a package with a fixable advisory, this fails, naming that package.

   ```sh
   npx nx scan-image public-website
   ```

4. **Refresh the layer.**

   > [!CAUTION]
   >
   > If this build fails, your next normal build may need DNS too, as [How they're connected](#how-theyre-connected) describes. Run [the DNS checks](#reproduce-the-dns-failure) first.

   ```sh
   cd apps/public-website
   podman build --no-cache --file Containerfile --tag b2c-starter-public-website:$(git rev-parse HEAD) .
   cd ../..
   npx nx scan-image public-website
   ```

   This needs `dist/` from an earlier `nx build public-website`, which step 2's `nx package` runs. `scan-image` builds again, which reuses the fresh layers.

## Plain explanations

### What `apk upgrade` does

Alpine Linux is the small operating system inside the public website's image. `apk` is its app store, and `apk upgrade` means "update everything installed to the newest version." It has to reach Alpine's server over the internet to find out what's newest.

The base image is a snapshot from when nginx published it, and Alpine often patches something after that. So we upgrade during the build, or the scan would flag problems that already have a fix.

### What `getent` does

Programs don't usually look up names themselves. They ask the operating system's library, "where is this website?" `getent hosts <name>` asks that same question, the same way a program would, and prints the answer.

That's what makes it useful here. `nslookup` is like phoning the directory yourself and asking one specific question. `getent` shows what a real program would be told, after the library has done everything it does, including giving up. So if `nslookup` gets an answer and `getent` fails, the library is the part that's unhappy.

The Podman machine and an Alpine container use different libraries, so their `getent` can disagree.

### What a DNS lookup, and an `AAAA` lookup, are

Computers reach each other by number, not by name. DNS is the phone book that turns a name into a number. A **resolver** is the service that looks it up for you.

There are two kinds of number, so two questions to ask. `A` asks for an older IPv4 address, such as `146.75.106.132`. `AAAA` asks for a newer IPv6 address, such as `2a04:4e42:52::644`.

To rerun the `AAAA` lookup from inside a container, which is where it failed:

```sh
podman run --rm --entrypoint sh docker.io/nginxinc/nginx-unprivileged:1.31.7-alpine \
  -c 'nslookup -type=AAAA dl-cdn.alpinelinux.org'
```

| Part                          | What it means                                                    |
| ----------------------------- | ---------------------------------------------------------------- |
| `podman run --rm`             | Start a temporary container, and delete it afterward             |
| `--entrypoint sh`             | Run a shell, rather than starting nginx                          |
| `nginx-unprivileged:…-alpine` | Use the image that our image is built on, so its DNS is the same |
| `nslookup -type=AAAA`         | Ask the resolver for the IPv6 address                            |
| `dl-cdn.alpinelinux.org`      | The name of Alpine's package server, which `apk` needs           |

An address in the output means the lookup worked. `connection timed out; no servers could be reached` means the failure is happening now.

### What Podman's layer cache is

Think of each line in a Containerfile as one step in a recipe, with Podman keeping a photo of the result of each step. Next time, if a step's text and everything before it are unchanged, Podman uses the photo rather than doing the step again. That's why rebuilding takes seconds.

The catch is that Podman judges a step by its text, not by what it would do today. `RUN apk upgrade` reads the same today as it did last month, so Podman reuses last month's photo, along with last month's packages.

### What an uncached build is

`podman build --no-cache` ignores the photos and does every step for real, including reaching Alpine's server. It's slower, and it picks up anything new. It also depends on everything those steps depend on, such as DNS, being healthy right now. A cached build can hide that something is broken, since it skips the step that would have noticed.

### What "send everyone's lookups to a public resolver" means

`--dns=1.1.1.1` tells a container, "don't use this computer's usual phone book, ask Cloudflare's." `1.1.1.1` is a free service that anyone on the internet can use, which is what makes it a public resolver.

Passing that flag once on your own machine is a harmless workaround. Writing it into [project.json](../../../apps/public-website/project.json) is different, since every contributor's every build would then do it, whether or not they have this problem:

- **A third party learns what the build looks up.** Here that's only names like Alpine's package server, so little is revealed. But it would be everyone's, and no one chose it.
- **It can break builds that work today.** A company network or VPN may block outside DNS, or a package mirror's name may only resolve on the local resolver.
- **It hides the real problem.** We don't yet know why this happened, or how many machines it affects, and it would stop anyone finding out.

## Proposed changes

1. **Add both problems to the troubleshooting docs,** with [the DNS checks](#reproduce-the-dns-failure), restarting the Podman machine as the first fix to try, and this workaround for when that doesn't help, which refreshes the layers even while DNS is failing:

   ```sh
   cd apps/public-website
   podman build --no-cache --dns=1.1.1.1 --file Containerfile --tag b2c-starter-public-website:$(git rev-parse HEAD) .
   cd ../..
   ```

2. **Don't set `--dns` in the repository,** for [the reasons above](#what-send-everyones-lookups-to-a-public-resolver-means).

3. **Consider refreshing the upgrade layer daily,** so that local images can't drift far from CI's. A build argument holding the date, used by the `apk upgrade` step, would change that step once a day. This is untested, including whether Podman treats it that way, and on any day that DNS is failing, the first build of the day would fail where today it would succeed. So it should wait until the DNS failure is better understood.

## Open questions

- Why did the `AAAA` lookup time out, and is it Podman's proxy, the Mac, or the network? Answering this needs [the checks in step 6](#reproduce-the-dns-failure), run during the next failure.
- Does restarting the Podman machine reliably clear it, and what puts the machine into that state? One recovery can't answer either.
- Does this affect other contributors, or Linux workstations? Only one Mac has been tested, and Linux has no Podman machine or proxy.
- Should local image tests and scans be able to run against CI's exact image, rather than a local build? This would close the remaining gap between them, and is out of scope here.
