# The commands for working in this repository, which run with just. Each group
# of commands is a module in commands/, so `just machine check` is the `check`
# recipe in commands/machine/mod.just. See CONTRIBUTING.md.

mod deps 'commands/deps'
mod machine 'commands/machine'
mod repo 'commands/repo'
mod session 'commands/session'

# Lists the commands.
[private]
default:
    @just --list --list-submodules

# Brings dependencies up to date, after pulling or switching branches. --quiet prints nothing if they are.
[no-exit-message]
catchup *flags: (deps::restore flags)

# Catches up, wires the repository, and starts the session. Run it after cloning, and at the start of each day.
[no-exit-message]
prep: (catchup "--quiet") (repo::wire "--quiet") (session::up "--quiet")
    @echo "==> Ready"

alias start := run
alias dev := run

# Starts an app or service, reloading it when files change. Without a target, starts them all, through the AppHost. --no-tui skips Nx's terminal UI, so that keys go straight to it.
[arg("tui", long="no-tui", value="--no-tui")]
[no-exit-message]
run target="" tui="": (deps::restore "--quiet")
    @npx nx {{ if target == "" { "run-many -t start" } else { "run " + target + ":dev" } }} {{ tui }}

# Starts an app or service to debug, or says how to debug it in VS Code.
[no-exit-message]
debug target: (deps::restore "--quiet")
    @npx nx run {{ target }}:debug

alias test := unit-test

# Runs a target's fast tests. Without a target, runs them all.
[no-exit-message]
unit-test target="": (deps::restore "--quiet")
    @commands/dev_loop/run_suite.py test {{ target }}

# Builds a target's image, then runs and tests it. Without a target, tests them all.
[no-exit-message]
image-test target="": (deps::restore "--quiet") (session::up "--quiet")
    @commands/dev_loop/run_suite.py image-test {{ target }}

# Tests a target's deployment, at DEPLOYED_URL. Without a target, tests them all.
[no-exit-message]
smoke-test target="": (deps::restore "--quiet")
    @commands/dev_loop/run_suite.py smoke-test {{ target }}

# Starts the AppHost, and every host it runs, then tests across them.
[no-exit-message]
cross-host-test target="": (deps::restore "--quiet")
    @commands/dev_loop/run_suite.py cross-host-test {{ target }}

# Runs a target's end-to-end tests. Without a target, runs them all.
[no-exit-message]
e2e-test target="": (deps::restore "--quiet")
    @commands/dev_loop/run_suite.py e2e-test {{ target }}

alias lint := check

# `build` is in both `types` and `lint`, since .NET's compiler and analyzers run
# only as part of a build. --output-style=static prints each task's warnings,
# which Nx otherwise hides when a task passes.

# Reports syntax errors, type errors, and static analysis violations. A scope checks only syntax, types, or lint.
[arg("scope", pattern="|syntax|types|lint")]
[no-exit-message]
check scope="": (deps::restore "--quiet")
    @npx nx run-many -t {{ if scope == "syntax" { "check-syntax" } else if scope == "types" { "typecheck build" } else if scope == "lint" { "lint build" } else { "check-syntax typecheck lint build" } }} --output-style=static

# One Nx run, rather than `check` then `unit-test`, gives one terminal UI. Its
# targets are `check`'s, plus `test`.

# Runs every check and every fast test suite. Run it before pushing.
[no-exit-message]
verify: (deps::restore "--quiet")
    @npx nx run-many -t check-syntax typecheck lint build test

# Nx trusts NX_WORKSPACE_ROOT_PATH over its working directory, and a shell can
# inherit that from a process that Nx started, so setting it here keeps this from
# deleting another checkout's output. It has no prerequisites, so that a failing
# restore, which this could fix, can't stop it. --no-install makes it fail if Nx
# isn't installed, rather than have npx download Nx.

# Deletes build output, through each project's `clean` Nx target, and clears caches.
[no-exit-message]
clean:
    @NX_WORKSPACE_ROOT_PATH="{{ justfile_directory() }}" npx --no-install nx run-many -t clean --output-style=static
    @NX_WORKSPACE_ROOT_PATH="{{ justfile_directory() }}" npx --no-install nx reset
