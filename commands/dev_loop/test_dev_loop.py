"""Tests of `just run`, `just debug`, and the commands that run each kind of test.

Uses unittest, since these run with only Python's standard library, as
dev_loop.py does.
"""

from __future__ import annotations

import contextlib
import io
import json
import unittest
from pathlib import Path
from unittest import mock

from dev_loop import dev_loop

REPOSITORY_ROOT = Path(dev_loop.__file__).resolve().parents[2]


class RunTests(unittest.TestCase):
    def test_starts_everything_through_nx_without_a_target(self) -> None:
        self.assertEqual(
            dev_loop.command_for("run", None),
            ("npx", "nx", "run-many", "-t", "start", "--output-style=stream"),
        )

    def test_starts_one_target_through_nx_with_its_keys_reaching_it(self) -> None:
        expected = {
            "api": "api:watch",
            "app-host": "app-host:start",
            "public-website": "public-website:dev",
        }
        for target, nx_task in expected.items():
            with self.subTest(target):
                self.assertEqual(
                    dev_loop.command_for("run", target),
                    ("npx", "nx", "run", nx_task, "--output-style=stream"),
                )

    def test_rejects_a_test_suite(self) -> None:
        with self.assertRaisesRegex(dev_loop.UnknownTarget, "api, app-host"):
            dev_loop.command_for("run", "api-tests")


class DebugTests(unittest.TestCase):
    def test_starts_the_website_through_nx(self) -> None:
        self.assertEqual(
            dev_loop.command_for("debug", "public-website"),
            ("npx", "nx", "run", "public-website:debug", "--output-style=stream"),
        )

    def test_names_the_editor_configuration_for_a_dotnet_host(self) -> None:
        for target in ("api", "app-host"):
            with self.subTest(target), self.assertRaisesRegex(
                dev_loop.NoShellDebugger, f"start the {target} configuration"
            ):
                dev_loop.command_for("debug", target)

    def test_rejects_an_unknown_target(self) -> None:
        with self.assertRaises(dev_loop.UnknownTarget):
            dev_loop.command_for("debug", "api-tests")

    def test_requires_a_target(self) -> None:
        with self.assertRaisesRegex(dev_loop.UnknownTarget, "needs a target"):
            dev_loop.command_for("debug", None)


class TestCommandTests(unittest.TestCase):
    def test_runs_every_suite_of_a_kind_without_a_target(self) -> None:
        expected = {
            "unit-test": "test",
            "image-test": "test-image",
            "smoke-test": "smoke-test",
            "cross-host-test": "test-hosts",
        }
        for command, nx_target in expected.items():
            with self.subTest(command):
                self.assertEqual(
                    dev_loop.command_for(command, None),
                    (
                        "npx",
                        "nx",
                        "run-many",
                        "-t",
                        nx_target,
                        "--output-style=static",
                    ),
                )

    def test_finds_the_project_that_holds_a_targets_tests(self) -> None:
        expected = {
            ("unit-test", "api"): "api-tests:test",
            ("unit-test", "commands"): "commands:test",
            ("unit-test", "public-website"): "public-website:test",
            ("unit-test", "service-defaults"): "service-defaults-tests:test",
            ("image-test", "api"): "api-image-tests:test-image",
            ("image-test", "public-website"): "public-website:test-image",
            ("smoke-test", "public-website"): "public-website:smoke-test",
            ("cross-host-test", "app-host"): "app-host-tests:test-hosts",
        }
        for (command, target), nx_task in expected.items():
            with self.subTest(command=command, target=target):
                self.assertEqual(
                    dev_loop.command_for(command, target),
                    ("npx", "nx", "run", nx_task, "--output-style=static"),
                )

    def test_rejects_a_target_without_that_kind_of_test(self) -> None:
        # Nothing outside the VPC can reach the API, so it has no smoke test.
        with self.assertRaisesRegex(dev_loop.UnknownTarget, "public-website"):
            dev_loop.command_for("smoke-test", "api")


class RepositoryTests(unittest.TestCase):
    """Catches a table that has gone out of step with the Nx projects it names."""

    def setUp(self) -> None:
        self.projects = {
            project["name"]: project.get("targets", {})
            for root in ("apps", "commands", "infra", "libs")
            for path in (REPOSITORY_ROOT / root).glob("**/project.json")
            if "node_modules" not in path.parts
            for project in [json.loads(path.read_text())]
        }

    def test_every_tested_project_exists(self) -> None:
        for kind in dev_loop.TEST_KINDS.values():
            for project in kind.projects.values():
                with self.subTest(project):
                    self.assertIn(project, self.projects)

    def test_every_started_project_exists(self) -> None:
        for nx_task in (*dev_loop.APP_TASKS.values(), *dev_loop.DEBUG_TASKS.values()):
            with self.subTest(nx_task):
                self.assertIn(nx_task.split(":")[0], self.projects)

    def test_only_the_app_host_has_a_start_target(self) -> None:
        # The AppHost starts every other host, so another `start` target would
        # have `nx run-many -t start` start that host twice.
        self.assertEqual(
            [name for name, targets in self.projects.items() if "start" in targets],
            ["app-host"],
        )

    def test_the_website_has_its_debug_target(self) -> None:
        self.assertIn("debug", self.projects["public-website"])


class MainTests(unittest.TestCase):
    def test_replaces_this_process_with_the_command(self) -> None:
        with mock.patch.object(dev_loop.os, "execvp") as execvp:
            dev_loop.main(["run", "api"])

        execvp.assert_called_once_with("npx", dev_loop.command_for("run", "api"))

    def test_prints_why_and_fails_without_starting_anything(self) -> None:
        stderr = io.StringIO()
        with mock.patch.object(dev_loop.os, "execvp") as execvp, (
            contextlib.redirect_stderr(stderr)
        ):
            exit_code = dev_loop.main(["debug", "api"])

        self.assertEqual(exit_code, 1)
        execvp.assert_not_called()
        self.assertIn("Run and Debug", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
