# The commands for working in this repository, which run with just. Each group
# of commands is a module in commands/, so `just machine check` is the `check`
# recipe in commands/machine/mod.just. See CONTRIBUTING.md.

mod machine 'commands/machine'
mod repo 'commands/repo'

# Lists the commands.
[private]
default:
    @just --list --list-submodules
