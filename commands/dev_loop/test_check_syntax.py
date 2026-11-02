"""Tests of `just check syntax`, against fake formatters and real scripts.

Uses unittest, since these run with only Python's standard library, as
check_syntax.py does.
"""

from __future__ import annotations

import contextlib
import io
import os
import subprocess
import tempfile
import unittest
from collections.abc import Sequence
from pathlib import Path
from unittest import mock

from dev_loop import check_syntax


class CheckSyntaxTests(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        original = Path.cwd()
        self.addCleanup(os.chdir, original)
        os.chdir(self.root)
        subprocess.run(("git", "init", "--quiet", "."), check=True)

    def run_main(
        self,
        prettier: int = 0,
        tofu: int = 0,
        csharpier: str = "",
    ) -> tuple[int, str]:
        real_run = subprocess.run

        def fake_run(
            command: Sequence[str], **kwargs: object
        ) -> subprocess.CompletedProcess:
            if command[0] == "npx":
                return subprocess.CompletedProcess(command, prettier)
            if command[0] == "tofu":
                return subprocess.CompletedProcess(command, tofu)
            if command[0] == "dotnet":
                return subprocess.CompletedProcess(
                    command, 1 if csharpier else 0, stdout=csharpier, stderr=""
                )
            return real_run(command, **kwargs)

        stderr = io.StringIO()
        with mock.patch.object(check_syntax.subprocess, "run", fake_run), (
            contextlib.redirect_stderr(stderr)
        ), contextlib.redirect_stdout(io.StringIO()):
            exit_code = check_syntax.main()
        return exit_code, stderr.getvalue()

    def test_passes_when_everything_parses(self) -> None:
        self.assertEqual(self.run_main()[0], 0)

    def test_ignores_files_that_only_arent_formatted(self) -> None:
        exit_code, _ = self.run_main(
            prettier=check_syntax.PRETTIER_UNFORMATTED,
            tofu=check_syntax.TOFU_UNFORMATTED,
            csharpier="Error ./a.cs - Was not formatted.\n  class A { }\n",
        )

        self.assertEqual(exit_code, 0)

    def test_fails_when_prettier_cant_parse_a_file(self) -> None:
        self.assertEqual(self.run_main(prettier=2)[0], 1)

    def test_fails_when_opentofu_cant_parse_a_file(self) -> None:
        self.assertEqual(self.run_main(tofu=2)[0], 1)

    def test_parses_each_deployables_opentofu_files_but_not_its_packages(self) -> None:
        (self.root / "apps/api/infra").mkdir(parents=True)
        (self.root / "apps/api/node_modules").mkdir()
        tofu_commands: list[Sequence[str]] = []

        def fake_run(
            command: Sequence[str], **kwargs: object
        ) -> subprocess.CompletedProcess:
            tofu_commands.append(command)
            return subprocess.CompletedProcess(command, 0)

        with mock.patch.object(check_syntax.subprocess, "run", fake_run):
            check_syntax.tofu_files_parse()

        self.assertEqual(
            tuple(tofu_commands[0][-2:]), ("infra", str(Path("apps/api/infra")))
        )

    def test_fails_when_csharpier_cant_parse_a_file(self) -> None:
        exit_code, stderr = self.run_main(
            csharpier=(
                "Error ./a.cs - Was not formatted due to syntax errors.\n"
                "  (1,10): error CS1513: } expected\n"
                "Checked 1 files in 69ms.\n"
            )
        )

        self.assertEqual(exit_code, 1)
        self.assertIn("error CS1513", stderr)
        self.assertNotIn("Checked 1 files", stderr)

    def test_fails_on_a_python_file_that_doesnt_parse(self) -> None:
        (self.root / "broken.py").write_text("def broken(:\n")

        exit_code, stderr = self.run_main()

        self.assertEqual(exit_code, 1)
        self.assertIn("broken.py:1", stderr)

    def test_fails_on_a_shell_script_that_doesnt_parse(self) -> None:
        (self.root / "broken.sh").write_text("if true; then\n")

        self.assertEqual(self.run_main()[0], 1)

    def test_reports_every_kind_of_failure_rather_than_only_the_first(self) -> None:
        (self.root / "broken.py").write_text("def broken(:\n")

        exit_code, stderr = self.run_main(prettier=2)

        self.assertEqual(exit_code, 1)
        self.assertIn("broken.py:1", stderr)

    def test_reports_a_missing_tool_instead_of_raising(self) -> None:
        with mock.patch.object(
            check_syntax.subprocess, "run", side_effect=FileNotFoundError("tofu")
        ), contextlib.redirect_stderr(io.StringIO()) as stderr, (
            contextlib.redirect_stdout(io.StringIO())
        ):
            exit_code = check_syntax.main()

        self.assertEqual(exit_code, 1)
        self.assertIn("Couldn't check syntax", stderr.getvalue())


class CSharpierWordingTests(unittest.TestCase):
    """Runs the pinned CSharpier, since a new version could reword its message.

    Skipped where it isn't restored, such as in CI, which doesn't format anything.
    `just verify` restores it, so this runs there.
    """

    ROOT = Path(__file__).resolve().parents[2]

    def setUp(self) -> None:
        try:
            restored = subprocess.run(
                ("dotnet", "csharpier", "--version"),
                capture_output=True,
                check=False,
                cwd=self.ROOT,
            )
        except OSError:
            self.skipTest("The .NET SDK isn't installed.")
        if restored.returncode != 0:
            self.skipTest("CSharpier isn't restored.")

    def test_its_syntax_error_message_still_says_so(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "Broken.cs"
            source.write_text("class Broken {\n")

            result = subprocess.run(
                ("dotnet", "csharpier", "check", str(source)),
                capture_output=True,
                text=True,
                check=False,
                cwd=self.ROOT,
            )

        self.assertIn(check_syntax.CSHARPIER_SYNTAX_ERROR, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
