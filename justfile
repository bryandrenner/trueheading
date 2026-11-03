# The commands for working on the workstation, and on the repository as a whole.
# Each is a recipe in this one file, in a group for its stage. See CONTRIBUTING.md.

# Set in CI, where these commands fail rather than change a lockfile.
ci := env("CI", "")

# Lists the commands.
[private]
default:
    @just --list --unsorted

# Reports what this workstation lacks, changing nothing. --quiet prints only that.
[group('machine and repository')]
[no-exit-message]
machine-check *flags:
    @node tools/commands/src/machine-check.ts {{ flags }}

# Failing to trust the certificate is only a warning, since everything still
# runs, and the browser warns about the dashboard. Trust also varies by Linux
# distribution, and only macOS is tested. --trust is never quiet, since it says
# why the workstation is about to ask for a password. An existing config/local.json
# is the contributor's, so this never changes one, and its message isn't quiet,
# since it's a change.

# Creates config/local.json, and trusts the HTTPS development certificate, unless they're already done. --quiet prints nothing if they are.
[group('machine and repository')]
[no-exit-message]
repo-wire *flags: (machine-check "--quiet")
    @[ -e config/local.json ] \
        || { echo '{ "$schema": "./local.schema.json" }' > config/local.json; echo "==> Created config/local.json, for your local settings"; }
    @dotnet dev-certs https --check --trust {{ flags }} \
        || dotnet dev-certs https --trust \
        || echo "Warning: The HTTPS development certificate isn't trusted, so the browser warns about the Aspire dashboard. See One-time workstation setup, in CONTRIBUTING.md." >&2

# npm comes first, since it fails early if the active Node is incompatible with
# package.json's `engines`, because .npmrc sets `engine-strict`. It does so even
# when the packages are already up to date, and before it changes anything.

# Installs what the lockfiles record. --quiet prints nothing if it's already installed.
[group('dependencies')]
[no-exit-message]
deps-restore *flags: (machine-check "--quiet")
    @npm {{ if ci != "" { "ci" } else { "install" } }} --no-audit --no-fund {{ if flags == "--quiet" { ">/dev/null" } else { "" } }}
    @dotnet tool restore {{ if flags == "--quiet" { ">/dev/null" } else { "" } }}
    @dotnet restore B2cStarter.slnx {{ if ci != "" { "--locked-mode" } else { "" } }} {{ if flags == "--quiet" { "--verbosity quiet" } else { "" } }}

# Every step runs whatever the one before it found, since this only reports.
# `nx scan-dependencies workspace` is what fails CI on an advisory.

# Reports security advisories and outdated dependencies, changing nothing.
[group('dependencies')]
[no-exit-message]
deps-audit: (deps-restore "--quiet")
    -@npm audit
    -@npm outdated
    -@dotnet list B2cStarter.slnx package --vulnerable --include-transitive
    -@dotnet list B2cStarter.slnx package --outdated

# Stays within what's allowed: `npm update` follows each range in package.json,
# and leaves exact versions alone, such as Nx's, which moves only through `nx
# migrate`. .NET has no ranges in use, and no command to stay within a major
# version, so a script does that. To move past any of this, such as to a new major
# version, change the version by hand, as CONTRIBUTING.md describes.

# Upgrades dependencies to the latest within their allowed ranges, and updates the lockfiles. Review what changed in git.
[group('dependencies')]
[no-exit-message]
deps-upgrade: (deps-restore "--quiet")
    @npm update --no-audit --no-fund
    @node tools/commands/src/dotnet-deps-upgrade.ts

# Starts Podman and signs in to AWS, unless they already are. --quiet prints nothing if they are.
[group('session')]
[no-exit-message]
session-up *flags: (machine-check "--quiet") start-podman sign-in-to-aws
    @[ "{{ flags }}" = --quiet ] || echo "==> The session is up"

# Stops the Podman machine, which ends the containers in it.
[group('session')]
[no-exit-message]
session-down:
    @[ "$(uname)" != Darwin ] \
        || ! podman --version | grep -q '^podman' \
        || [ "$(podman machine inspect --format '{{{{.State}}')" != running ] \
        || podman machine stop

# On Linux, Podman runs containers without a virtual machine, and Docker Engine,
# through a `podman` symlink, has none either.
[private]
[no-exit-message]
start-podman:
    @[ "$(uname)" != Darwin ] \
        || ! podman --version | grep -q '^podman' \
        || [ "$(podman machine inspect --format '{{{{.State}}')" = running ] \
        || { echo "==> Starting the Podman machine"; podman machine start --quiet; }

