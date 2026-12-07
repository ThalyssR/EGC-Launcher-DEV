
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from subprocess import CompletedProcess
import game, httpdiag
from common import save


class PrivateJavaTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()

        self.java = self.root / 'runtime' / 'java-runtime-delta' / 'windows-x64' / 'java-runtime-delta' / 'bin' / 'java.exe'

        save(
            self.root / 'versions/1.21.1/1.21.1.json',
            {
                'javaVersion': {
                    'component': 'java-runtime-delta',
                    'majorVersion': 21
                }
            }
        )

        self.mc = Mock()
        self.mc.runtime.get_executable_path.return_value = str(
            self.java.with_name('javaw.exe')
        )
        self.mc.runtime.install_jvm_runtime.side_effect = self.install_java

    def install_java(self, *args, **kwargs):
        self.java.parent.mkdir(parents=True, exist_ok=True)
        self.java.touch()

    def assert_java_path(self, result):
        self.assertTrue(Path(result).samefile(self.java))

    def test_absent_download_and_reuse_without_path(self):
        with patch.dict(os.environ, {
            'PATH': '',
            'JAVA_HOME': 'invalid'
        }), patch.object(
            game.subprocess,
            'run',
            return_value=CompletedProcess(
                [], 0, '', 'openjdk version "21.0.5"'
            )
        ) as run:

            self.assert_java_path(
                game.private_java(self.mc, self.root, '1.21.1')
            )

            self.assert_java_path(
                game.private_java(self.mc, self.root, '1.21.1')
            )

        self.mc.runtime.install_jvm_runtime.assert_called_once_with(
            'java-runtime-delta',
            str(self.root),
            callback=None
        )

        command = run.call_args.args[0]
        self.assert_java_path(command[0])
        self.assertEqual(command[1:], ['-version'])

    def test_wrong_version_is_repaired(self):
        self.install_java()

        results = [
            CompletedProcess([], 0, '', 'java version "17.0.1"'),
            CompletedProcess([], 0, '', 'openjdk version "21.0.5"')
        ]

        with patch.object(game.subprocess, 'run', side_effect=results):
            self.assert_java_path(
                game.private_java(self.mc, self.root, '1.21.1')
            )

        self.mc.runtime.install_jvm_runtime.assert_called_once()

    def test_invalid_binary_is_reported(self):
        self.install_java()

        with patch.object(
            game.subprocess,
            'run',
            side_effect=OSError('bad executable')
        ):
            with self.assertRaisesRegex(ValueError, 'Java 21'):
                game.private_java(self.mc, self.root, '1.21.1')

    def test_external_executable_rejected(self):
        self.mc.runtime.get_executable_path.return_value = str(
            self.root / 'outside.exe'
        )

        (self.root / 'outside.exe').touch()

        with patch.object(game.subprocess, 'run') as run:
            with self.assertRaisesRegex(ValueError, 'Java 21'):
                game.private_java(self.mc, self.root, '1.21.1')

            run.assert_not_called()

    def test_inherited_loader_version(self):
        save(
            self.root / 'versions/fabric-test/fabric-test.json',
            {'inheritsFrom': '1.21.1'}
        )

        self.install_java()

        with patch.object(
            game.subprocess,
            'run',
            return_value=CompletedProcess(
                [], 0, '', 'openjdk version "21.0.5"'
            )
        ):
            self.assert_java_path(
                game.private_java(self.mc, self.root, 'fabric-test')
            )

    def test_diagnostics_no_sensitive_url(self):
        with patch.object(httpdiag, '_log') as log:
            httpdiag.record(
                'https://api.github.com/repos/private-owner/private-repo/releases/latest?token=secret'
            )

            args = str(log.info.call_args)

            self.assertIn('repos/releases', args)
            self.assertNotIn('secret', args)
            self.assertNotIn('private-owner', args)


if __name__ == '__main__':
    unittest.main()
