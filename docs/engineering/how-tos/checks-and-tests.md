# Checks and tests

How to run each check and test suite on its own, and how to handle what a scanner finds. `mise check` runs the checks, `mise test` the test suites, and `mise verify` both, each adding the slow ones with `CI=true`, as [Common tasks](../../../CONTRIBUTING.md#common-tasks) describes.

## Type-check

```sh
nx typecheck workspace
```

This is performed as a part of `mise verify` and `CI=true mise verify`.

## Lint

```sh
nx lint workspace
```

This is performed as a part of `mise verify`.

Strict:

```sh
nx lint workspace --configuration ci
```

This is performed as a part of `CI=true mise verify`.

## Run a kind of test

Each kind of test is an Nx target, which you run by naming the project under test, whichever project holds its tests, so `nx test api` runs `api-tests`. `nx run-many -t <target>` runs every suite of that kind. It exits zero if no project has that target, so check that a mistyped name ran what you meant.

| Command                       | Runs                                                              | Checks first                  |
| ----------------------------- | ----------------------------------------------------------------- | ----------------------------- |
| `nx test <project>`           | Unit and component tests                                          | —                             |
| `nx story-test <project>`     | Stories, as tests in a browser, and browser tests                 | —                             |
| `nx component-test <project>` | A SPA's component tests, in a browser                             | —                             |
| `nx database-test <project>`  | Tests against a real database                                     | `check-session`               |
| `nx smtp-test <project>`      | Tests against a real SMTP server, Mailpit                         | `check-session`               |
| `nx image-test <project>`     | Image tests                                                       | `check-session`               |
| `nx smoke-test <project>`     | Smoke tests, against the deploy environment, or at `DEPLOYED_URL` | —                             |
| `nx cross-host-test app-host` | Cross-host tests                                                  | `check-host`, `check-session` |
| `nx e2e-test <project>`       | End-to-end tests, in a browser, through every host                | `check-host`, `check-session` |

These don't install dependencies, or start anything. If a check fails, it names the fix, such as `mise prep-session`. After pulling or switching branches, run `mise prep` first. The sections below say more about each kind.

## Run the unit and component tests

```sh
nx run-many -t test
nx test public-website
nx test api
nx test database
nx test identity
nx test email
```

These are performed as a part of `mise verify` and `CI=true mise verify`. In VS Code, the **Run and Debug** view has a configuration to debug each project's tests, and, for the public website, another for the test file open in the editor. To run or debug the test at the cursor, use the gutter icons from the Vitest extension, or from C# Dev Kit for .NET. C# Dev Kit's **Testing** view also runs or debugs a .NET test file.

With `-c ci`, as in `CI=true mise verify`, a .NET test project also writes its coverage, through [coverlet](https://github.com/coverlet-coverage/coverlet), as a Cobertura report in its `TestResults/` folder. Coverage is reported, not enforced.

```sh
nx test api -c ci
```

## Run the tests of the mise tasks' scripts

```sh
nx test commands
```

These are performed as a part of `mise verify` and `CI=true mise verify`. The tests replace the workstation with a fake, so they install nothing. In VS Code, the **commands: tests** configuration debugs them. To run or debug the test at the cursor, use the gutter icons from the Vitest extension.

## Run the SPAs' tests

```sh
nx test web-client-spa
nx component-test web-client-spa
nx component-test identity-spa
```

`test` is performed as a part of `mise verify` and `CI=true mise verify`. `component-test` is performed only as a part of `CI=true mise verify`, since it runs in a real browser, which `ui`'s `browsers` target installs. In VS Code, the **web-client-spa: tests**, **web-client-spa: component tests**, and **web-client-spa: tests in current file** configurations debug them, and the matching **identity-spa** ones debug the sign-in UI's. The sign-in UI has no unit tests yet, so it has no `test` target. To run or debug the test at the cursor, use the gutter icons from the Vitest extension.

In each SPA, a test, such as [react-compiler.test.tsx](../../../apps/web-client-spa/test/react-compiler.test.tsx), fails if React Compiler stops compiling the pages. `eslint-plugin-react-hooks` reports code that the compiler can't compile.

## Run the API's database tests

```sh
nx database-test api
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, since each test starts PostgreSQL in a container, through Testcontainers. It's never cached. If it can't find a Docker endpoint, see [One-time workstation setup](../../../CONTRIBUTING.md#one-time-workstation-setup). In VS Code, the **api: database tests** configuration debugs it. To run or debug the test at the cursor, use C# Dev Kit's gutter icons.

## Run the identity host's database tests

```sh
nx database-test identity
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, as the API's are. Each test class starts PostgreSQL in a container, migrates it, and hosts the identity host against it, with a test client registered. A test signs a browser in as a visitor does, with `IdentityDatabaseFixture.SignInAsync`, which enters the code from the email that the fixture kept, rather than sent. The fixture's `Clock` stands in for the host's, so that a test can advance it past a link's lifetime. In VS Code, the **identity: database tests** configuration debugs it.

## Run the email library's SMTP tests

```sh
nx smtp-test email
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, since each test class starts Mailpit in a container, through Testcontainers. Each sends an email as a host would, through `AddEmail`, then reads it back through [Mailpit's API](https://mailpit.axllent.org/docs/api-v1/), with [MailpitFixture](../../../libs/email-smtp-tests/MailpitFixture.cs). In VS Code, the **email: SMTP tests** configuration debugs it. What a caller gets when the server refuses an email, or doesn't answer, is tested without a container, in `nx test email`, against a stand-in server.

## Run the cross-host tests

```sh
nx cross-host-test app-host
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, since it starts the AppHost, and every host it runs, which takes several seconds. It's never cached, since a host it starts, such as the public website, may have changed without changing the test project's inputs. In VS Code, the **app-host: cross-host tests** configuration debugs it. To run or debug the test at the cursor, use C# Dev Kit's gutter icons.

The AppHost's `dev-cert` target, which it runs first, creates the HTTPS development certificate if it's missing, without trusting it. Kestrel needs the certificate for each host's `https` endpoint.

Starting the AppHost another way, such as with `mise start`, or the end-to-end tests, stops every other instance of it, including those of cross-host tests that are running, which then fail. The Aspire CLI, through which `dotnet run` starts the AppHost, does this. So start `mise start` before the cross-host tests, rather than while they run. `CI=true mise verify` runs the end-to-end tests alone, for the same reason.

## Run the end-to-end tests

```sh
nx e2e-test web-client
```

This is performed as a part of `CI=true mise verify`, but not `mise verify`, since it runs every host, and a browser. Its [Playwright](https://playwright.dev/docs/intro) tests, in [apps/web-client-e2e/](../../../apps/web-client-e2e), follow a visitor's journey through the hosts, as [sign-in.test.ts](../../../apps/web-client-e2e/src/sign-in.test.ts) does, from the homepage, through signing in at the identity host, and joining, to the web client's landing view, reading the email from Mailpit's API. They check each page they visit with axe, through `expectNoAccessibilityViolations`. Each signs in as an email that no other test uses, so that it needn't start from an empty database.

They use the system that `mise start` is running, if the web client answers, and otherwise start the AppHost themselves, as `mise start` does, with the same database volume, and stop it once they're done. So they run fastest beside `mise start`. They find each host at the port that the AppHost fixes for it, in [system.ts](../../../apps/web-client-e2e/src/support/system.ts): the homepage at `http://localhost:4321`, the web client at `https://localhost:7200`, and Mailpit at `http://localhost:8025`. They don't wait for the HTTPS development certificate to be trusted, since it isn't on Linux.

A failed test leaves a trace in `apps/web-client-e2e/test-results/`, which `npx playwright show-trace <path>` opens, and the page as axe or the assertion saw it, in `error-context.md`. In VS Code, the **web-client-e2e: end-to-end tests** and **web-client-e2e: end-to-end tests in current file** configurations debug them. To run or debug the test at the cursor, use the gutter icons from the Playwright extension.

They run in the browser that `ui`'s `browsers` target installs for the `playwright` package, so `@playwright/test` moves with it, at the same version, which [a test](../../../tools/commands/src/playwright-version-pins.test.ts) checks.

## Check formatting

```sh
npx prettier --check .
```

Formatting is performed automatically on commit.

## Format C# and MSBuild files

```sh
dotnet csharpier format .
```

CSharpier formats `.cs`, `.csproj`, `.props`, `.targets`, and `.slnx` files automatically on commit, as Prettier does the rest.

## Scan for secrets and vulnerable dependencies

```sh
nx scan-secrets workspace
nx scan-dependencies workspace
```

These are performed as a part of `CI=true mise verify`, and need Podman running.

- `scan-secrets` runs [gitleaks](https://github.com/gitleaks/gitleaks) over every commit in the local repository, so it catches a secret that was committed and later deleted. It doesn't scan uncommitted changes.
- `scan-dependencies` runs [OSV-Scanner](https://google.github.io/osv-scanner/) over every lockfile that git doesn't ignore.

Neither is cached, because what they check isn't only in the working tree: the git history, and the advisory database, which changes daily.

Each scanner's image is pinned by digest in [project.json](../../../project.json), and OSV-Scanner's again in the `scan-image` target's defaults, in [nx.json](../../../nx.json). To upgrade one, update its tag and digest together, everywhere.

## Handle a scanner's false positive

Never disable a scan. Instead, add an allowlist entry that states why the finding is safe to ignore, and have it reviewed like any other change.

- For gitleaks, add the finding's `Fingerprint`, from the scan's output, to `.gitleaksignore`, with a comment above it giving the reason. See [gitleaks' docs on `.gitleaksignore`](https://github.com/gitleaks/gitleaks#gitleaksignore).
- For OSV-Scanner, add an `[[IgnoredVulns]]` entry to [osv-scanner.toml](../../../osv-scanner.toml), with a `reason`, and an `ignoreUntil` date so it's reviewed again. See [OSV-Scanner's configuration docs](https://google.github.io/osv-scanner/configuration/).

> [!CAUTION]
> If gitleaks finds a real secret, revoke and replace the secret first. Deleting it from the repository, or even rewriting history, doesn't undo the leak.
