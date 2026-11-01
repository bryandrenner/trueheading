"""Tests of the Nx targets that `just run` and `just debug` rely on, by convention."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]


class NxTargetTests(unittest.TestCase):
    def setUp(self) -> None:
        # Not `**/project.json`, since a .NET build copies the file into `bin/`.
        self.projects = {
            project["name"]: project.get("targets", {})
            for pattern in ("apps/*", "commands", "infra/*", "libs/*")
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


if __name__ == "__main__":
    unittest.main()
