# Proposal: Faster CI

CI takes about 7 minutes per push, and bills about 42 runner minutes. Most of that isn't the tests. Each of its 9 jobs starts on a fresh 4-vCPU runner, and rebuilds and downloads everything before its targets run. This document measures where the time goes, and lists options to shorten it, from the likely most impactful to the least.

The estimates here are rough, drawn from one CI run and one local run. Measure each change against the reference run before trusting them, as [How to measure a change](#how-to-measure-a-change) describes.

## Where the time goes

### The reference run

[CI run 44138575426](https://github.com/bryandrenner/b2c-starter/actions/runs/44138575426), on 2026-11-17, for commit `a044789`, took 7m08s. A run takes as long as its slowest job, so shortening it means shortening the top four jobs here, not only the first.

| Job                   | Total | Setup and install | Run step | The same targets locally |
| --------------------- | ----- | ----------------- | -------- | ------------------------ |
| Cross-host tests      | 417 s | 53 s              | 351 s    | 54 s                     |
| End-to-end tests      | 372 s | 64 s              | 293 s    | 40 s                     |
| Infrastructure checks | 304 s | 52 s              | 239 s    | 55 s                     |
| Static checks         | 286 s | 49 s              | 224 s    | 25 s                     |
| Fast tests            | 221 s | 45 s              | 165 s    | 19 s                     |
| Images                | 213 s | 51 s              | 153 s    | 41 s                     |
| Container tests       | 176 s | 40 s              | 123 s    | 29 s                     |
| Browser tests         | 135 s | 55 s              | 69 s     | 7 s                      |
| Security scans        | 86 s  | 49 s              | 25 s     | 4 s                      |

The local times come from an Apple M4 Pro, running each job's targets with `npx nx run-many -t <targets> -c ci --skip-nx-cache`, one job at a time. Skipping Nx's cache made every task run. Even so, the machine was warm: .NET's build output, the container images, Playwright's browser, and the OpenTofu providers were already there.

<!-- The local run was of commit 5ade624, not a044789, so the code differs slightly. -->

### The causes

- **Every .NET job builds from scratch.** `nx.json` sets `neverConnectToCloud`, and the workflow doesn't save `.nx/cache`, so each run reports `Cache: 0/32 hit`. Before its first test, each job that needs .NET spends this long restoring and building:

  | Job              | Restoring and building |
  | ---------------- | ---------------------- |
  | Static checks    | 109 s                  |
  | Cross-host tests | 86 s                   |
  | Fast tests       | 85 s                   |
  | Images           | 57 s                   |
  | Container tests  | 41 s                   |

  Six of the nine jobs build the same projects, each on its own.

- **Each job spends 40–64 s on setup and installing dependencies.** Each of its three caches hits, so that time goes to restoring them, and to installing from them:

  | What                                       | Time per job |
  | ------------------------------------------ | ------------ |
  | Restoring mise's cache, of 433 MB          | 11–22 s      |
  | Restoring the NuGet cache, of 493 MB       | 9–15 s       |
  | Restoring the npm cache, of 114 MB         | 2–4 s        |
  | `npm ci`                                   | 9–18 s       |
  | `dotnet tool restore` and `dotnet restore` | 5–8 s        |

- **Nothing that the targets download is kept between runs.** Each job downloads these again:
  - container images, such as Postgres, the SMTP server, OpenTofu's, and TFLint's
  - OpenTofu's providers, for each of the 10 configurations
  - TFLint's AWS ruleset
  - Playwright's browser, and the system packages that `--with-deps` installs

- **Each job runs at most 3 tasks at once.** `nx.json` sets no `parallel`, so Nx runs 3. On a 4-vCPU runner, slow tasks hold those 3 slots. `commands:session-check`, a check that takes less than a second, finished 69–77 s into the cross-host and end-to-end jobs, because it waited for a slot.

- **The cross-host and end-to-end tests are 3–5× slower in CI.** After its builds, `cross-host-test` took 4m17s, against 47 s locally, and `e2e` took 2m31s, against 34 s. Nx doesn't show the output of a task that passes, so the run's log doesn't say why.

## Options, from most to least impactful

Each option is a changeset of its own, so that each can be measured on its own.

| Option                                                                                                                              | Likely saving                                                                         | Effort                | How sure                                    |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------- |
| [Persist Nx's cache between runs](#persist-nxs-cache-between-runs)                                                                  | 1–3 minutes off the run, on a push that changes few projects, and many runner minutes | Small                 | Fairly sure, though restoring it takes time |
| [Find out why the cross-host and end-to-end tests are slow in CI](#find-out-why-the-cross-host-and-end-to-end-tests-are-slow-in-ci) | Possibly 1–3 minutes off the run                                                      | Small, to investigate | Unknown until investigated                  |
| [Run the slowest jobs on larger runners](#run-the-slowest-jobs-on-larger-runners)                                                   | Perhaps 30–50% off CPU-bound jobs                                                     | Small                 | Unknown; costs money                        |
| [Cache container images, OpenTofu providers, and TFLint plugins](#cache-container-images-opentofu-providers-and-tflint-plugins)     | Up to 2 minutes off the infrastructure checks, and some time off four other jobs      | Medium                | Fairly sure                                 |
| [Run more tasks at once in the infrastructure checks](#run-more-tasks-at-once-in-the-infrastructure-checks)                         | Perhaps 1 minute off the infrastructure checks                                        | Small                 | Unsure; limited by memory                   |
| [Cache Playwright's browser](#cache-playwrights-browser)                                                                            | 10–20 s off the end-to-end and browser jobs                                           | Small                 | Fairly sure                                 |
| [Skip the .NET restore in jobs that don't build .NET](#skip-the-net-restore-in-jobs-that-dont-build-net)                            | 15–20 s off three jobs that are off the critical path                                 | Small                 | Fairly sure                                 |
| [Merge jobs that build the same .NET projects](#merge-jobs-that-build-the-same-net-projects)                                        | About 1–2 runner minutes for each pair merged; may lengthen the run                   | Small                 | Fairly sure                                 |
| [Install only the tools that CI needs](#install-only-the-tools-that-ci-needs)                                                       | 5–10 s per job                                                                        | Small                 | Fairly sure                                 |

> [!NOTE]
>
> The repository is private, so runner minutes count against the account's allowance. Saving runner minutes is worth something even where it doesn't shorten the run.

### Persist Nx's cache between runs

Save `.nx/cache` at the end of each job with `actions/cache`, and restore it at the start. The `build` targets that `@nx/dotnet` infers are cacheable, and declare their `bin` and `obj` folders as outputs, so a cache hit restores what the build would have made. So do `test`, `lint`, `typecheck`, `check-syntax`, `validate-links`, `tofu-check`, and `tflint`.

- **What it saves:** on a push that changes few projects, most of each .NET job's 41–109 s of building. It also skips the cacheable targets of projects that haven't changed. For example, a push that doesn't touch `infra/` would replay all 20 infrastructure tasks from the cache, rather than spend 239 s on them.
- **What it doesn't save:** the targets that aren't cacheable still run each time. These are `cross-host-test`, `e2e`, `database-test`, `smtp-test`, `image-test`, `package`, and `scan-image`. So this shortens the cross-host and end-to-end jobs only by their builds.
- **How:** key the cache by job and commit, such as `nx-${{ runner.os }}-${{ matrix.name }}-${{ github.sha }}`, and restore from the job's latest, with `restore-keys: nx-${{ runner.os }}-${{ matrix.name }}-`. Each job then keeps only the outputs of the tasks it runs.
- **Trade-offs:**
  - Restoring the cache takes time too. .NET's build output may make it hundreds of megabytes, which costs 5–15 s per job at the ~65 MB/s that the other caches restored at. Measure its size before relying on the estimate.
  - Each run adds a cache entry for each job. GitHub keeps 10 GB per repository, and evicts the oldest first, so the entries of old commits will push out one another. They needn't push out the npm, NuGet, and mise caches, which change only with their lockfiles, but watch for it.
  - GitHub scopes caches to branches. A pull request's run can read `main`'s caches, but `main` can't read a pull request's, so a pull request can't plant a cached result in `main`'s runs.
  - A cached `test` replays its earlier pass. That's sound only while each target's `inputs` name everything it reads, which is already what keeps local runs correct.
- **Alternative:** a self-hosted remote cache, such as in S3, which shares one cache between jobs, runs, and workstations. It's more work to set up and secure, and it isn't needed to start.

### Find out why the cross-host and end-to-end tests are slow in CI

These two jobs are the run's critical path, and their tests, not their builds, take most of their time. Find out where that time goes before choosing a fix.

- **First step:** run each job once with `--output-style=static`, or with `--verbose`, so that the log shows the tests' output and timings. Note when each container image is pulled, how long the AppHost takes to start, and how long each test takes.
- **Likely causes, unconfirmed:**
  - pulling the images that the AppHost starts, on a runner with none
  - starting the AppHost, and .NET's JIT compiling, on 4 vCPUs
- **Possible fixes, depending on what it finds:**
  - pull the images in a background step that runs while the builds do, so that the network and the CPU work at once
  - cache the images, as in [the next option but one](#cache-container-images-opentofu-providers-and-tflint-plugins)
  - run these two jobs on [larger runners](#run-the-slowest-jobs-on-larger-runners)

### Run the slowest jobs on larger runners

GitHub's larger runners have 8, 16, or more vCPUs. A matrix entry can choose its runner, such as with `runs-on: ${{ matrix.runner }}`, so only the slow jobs need one.

- **Candidates:** the cross-host, end-to-end, static checks, and infrastructure jobs, in that order.
- **What it saves:** the builds and the AppHost's startup are CPU-bound, so they'd likely take 30–50% less. Downloads won't get faster.
- **Trade-offs:** larger runners cost more per minute, and aren't included in a plan's free minutes. Persisting Nx's cache may make them unnecessary, so try that first.

### Cache container images, OpenTofu providers, and TFLint plugins

- **OpenTofu's providers:** `tofu-check` already keeps them in the `b2c-starter-tofu-providers` Podman volume, which a workstation keeps, and a runner doesn't. Mount a directory instead, in CI, and cache it with `actions/cache`, keyed by the hash of every `.terraform.lock.hcl`.
- **TFLint's ruleset:** `tflint` already mounts `$TFLINT_PLUGIN_CACHE` when it's set. Set it in CI to a directory that `actions/cache` keeps, keyed by `infra/.tflint.hcl`'s hash.
- **Container images:** save them with `podman save`, cache the archive, and `podman load` it at the start of a job. Each image is pinned by digest, so the key can be the list of digests. A large archive may take as long to restore as to pull, so measure it first, for one image.
- **What it saves:** most of the infrastructure checks' 239 s, on a push that changes `infra/`. It also saves the pulls in the container, image, cross-host, and end-to-end jobs.
- **Interaction:** with Nx's cache persisted, a push that doesn't change `infra/` won't run these targets at all, so this matters less.

### Run more tasks at once in the infrastructure checks

The infrastructure job's 20 tasks are mostly waiting on the network, so more than 3 at once would likely finish sooner. Pass `--parallel` to that job's `nx run-many`, such as with a `parallel` value in its matrix entry.

- **Risk:** each task runs a container. `session-check` asks a Podman machine for 4 GiB, because the OpenTofu checks ran out of memory in 2 GiB. GitHub's 4-vCPU runners have 16 GB, and run Podman without a virtual machine, so there's likely room. Try 5 or 6, and watch for failures.
- **Not for the other jobs:** their tasks are mostly CPU-bound, and 4 vCPUs are already busy.

### Cache Playwright's browser

Cache `~/.cache/ms-playwright`, keyed by Playwright's version in `package-lock.json`. `playwright install` then finds the browser, and skips downloading it.

- **What it saves:** in the browser tests job, `ui:browsers:ci` took about 25 s. `--with-deps` still installs the system packages with apt, so expect about 10–20 s off the end-to-end and browser jobs.

### Skip the .NET restore in jobs that don't build .NET

The browser tests, infrastructure checks, and security scans don't build .NET. Yet each restores the 493 MB NuGet cache, and runs `dotnet tool restore` and `dotnet restore`.

- **How:** give `mise deps-restore` a way to skip .NET, such as a flag, and set it in those jobs' matrix entries. Skip the NuGet cache step for them too.
- **What it saves:** 15–20 s for each of the three jobs. None is on the critical path, so this saves runner minutes, not the run's time.
- **Trade-off:** CI's setup moves slightly further from a workstation's.

### Merge jobs that build the same .NET projects

Each job pays 40–64 s of setup, and most rebuild the same .NET projects. Merging two jobs, such as fast tests and container tests, pays both once.

- **What it saves:** about 1–2 runner minutes for each pair merged.
- **Trade-off:** the merged job runs both groups' targets on one runner, so it may take longer than either did, which could lengthen the run. A failure is also harder to place, by its job's name.
- **To change:** the `check` job's matrix, in `.github/workflows/ci.yml`. A test in `tools/commands/src/nx-targets.test.ts` keeps the matrix's targets the same as `CI=true mise verify`'s, so it still passes, as long as no target is dropped.

### Install only the tools that CI needs

mise's cache holds every tool in `mise.toml`, such as `aws-cli`, which is about 200 MB unpacked. CI's checks seem not to need `aws-cli`, `sops`, or `gh`, since those serve the deploy workflow and the ops commands. mise-action's `install_args` can install only some tools.

- **What it saves:** about 5–10 s per job, from restoring a smaller cache.
- **Caveat:** by default, mise installs any missing tool that `mise.toml` pins before it runs a task. CI's Nx steps run `npx nx` directly, so they don't, but its `mise repo-wire` and `mise deps-restore` steps would install every tool left out, whatever the task needs, unless CI sets `MISE_TASK_RUN_AUTO_INSTALL=false`, or runs those steps' commands directly. No check that CI runs needs the tools left out: `ops-check`, which needs `aws`, runs only before ops targets, in the deploy workflow.

### Not recommended: cache node_modules

Caching `node_modules`, rather than `~/.npm`, would skip `npm ci`'s 9–18 s. But `node_modules` is about 600 MB, so restoring it would cost about as much. It would also give up `npm ci`'s guarantee that what's installed matches `package-lock.json`.

## How to measure a change

Compare each change with [the reference run](#the-reference-run).

- **Each job's time, and each step's:** in the run's page on GitHub, or with:

  ```sh
  gh api repos/{owner}/{repo}/actions/runs/<run id>/jobs
  ```

- **When each Nx task finished:** each `✔ nx run` line in a job's log has a timestamp. The run step's last lines give its cache hits, such as `Cache: 0/32 hit`, and its critical path.
- **Runner minutes:** GitHub rounds each job up to a whole minute, and bills the sum. The reference run billed 42.
- **Run it twice:** the cache restores in the reference run varied up to 2× between jobs, so one run can mislead. Run a change at least twice, once on a push that changes little, and once on one that changes much, if it caches anything.
