# The commands for working on the workstation, and on the repository as a whole.
# Each is a recipe in this one file, in a group for its stage. See CONTRIBUTING.md.

# Set in CI, where these commands fail rather than change a lockfile, and `verify`
# runs everything.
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
# why the workstation is about to ask for a password.

# Trusts the HTTPS development certificate, unless it already is. --quiet prints nothing if it is.
[group('machine and repository')]
[no-exit-message]
repo-wire *flags: (machine-check "--quiet")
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

# Starts Podman, selects the dev environment if none is selected, and signs in to AWS if you deploy, unless they're already done. It says how to set AWS_PROFILE, unless your shell has the right one. --quiet otherwise prints only what it changes.
[group('session')]
[no-exit-message]
session-up *flags: (machine-check "--quiet") start-podman select-environment sign-in-to-aws
    @[ "{{ flags }}" = --quiet ] || echo "==> The session is up"

# Failing to sign out doesn't stop this from stopping the Podman machine.

# Signs out of AWS, and stops the Podman machine, which ends the containers in it.
[group('session')]
[no-exit-message]
session-down:
    -@node tools/commands/src/aws-session.ts sign-out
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

# Never quiet when it selects one, since that decides what ops targets act on.
[private]
[no-exit-message]
select-environment:
    @node tools/commands/src/target-environment.ts select-default

# Only for a contributor with a workstation-config.yaml for the environment.
[private]
[no-exit-message]
sign-in-to-aws:
    @node tools/commands/src/aws-session.ts sign-in

# Brings dependencies up to date, after pulling or switching branches. --quiet prints nothing if they are.
[group('entry points')]
[no-exit-message]
catchup *flags: (deps-restore flags)

# Catches up, wires the repository, and starts the session. Run it after cloning, and at the start of each day.
[group('entry points')]
[no-exit-message]
prep: (catchup "--quiet") (repo-wire "--quiet") (session-up "--quiet")
    @echo "==> Ready"

# In CI, warnings are errors, and it adds what's slow, or needs containers. It
# also logs the browser's console, each request that fails, and when Vite
# pre-bundles dependencies, which reloads the page if it's partway through a run,
# in the output of the browser tests. Nx shows that output only for a task that fails, and a test file whose
# page never starts has no other way to say why.

# Runs every check and every fast test suite. Run it often. With CI=true, it runs everything CI runs, so run that before pushing.
[group('workflows')]
[no-exit-message]
verify: (deps-restore "--quiet")
    @{{ if ci != "" { "DEBUG=pw:browser,vite:deps VITEST_PW_DEBUG=1 " } else { "" } }}npx nx run-many -t check-syntax validate-links typecheck lint build test {{ if ci != "" { "story-test component-test database-test smtp-test cross-host-test e2e check-openapi check-generated image-test scan-image tofu-check tflint scan-secrets scan-dependencies -c ci" } else { "" } }}

# Fails on any link in the repository's Markdown to a file or heading in the repository that doesn't exist.
[group('workflows')]
[no-exit-message]
validate-links: (deps-restore "--quiet")
    @npx nx validate-links workspace

alias run := start

# Names the AppHost, rather than running every project's `start`, since it starts
# every other app and service itself, which `nx run-many -t start` would start twice.

# Starts every app and service, through the AppHost, reloading them when files change. --no-tui skips Nx's terminal UI, so that keys go straight to it.
[arg("tui", long="no-tui", value="--no-tui")]
[group('dev loop')]
[no-exit-message]
start tui="": (deps-restore "--quiet")
    @npx nx start app-host {{ tui }}

# Runs the DB seeder again, while `just start` runs, which reapplies the demo data, such as the demo users.
[group('dev loop')]
[no-exit-message]
db-seed: (deps-restore "--quiet")
    @node tools/commands/src/local-database.ts seed

# Starting the AppHost creates the databases, migrates them, and seeds them, so a
# reset is a start without the old volume.

# Deletes the local databases, once `just start` has stopped, then starts everything, which creates, migrates, and seeds them. --no-tui skips Nx's terminal UI.
[arg("tui", long="no-tui", value="--no-tui")]
[group('dev loop')]
[no-exit-message]
db-reset tui="": (deps-restore "--quiet")
    @node tools/commands/src/local-database.ts reset
    @npx nx start app-host {{ tui }}

# Shows the target environment.
[group('target environment')]
[no-exit-message]
env-show:
    @node tools/commands/src/target-environment.ts show

# Selects the target environment, in .env. It fails if its folder in envs/ doesn't exist, and says how to set AWS_PROFILE, unless your shell has the right one.
[group('target environment')]
[no-exit-message]
env-switch name:
    @node tools/commands/src/target-environment.ts switch {{ name }}

# Applies the named environment's hourly-charged configurations, each in its turn. OpenTofu asks before changing anything. Then roll out main.
[group('target environment')]
[no-exit-message]
env-up name:
    @node tools/commands/src/environment-up-down.ts up {{ name }}

# Destroys the named environment's hourly-charged configurations, each in its turn. OpenTofu asks before changing anything.
[group('target environment')]
[no-exit-message]
env-down name:
    @node tools/commands/src/environment-up-down.ts down {{ name }}

# Runs any OpenTofu command on a configuration, with the target environment's settings and secrets. To plan or apply one with a target, use Nx.
[group('target environment')]
[no-exit-message]
[positional-arguments]
tofu configuration *args:
    @node tools/commands/src/tofu.ts run "$@"

# Runs any AWS CLI command with AWS_PROFILE set to the target environment's AWS profile.
[group('target environment')]
[no-exit-message]
[positional-arguments]
aws *args:
    @node tools/commands/src/aws-command.ts "$@"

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
