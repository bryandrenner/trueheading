#!/usr/bin/env python3
"""Installs and configures the workstation-wide tools the repository needs.

Leaves alone any that are already there, so it's safe to rerun. Installs Node's
version manager, not Node, whose version is pinned in .nvmrc. See
CONTRIBUTING.md.

Supports macOS and Linux, though only macOS is tested, through use.

This can run before anything else is installed, so it uses only Python's
standard library.

Usage, from anywhere in the repository:

    just machine prep
"""

import json
import os
import platform
import shlex
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Optional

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

# What platform.system() returns on each supported OS.
MACOS: str = "Darwin"
LINUX: str = "Linux"

# `npm run ci` runs several containers at once, and the OpenTofu checks run out
# of memory in the virtual machine's default 2 GiB.
PODMAN_MACHINE_MEMORY_MIB: int = 4096

# nvm doesn't support installing it with Homebrew. Pinned by full commit SHA, to
# its v0.40.8 release, since this runs what it downloads.
NVM_INSTALLER_URL: str = "https://raw.githubusercontent.com/nvm-sh/nvm/a885b885fef16fac4bc544188fb25e9e37ae83e8/install.sh"

# Each tool's command, and the arguments that install it with `brew install`.
TOOLS: dict[str, tuple[str, ...]] = {
    "podman": ("podman",),
    "dotnet": ("--cask", "dotnet-sdk"),
    "tofu": ("opentofu",),
    "aws": ("awscli",),
    "sops": ("sops",),
    "age": ("age",),
    "gh": ("gh",),
    "jq": ("jq",),
}

# Homebrew's casks are only for macOS.
LINUX_TOOL_OVERRIDES: dict[str, tuple[str, ...]] = {
    "dotnet": ("dotnet",),
}


def main() -> int:
    """Prepares this workstation, and returns the process's exit code."""
    try:
        prepare(Workstation())
    except PrepFailure as failure:
        print(failure, file=sys.stderr)
        return 1
    except subprocess.CalledProcessError as error:
        print(f"This command failed: {shlex.join(error.cmd)}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130
    return 0


def prepare(workstation: "Workstation") -> None:
    """Installs whatever's missing, and raises PrepFailure if it can't start."""
    operating_system = workstation.operating_system()
    if operating_system not in (MACOS, LINUX):
        raise PrepFailure(
            "This supports macOS and Linux. On another OS, install the tools "
            "that CONTRIBUTING.md lists yourself."
        )

    tools = TOOLS if operating_system == MACOS else {**TOOLS, **LINUX_TOOL_OVERRIDES}

    # Homebrew is needed only to install something, so a contributor who already
    # has every tool, such as from their Linux distribution, needn't have it.
    missing = [command for command in tools if not workstation.has_command(command)]
    if missing and not workstation.has_command("brew"):
        raise PrepFailure(
            "This installs tools with Homebrew, which is missing. Install it "
            "from https://brew.sh, then run this again, or install these "
            f"yourself: {', '.join(missing)}. See CONTRIBUTING.md."
        )

    install_node_version_manager(workstation)

    for command, brew_arguments in tools.items():
        install_unless_present(workstation, command, brew_arguments)

    # On Linux, Podman runs containers without a virtual machine.
    if operating_system == MACOS:
        prepare_podman_machine(workstation)

    log("Done")


class PrepFailure(Exception):
    """A reason the workstation can't be prepared, written for the contributor."""


class Workstation:
    """The host system, behind an interface that tests can replace."""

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

    def run(self, *command: str, stdin: Optional[str] = None) -> None:
        subprocess.run(command, check=True, input=stdin, text=True)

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


def install_node_version_manager(workstation: "Workstation") -> None:
    # The others also read .nvmrc, so a contributor who prefers one needn't have
    # nvm.
    if (
        workstation.has_nvm()
        or workstation.has_command("fnm")
        or workstation.has_command("mise")
    ):
        log("A Node version manager is already installed")
        return

    log("Installing nvm")
    installer = workstation.output(
        "curl", "--fail", "--silent", "--show-error", "--location", NVM_INSTALLER_URL
    )
    workstation.run("bash", stdin=installer)
    log("Open a new shell to use nvm")


def install_unless_present(
    workstation: "Workstation", command: str, brew_arguments: tuple[str, ...]
) -> None:
    # Looks for each command, rather than using a Brewfile, since `brew bundle`
    # would install a second copy of a tool that came from elsewhere, such as
    # Podman's or .NET's own installer, or a Linux distribution's packages.
    if workstation.has_command(command):
        log(f"{command} is already installed")
        return

    log(f"Installing {command}")
    workstation.run("brew", "install", *brew_arguments)


def prepare_podman_machine(workstation: "Workstation") -> None:
    # Docker Engine, through a `podman` symlink, has no machine to prepare.
    if not workstation.output("podman", "--version").startswith("podman"):
        log("podman is another runtime, so there's no Podman machine to prepare")
        return

    if not workstation.succeeds("podman", "machine", "inspect"):
        log("Creating the Podman machine")
        workstation.run(
            "podman", "machine", "init", "--memory", str(PODMAN_MACHINE_MEMORY_MIB)
        )
        return

    machine = json.loads(workstation.output("podman", "machine", "inspect"))[0]
    memory_mib = machine["Resources"]["Memory"]
    if memory_mib >= PODMAN_MACHINE_MEMORY_MIB:
        log("The Podman machine already has enough memory")
        return

    # Stopping a running machine would kill the containers in it, which isn't
    # safe for a command that's meant to be safe to rerun at any time.
    if machine["State"] != "stopped":
        print(
            f"Warning: the Podman machine has {memory_mib} MiB of memory, and "
            f"needs {PODMAN_MACHINE_MEMORY_MIB}. Stop it with `podman machine "
            "stop`, then run this again.",
            file=sys.stderr,
            flush=True,
        )
        return

    log("Giving the Podman machine more memory")
    workstation.run(
        "podman", "machine", "set", "--memory", str(PODMAN_MACHINE_MEMORY_MIB)
    )


def log(message: str) -> None:
    # Flushes so that it stays in order with the output of the commands it runs.
    print(f"==> {message}", flush=True)


if __name__ == "__main__":
    sys.exit(main())
