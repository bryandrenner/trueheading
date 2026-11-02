#!/usr/bin/env python3
"""Reports each file that doesn't parse, changing nothing.

Formatters parse every file they check, so this reuses them, ignoring whether a
file is formatted, since the commit hook formats it. Python and shell scripts
have no formatter here, so this parses those itself.

Usage, through the root justfile:

    just check syntax
"""

import shlex
import subprocess
import sys
from collections.abc import Sequence
from pathlib import Path

# A formatter's exit code when a file only isn't formatted, rather than when one
# doesn't parse, which is 2 for each. See https://prettier.io/docs/cli#exit-codes.
PRETTIER_UNFORMATTED: int = 1
TOFU_UNFORMATTED: int = 3

# CSharpier exits 1 either way, so only its message tells them apart. Its version
# is pinned in dotnet-tools.json, and a test of this script runs against that
# wording, so recheck it when upgrading CSharpier.
CSHARPIER_SYNTAX_ERROR: str = "due to syntax errors"


def main() -> int:
    try:
        passed = [
            prettier_files_parse(),
            tofu_files_parse(),
            csharp_files_parse(),
            python_files_parse(),
            shell_files_parse(),
        ]
    except (subprocess.CalledProcessError, OSError) as error:
        print(f"Couldn't check syntax: {error}", file=sys.stderr)
        return 1
    return 0 if all(passed) else 1


def prettier_files_parse() -> bool:
    return run(
        ("npx", "prettier", "--check", ".", "--log-level=error")
    ).returncode in (0, PRETTIER_UNFORMATTED)


def tofu_files_parse() -> bool:
    # Each deployable's configuration by name, rather than all of `apps`, since
    # `-recursive` would also descend into each project's `node_modules`.
    deployable_configurations = sorted(
        str(path) for path in Path().glob("apps/*/infra")
    )
    return run(
        (
            "tofu",
            "fmt",
            "-check",
            "-list=false",
            "-recursive",
            "infra",
            *deployable_configurations,
        )
    ).returncode in (0, TOFU_UNFORMATTED)


def csharp_files_parse() -> bool:
    result = subprocess.run(
        ("dotnet", "csharpier", "check", "."),
        capture_output=True,
        text=True,
        check=False,
    )
    errors = [
        line
        for line in result.stdout.splitlines() + result.stderr.splitlines()
        if CSHARPIER_SYNTAX_ERROR in line or "error CS" in line
    ]
    for line in errors:
        print(line, file=sys.stderr)
    return not errors


def python_files_parse() -> bool:
    passed = True
    for path in repository_files("*.py"):
        try:
            compile(Path(path).read_text(), path, "exec", dont_inherit=True)
        except SyntaxError as error:
            print(f"{path}:{error.lineno}: {error.msg}", file=sys.stderr)
            passed = False
    return passed


def shell_files_parse() -> bool:
    passed = True
    for path in repository_files("*.sh"):
        if run(("bash", "-n", path)).returncode != 0:
            passed = False
    return passed


def repository_files(pattern: str) -> list[str]:
    """Lists the matching files that git tracks or would, skipping any deleted."""
    listing = subprocess.run(
        ("git", "ls-files", "--cached", "--others", "--exclude-standard", pattern),
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    return [path for path in listing.splitlines() if Path(path).exists()]


def run(command: Sequence[str]) -> subprocess.CompletedProcess:
    """Runs a parser, leaving its report of what doesn't parse on the terminal."""
    print(f"==> {shlex.join(command)}")
    return subprocess.run(command, check=False)


if __name__ == "__main__":
    sys.exit(main())
