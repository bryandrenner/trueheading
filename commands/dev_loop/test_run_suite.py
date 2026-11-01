"""Tests of the commands that run each kind of test, against a fake Nx.

Uses unittest, since these run with only Python's standard library, as
run_suite.py does.
"""

from __future__ import annotations

import contextlib
import io
import json
import subprocess
import unittest
from unittest import mock

from dev_loop import run_suite


class FakeNx:
    """Answers `nx show projects` as a workspace with the given targets."""

    def __init__(self, targets: dict[str, list[str]]) -> None:
        self.targets = targets

    def __call__(self, command: list[str], **_: object) -> subprocess.CompletedProcess:
        having_target = self.targets.get(command[command.index("--with-target") + 1], [])
        if "--projects" in command:
            selected = command[command.index("--projects") + 1].split(",")
            having_target = [name for name in having_target if name in selected]
        return subprocess.CompletedProcess(command, 0, stdout=json.dumps(having_target))


class RunSuiteTests(unittest.TestCase):
    TARGETS = {
        "test": ["api-tests", "commands", "public-website"],
        "smoke-test": ["public-website"],
    }

    def run_main(self, *arguments: str) -> tuple[int | None, mock.Mock, str]:
        stderr = io.StringIO()
        with mock.patch.object(
            run_suite.subprocess, "run", FakeNx(self.TARGETS)
        ), mock.patch.object(run_suite.os, "execvp") as execvp, (
            contextlib.redirect_stderr(stderr)
        ):
            exit_code = run_suite.main(list(arguments))
        return exit_code, execvp, stderr.getvalue()

    def test_runs_every_suite_of_a_kind_without_a_target(self) -> None:
        _, execvp, _ = self.run_main("test")

        execvp.assert_called_once_with(
            "npx", ("npx", "nx", "run-many", "-t", "test", "--output-style=static")
        )

    def test_looks_for_a_targets_tests_by_the_naming_convention(self) -> None:
        _, execvp, _ = self.run_main("test", "api")

        execvp.assert_called_once_with(
            "npx",
            (
                "npx",
                "nx",
                "run-many",
                "-t",
                "test",
                "--projects=api,api-tests,api-image-tests,api-e2e-tests",
                "--output-style=static",
            ),
        )

    def test_doesnt_select_a_project_that_only_starts_with_the_target(self) -> None:
        self.assertNotIn("api-client", run_suite.suite_projects("api"))
        self.assertNotIn("api-client-tests", run_suite.suite_projects("api"))

    def test_fails_rather_than_passes_for_an_unknown_target(self) -> None:
        exit_code, execvp, stderr = self.run_main("test", "nope")

        self.assertEqual(exit_code, 1)
        execvp.assert_not_called()
        self.assertIn("nope has no `test` Nx target", stderr)
        self.assertIn("These have it: api-tests, commands, public-website", stderr)

    def test_fails_rather_than_passes_for_a_target_without_that_kind(self) -> None:
        exit_code, execvp, stderr = self.run_main("smoke-test", "api")

        self.assertEqual(exit_code, 1)
        execvp.assert_not_called()
        self.assertIn("These have it: public-website", stderr)

    def test_fails_rather_than_passes_for_a_kind_with_no_suites_yet(self) -> None:
        exit_code, execvp, stderr = self.run_main("e2e-test")

        self.assertEqual(exit_code, 1)
        execvp.assert_not_called()
        self.assertIn("No project has a `e2e-test` Nx target yet", stderr)

    def test_reports_nx_failing_instead_of_raising(self) -> None:
        stderr = io.StringIO()
        failure = subprocess.CalledProcessError(1, ["npx", "nx", "show"])
        with mock.patch.object(
            run_suite.subprocess, "run", side_effect=failure
        ), mock.patch.object(run_suite.os, "execvp") as execvp, (
            contextlib.redirect_stderr(stderr)
        ):
            exit_code = run_suite.main(["test"])

        self.assertEqual(exit_code, 1)
        execvp.assert_not_called()
        self.assertIn("This command failed: npx nx show", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
