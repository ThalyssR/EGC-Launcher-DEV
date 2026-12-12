import hashlib, tempfile, threading, time, unittest, zipfile
from pathlib import Path
from unittest.mock import Mock,patch
import game,desktop
from test_014 import Response
from common import save

class Test018(unittest.TestCase):
 def test_parallel_ranges(self):
  data=bytes(range(256))*16;sha=hashlib.sha256(data).hexdigest();seen=[];guard=threading.Lock()
  def get(req,timeout):
   header=req.get_header('Range');h={'Content-Length':str(len(data)),'Accept-Ranges':'bytes','ETag':'"a"'}
   if not header:return Response(data,200,h)
   with guard:seen.append(header)
   a,b=map(int,header[6:].split('-'));return Response(data[a:b+1],206,{**h,'Content-Range':f'bytes {a}-{b}/{len(data)}','Content-Length':str(b-a+1)})
  with tempfile.TemporaryDirectory() as tmp,patch.object(game,'PARALLEL_MIN',1),patch.object(game,'urlopen',side_effect=get):
   p=Path(tmp)/'pack';game.download('https://example.org/p.zip',p,sha,'sha256',lambda a,b:None)
   self.assertEqual(p.read_bytes(),data);self.assertEqual(len(seen),4)
 def test_parallel_fallback(self):
  data=b'abcde'*1000;sha=hashlib.sha256(data).hexdigest();seen=[]
  def get(req,timeout):
   seen.append(req.get_header('Range'));return Response(data,200,{'Content-Length':str(len(data)),'Accept-Ranges':'bytes','ETag':'"a"'})
  with tempfile.TemporaryDirectory() as tmp,patch.object(game,'PARALLEL_MIN',1),patch.object(game,'urlopen',side_effect=get):
   p=Path(tmp)/'pack';game.download('https://example.org/p.zip',p,sha,'sha256',lambda a,b:None)
   self.assertEqual(p.read_bytes(),data);self.assertEqual(seen.count(None),2)
 def test_parallel_hash_rejection(self):
  data=b'abcdefgh'*100;sha='0'*64
  def get(req,timeout):
   h={'Content-Length':str(len(data)),'Accept-Ranges':'bytes','ETag':'"a"'};header=req.get_header('Range')
   if not header:return Response(data,200,h)
   a,b=map(int,header[6:].split('-'));return Response(data[a:b+1],206,{**h,'Content-Range':f'bytes {a}-{b}/{len(data)}','Content-Length':str(b-a+1)})
  with tempfile.TemporaryDirectory() as tmp,patch.object(game,'PARALLEL_MIN',1),patch.object(game,'urlopen',side_effect=get):
   p=Path(tmp)/'pack'
   with self.assertRaisesRegex(ValueError,'integridade'):game.download('https://example.org/p.zip',p,sha,'sha256',lambda a,b:None)
   self.assertFalse(p.exists())
 def test_cache_repair(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);z=root/'pack.zip'
   with zipfile.ZipFile(z,'w') as a:a.writestr('mods/test.jar','correct')
   data=z.read_bytes();sha=hashlib.sha256(data).hexdigest();item={'id':'test','minecraft':'1.21.1','release':'1','url':'https://example.org/p.zip','sha256':sha,'packageType':'zip','loader':'vanilla','loaderVersion':''}
   response=Response(data,200,{'Content-Length':str(len(data))})
   with patch.object(game,'DATA',root),patch.object(game,'engine',return_value=Mock()),patch.object(game,'ensure_runtime',return_value='1.21.1'),patch.object(game,'urlopen',return_value=response) as net:
    folder,_,_=game.install(item,lambda *a:None);(folder/'mods/test.jar').write_text('wrong');game.install(item,lambda *a:None,repair=True)
    net.assert_called_once();self.assertEqual((folder/'mods/test.jar').read_text(encoding='utf-8-sig'),'correct')
 def test_mrpack_parallel(self):
  import json
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);z=root/'pack.mrpack';stage=root/'stage';stage.mkdir();data=b'mod';digest=hashlib.sha1(data).hexdigest()
   index={'game':'minecraft','formatVersion':1,'dependencies':{'minecraft':'1.21.1'},'files':[{'path':f'mods/{n}.jar','hashes':{'sha1':digest},'downloads':[f'https://example.org/{n}']} for n in range(4)]}
   with zipfile.ZipFile(z,'w') as a:a.writestr('modrinth.index.json',json.dumps(index))
   barrier=threading.Barrier(4)
   def fake(url,dest,expected,algo,progress,**kwargs):
    barrier.wait(timeout=3);dest.write_bytes(data);progress(3,3)
   with patch.object(game,'download',side_effect=fake):
    _,paths=game.prepare_pack(z,stage,'1.21.1',lambda *a:None)
   self.assertEqual(len(paths),4)
 def test_guest_install_without_login(self):
  from common import ROOT,read
  if read(ROOT/'community.json',{}).get('releaseChannel')!='dev':self.skipTest('DEV only')
  with tempfile.TemporaryDirectory() as tmp,patch.object(desktop,'DATA',Path(tmp)):
   a=desktop.Desktop();self.assertIsNone(a.settings['profile']);
   with patch.object(a,'social_auth',return_value={'name':'Tester','id':'abc123'}):a.api('guest',{'name':'Tester','pin':'7391','operation':'register'})
   self.assertEqual(a.settings['profile']['mode'],'guest');self.assertIsNone(a.game_profile(a.settings['profile']))
   item={'id':'test','ram':4,'maintenance':False,'server':''};a.talk=Mock(return_value=[item]);a.set_overlay=Mock()
   with patch.object(desktop,'pack',side_effect=lambda p:p),patch.object(game,'engine',return_value=Mock()),patch.object(game,'install',return_value=(Path(tmp),'1.21.1',True)) as install,patch.object(game,'verify_entitlement') as verify,patch.object(game,'launch') as launch:
    a.api('download-pack',{'id':'test'});deadline=time.monotonic()+3
    while a.worker_active and time.monotonic()<deadline:time.sleep(.01)
    self.assertTrue(a.job.get('installed'));install.assert_called_once();verify.assert_not_called();launch.assert_not_called()
    proc=Mock();proc.poll.return_value=None;proc.wait.return_value=0
    with patch.object(game,'launch_local',return_value=proc) as local,patch.object(desktop.memory,'effective',return_value=4),patch.object(desktop.voicebridge,'apply_devices'),patch.object(desktop.lifecycle,'bind_game',return_value=None):
     a.api('play',{'id':'test'});deadline=time.monotonic()+3
     while a.worker_active and time.monotonic()<deadline:time.sleep(.01)
     self.assertEqual(a.job['phase'],'idle');local.assert_called_once_with(Path(tmp),'1.21.1',{**a.settings['profile'],'egcPort':desktop.PORT},4,slot=1);verify.assert_not_called();launch.assert_not_called()
if __name__=='__main__':unittest.main()
