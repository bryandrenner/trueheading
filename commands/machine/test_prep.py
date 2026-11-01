"""Tests of `just machine prep`, against a fake workstation, so they change nothing.

Uses unittest, since these run with only Python's standard library, as prep.py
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

import prep

EVERY_TOOL = tuple(prep.TOOLS)


class FakeWorkstation:
    """Records what would run, and answers as a workstation in a given state."""

    def __init__(
        self,
        *,
        operating_system: str = prep.MACOS,
        commands: tuple[str, ...] = ("brew", *EVERY_TOOL),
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
        self.stdin_by_command: dict[str, str | None] = {}

    def operating_system(self) -> str:
        return self._operating_system

    def has_command(self, command: str) -> bool:
        return command in self.commands

    def has_nvm(self) -> bool:
        return self.nvm

    def run(self, *command: str, stdin: str | None = None) -> None:
        if command == self.failing_command:
            raise subprocess.CalledProcessError(1, command)
        self.calls.append(command)
        self.stdin_by_command[command[0]] = stdin

    def output(self, *command: str) -> str:
        if command == ("podman", "--version"):
            return self.podman_version
        if command == ("podman", "machine", "inspect"):
            return json.dumps([self.machine])
        if command[0] == "curl":
            return "the nvm installer"
        raise AssertionError(f"Unexpected command: {command}")

    def succeeds(self, *command: str) -> bool:
        return command == ("podman", "machine", "inspect") and self.machine is not None


def podman_machine(memory_mib: int = 4096, state: str = "stopped") -> dict:
    return {"State": state, "Resources": {"Memory": memory_mib}}


class SilencedOutput(unittest.TestCase):
    def setUp(self) -> None:
        self.stderr = io.StringIO()
        for patcher in (
            mock.patch("sys.stdout", new=io.StringIO()),
            mock.patch("sys.stderr", new=self.stderr),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)


class PrepareOnMacosTests(SilencedOutput):
    def test_new_machine_gets_every_tool_and_a_podman_machine(self) -> None:
        workstation = FakeWorkstation(commands=("brew",), nvm=False)

        prep.prepare(workstation)

        self.assertEqual(
            workstation.calls,
            [
                ("bash",),
                ("brew", "install", "podman"),
                ("brew", "install", "--cask", "dotnet-sdk"),
                ("brew", "install", "opentofu"),
                ("brew", "install", "awscli"),
                ("brew", "install", "sops"),
                ("brew", "install", "age"),
                ("brew", "install", "gh"),
                ("brew", "install", "jq"),
                ("podman", "machine", "init", "--memory", "4096"),
            ],
        )

    def test_prepared_machine_changes_nothing(self) -> None:
        workstation = FakeWorkstation(machine=podman_machine())

        prep.prepare(workstation)

        self.assertEqual(workstation.calls, [])

    def test_nvm_installer_runs_what_it_downloaded(self) -> None:
        workstation = FakeWorkstation(nvm=False, machine=podman_machine())

        prep.prepare(workstation)

        self.assertEqual(workstation.stdin_by_command["bash"], "the nvm installer")

    def test_another_node_version_manager_is_kept(self) -> None:
        for manager in ("fnm", "mise"):
            with self.subTest(manager):
                workstation = FakeWorkstation(
                    commands=("brew", manager, *EVERY_TOOL),
                    nvm=False,
                    machine=podman_machine(),
                )

                prep.prepare(workstation)

                self.assertEqual(workstation.calls, [])

    def test_only_missing_tools_are_installed(self) -> None:
        workstation = FakeWorkstation(
            commands=("brew", "podman", "dotnet", "tofu", "aws", "age", "gh", "jq"),
            machine=podman_machine(),
        )

        prep.prepare(workstation)

        self.assertEqual(workstation.calls, [("brew", "install", "sops")])

    def test_stopped_podman_machine_with_too_little_memory_gets_more(self) -> None:
        workstation = FakeWorkstation(machine=podman_machine(memory_mib=2048))

        prep.prepare(workstation)

        self.assertEqual(
            workstation.calls, [("podman", "machine", "set", "--memory", "4096")]
        )

    def test_running_podman_machine_with_too_little_memory_only_warns(self) -> None:
        workstation = FakeWorkstation(
            machine=podman_machine(memory_mib=2048, state="running")
        )

        prep.prepare(workstation)

        self.assertEqual(workstation.calls, [])
        self.assertIn("has 2048 MiB of memory", self.stderr.getvalue())

    def test_podman_symlink_to_docker_needs_no_podman_machine(self) -> None:
        workstation = FakeWorkstation(podman_version="Docker version 29.0.0")

        prep.prepare(workstation)

        self.assertEqual(workstation.calls, [])

    def test_failed_install_stops_the_rest(self) -> None:
        workstation = FakeWorkstation(
            commands=("brew",), failing_command=("brew", "install", "opentofu")
        )

        with self.assertRaises(subprocess.CalledProcessError):
            prep.prepare(workstation)

        self.assertEqual(
            workstation.calls[-1], ("brew", "install", "--cask", "dotnet-sdk")
        )


class PrepareOnLinuxTests(SilencedOutput):
    def test_new_machine_gets_every_tool_and_no_podman_machine(self) -> None:
        workstation = FakeWorkstation(
            operating_system=prep.LINUX, commands=("brew",), nvm=False
        )

        prep.prepare(workstation)

        self.assertEqual(
            workstation.calls,
            [
                ("bash",),
                ("brew", "install", "podman"),
                ("brew", "install", "dotnet"),
                ("brew", "install", "opentofu"),
                ("brew", "install", "awscli"),
                ("brew", "install", "sops"),
                ("brew", "install", "age"),
                ("brew", "install", "gh"),
                ("brew", "install", "jq"),
            ],
        )

    def test_tools_from_a_distribution_need_no_homebrew(self) -> None:
        workstation = FakeWorkstation(
            operating_system=prep.LINUX, commands=EVERY_TOOL
        )

        prep.prepare(workstation)

        self.assertEqual(workstation.calls, [])


class PrepareRefusalTests(SilencedOutput):
    def test_another_os_is_refused_before_changing_anything(self) -> None:
        workstation = FakeWorkstation(operating_system="Windows", nvm=False)

        with self.assertRaisesRegex(prep.PrepFailure, "macOS and Linux"):
            prep.prepare(workstation)

        self.assertEqual(workstation.calls, [])

    def test_missing_homebrew_is_refused_before_changing_anything(self) -> None:
        workstation = FakeWorkstation(commands=("podman", "dotnet"), nvm=False)

        with self.assertRaisesRegex(
            prep.PrepFailure, "yourself: tofu, aws, sops, age, gh, jq"
        ):
            prep.prepare(workstation)

        self.assertEqual(workstation.calls, [])


class MainTests(SilencedOutput):
    def main_on(self, workstation: FakeWorkstation) -> int:
        with mock.patch.object(prep, "Workstation", return_value=workstation):
            return prep.main()

    def test_success_exits_zero(self) -> None:
        self.assertEqual(self.main_on(FakeWorkstation(machine=podman_machine())), 0)

    def test_refusal_exits_nonzero_with_its_reason(self) -> None:
        workstation = FakeWorkstation(operating_system="Windows")

        self.assertEqual(self.main_on(workstation), 1)
        self.assertIn("macOS and Linux", self.stderr.getvalue())

    def test_failed_command_exits_nonzero_and_names_it(self) -> None:
        workstation = FakeWorkstation(
            commands=("brew",), failing_command=("brew", "install", "podman")
        )

        self.assertEqual(self.main_on(workstation), 1)
        self.assertIn("brew install podman", self.stderr.getvalue())

    def test_interrupt_exits_without_a_traceback(self) -> None:
        with mock.patch.object(prep, "prepare", side_effect=KeyboardInterrupt):
            self.assertEqual(prep.main(), 130)
        self.assertEqual(self.stderr.getvalue(), "")


class MinimumPythonTests(unittest.TestCase):
    def test_older_python_is_refused_with_a_message(self) -> None:
        with mock.patch("sys.version_info", (3, 8)):
            with self.assertRaisesRegex(SystemExit, "needs Python 3.9 or later"):
                runpy.run_path(prep.__file__)

    def test_minimum_matches_what_version_managers_read(self) -> None:
        repository_root = Path(prep.__file__).resolve().parents[2]
        python_version = (repository_root / ".python-version").read_text().strip()

        self.assertEqual(python_version, ".".join(map(str, prep.MINIMUM_PYTHON)))


class WorkstationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.workstation = prep.Workstation()

    def test_has_command(self) -> None:
        self.assertTrue(self.workstation.has_command("sh"))
        self.assertFalse(self.workstation.has_command("no-such-command"))

    def test_run_raises_when_the_command_fails(self) -> None:
        with self.assertRaises(subprocess.CalledProcessError):
            self.workstation.run("false")

    def test_run_passes_stdin_to_the_command(self) -> None:
        self.workstation.run("sh", "-c", 'test "$(cat)" = hello', stdin="hello")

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
