import hashlib, io, os, tempfile, unittest, zipfile, sqlite3, json, threading
from pathlib import Path
from unittest.mock import patch
from hub import Hub,send_media
from admin_site import store_media
from common import gallery
import game,desktop

class Partial(io.BytesIO):
    status=206
    def __init__(self,src,start,end):
        super().__init__(src[start:end+1])
        self.headers={'Content-Range':f'bytes {start}-{end}/{len(src)}'}


class Updates(unittest.TestCase):
    def setUp(self):
        d=tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root=Path(d.name)

    def test_social(self):
        hub=Hub(self.root)
        def call(user,op,**d):
            return hub.dispatch('social/'+op,d,user.get('token',''))
        a,b,c=[call({},'register',name=n,pin='1234') for n in ['Ana','Beta','Carol']]
        self.assertEqual(call(a,'search',query='ID: '+b['id'].upper())[0]['id'],b['id'])
        call(a,'friend',target=' beta ')
        self.assertTrue(call(b,'sync')['friends'][0]['incoming'])
        call(b,'friend',target='#'+a['id'].upper())
        call(a,'create')
        with self.assertRaises(ValueError):call(a,'invite',target=c['id'])
        call(a,'invite',target='BeTa')
        call(a,'invite',target='ID: '+b['id'].upper())
        self.assertEqual(len(call(b,'sync')['invites']),1)
        call(b,'join',target=a['id'])
        self.assertEqual(len(call(b,'sync')['members']),2)
        call(a,'block',target=b['id'])
        with self.assertRaises(ValueError):call(a,'invite',target=b['id'])

    def test_gallery(self):
        video=b'\0\0\0\x18ftypmp42'+os.urandom(1000)
        obj=store_media(self.root,io.BytesIO(video),len(video))
        rows=gallery([obj,{'kind':'youtube','src':'https://youtu.be/0123456789a?t=10'}])
        self.assertEqual(rows[1]['src'],'https://www.youtube.com/watch?v=0123456789a')
        with self.assertRaises(ValueError):gallery([{'kind':'youtube','src':'https://youtube.com.example.org/watch?v=0123456789a'}])
        with self.assertRaises(ValueError):store_media(self.root,io.BytesIO(b'x'*100),100)
        from unittest.mock import Mock
        handler=Mock(headers={'Range':'bytes=12-60'},wfile=io.BytesIO())
        send_media(handler,self.root,obj['src'][13:])
        handler.send_response.assert_called_with(206)
        self.assertEqual(handler.wfile.getvalue(),video[12:61])

    def test_delta_zip(self):
        archive=self.root/'new.archive'
        cache=self.root/'old.archive'
        body=os.urandom(2200000)
        def create(extra):
            stream=io.BytesIO()
            with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED) as z:
                z.writestr('mods/a.jar',body)
                z.writestr('mods/diff.jar',extra)
                z.writestr('mods/c.jar',body[:600000])
            return stream.getvalue()
        cache.write_bytes(create(b'before'))
        data=create(os.urandom(10000))
        total=[]
        def request(req,timeout):
            parts=req.get_header('Range').split('=')[1].split('-')
            start,end=(int(parts[0]),int(parts[1])) if parts[0] else (len(data)-int(parts[1]),len(data)-1)
            total.append(end-start+1)
            return Partial(data,start,end)
        def run(digest):return game.delta_zip('https://example.org/pack',archive,cache,digest,lambda *a:None)
        with patch.object(game,'urlopen',request):
            self.assertFalse(run('0'*64))
            self.assertFalse(archive.exists())
            total.clear()
            self.assertTrue(run(hashlib.sha256(data).hexdigest()))
            self.assertEqual(archive.read_bytes(),data)
            self.assertLess(sum(total),len(data)//5)

    def test_guest_cache(self):
        import base64, uuid
        app=desktop.Desktop.__new__(desktop.Desktop)
        app.settings={'profile':{'mode':'guest','name':'Guest'}}
        app.slot=1
        app.cfg={'releaseChannel':'dev'}
        raw=b'png'
        src='data:image/png;base64,'+base64.b64encode(raw).decode()
        with patch.object(desktop,'DATA',self.root):
            app.wardrobe=lambda _: (None,{'items':[{'skin':src,'slim':True}],'mode':'egc'},src)
            app.prime_cosmetics({'id':'player'},app.settings['profile'])
            ident=uuid.UUID(bytes=hashlib.md5(b'OfflinePlayer:Guest').digest(),version=3).hex
            self.assertEqual(next(self.root.rglob('*.png')).name,ident+'.slim.'+hashlib.sha256(raw).hexdigest()+'.png')
            app.wardrobe=lambda _: (None,{'items':[],'mode':'friends'},src)
            app.prime_cosmetics({'id':'player'},app.settings['profile'])
            self.assertFalse(list(self.root.rglob('*.png')))

