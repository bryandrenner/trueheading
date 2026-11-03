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

    def test_only_the_app_host_has_a_start_target(self) -> None:
        # The AppHost starts every other host, so another `start` target would
        # have `nx run-many -t start` start that host twice.
        self.assertEqual(
            [name for name, targets in self.projects.items() if "start" in targets],
            ["app-host"],
        )

    def test_each_host_can_start_alone_and_be_debugged(self) -> None:
        for host in ("api", "public-website"):
            for nx_target in ("dev", "debug"):
                with self.subTest(host=host, nx_target=nx_target):
                    self.assertIn(nx_target, self.projects[host])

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
