"""Launcher checks that do not need npm or GGG credentials."""
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import run


class LauncherTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        web = Path(self.temp.name)
        (web / "package.json").write_text('{"name":"web"}')
        (web / "package-lock.json").write_text('{"lockfileVersion":3}')
        patcher = mock.patch.object(run, "WEB", web)
        patcher.start()
        self.addCleanup(patcher.stop)
        marker = mock.patch.object(run, "INSTALL_MARKER", web / "node_modules" / ".poe2-lock.sha256")
        marker.start()
        self.addCleanup(marker.stop)
        (web / "node_modules").mkdir()

    def test_install_only_when_dependencies_or_manifest_change(self):
        with mock.patch.object(run.shutil, "which", return_value="npm"), \
             mock.patch.object(run.subprocess, "run") as command:
            run.ensure_web_dependencies("npm")
            self.assertEqual(command.call_count, 1)
            self.assertEqual(command.call_args.args[0], ["npm", "ci"])
            run.ensure_web_dependencies("npm")
            self.assertEqual(command.call_count, 1)
            (run.WEB / "package-lock.json").write_text('{"lockfileVersion":3,"changed":true}')
            run.ensure_web_dependencies("npm")
            self.assertEqual(command.call_count, 2)

    def test_missing_npm_has_actionable_error(self):
        with mock.patch.object(run.shutil, "which", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "npm was not found"):
                run.npm_command()

    def test_missing_build_is_not_silently_served_as_legacy_ui(self):
        with mock.patch.object(run.subprocess, "run") as command:
            with self.assertRaisesRegex(RuntimeError, "Angular build finished without"):
                run.build_web("npm")
            command.assert_called_once_with(["npm", "run", "build"],
                                            cwd=run.WEB, check=True)


if __name__ == "__main__":
    unittest.main()
