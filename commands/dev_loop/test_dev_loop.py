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
    def test_starts_every_app_through_the_app_host_without_a_target(self) -> None:
        self.assertIn(
            "apps/app-host/B2cStarter.AppHost.csproj",
            dev_loop.launch_for("run", None).arguments,
        )

    def test_watches_a_dotnet_host_without_stopping_to_ask_about_restarts(self) -> None:
        launch = dev_loop.launch_for("run", "api")

        self.assertEqual(launch.arguments[:2], ("dotnet", "watch"))
        self.assertEqual(launch.environment["DOTNET_WATCH_RESTART_ON_RUDE_EDIT"], "1")

    def test_starts_the_website_as_the_app_host_does(self) -> None:
        self.assertEqual(
            dev_loop.launch_for("run", "public-website").arguments,
            ("npm", "run", "dev", "--workspace", "apps/public-website"),
        )

    def test_rejects_a_test_suite(self) -> None:
        with self.assertRaisesRegex(dev_loop.UnknownTarget, "api, app-host"):
            dev_loop.launch_for("run", "api-tests")


class DebugTests(unittest.TestCase):
    def test_serves_the_website_with_the_inspector(self) -> None:
        launch = dev_loop.launch_for("debug", "public-website")

        self.assertEqual(launch.arguments[:2], ("node", "--inspect"))
        self.assertIn("--ignore-lock", launch.arguments)

    def test_names_the_editor_configuration_for_a_dotnet_host(self) -> None:
        for target in ("api", "app-host"):
            with self.subTest(target), self.assertRaisesRegex(
                dev_loop.NoShellDebugger, f"start the {target} configuration"
            ):
                dev_loop.launch_for("debug", target)

    def test_rejects_an_unknown_target(self) -> None:
        with self.assertRaises(dev_loop.UnknownTarget):
            dev_loop.launch_for("debug", "api-tests")

    def test_requires_a_target(self) -> None:
        with self.assertRaisesRegex(dev_loop.UnknownTarget, "needs a target"):
            dev_loop.launch_for("debug", None)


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
                    dev_loop.launch_for(command, None).arguments,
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
                    dev_loop.launch_for(command, target).arguments,
                    ("npx", "nx", "run", nx_task, "--output-style=static"),
                )

    def test_rejects_a_target_without_that_kind_of_test(self) -> None:
        # Nothing outside the VPC can reach the API, so it has no smoke test.
        with self.assertRaisesRegex(dev_loop.UnknownTarget, "public-website"):
            dev_loop.launch_for("smoke-test", "api")


class RepositoryTests(unittest.TestCase):
    """Catches a table that has gone out of step with what it names."""

    def test_every_tested_project_exists(self) -> None:
        names = {
            json.loads(path.read_text())["name"]
            for root in ("apps", "libs", "commands")
            for path in (REPOSITORY_ROOT / root).glob("**/project.json")
            if "node_modules" not in path.parts
        }
        for kind in dev_loop.TEST_KINDS.values():
            for project in kind.projects.values():
                with self.subTest(project):
                    self.assertIn(project, names)

    def test_every_launched_project_file_exists(self) -> None:
        for name, launch in dev_loop.APPS.items():
            for argument in launch.arguments:
                if argument.endswith(".csproj"):
                    with self.subTest(name):
                        self.assertTrue((REPOSITORY_ROOT / argument).is_file())

    def test_the_website_debug_launch_finds_astro(self) -> None:
        launch = dev_loop.DEBUGGABLE_APPS["public-website"]

        self.assertEqual(
            (REPOSITORY_ROOT / launch.directory / launch.arguments[2]).resolve(),
            REPOSITORY_ROOT / "node_modules/astro/bin/astro.mjs",
        )


class MainTests(unittest.TestCase):
    def test_replaces_this_process_from_the_launch_directory(self) -> None:
        with mock.patch.object(dev_loop.os, "chdir") as chdir, mock.patch.object(
            dev_loop.os, "execvpe"
        ) as execvpe:
            dev_loop.main(["run", "api"])

        chdir.assert_called_once_with(REPOSITORY_ROOT / ".")
        file, arguments, environment = execvpe.call_args.args
        self.assertEqual(file, "dotnet")
        self.assertEqual(arguments, dev_loop.APPS["api"].arguments)
        self.assertEqual(environment["DOTNET_WATCH_RESTART_ON_RUDE_EDIT"], "1")

    def test_prints_why_and_fails_without_launching(self) -> None:
        stderr = io.StringIO()
        with mock.patch.object(dev_loop.os, "execvpe") as execvpe, (
            contextlib.redirect_stderr(stderr)
        ):
            exit_code = dev_loop.main(["debug", "api"])

        self.assertEqual(exit_code, 1)
        execvpe.assert_not_called()
        self.assertIn("Run and Debug", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
