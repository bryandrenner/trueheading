#!/usr/bin/env python3
"""Starts an app or service, or runs a kind of test, through Nx, by the target's name.

A target is what a contributor calls a project, such as `api`, whichever project
holds its tests. Each recipe's prerequisites have already run `just machine
check`, so this needn't check the version of Python, as check.py does.

Usage, through the root justfile:

    just run [target]
    just debug <target>
    just unit-test [target]
    just image-test [target]
    just smoke-test [target]
    just cross-host-test [target]
"""

import argparse
import os
import sys
from collections.abc import Mapping, Sequence
from typing import NamedTuple, Optional

# Nx's terminal UI holds a long-running target's keys, such as Ctrl+R in `dotnet
# watch`, until the contributor presses `i`.
LONG_RUNNING_OUTPUT: str = "--output-style=stream"

# Prints each suite's results, which Nx otherwise hides when they pass, and
# doesn't interleave suites that run at once.
TEST_OUTPUT: str = "--output-style=static"

# Only the AppHost has a `start` target, which a test enforces. It starts every
# other host, so a `start` target on one of them would start that host twice.
START_EVERYTHING: tuple[str, ...] = (
    "npx",
    "nx",
    "run-many",
    "-t",
    "start",
    LONG_RUNNING_OUTPUT,
)

# The Nx task that starts each app or service, reloading it when files change.
# Astro's dev server has no mode without hot reload.
APP_TASKS: Mapping[str, str] = {
    "api": "api:watch",
    "app-host": "app-host:start",
    "public-website": "public-website:dev",
}

# The Nx task that starts each app or service that a shell can debug.
DEBUG_TASKS: Mapping[str, str] = {"public-website": "public-website:debug"}


class TestKind(NamedTuple):
    """The Nx target that runs a kind of test, and the project holding each target's."""

    nx_target: str
    projects: Mapping[str, str]


# Each is a recipe in the root justfile. `unit-test` includes the .NET hosts'
# component tests, which are in the same Nx target, and are as fast.
TEST_KINDS: Mapping[str, TestKind] = {
    "unit-test": TestKind(
        "test",
        {
            "api": "api-tests",
            "commands": "commands",
            "public-website": "public-website",
            "service-defaults": "service-defaults-tests",
        },
    ),
    "image-test": TestKind(
        "test-image",
        {"api": "api-image-tests", "public-website": "public-website"},
    ),
    "smoke-test": TestKind("smoke-test", {"public-website": "public-website"}),
    "cross-host-test": TestKind("test-hosts", {"app-host": "app-host-tests"}),
}


class UnknownTarget(Exception):
    """The command has no such target."""


class NoShellDebugger(Exception):
    """The target can be debugged only in an editor."""


def main(arguments: Optional[Sequence[str]] = None) -> int:
    """Replaces this process with the command's, or returns an exit code if it can't."""
    parsed = parse_arguments(arguments)
    try:
        command = command_for(parsed.command, parsed.target)
    except (UnknownTarget, NoShellDebugger) as error:
        print(error, file=sys.stderr)
        return 1

    # Replacing this process leaves Ctrl+C, and the exit code, to the command.
    os.execvp(command[0], command)


def parse_arguments(arguments: Optional[Sequence[str]]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", choices=("run", "debug", *TEST_KINDS))
    parser.add_argument("target", nargs="?")
    return parser.parse_args(arguments)


def command_for(command: str, target: Optional[str]) -> tuple[str, ...]:
    """Says what to run for a command and its target, if it has one."""
    if command == "run":
        return START_EVERYTHING if target is None else app_command(target)
    if command == "debug":
        return debug_command(required_target(target))
    return suite_command(TEST_KINDS[command], command, target)


def app_command(target: str) -> tuple[str, ...]:
    if target not in APP_TASKS:
        raise UnknownTarget(unknown_target_message("run", target, APP_TASKS))
    return ("npx", "nx", "run", APP_TASKS[target], LONG_RUNNING_OUTPUT)


def debug_command(target: str) -> tuple[str, ...]:
    if target not in APP_TASKS:
        raise UnknownTarget(unknown_target_message("debug", target, APP_TASKS))
    if target not in DEBUG_TASKS:
        # A shell has no way to attach a .NET debugger without another tool, and
        # the editor's configuration already does.
        raise NoShellDebugger(
            f"`just debug {target}` can't attach a debugger from a shell. In VS "
            f"Code's Run and Debug view, start the {target} configuration."
        )
    return ("npx", "nx", "run", DEBUG_TASKS[target], LONG_RUNNING_OUTPUT)


def required_target(target: Optional[str]) -> str:
    # The recipe requires it too, so this keeps calls that bypass just from
    # debugging nothing.
    if target is None:
        raise UnknownTarget(
            f"`just debug` needs a target: {', '.join(sorted(APP_TASKS))}."
        )
    return target


def suite_command(
    kind: TestKind, command: str, target: Optional[str]
) -> tuple[str, ...]:
    if target is None:
        return ("npx", "nx", "run-many", "-t", kind.nx_target, TEST_OUTPUT)
    if target not in kind.projects:
        raise UnknownTarget(unknown_target_message(command, target, kind.projects))
    return ("npx", "nx", "run", f"{kind.projects[target]}:{kind.nx_target}", TEST_OUTPUT)


def unknown_target_message(
    command: str, target: str, targets: Mapping[str, object]
) -> str:
    return (
        f"`just {command}` has no target named {target}. "
        f"Its targets are: {', '.join(sorted(targets))}."
    )


if __name__ == "__main__":
    sys.exit(main())
