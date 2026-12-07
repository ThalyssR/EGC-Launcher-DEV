import unittest
from unittest.mock import patch,Mock
import game

class Test023(unittest.TestCase):
    def test_missing_java(self):
        with patch.object(game.subprocess,'Popen',side_effect=FileNotFoundError):
            with self.assertRaisesRegex(ValueError,'Java'):
                game.start_java(['missing-java.exe'],'.',Mock())
