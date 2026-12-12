import hashlib, json, tempfile, threading, time, unittest, zipfile
from pathlib import Path
from unittest.mock import Mock,patch
import desktop,game
from common import save

class Test016(unittest.TestCase):
 def test_guest_profile_requires_link(self):
  a=desktop.Desktop.__new__(desktop.Desktop)
  ms={'mode':'microsoft','uuid':'a'*32,'name':'Player'}
  a.settings={'profiles':[ms]}
  self.assertIsNone(a.game_profile({'mode':'guest','name':'Local'}))
  self.assertIs(a.game_profile({'mode':'guest','name':'Local','gameAccount':'microsoft:'+'a'*32}),ms)
  self.assertIs(a.game_profile(ms),ms)
 def test_microsoft_calls_game_launch(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);a=desktop.Desktop.__new__(desktop.Desktop)
   ms={'mode':'microsoft','uuid':'a'*32,'name':'LicensedPlayer'}
   a.settings={'profile':ms,'profiles':[ms],'ram':{},'telemetry':False,'audio':{}}
   a.sessions=None;a.slot=1;a.lock=threading.RLock();a.cancel_event=threading.Event();a.job={'phase':'idle'};a.worker_active=False;a.exiting=False;a.process=None;a.game_job=None
   item={'id':'pack','ram':4,'maintenance':False,'server':''};a.talk=Mock(return_value=[item]);a.set_overlay=Mock();a.cfg={'microsoftClientId':'test'}
   acct=root/'account.bin';acct.write_bytes(b'test');a.account_file=Mock(return_value=acct)
   mc=Mock();mc.microsoft_account.complete_refresh.return_value={'id':ms['uuid'],'access_token':'valid-test-token','refresh_token':'new-token'}
   proc=Mock();proc.poll.return_value=None;proc.wait.return_value=0
   with patch.object(desktop,'DATA',root),patch.object(desktop,'pack',side_effect=lambda p:p),patch.object(desktop,'protect',side_effect=lambda b,*args:b),patch.object(desktop.memory,'effective',return_value=4),patch.object(game,'engine',return_value=mc),patch.object(game,'install',return_value=(root,'1.21.1',False)),patch.object(game,'verify_entitlement') as verify,patch.object(game,'launch',return_value=proc) as launch,patch.object(desktop.voicebridge,'apply_devices'),patch.object(desktop.lifecycle,'bind_game',return_value=None):
    a.start('pack');deadline=time.monotonic()+3
    while a.worker_active and time.monotonic()<deadline:time.sleep(.01)
    self.assertFalse(a.worker_active);self.assertEqual(a.job['phase'],'idle');verify.assert_called_once_with('valid-test-token',ms['uuid']);launch.assert_called_once_with(item,root,'1.21.1',{**ms,'egcPort':desktop.PORT},'valid-test-token',4,slot=1)
 def test_cancel(self):
  a=desktop.Desktop.__new__(desktop.Desktop);a.lock=threading.RLock();a.cancel_event=threading.Event();a.job={'phase':'install'};a.process=None
  a.cancel();self.assertTrue(a.cancel_event.is_set());self.assertTrue(a.job['canceling'])
  with self.assertRaises(InterruptedError):a.report('next',1)
 def test_repair_keeps_world_and_preferences(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);archive=root/'original.zip';
   with zipfile.ZipFile(archive,'w') as z:z.writestr('mods/example.jar',b'new');z.writestr('options.txt','new opts')
   sha=hashlib.sha256(archive.read_bytes()).hexdigest();item={'id':'test','minecraft':'1.21.1','release':'1','url':'https://example.org/pack.zip','sha256':sha,'packageType':'zip','loader':'vanilla','loaderVersion':''}
   folder=root/'instances/test/game';(folder/'mods').mkdir(parents=True);(folder/'saves/world').mkdir(parents=True);(folder/'saves/world/level.dat').write_bytes(b'world');(folder/'mods/example.jar').write_bytes(b'broken');(folder/'options.txt').write_text('my opts');save(folder/'egc-instance.json',{'signature':game.instance_signature(item),'version':'1.21.1','managed':['mods/example.jar']})
   def fake_download(url,dest,*args):dest.write_bytes(archive.read_bytes())
   with patch.object(game,'DATA',root),patch.object(game,'engine',return_value=Mock()),patch.object(game,'download',side_effect=fake_download),patch.object(game,'ensure_runtime',return_value='1.21.1'):
    dest,version,changed=game.install(item,lambda *a:None,repair=True)
   self.assertTrue(changed);self.assertEqual((dest/'mods/example.jar').read_bytes(),b'new');self.assertEqual((dest/'saves/world/level.dat').read_bytes(),b'world');self.assertEqual((dest/'options.txt').read_text(encoding='utf-8-sig'),'my opts')
 def test_guest_cannot_directly_bypass_entitlement(self):
  with patch.object(game,'engine',return_value=Mock()):
   with self.assertRaises(PermissionError):game.launch({},Path('.'),'x',{'mode':'guest','name':'Local'},'0',4)
 def test_local_sound_verified(self):
  with tempfile.TemporaryDirectory() as tmp:
   p=Path(tmp);assets=p/'runtime/assets';(assets/'indexes').mkdir(parents=True);raw=b'OggS'+b'example';digest=hashlib.sha1(raw).hexdigest();f=assets/'objects'/digest[:2]/digest;f.parent.mkdir(parents=True);f.write_bytes(raw);save(assets/'indexes/test.json',{'objects':{'minecraft/sounds/random/bow.ogg':{'hash':digest}}})
   self.assertEqual(desktop.local_arrow_sound('shoot',p),raw);self.assertIsNone(desktop.local_arrow_sound('other',p));f.write_bytes(b'OggSbad');self.assertIsNone(desktop.local_arrow_sound('shoot',p))
if __name__=='__main__':unittest.main()
