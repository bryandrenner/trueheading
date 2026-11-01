#!/usr/bin/env python3
"""Reports whether this workstation has what the repository needs.

Changes nothing, since there are too many reasonable ways to install each tool
for the repository to choose one. See CONTRIBUTING.md. Exits nonzero if it finds
a problem, but not if it finds only warnings.

Only macOS is tested, through use.

This can run before anything else is installed, so it uses only Python's
standard library.

Usage, from anywhere in the repository:

    just machine check
    just machine check --quiet
"""

import argparse
import json
import os
import platform
import shlex
import shutil
import subprocess
import sys
from collections.abc import Iterable, Iterator, Sequence
from enum import Enum
from pathlib import Path
from typing import NamedTuple, Optional

# Keep this in step with .python-version, which a test checks. It's the oldest
# Python that common platforms still provide, such as macOS's Command Line Tools.
MINIMUM_PYTHON = (3, 9)

# Checked here, before anything that an older Python can't run, so that it gets
# this message rather than a TypeError. For the same reason, this file doesn't
# use `from __future__ import annotations`, which is a SyntaxError before 3.7.
if sys.version_info < MINIMUM_PYTHON:
    sys.exit(
        f"This needs Python {MINIMUM_PYTHON[0]}.{MINIMUM_PYTHON[1]} or later, but "
        f"this is {platform.python_version()}. See CONTRIBUTING.md."
    )

# What platform.system() returns on macOS.
MACOS: str = "Darwin"

# `npm run ci` runs several containers at once, and the OpenTofu checks run out
# of memory in the virtual machine's default 2 GiB.
PODMAN_MACHINE_MEMORY_MIB: int = 4096

# The command of each tool that the repository needs.
TOOLS: tuple[str, ...] = ("podman", "dotnet", "tofu", "aws", "sops", "gh", "jq")


def main(arguments: Optional[Sequence[str]] = None) -> int:
    """Checks this workstation, and returns the process's exit code."""
    quiet = parse_arguments(arguments).quiet
    try:
        found_problem = report(check(Workstation()), quiet=quiet)
    except subprocess.CalledProcessError as error:
        print(f"This command failed: {shlex.join(error.cmd)}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130
    return 1 if found_problem else 0


def check(workstation: "Workstation") -> Iterator["Finding"]:
    """Yields what it finds about each thing the repository needs."""
    yield from check_tools(workstation)
    yield from check_node_version_manager(workstation)
    yield from check_podman_machine(workstation)


def report(findings: Iterable["Finding"], *, quiet: bool) -> bool:
    """Prints each finding as it arrives, and returns whether any was a problem."""
    severities: set[Severity] = set()
    for finding in findings:
        severities.add(finding.severity)
        print_finding(finding, quiet=quiet)

    if severities & {Severity.WARNING, Severity.PROBLEM}:
        print(
            "See One-time workstation setup, in CONTRIBUTING.md.",
            file=sys.stderr,
            flush=True,
        )
    elif not quiet:
        print("==> No problems found", flush=True)
    return Severity.PROBLEM in severities


class Severity(Enum):
    FINE = "fine"
    # Worth the contributor's attention, but doesn't fail the check.
    WARNING = "warning"
    PROBLEM = "problem"


class Finding(NamedTuple):
    """One result of a check, written for the contributor."""

    message: str
    severity: Severity = Severity.FINE


class Workstation:
    """The host system, behind an interface that tests can replace.

    It only reads, so that a check can't change the workstation.
    """

    def operating_system(self) -> str:
        return platform.system()

    def has_command(self, command: str) -> bool:
        return shutil.which(command) is not None

    def has_nvm(self) -> bool:
        # nvm is a shell function that scripts can't see, so look for its files.
        nvm_dir = Path(os.environ.get("NVM_DIR") or Path.home() / ".nvm")
        scripts = [nvm_dir / "nvm.sh"]
        if self.has_command("brew"):
            brew_prefix = Path(self.output("brew", "--prefix").strip())
            scripts.append(brew_prefix / "opt/nvm/nvm.sh")
        return any(
            script.is_file() and script.stat().st_size > 0 for script in scripts
        )

    def output(self, *command: str) -> str:
        return subprocess.run(
            command, check=True, stdout=subprocess.PIPE, text=True
        ).stdout

    def succeeds(self, *command: str) -> bool:
        return (
            subprocess.run(
                command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
            ).returncode
            == 0
        )


def parse_arguments(arguments: Optional[Sequence[str]]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Reports whether this workstation has what the repository "
        "needs, without changing anything."
    )
    parser.add_argument(
        "--quiet", action="store_true", help="print only what's wrong, if anything"
    )
    return parser.parse_args(arguments)


def print_finding(finding: Finding, *, quiet: bool) -> None:
    if finding.severity is Severity.PROBLEM:
        print(f"Problem: {finding.message}", file=sys.stderr, flush=True)
    elif finding.severity is Severity.WARNING:
        print(f"Warning: {finding.message}", file=sys.stderr, flush=True)
    elif not quiet:
        print(f"==> {finding.message}", flush=True)


def check_tools(workstation: "Workstation") -> Iterator[Finding]:
    for command in TOOLS:
        if workstation.has_command(command):
            yield Finding(f"{command} is available")
        else:
            yield Finding(f"{command} is unavailable", Severity.PROBLEM)


def check_node_version_manager(workstation: "Workstation") -> Iterator[Finding]:
    # The others also read .nvmrc, so a contributor who prefers one needn't have
    # nvm. Only a warning, since a contributor may use a manager this doesn't
    # recognize, or may manage Node some other way.
    if (
        workstation.has_nvm()
        or workstation.has_command("fnm")
        or workstation.has_command("mise")
    ):
        yield Finding("A Node version manager is available")
    else:
        yield Finding(
            "No Node version manager was found. This looks for nvm, fnm, and mise.",
            Severity.WARNING,
        )


def check_podman_machine(workstation: "Workstation") -> Iterator[Finding]:
    # On Linux, Podman runs containers without a virtual machine.
    if workstation.operating_system() != MACOS:
        return

    # check_tools has already reported this.
    if not workstation.has_command("podman"):
        return

    # Docker Engine, through a `podman` symlink, has no machine to check.
    if not workstation.output("podman", "--version").startswith("podman"):
        yield Finding(
            "podman is another runtime, so there's no Podman machine to check"
        )
        return

    if not workstation.succeeds("podman", "machine", "inspect"):
        yield Finding(
            "There's no Podman machine. Create one with: podman machine init "
            f"--memory {PODMAN_MACHINE_MEMORY_MIB}",
            Severity.PROBLEM,
        )
        return

    machine = json.loads(workstation.output("podman", "machine", "inspect"))[0]
    memory_mib = machine["Resources"]["Memory"]
    if memory_mib >= PODMAN_MACHINE_MEMORY_MIB:
        yield Finding("The Podman machine has enough memory")
        return

    yield Finding(
        f"The Podman machine has {memory_mib} MiB of memory, and needs "
        f"{PODMAN_MACHINE_MEMORY_MIB}. {how_to_add_memory(machine['State'])}",
        Severity.PROBLEM,
    )


def how_to_add_memory(machine_state: str) -> str:
    # Podman can change only a stopped machine's memory.
    set_memory = f"podman machine set --memory {PODMAN_MACHINE_MEMORY_MIB}"
    if machine_state == "stopped":
        return f"Give it more with: {set_memory}"
    return (
        "Give it more with this, which ends the containers in it: "
        f"podman machine stop && {set_memory} && podman machine start"
    )


if __name__ == "__main__":
    sys.exit(main())
