import tempfile, unittest, uuid, hashlib
from pathlib import Path
from unittest.mock import Mock,patch
import game
from common import read
IS_DEV=read(Path(__file__).parent / "community.json", {}).get("releaseChannel")=="dev"

class TestLocal(unittest.TestCase):
    @unittest.skipUnless(IS_DEV,"DEV only")
    def test_local_command(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);mc=Mock();mc.command.get_minecraft_command.return_value=['java','-version']
            with patch.object(game,'DATA',root),patch.object(game,'engine',return_value=mc),patch.object(game,'private_java',return_value=str(root/'runtime/java.exe')),patch.object(game,'verify_entitlement') as verify,patch.object(game.subprocess,'Popen') as popen:
                game.launch_local(root,'1.21.1',{'mode':'guest','name':'Tester'},4)
                args=mc.command.get_minecraft_command.call_args.args
                self.assertEqual(args[:2],('1.21.1',str(root/'runtime')))
                self.assertEqual(args[2]['username'],'Tester')
                self.assertEqual(args[2]['uuid'],uuid.UUID(bytes=hashlib.md5(b'OfflinePlayer:Tester').digest(),version=3).hex)
                self.assertEqual(args[2]['token'],'')
                self.assertEqual(args[2]['executablePath'],str(root/'runtime/java.exe'))
                self.assertNotIn('quickPlayMultiplayer',args[2]);self.assertNotIn('server',args[2])
                verify.assert_not_called();popen.assert_called_once()
    def test_restricted_channel(self):
        with patch.object(game,'read',return_value={'releaseChannel':'public'}):
            with self.assertRaises(PermissionError):game.launch_local(Path('.'),'1.21.1',{'mode':'guest','name':'Tester'},4)
    @unittest.skipUnless(IS_DEV,"DEV only")
    def test_invalid_nick(self):
        with self.assertRaises(ValueError):game.launch_local(Path('.'),'1.21.1',{'mode':'guest','name':'bad nick'},4)

if __name__=='__main__':unittest.main()
