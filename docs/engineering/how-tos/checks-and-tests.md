# Checks and tests

How to run one check or test suite, check an image, and handle what a scanner finds. [Conventions](../conventions.md#tests) says where each kind of test lives.

## Run one check or suite

```sh
nx <target> <project>
nx run-many -t <target>
```

Name the test project, rather than the project under test: `nx test api-tests`, not `nx test api`. A deployable's `image-test` is the exception, which runs on the deployable, as in `nx image-test api`. `nx run-many` exits zero if no project has the target, so check that a mistyped name ran what you meant. These install and start nothing. If a prerequisite isn't ready, such as Podman, the target names the fix.

The `[vars]` in [mise.toml](../../../mise.toml) say which targets `mise verify` runs, and which only `CI=true mise verify` runs.

| Target                                                                             | Checks                                                                                                                                                                                                                                                                                                               | Needs              |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `check-syntax workspace`                                                           | That every file parses, through Prettier, `tofu fmt`, CSharpier, and Bash. Formatting aside.                                                                                                                                                                                                                         |                    |
| `check-dependency-exceptions workspace`                                            | That each npm override and NuGet transitive pin is recorded, and that it, and each vulnerability that OSV-Scanner ignores, has a reason and a review date. See [Override or pin a dependency](dependencies.md#override-or-pin-a-dependency).                                                                         |                    |
| `validate-links workspace`                                                         | That every Markdown link to a file or heading in the repository resolves. It skips external URLs.                                                                                                                                                                                                                    | An `origin` remote |
| `typecheck`, `build`                                                               | Types in TypeScript, Astro, and C#, and .NET's analyzers                                                                                                                                                                                                                                                             |                    |
| `lint workspace`                                                                   | ESLint's rules                                                                                                                                                                                                                                                                                                       |                    |
| `test`                                                                             | Unit and component tests                                                                                                                                                                                                                                                                                             |                    |
| `story-test ui`                                                                    | Each UI story, as a test                                                                                                                                                                                                                                                                                             | A browser          |
| `component-test <spa>`                                                             | A SPA's component tests                                                                                                                                                                                                                                                                                              | A browser          |
| `database-test <test project>`                                                     | Tests against PostgreSQL                                                                                                                                                                                                                                                                                             | Podman             |
| `smtp-test email-smtp-tests`                                                       | Tests against Mailpit                                                                                                                                                                                                                                                                                                | Podman             |
| `image-test <deployable>`                                                          | Tests of a deployable's image                                                                                                                                                                                                                                                                                        | Podman             |
| `cross-host-test app-host-tests`                                                   | Tests across hosts, through the AppHost                                                                                                                                                                                                                                                                              | Podman             |
| `e2e-test web-client-e2e`                                                          | End-to-end tests, in a browser, through every host                                                                                                                                                                                                                                                                   | Podman, a browser  |
| `check-openapi api`, `check-generated api-client`                                  | That the generated API documents and clients are committed. See [Change the API's contract](local-development.md#change-the-apis-contract).                                                                                                                                                                          |                    |
| `tofu-check`, `tflint`                                                             | The OpenTofu configurations                                                                                                                                                                                                                                                                                          | Podman             |
| `scan-secrets workspace`, `scan-dependencies workspace`, `scan-image <deployable>` | Secrets, and vulnerable dependencies                                                                                                                                                                                                                                                                                 | Podman             |
| `check-dependency-reviews workspace`                                               | That no npm override, NuGet transitive pin, or vulnerability that OSV-Scanner ignores is past its review date. It isn't cached, since the date changes outside the working tree. See [Review an override, a pin, or an ignored vulnerability](dependencies.md#review-an-override-a-pin-or-an-ignored-vulnerability). |                    |

`ui`'s `browsers` target installs the browser, through Playwright, the first time a target needs it.

With `-c ci`, as `CI=true mise verify` runs them, warnings fail, and the .NET tests write their coverage, as a Cobertura report in each test project's `TestResults/` folder. Coverage is reported, not enforced. To print the warnings that Nx hides when a task passes, add `--output-style=static`.

## Run one test

Nx passes what follows `--` to the test runner, so add the runner's filter there.

| Tests                                       | Runner     | Example                                                                           |
| ------------------------------------------- | ---------- | --------------------------------------------------------------------------------- |
| .NET, of every kind                         | xUnit      | `nx test api-tests -- --filter-method "*.UnknownRoute_GetsANotFoundProblem"`      |
| TypeScript unit, component, and story tests | Vitest     | `nx component-test web-client-spa -- not-found-page -t "links to the home page"`  |
| End-to-end tests                            | Playwright | `nx e2e-test web-client-e2e -- sign-in.test.ts -g "with the code from the email"` |

- xUnit's `--filter-method` matches the method's full name, with its namespace and class, so start the pattern with `*.`. `--filter-class` runs a class. See [xUnit's options for Microsoft Testing Platform](https://xunit.net/docs/getting-started/v3/microsoft-testing-platform).
- Vitest runs the files whose paths contain the first argument, and of those, the tests whose names, with their `describe` blocks, match `-t`. See [Vitest's test filtering](https://vitest.dev/guide/filtering).
- Playwright runs the tests in the file whose titles match `-g`. To check what a filter selects without running it, add `--list`. See [Playwright's Run specific tests](https://playwright.dev/docs/running-tests#run-specific-tests).

## Debug a test

In VS Code's **Run and Debug** view, each suite has a configuration named for its project and kind, such as **api: database tests**, and some have another for the test file open in the editor. To run or debug the test at the cursor, use the gutter icons from the Vitest, Playwright, or C# Dev Kit extension.

## Run the cross-host and end-to-end tests

```sh
nx cross-host-test app-host-tests
nx e2e-test web-client-e2e
```

Each starts the AppHost, which stops any other AppHost that's running, including another suite's. So start `mise start` before these, rather than while they run. The end-to-end tests use the system that `mise start` runs, if it answers, so they run fastest beside it.

A failed end-to-end test leaves a trace in `apps/web-client-e2e/test-results/`, which `playwright show-trace <path>` opens, and the page as the test saw it, in `error-context.md`.

## Diagnose a browser test failure

When a browser test fails, such as with "The iframe … did not become ready", its output shows:

- the browser's console, on lines with `INFO:CONSOLE`
- each request that failed, on lines starting with `[PW Error]`
- when Vite pre-bundled dependencies, which reloads the page partway through a run, on lines with `vite:deps`

`CI=true` turns these on. To see them for one target, set the same variables, such as `DEBUG=pw:browser,vite:deps VITEST_PW_DEBUG=1 nx story-test ui`. A failed request with `net::ERR_NETWORK_CHANGED` means that Chromium saw the machine's network change. In CI, a group's "Show network changes" step lists each change to the runner's network, with its time.

## Check a deployable's image

```sh
nx package api
nx image-test api
nx scan-image api
```

Each deployable but the DB seeder has these targets.

- `package` builds the image, tagged with the full SHA of `HEAD`. It includes uncommitted changes, though the tag doesn't say so.
- `image-test` runs the image, and tests it, such as that it runs as a non-root user.
- `scan-image` runs [OSV-Scanner](https://google.github.io/osv-scanner/) over the packages in the image.

To run an image yourself, and browse to `http://localhost:8080`:

```sh
podman run --rm --publish 8080:8080 b2c-starter-public-website:$(git rev-parse HEAD)
```

A .NET host's image refuses to start without each setting it requires, and names the one that's missing. Each base image is pinned by tag and digest, in the public website's `Containerfile`, and in `ContainerBaseImage`, in each .NET deployable's project file.

## Scan for secrets and vulnerable dependencies

```sh
nx scan-secrets workspace
nx scan-dependencies workspace
```

- `scan-secrets` runs [gitleaks](https://github.com/gitleaks/gitleaks) over every commit, so it catches a secret that was committed, then deleted. It doesn't scan uncommitted changes.
- `scan-dependencies` runs [OSV-Scanner](https://google.github.io/osv-scanner/) over every lockfile.

Neither is cached, since the history and the advisory database change outside the working tree. Each scanner's image is pinned by digest in [project.json](../../../project.json), and OSV-Scanner's again in the `scan-image` target's defaults, in [nx.json](../../../nx.json), so update them together.

## Handle a scanner's false positive

Never disable a scan. Instead, add an allowlist entry that says why the finding is safe to ignore, and have it reviewed like any other change.

- For gitleaks, add the finding's `Fingerprint` to `.gitleaksignore`, with a comment above it giving the reason. See [gitleaks' docs](https://github.com/gitleaks/gitleaks#gitleaksignore).
- For OSV-Scanner, add an `[[IgnoredVulns]]` entry to [osv-scanner.toml](../../../osv-scanner.toml), with a `reason`, and an `ignoreUntil` date, such as a month ahead, so that it's reviewed again. `nx check-dependency-reviews workspace`, which `CI=true mise verify` runs beside the scans, fails once the date arrives. See [OSV-Scanner's docs](https://google.github.io/osv-scanner/configuration/).

> [!CAUTION]
>
> If gitleaks finds a real secret, revoke and replace it first. Deleting it from the repository, or even rewriting history, doesn't undo the leak.
