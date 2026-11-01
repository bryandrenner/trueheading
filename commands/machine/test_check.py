"""Tests of `just machine check`, against a fake workstation.

Uses unittest, since these run with only Python's standard library, as check.py
does.
"""

from __future__ import annotations

import io
import json
import os
import runpy
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from machine import check

# Spelled out, rather than read from check.TOOLS, so that dropping a tool fails.
EVERY_TOOL = ("podman", "dotnet", "tofu", "aws", "sops", "gh", "jq")


class FakeWorkstation:
    """Records what would run, and answers as a workstation in a given state."""

    def __init__(
        self,
        *,
        operating_system: str = check.MACOS,
        commands: tuple[str, ...] = EVERY_TOOL,
        nvm: bool = True,
        podman_version: str = "podman version 6.1.4",
        machine: dict | None = None,
        failing_command: tuple[str, ...] | None = None,
    ) -> None:
        self._operating_system = operating_system
        self.commands = commands
        self.nvm = nvm
        self.podman_version = podman_version
        self.machine = machine
        self.failing_command = failing_command
        self.calls: list[tuple[str, ...]] = []

    def operating_system(self) -> str:
        return self._operating_system

    def has_command(self, command: str) -> bool:
        return command in self.commands

    def has_nvm(self) -> bool:
        return self.nvm

    def output(self, *command: str) -> str:
        self.calls.append(command)
        if command == self.failing_command:
            raise subprocess.CalledProcessError(1, command)
        if command == ("podman", "--version"):
            return self.podman_version
        if command == ("podman", "machine", "inspect"):
            return json.dumps([self.machine])
        raise AssertionError(f"Unexpected command: {command}")

    def succeeds(self, *command: str) -> bool:
        self.calls.append(command)
        return command == ("podman", "machine", "inspect") and self.machine is not None


def podman_machine(memory_mib: int = 4096, state: str = "stopped") -> dict:
    return {"State": state, "Resources": {"Memory": memory_mib}}


def messages_on(workstation: FakeWorkstation, severity: check.Severity) -> list[str]:
    return [
        finding.message
        for finding in check.check(workstation)
        if finding.severity is severity
    ]


def problems_on(workstation: FakeWorkstation) -> list[str]:
    return messages_on(workstation, check.Severity.PROBLEM)


def warnings_on(workstation: FakeWorkstation) -> list[str]:
    return messages_on(workstation, check.Severity.WARNING)


class CheckToolsTests(unittest.TestCase):
    def test_ready_workstation_has_no_problems(self) -> None:
        workstation = FakeWorkstation(machine=podman_machine())

        self.assertEqual(problems_on(workstation), [])

    def test_each_missing_tool_is_reported(self) -> None:
        problems = problems_on(FakeWorkstation(commands=()))

        for command in EVERY_TOOL:
            with self.subTest(command):
                self.assertIn(f"{command} is unavailable", problems)

    def test_only_missing_tools_are_reported(self) -> None:
        workstation = FakeWorkstation(
            commands=("podman", "dotnet", "tofu", "aws", "sops", "jq"),
            machine=podman_machine(),
        )

        self.assertEqual(problems_on(workstation), ["gh is unavailable"])


class CheckNodeVersionManagerTests(unittest.TestCase):
    def test_no_node_version_manager_is_a_warning_rather_than_a_problem(self) -> None:
        workstation = FakeWorkstation(nvm=False, machine=podman_machine())

        self.assertEqual(
            warnings_on(workstation),
            ["No Node version manager was found. This looks for nvm, fnm, and mise."],
        )
        self.assertEqual(problems_on(workstation), [])

    def test_nvm_is_enough(self) -> None:
        workstation = FakeWorkstation(nvm=True, machine=podman_machine())

        self.assertEqual(warnings_on(workstation), [])

    def test_another_node_version_manager_is_enough(self) -> None:
        for manager in ("fnm", "mise"):
            with self.subTest(manager):
                workstation = FakeWorkstation(
                    commands=(manager, *EVERY_TOOL),
                    nvm=False,
                    machine=podman_machine(),
                )

                self.assertEqual(warnings_on(workstation), [])


