#!/usr/bin/env python3
"""Starts an app or service, or runs a kind of test, by the target's name.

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
from pathlib import Path
from typing import NamedTuple, Optional

REPOSITORY_ROOT: Path = Path(__file__).resolve().parents[2]


class Launch(NamedTuple):
    """A process to replace this one with."""

    arguments: tuple[str, ...]
    directory: str = "."
    environment: Mapping[str, str] = {}


class TestKind(NamedTuple):
    """The Nx target that runs a kind of test, and the project holding each target's."""

    nx_target: str
    projects: Mapping[str, str]


# What `run` starts, without a target. It starts every other app and service.
DEFAULT_APP: str = "app-host"

# A change that hot reload can't apply otherwise stops to ask whether to restart.
DOTNET_WATCH_ENVIRONMENT: Mapping[str, str] = {"DOTNET_WATCH_RESTART_ON_RUDE_EDIT": "1"}

# These bypass Nx, whose terminal UI would keep `dotnet watch` from reading keys,
# such as Ctrl+R to restart. Astro's dev server has no mode without hot reload.
APPS: Mapping[str, Launch] = {
    "api": Launch(
        ("dotnet", "watch", "--project", "apps/api/B2cStarter.Api.csproj"),
        environment=DOTNET_WATCH_ENVIRONMENT,
    ),
    "app-host": Launch(
        ("dotnet", "watch", "--project", "apps/app-host/B2cStarter.AppHost.csproj"),
        environment=DOTNET_WATCH_ENVIRONMENT,
    ),
    "public-website": Launch(
        ("npm", "run", "dev", "--workspace", "apps/public-website"),
    ),
}

# `--inspect` rather than `--inspect-brk`, since the pages' server-side code runs
# on each request, so there's no need to stop the server from starting.
DEBUGGABLE_APPS: Mapping[str, Launch] = {
    "public-website": Launch(
        (
            "node",
            "--inspect",
            "../../node_modules/astro/bin/astro.mjs",
            "dev",
            "--ignore-lock",
        ),
        directory="apps/public-website",
    ),
}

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
        launch = launch_for(parsed.command, parsed.target)
    except (UnknownTarget, NoShellDebugger) as error:
        print(error, file=sys.stderr)
        return 1

    # Replacing this process leaves Ctrl+C, and the exit code, to the command.
    os.chdir(REPOSITORY_ROOT / launch.directory)
    os.execvpe(
        launch.arguments[0], launch.arguments, {**os.environ, **launch.environment}
    )


def parse_arguments(arguments: Optional[Sequence[str]]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", choices=("run", "debug", *TEST_KINDS))
    parser.add_argument("target", nargs="?")
    return parser.parse_args(arguments)


def launch_for(command: str, target: Optional[str]) -> Launch:
    """Says what to run for a command and its target, if it has one."""
    if command == "run":
        return app_launch(target or DEFAULT_APP)
    if command == "debug":
        return debug_launch(required_target(target))
    return suite_launch(TEST_KINDS[command], command, target)


def app_launch(target: str) -> Launch:
    if target not in APPS:
        raise UnknownTarget(unknown_target_message("run", target, APPS))
    return APPS[target]


def debug_launch(target: str) -> Launch:
    if target not in APPS:
        raise UnknownTarget(unknown_target_message("debug", target, APPS))
    if target not in DEBUGGABLE_APPS:
        # A shell has no way to attach a .NET debugger without another tool, and
        # the editor's configuration already does.
        raise NoShellDebugger(
            f"`just debug {target}` can't attach a debugger from a shell. In VS "
            f"Code's Run and Debug view, start the {target} configuration."
        )
    return DEBUGGABLE_APPS[target]


def required_target(target: Optional[str]) -> str:
    # The recipe requires it too, so this keeps calls that bypass just from
    # debugging nothing.
    if target is None:
        raise UnknownTarget(f"`just debug` needs a target: {', '.join(sorted(APPS))}.")
    return target


def suite_launch(kind: TestKind, command: str, target: Optional[str]) -> Launch:
    # Static output prints each suite's results, which Nx otherwise hides when
    # they pass, and doesn't interleave suites that run at once.
    output_style = "--output-style=static"
    if target is None:
        return Launch(("npx", "nx", "run-many", "-t", kind.nx_target, output_style))
    if target not in kind.projects:
        raise UnknownTarget(unknown_target_message(command, target, kind.projects))
    return Launch(
        ("npx", "nx", "run", f"{kind.projects[target]}:{kind.nx_target}", output_style)
    )


def unknown_target_message(
    command: str, target: str, targets: Mapping[str, object]
) -> str:
    return (
        f"`just {command}` has no target named {target}. "
        f"Its targets are: {', '.join(sorted(targets))}."
    )


if __name__ == "__main__":
    sys.exit(main())
