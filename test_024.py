import unittest
from pathlib import Path
from common import read
import desktop
from unittest.mock import patch

class Test024(unittest.TestCase):
    def test_social_profile_isolation(self):
        a=desktop.Desktop.__new__(desktop.Desktop)
        a.cfg={'releaseChannel':'public'};a.slot=1;a.settings={'profile':{'mode':'microsoft','uuid':'a'*32,'name':'One'}}
        self.assertNotEqual(a.social_key(),a.social_key({'mode':'microsoft','uuid':'b'*32,'name':'Two'}))
    def test_ui_assets(self):
        web=Path(__file__).parent/'web'
        html=(web/'index.html').read_text(encoding='utf-8')
        css=(web/'egc24.css').read_text(encoding='utf-8')
        self.assertIn('friend-online.js',html);self.assertIn('egc24.css',html)
        self.assertIn('egcFriendToast 3s',css)

    def test_installed_launch_overlaps_checks(self):
        import tempfile, threading, time, game
        from unittest.mock import Mock
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);a=desktop.Desktop.__new__(desktop.Desktop)
            ms={'mode':'microsoft','uuid':'a'*32,'name':'LicensedPlayer'}
            a.settings={'profile':ms,'profiles':[ms],'ram':{},'telemetry':False,'audio':{}}
            a.sessions=None;a.slot=1;a.lock=threading.RLock();a.cancel_event=threading.Event();a.job={'phase':'idle'};a.worker_active=False;a.exiting=False;a.process=None;a.game_job=None
            item={'id':'pack','ram':4,'maintenance':False,'server':''};a.talk=Mock(return_value=[item]);a.set_overlay=Mock();a.cfg={'microsoftClientId':'test'}
            acct=root/'account.bin';acct.write_bytes(b'test');a.account_file=Mock(return_value=acct)
            barrier=threading.Barrier(2)
            def refresh(*args):
                barrier.wait(2);return {'id':ms['uuid'],'access_token':'valid-test-token','refresh_token':'new-token'}
            def install(*args,**kwargs):
                barrier.wait(2);return root,'1.21.1',False
            mc=Mock();mc.microsoft_account.complete_refresh.side_effect=refresh
            proc=Mock();proc.poll.return_value=None;proc.wait.return_value=0
            with patch.object(desktop,'DATA',root),patch.object(desktop,'pack',side_effect=lambda p:p),patch.object(desktop,'protect',side_effect=lambda b,*args:b),patch.object(desktop.memory,'effective',return_value=4),patch.object(game,'engine',return_value=mc),patch.object(game,'instance_status',return_value=(True,False)),patch.object(game,'install',side_effect=install),patch.object(game,'verify_entitlement') as verify,patch.object(game,'launch',return_value=proc) as launch,patch.object(desktop.voicebridge,'apply_devices'),patch.object(desktop.lifecycle,'bind_game',return_value=None):
                a.start('pack');deadline=time.monotonic()+4
                while a.worker_active and time.monotonic()<deadline:time.sleep(.01)
                self.assertFalse(a.worker_active);self.assertEqual(a.job['phase'],'idle')
                verify.assert_called_once_with('valid-test-token',ms['uuid']);launch.assert_called_once()
                self.assertIn('account-ready',(root/'launch-timing.log').read_text(encoding='utf-8-sig'))
