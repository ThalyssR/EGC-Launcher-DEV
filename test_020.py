import os,struct,json,tempfile,threading,time,unittest,zipfile
from pathlib import Path
from unittest.mock import Mock,patch
import desktop,game,presence
class Test020(unittest.TestCase):
 def test_play_is_starting_not_install(self):
  a=desktop.Desktop.__new__(desktop.Desktop);a.lock=threading.RLock();a.job={'phase':'idle'};a.worker_active=False;a.cancel_event=threading.Event();a.sessions=None;a.slot=1;a.cfg={'releaseChannel':'public'};a.settings={'profile':{'mode':'microsoft','name':'Tester','uuid':'a'*32},'ram':{}};a.talk=Mock(return_value=[{'id':'test','ram':4,'maintenance':False}])
  with patch.object(desktop,'pack',side_effect=lambda p:p),patch.object(desktop.memory,'effective',return_value=4),patch.object(desktop.threading,'Thread'):
   result=a.start('test');self.assertEqual(result['phase'],'starting');self.assertEqual(result['operation'],'play')
  a.worker_active=False;a.job={'phase':'idle'}
  with patch.object(desktop,'pack',side_effect=lambda p:p),patch.object(desktop.threading,'Thread'):
   result=a.start('test',download_only=True);self.assertEqual(result['phase'],'install');self.assertEqual(result['operation'],'download')
 def test_stop_requests_only_active_process(self):
  a=desktop.Desktop.__new__(desktop.Desktop);a.lock=threading.RLock();a.exiting=False;a.job={'phase':'playing','pack':'test'};a.stop_requested=False;a.process=Mock();a.process.poll.return_value=None;a.process.pid=123;a.sessions=None
  a._api('stop-game',{});a.process.terminate.assert_called_once();self.assertTrue(a.job['stopping']);a._api('stop-game',{});a.process.terminate.assert_called_once()
 def test_presence_payload(self):
  value=presence.activity('El Cobblemon',100,'EGC');self.assertEqual(value['buttons'][0]['url'],presence.SITE);self.assertEqual(value['timestamps']['start'],100)
  raw=presence.frame(1,value);op,n=struct.unpack('<II',raw[:8]);self.assertEqual((op,n),(1,len(raw)-8));self.assertEqual(json.loads(raw[8:]),value)
 def test_tnt_asset_fixed_path(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d);j=p/'runtime/versions/test/test.jar';j.parent.mkdir(parents=True)
   png=b'\x89PNG\r\n\x1a\n'+b'\x00\x00\x00\x0dIHDR'+struct.pack('>II',16,16)
   with zipfile.ZipFile(j,'w') as z:z.writestr('assets/minecraft/textures/block/tnt_side.png',png)
   self.assertEqual(desktop.local_item_texture('tnt',p),png);self.assertIsNone(desktop.local_item_texture('../tnt',p))
if __name__=='__main__':unittest.main()
