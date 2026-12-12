import tempfile, unittest
from pathlib import Path
from unittest.mock import patch, Mock
import desktop, presence
from common import save, VERSION

class Test022(unittest.TestCase):
    def test_default_and_old_preferences(self):
        for old in ({}, {'discordPresence':False,'discordApplicationId':'123456789012345678'}):
            with tempfile.TemporaryDirectory() as tmp, patch.object(desktop,'DATA',Path(tmp)), patch.object(presence,'Presence') as rpc:
                save(Path(tmp)/'settings.json',old)
                a=desktop.Desktop()
                self.assertRegex(VERSION,r'^\d+\.\d+\.\d+$')
                self.assertNotIn('discordPresence',a.settings)
                self.assertNotIn('discordApplicationId',a.settings)
                rpc.return_value.set.assert_called_with(presence.APPLICATION_ID,presence.activity())
                a._api('settings',{'discordPresence':False,'discordApplicationId':'123456789012345678'})
                rpc.return_value.set.assert_called_with('1578440995656441966',presence.activity())
                a.job={'phase':'playing'};a.presence_pack='El Cobblemon';a.presence_started=100
                a.update_presence()
                rpc.return_value.set.assert_called_with(presence.APPLICATION_ID,presence.activity('El Cobblemon',100))
                a.exiting=True;a.update_presence();rpc.return_value.set.assert_called_with('',None)
    def test_ui(self):
        root=Path(__file__).parent/'web'
        html=(root/'index.html').read_text(encoding='utf-8-sig');js=(root/'app.js').read_text(encoding='utf-8-sig')
        for key in ('discordAppId','discordSave','discordPresence'):
            self.assertNotIn(key,html);self.assertNotIn(key,js)
        self.assertIn('data-pref="discordServer"',html)

if __name__=='__main__':unittest.main()
