import hashlib,io,tempfile,unittest,zipfile
from pathlib import Path
from unittest.mock import patch
import game,instancezip
from common import pack,save
class Response(io.BytesIO):
    def __init__(self,data,status,headers): super().__init__(data);self.status=status;self.headers=headers
    def geturl(self): return 'https://example.org/p.zip'
class Tests(unittest.TestCase):
    def test_resume(self):
        with tempfile.TemporaryDirectory() as t:
            data=b'1234567890';h=hashlib.sha256(data).hexdigest();p=Path(t)/'pack';part=p.with_name(p.name+'.'+h+'.part')
            part.write_bytes(data[:4]);save(part.with_suffix('.json'),{'url':'https://example.org/p.zip','etag':'"a"'})
            def get(req,timeout):
                self.assertEqual(req.get_header('Range'),'bytes=4-');self.assertEqual(req.get_header('If-range'),'"a"')
                return Response(data[4:],206,{'Content-Length':'6','Content-Range':'bytes 4-9/10','ETag':'"a"'})
            with patch.object(game,'urlopen',get): game.download('https://example.org/p.zip',p,h,'sha256',lambda a,b:None)
            self.assertEqual(p.read_bytes(),data);self.assertFalse(part.exists())
    def test_range_ignored(self):
        with tempfile.TemporaryDirectory() as t:
            data=b'1234567890';h=hashlib.sha256(data).hexdigest();p=Path(t)/'pack';part=p.with_name(p.name+'.'+h+'.part')
            part.write_bytes(b'xxxx');save(part.with_suffix('.json'),{'url':'https://example.org/p.zip','etag':'"a"'})
            with patch.object(game,'urlopen',lambda *a,**k:Response(data,200,{'Content-Length':'10','ETag':'"b"'})): game.download('https://example.org/p.zip',p,h,'sha256',lambda a,b:None)
            self.assertEqual(p.read_bytes(),data)
    def test_interrupted(self):
        with tempfile.TemporaryDirectory() as t:
            data=b'1234567890';h=hashlib.sha256(data).hexdigest();p=Path(t)/'pack'
            with patch.object(game,'urlopen',lambda *a,**k:Response(data[:4],200,{'Content-Length':'10','ETag':'"a"'})):
                with self.assertRaises(OSError):game.download('https://example.org/p.zip',p,h,'sha256',lambda a,b:None)
            self.assertEqual(p.with_name(p.name+'.'+h+'.part').read_bytes(),data[:4]);self.assertFalse(p.exists())
    def test_manifest(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t)/'a.zip';stage=Path(t)/'stage';stage.mkdir()
            with zipfile.ZipFile(p,'w') as z:z.writestr('manifest.json','{}')
            with self.assertRaisesRegex(ValueError,'CurseForge'):instancezip.extract(p,stage)
            self.assertFalse(list(stage.iterdir()))
    def test_installed_zip(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t)/'a.zip';stage=Path(t)/'stage';stage.mkdir();(stage/'options.txt').write_text('mine')
            with zipfile.ZipFile(p,'w') as z:z.writestr('mods/example.jar','test');z.writestr('options.txt','theirs')
            self.assertEqual(instancezip.extract(p,stage),['mods/example.jar']);self.assertEqual((stage/'options.txt').read_text(encoding='utf-8-sig'),'mine')
    def test_layout(self):
        obj=pack({'id':'test','name':'Test','minecraft':'1.21.1','release':'1','ram':4,'order':1,'wallpaperFit':'art','wallpaperX':200,'wallpaperY':-1})
        self.assertEqual((obj['wallpaperFit'],obj['wallpaperX'],obj['wallpaperY']),('art',100,0))
if __name__=='__main__':unittest.main()