class CheckPodmanMachineTests(unittest.TestCase):
    def test_machine_with_exactly_enough_memory_is_fine(self) -> None:
        workstation = FakeWorkstation(machine=podman_machine(memory_mib=4096))

        self.assertEqual(problems_on(workstation), [])

    def test_stopped_machine_with_too_little_memory_gets_the_command(self) -> None:
        workstation = FakeWorkstation(machine=podman_machine(memory_mib=2048))

        self.assertEqual(
            problems_on(workstation),
            [
                "The Podman machine has 2048 MiB of memory, and needs 4096. Give it "
                "more with: podman machine set --memory 4096"
            ],
        )

    def test_running_machine_with_too_little_memory_is_stopped_first(self) -> None:
        workstation = FakeWorkstation(
            machine=podman_machine(memory_mib=4095, state="running")
        )

        self.assertEqual(
            problems_on(workstation),
            [
                "The Podman machine has 4095 MiB of memory, and needs 4096. Give it "
                "more with this, which ends the containers in it: podman machine "
                "stop && podman machine set --memory 4096 && podman machine start"
            ],
        )

    def test_missing_machine_gets_the_command_to_create_it(self) -> None:
        self.assertEqual(
            problems_on(FakeWorkstation()),
            [
                "There's no Podman machine. Create one with: podman machine init "
                "--memory 4096"
            ],
        )

    def test_missing_podman_is_reported_once_and_never_run(self) -> None:
        workstation = FakeWorkstation(commands=("gh",))

        self.assertEqual(
            [
                problem
                for problem in problems_on(workstation)
                if "podman" in problem.lower()
            ],
            ["podman is unavailable"],
        )
        self.assertEqual(workstation.calls, [])

    def test_podman_symlink_to_docker_needs_no_machine(self) -> None:
        workstation = FakeWorkstation(podman_version="Docker version 29.0.0")

        self.assertEqual(problems_on(workstation), [])

    def test_linux_needs_no_machine(self) -> None:
        workstation = FakeWorkstation(operating_system="Linux")

        self.assertEqual(problems_on(workstation), [])
        self.assertEqual(workstation.calls, [])

    def test_only_reads_the_machine(self) -> None:
        workstation = FakeWorkstation(machine=podman_machine(memory_mib=2048))

        list(check.check(workstation))

        self.assertEqual(
            set(workstation.calls),
            {("podman", "--version"), ("podman", "machine", "inspect")},
        )