# Only operators have this profile, so it's not a problem to be without it. See
# docs/bootstrap.md.
[private]
[no-exit-message]
sign-in-to-aws:
    @! aws configure list-profiles | grep -qx b2c-starter-dev \
        || aws sts get-caller-identity --profile b2c-starter-dev >/dev/null 2>&1 \
        || aws sso login --sso-session b2c-starter

# Brings dependencies up to date, after pulling or switching branches. --quiet prints nothing if they are.
[group('entry points')]
[no-exit-message]
catchup *flags: (deps-restore flags)

# Catches up, wires the repository, and starts the session. Run it after cloning, and at the start of each day.
[group('entry points')]
[no-exit-message]
prep: (catchup "--quiet") (repo-wire "--quiet") (session-up "--quiet")
    @echo "==> Ready"

alias lint := check

# `build` is in both `types` and `lint`, since .NET's compiler and analyzers run
# only as part of a build. --output-style=static prints each task's warnings,
# which Nx otherwise hides when a task passes.

# Reports syntax errors, type errors, and static analysis violations. A scope checks only syntax, types, or lint.
[arg("scope", pattern="|syntax|types|lint")]
[group('workflows')]
[no-exit-message]
check scope="": (deps-restore "--quiet")
    @npx nx run-many -t {{ if scope == "syntax" { "check-syntax" } else if scope == "types" { "typecheck build" } else if scope == "lint" { "lint build" } else { "check-syntax typecheck lint build" } }} --output-style=static

# One Nx run, rather than `check` then `unit-test`, gives one terminal UI. Its
# targets are `check`'s, plus `test`.

# Runs every check and every fast test suite. Run it before pushing.
[group('workflows')]
[no-exit-message]
verify: (deps-restore "--quiet")
    @npx nx run-many -t check-syntax typecheck lint build test

alias start := run
alias dev := run

# Starts an app or service, reloading it when files change. Without a target, starts them all, through the AppHost. --no-tui skips Nx's terminal UI, so that keys go straight to it.
[arg("tui", long="no-tui", value="--no-tui")]
[group('dev loop')]
[no-exit-message]
run target="" tui="": (deps-restore "--quiet")
    @npx nx {{ if target == "" { "run-many -t start" } else { "run " + target + ":dev" } }} {{ tui }}

# Starts an app or service to debug, or says how to debug it in VS Code.
[group('dev loop')]
[no-exit-message]
debug target: (deps-restore "--quiet")
    @npx nx run {{ target }}:debug

alias test := unit-test

# Runs a target's fast tests. Without a target, runs them all.
[group('dev loop')]
[no-exit-message]
unit-test target="": (deps-restore "--quiet")
    @commands/dev_loop/run_suite.py test {{ target }}

# Builds a target's image, then runs and tests it. Without a target, tests them all.
[group('dev loop')]
[no-exit-message]
image-test target="": (deps-restore "--quiet") (session-up "--quiet")
    @commands/dev_loop/run_suite.py image-test {{ target }}

# Tests a target's deployment, at DEPLOYED_URL. Without a target, tests them all.
[group('dev loop')]
[no-exit-message]
smoke-test target="": (deps-restore "--quiet")
    @commands/dev_loop/run_suite.py smoke-test {{ target }}

# Starts the AppHost, and every host it runs, then tests across them.
[group('dev loop')]
[no-exit-message]
cross-host-test target="": (deps-restore "--quiet")
    @commands/dev_loop/run_suite.py cross-host-test {{ target }}

# Runs a target's end-to-end tests. Without a target, runs them all.
[group('dev loop')]
[no-exit-message]
e2e-test target="": (deps-restore "--quiet")
    @commands/dev_loop/run_suite.py e2e-test {{ target }}

# Nx trusts NX_WORKSPACE_ROOT_PATH over its working directory, and a shell can
# inherit that from a process that Nx started, so setting it here keeps this from
# deleting another checkout's output. It has no prerequisites, so that a failing
# restore, which this could fix, can't stop it. --no-install makes it fail if Nx
# isn't installed, rather than have npx download Nx.

# Deletes build output, through each project's `clean` Nx target, and clears caches.
[group('cleanup')]
[no-exit-message]
clean:
    @NX_WORKSPACE_ROOT_PATH="{{ justfile_directory() }}" npx --no-install nx run-many -t clean --output-style=static
    @NX_WORKSPACE_ROOT_PATH="{{ justfile_directory() }}" npx --no-install nx reset
