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

# Starts an app or service, reloading it when files change. Without a target, starts them all.
[no-exit-message]
run target="": (deps::restore "--quiet")
    @commands/dev_loop/dev_loop.py run {{ target }}

# Starts an app or service to debug: public-website here, or api and app-host in VS Code.
[no-exit-message]
debug target: (deps::restore "--quiet")
    @commands/dev_loop/dev_loop.py debug {{ target }}

alias test := unit-test

# Runs a target's fast tests. Without a target, runs them all.
[no-exit-message]
unit-test target="": (deps::restore "--quiet")
    @commands/dev_loop/dev_loop.py unit-test {{ target }}

# Builds a target's image, then runs and tests it. Without a target, tests them all.
[no-exit-message]
image-test target="": (deps::restore "--quiet") (session::up "--quiet")
    @commands/dev_loop/dev_loop.py image-test {{ target }}

# Tests a target's deployment, at DEPLOYED_URL. Without a target, tests them all.
[no-exit-message]
smoke-test target="": (deps::restore "--quiet")
    @commands/dev_loop/dev_loop.py smoke-test {{ target }}

# Starts the AppHost, and every host it runs, then tests across them.
[no-exit-message]
cross-host-test target="": (deps::restore "--quiet")
    @commands/dev_loop/dev_loop.py cross-host-test {{ target }}