class MainTests(unittest.TestCase):
    def setUp(self) -> None:
        self.stdout = io.StringIO()
        self.stderr = io.StringIO()
        for patcher in (
            mock.patch("sys.stdout", new=self.stdout),
            mock.patch("sys.stderr", new=self.stderr),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def main_on(self, workstation: FakeWorkstation, *arguments: str) -> int:
        with mock.patch.object(check, "Workstation", return_value=workstation):
            return check.main(arguments)

    def test_ready_workstation_says_so_and_exits_zero(self) -> None:
        workstation = FakeWorkstation(machine=podman_machine())

        self.assertEqual(self.main_on(workstation), 0)
        self.assertIn("gh is available", self.stdout.getvalue())
        self.assertIn("A Node version manager is available", self.stdout.getvalue())
        self.assertIn("The Podman machine has enough memory", self.stdout.getvalue())
        self.assertIn("No problems found", self.stdout.getvalue())
        self.assertEqual(self.stderr.getvalue(), "")

    def test_quiet_on_a_ready_workstation_prints_nothing(self) -> None:
        workstation = FakeWorkstation(machine=podman_machine())

        self.assertEqual(self.main_on(workstation, "--quiet"), 0)
        self.assertEqual(self.stdout.getvalue(), "")
        self.assertEqual(self.stderr.getvalue(), "")

    def test_problem_is_printed_among_the_rest_and_exits_nonzero(self) -> None:
        workstation = FakeWorkstation(
            commands=("podman", "dotnet", "tofu", "aws", "sops", "jq"),
            machine=podman_machine(),
        )

        self.assertEqual(self.main_on(workstation), 1)
        self.assertIn("jq is available", self.stdout.getvalue())
        self.assertNotIn("No problems found", self.stdout.getvalue())
        self.assertIn("Problem: gh is unavailable", self.stderr.getvalue())

    def test_quiet_prints_only_the_problem_and_exits_nonzero(self) -> None:
        workstation = FakeWorkstation(
            commands=("podman", "dotnet", "tofu", "aws", "sops", "jq"),
            machine=podman_machine(),
        )

        self.assertEqual(self.main_on(workstation, "--quiet"), 1)
        self.assertEqual(self.stdout.getvalue(), "")
        self.assertIn("Problem: gh is unavailable", self.stderr.getvalue())
        self.assertIn("CONTRIBUTING.md", self.stderr.getvalue())

    def test_quiet_still_reports_too_little_podman_machine_memory(self) -> None:
        workstation = FakeWorkstation(machine=podman_machine(memory_mib=2048))

        self.assertEqual(self.main_on(workstation, "--quiet"), 1)
        self.assertIn("podman machine set --memory 4096", self.stderr.getvalue())

    def test_warning_is_printed_and_exits_zero(self) -> None:
        workstation = FakeWorkstation(nvm=False, machine=podman_machine())

        self.assertEqual(self.main_on(workstation), 0)
        self.assertIn("gh is available", self.stdout.getvalue())
        self.assertNotIn("No problems found", self.stdout.getvalue())
        self.assertIn("Warning: No Node version manager", self.stderr.getvalue())
        self.assertIn("CONTRIBUTING.md", self.stderr.getvalue())

    def test_quiet_still_prints_a_warning_and_exits_zero(self) -> None:
        workstation = FakeWorkstation(nvm=False, machine=podman_machine())

        self.assertEqual(self.main_on(workstation, "--quiet"), 0)
        self.assertEqual(self.stdout.getvalue(), "")
        self.assertIn("Warning: No Node version manager", self.stderr.getvalue())

    def test_warning_beside_a_problem_exits_nonzero(self) -> None:
        workstation = FakeWorkstation(nvm=False, machine=podman_machine(2048))

        self.assertEqual(self.main_on(workstation), 1)
        self.assertIn("Warning: No Node version manager", self.stderr.getvalue())
        self.assertIn("Problem: The Podman machine", self.stderr.getvalue())

    def test_failed_command_exits_nonzero_and_names_it(self) -> None:
        workstation = FakeWorkstation(failing_command=("podman", "--version"))

        self.assertEqual(self.main_on(workstation), 1)
        self.assertIn("podman --version", self.stderr.getvalue())

    def test_unknown_argument_is_refused(self) -> None:
        with self.assertRaises(SystemExit) as caught:
            self.main_on(FakeWorkstation(), "--fix")

        self.assertEqual(caught.exception.code, 2)

    def test_interrupt_exits_without_a_traceback(self) -> None:
        with mock.patch.object(check, "check", side_effect=KeyboardInterrupt):
            self.assertEqual(check.main([]), 130)
        self.assertEqual(self.stderr.getvalue(), "")


class MinimumPythonTests(unittest.TestCase):
    def test_older_python_is_refused_with_a_message(self) -> None:
        with mock.patch("sys.version_info", (3, 8)):
            with self.assertRaisesRegex(SystemExit, "needs Python 3.9 or later"):
                runpy.run_path(check.__file__)

    def test_minimum_matches_what_version_managers_read(self) -> None:
        repository_root = Path(check.__file__).resolve().parents[2]
        python_version = (repository_root / ".python-version").read_text().strip()

        self.assertEqual(python_version, ".".join(map(str, check.MINIMUM_PYTHON)))


class WorkstationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.workstation = check.Workstation()

    def test_has_command(self) -> None:
        self.assertTrue(self.workstation.has_command("sh"))
        self.assertFalse(self.workstation.has_command("no-such-command"))

    def test_output_returns_what_the_command_printed(self) -> None:
        self.assertEqual(self.workstation.output("echo", "hello"), "hello\n")

    def test_output_raises_when_the_command_fails(self) -> None:
        with self.assertRaises(subprocess.CalledProcessError):
            self.workstation.output("false")

    def test_succeeds_reports_the_commands_result(self) -> None:
        self.assertTrue(self.workstation.succeeds("true"))
        self.assertFalse(self.workstation.succeeds("false"))

    def test_has_nvm_finds_it_in_each_place_it_installs(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for nvm_script in (
                root / "nvm-dir/nvm.sh",
                root / "brew-prefix/opt/nvm/nvm.sh",
            ):
                with self.subTest(nvm_script):
                    self.assertFalse(self.has_nvm_with_homebrew(root))

                    nvm_script.parent.mkdir(parents=True)
                    nvm_script.write_text("nvm")
                    self.assertTrue(self.has_nvm_with_homebrew(root))

                    nvm_script.unlink()

    def test_has_nvm_works_without_homebrew(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            with mock.patch.dict(os.environ, {"NVM_DIR": directory}):
                with mock.patch.object(
                    self.workstation, "has_command", return_value=False
                ):
                    self.assertFalse(self.workstation.has_nvm())

    def has_nvm_with_homebrew(self, root: Path) -> bool:
        with mock.patch.dict(os.environ, {"NVM_DIR": str(root / "nvm-dir")}):
            with mock.patch.object(self.workstation, "has_command", return_value=True):
                with mock.patch.object(
                    self.workstation, "output", return_value=f"{root}/brew-prefix\n"
                ):
                    return self.workstation.has_nvm()


if __name__ == "__main__":
    unittest.main()
