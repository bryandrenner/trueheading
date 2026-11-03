"""Tests of the Nx targets that the just commands rely on, by convention."""

from __future__ import annotations

import json
import subprocess
import tempfile
import unittest
from pathlib import Path

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]


class NxTargetTests(unittest.TestCase):
    def setUp(self) -> None:
        # Not `**/project.json`, since a .NET build copies the file into `bin/`.
        self.projects = {
            project["name"]: project.get("targets", {})
            for pattern in (
                ".",
                "apps/*",
                "apps/*/infra",
                "commands",
                "infra/*",
                "libs/*",
                "tools/commands",
            )
            for path in REPOSITORY_ROOT.glob(f"{pattern}/project.json")
            for project in [json.loads(path.read_text())]
        }

    def test_each_host_can_start_alone_and_be_debugged(self) -> None:
        for host in ("api", "app-host", "public-website"):
            for nx_target in ("start", "debug"):
                with self.subTest(host=host, nx_target=nx_target):
                    self.assertIn(nx_target, self.projects[host])

    def test_a_host_checks_the_workstation_before_it_starts(self) -> None:
        # So that it fails naming the fix, rather than partway through starting.
        checks = {
            json.dumps({"projects": ["commands"], "target": check})
            for check in ("machine-check", "repo-check", "session-check")
        }
        for host, nx_target in (
            ("api", "start"),
            ("app-host", "start"),
            ("public-website", "start"),
            ("public-website", "debug"),
        ):
            with self.subTest(host=host, nx_target=nx_target):
                depends_on = self.projects[host][nx_target]["dependsOn"]
                self.assertLessEqual(checks, {json.dumps(d) for d in depends_on})

    def test_a_package_checks_the_workstation_and_the_session(self) -> None:
        # So that it fails naming the fix, rather than partway through a build.
        for host in ("api", "public-website"):
            with self.subTest(host=host):
                depends_on = self.projects[host]["package"]["dependsOn"]
                for check in ("machine-check", "session-check"):
                    self.assertIn(
                        {"projects": ["commands"], "target": check}, depends_on
                    )

    def test_each_build_and_restore_checks_the_workstation(self) -> None:
        machine_check = {"projects": ["commands"], "target": "machine-check"}
        self.assertIn(
            machine_check, self.projects["public-website"]["build"]["dependsOn"]
        )
        nx_json = json.loads((REPOSITORY_ROOT / "nx.json").read_text())
        for plugin in nx_json["plugins"]:
            for nx_target in ("restore", "build"):
                with self.subTest(include=plugin.get("include"), nx_target=nx_target):
                    self.assertIn(
                        machine_check, plugin["options"][nx_target]["dependsOn"]
                    )

    def test_a_project_is_tested_by_its_own_name(self) -> None:
        # A suite in its own project has the real target. The project it tests
        # delegates to it, so that a contributor needn't know where the suite is.
        for project, nx_target, suite in (
            ("api", "test", "api-tests"),
            ("api", "image-test", "api-image-tests"),
            ("app-host", "cross-host-test", "app-host-tests"),
            ("service-defaults", "test", "service-defaults-tests"),
        ):
            with self.subTest(project=project, nx_target=nx_target):
                target = self.projects[project][nx_target]
                self.assertEqual(target["executor"], "nx:noop")
                self.assertEqual(
                    target["dependsOn"], [{"projects": [suite], "target": nx_target}]
                )

    def test_each_suite_checks_what_it_needs(self) -> None:
        # So that it fails naming the fix, rather than partway through the suite.
        for project, nx_target, checks in (
            ("api-image-tests", "image-test", ("machine", "session")),
            ("app-host-tests", "cross-host-test", ("machine", "repo", "session")),
            ("commands", "test", ("machine",)),
            ("public-website", "image-test", ("machine", "session")),
            ("public-website", "smoke-test", ("machine",)),
            ("public-website", "test", ("machine",)),
            ("python-commands", "test", ("machine",)),
        ):
            with self.subTest(project=project, nx_target=nx_target):
                depends_on = self.projects[project][nx_target]["dependsOn"]
                for check in checks:
                    target = f"{check}-check"
                    self.assertTrue(
                        target in depends_on
                        or {"projects": ["commands"], "target": target} in depends_on,
                        target,
                    )

    def test_each_inferred_test_target_checks_the_workstation(self) -> None:
        # Only the first plugin entry's `test` runs as inferred. The others are
        # renamed, and their projects declare their own `dependsOn`.
        nx_json = json.loads((REPOSITORY_ROOT / "nx.json").read_text())
        self.assertIn(
            {"projects": ["commands"], "target": "machine-check"},
            nx_json["plugins"][0]["options"]["test"]["dependsOn"],
        )

    def test_each_project_can_be_cleaned(self) -> None:
        # `just clean` runs this target in every project, and `nx run-many`
        # silently skips a project without it, which would leave its output.
        for name, targets in self.projects.items():
            with self.subTest(project=name):
                self.assertIn("clean", targets)


class CleanTargetTests(unittest.TestCase):
    """Runs the `clean` target's real command, in a temporary project."""

    GENERATED = (
        ".astro/types.d.ts",
        ".local/image.tar",
        "TestResults/coverage.cobertura.xml",
        "artifacts/api.nupkg",
        "bin/Debug/api.dll",
        "bin/Release/api.dll",
        "dist/index.html",
        "obj/project.assets.json",
        "__pycache__/check.pyc",
        "machine/__pycache__/check.pyc",
        "node_modules/.astro/cache",
        "node_modules/.vite/cache",
        "node_modules/.vite-temp/cache",
        "node_modules/.vitest-cache/cache",
    )
    KEPT = (
        ".env",
        ".local/notes.md",
        ".terraform/providers/provider",
        "node_modules/nx/index.js",
        "openapi/api_public.json",
        "secrets/dev.enc.yaml",
        "src/index.ts",
        "terraform.tfstate",
    )

    def test_deletes_only_generated_files(self) -> None:
        nx_json = json.loads((REPOSITORY_ROOT / "nx.json").read_text())
        command = nx_json["targetDefaults"]["clean"]["command"]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for path in (*self.GENERATED, *self.KEPT):
                file = root / path
                file.parent.mkdir(parents=True, exist_ok=True)
                file.touch()

            subprocess.run(command, shell=True, check=True, cwd=root)

            for path in self.GENERATED:
                self.assertFalse((root / path).exists(), path)
            for path in self.KEPT:
                self.assertTrue((root / path).exists(), path)


if __name__ == "__main__":
    unittest.main()
