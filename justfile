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

# These pass --output-style=stream, since Nx's terminal UI holds a long-running
# target's keys, such as Ctrl+R in `dotnet watch`, until you press `i`.

# Starts an app or service, reloading it when files change. Without a target, starts them all, through the AppHost.
[no-exit-message]
run target="": (deps::restore "--quiet")
    @npx nx {{ if target == "" { "run-many -t start" } else { "run " + target + ":dev" } }} --output-style=stream

# Starts an app or service to debug, or says how to debug it in VS Code.
[no-exit-message]
debug target: (deps::restore "--quiet")
    @npx nx run {{ target }}:debug --output-style=stream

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
