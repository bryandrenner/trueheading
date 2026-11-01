#!/usr/bin/env python3
"""Runs a kind of test through Nx, and fails if no project has that kind of test.

`nx run-many` exits 0 when it finds nothing to run, so a mistyped target would
otherwise look like a passing test run.

A target is named for what's tested, whichever project holds its tests, so a
project needn't be registered here, as long as it follows the naming convention.
See CONTRIBUTING.md. Each recipe's prerequisites have already run `just machine
check`, so this needn't check the version of Python, as check.py does.

Usage, through the root justfile:

    just unit-test [target]
    just image-test [target]
"""

import argparse
import json
import os
import shlex
import subprocess
import sys
from collections.abc import Sequence
from typing import Optional

# Where a target's tests can be, by the suffix of the project's name.
SUITE_SUFFIXES: tuple[str, ...] = ("", "-tests", "-image-tests", "-e2e-tests")

# Prints each suite's results, which Nx otherwise hides when they pass, and
# doesn't interleave suites that run at once.
OUTPUT_STYLE: str = "--output-style=static"


def main(arguments: Optional[Sequence[str]] = None) -> int:
    """Replaces this process with Nx, or returns an exit code if there's nothing to run."""
    parsed = parse_arguments(arguments)
    projects = () if parsed.target is None else suite_projects(parsed.target)
    try:
        if not projects_with_target(parsed.nx_target, projects):
            print(
                no_suites_message(parsed.nx_target, parsed.target, projects),
                file=sys.stderr,
            )
            return 1
    except subprocess.CalledProcessError as error:
        print(f"This command failed: {shlex.join(error.cmd)}", file=sys.stderr)
        return 1

    # Replacing this process leaves Ctrl+C, and the exit code, to Nx.
    command = run_command(parsed.nx_target, projects)
    os.execvp(command[0], command)


def parse_arguments(arguments: Optional[Sequence[str]]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("nx_target")
    parser.add_argument("target", nargs="?")
    return parser.parse_args(arguments)


def suite_projects(target: str) -> tuple[str, ...]:
    """Names each project that could hold a target's tests.

    These are exact names, rather than a glob such as `api-*`, which would also
    match a project such as `api-client`.
    """
    return tuple(f"{target}{suffix}" for suffix in SUITE_SUFFIXES)


def projects_with_target(nx_target: str, projects: Sequence[str]) -> list[str]:
    """Asks Nx which projects have the target, among the given ones, if any are."""
    command = ["npx", "nx", "show", "projects", "--with-target", nx_target, "--json"]
    if projects:
        command += ["--projects", ",".join(projects)]
    return json.loads(
        subprocess.run(command, check=True, capture_output=True, text=True).stdout
    )


def no_suites_message(
    nx_target: str, target: Optional[str], projects: Sequence[str]
) -> str:
    if target is None:
        return f"No project has a `{nx_target}` Nx target yet."
    return (
        f"{target} has no `{nx_target}` Nx target. "
        f"Looked in these projects: {', '.join(projects)}. "
        f"These have it: {', '.join(projects_with_target(nx_target, ())) or 'none yet'}."
    )


def run_command(nx_target: str, projects: Sequence[str]) -> tuple[str, ...]:
    selection = (f"--projects={','.join(projects)}",) if projects else ()
    return ("npx", "nx", "run-many", "-t", nx_target, *selection, OUTPUT_STYLE)


if __name__ == "__main__":
    sys.exit(main())
