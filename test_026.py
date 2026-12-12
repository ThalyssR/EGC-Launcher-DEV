import base64, hashlib, tempfile, unittest, struct, zlib
from pathlib import Path
from unittest.mock import patch

import desktop
from hub import Hub


def texture():
    def part(name, data):
        return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data))
    image = bytes.fromhex('89504e470d0a1a0a')+part(b'IHDR',struct.pack('>IIBBBBB',64,64,8,6,0,0,0))
    image += part(b'IDAT', zlib.compress((b'\0'+bytes([100,190,51,255])*64)*64))+part(b'IEND',b'')
    return 'data:image/png;base64,'+base64.b64encode(image).decode(),image


class Wardrobe(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder=Path(tmp.name)
        ctx=patch.object(desktop,'DATA',self.folder)
        ctx.start()
        self.addCleanup(ctx.stop)
        hub=Hub(self.folder/'server')
        self.a,self.b=[hub.dispatch('social/register',dict(name=name,pin='1234')) for name in ('Alex','Steve')]
        app=self.app=desktop.Desktop.__new__(desktop.Desktop)
        app.sessions=None
        app.slot=1
        app.cfg={'releaseChannel':'public'}
        app.settings={'profile':{'mode':'microsoft','name':'Alex','uuid':'a'*32},'profiles':[]}
        app.journal_path=lambda uid:self.folder/(uid+'.json')
        app.talk=lambda op,d,token:hub.dispatch('social/'+op,d,token)
        app.talk('friend',{'target':'Steve'},self.a['token'])
        app.talk('friend',{'target':self.a['id']},self.b['token'])

    def sync(self):
        app=self.app
        app.talk('sync',app.cosmetic_state(self.a),self.a['token'])
        roster=app.talk('sync',{},self.b['token'])['friends']
        app.cache_cosmetics({},roster,self.b['token'])
        return list((self.folder/'cosmetics/1').glob('*.png'))

    def test_egc_to_microsoft(self):
        png,raw=texture()
        self.app.edit_wardrobe(self.a,dict(skin=png,mode='egc',name='Teste'))
        f,=self.sync()
        self.assertEqual(f.read_bytes(),raw)
        self.assertEqual(f.name,'a'*32+'.classic.'+hashlib.sha256(raw).hexdigest()+'.png')
        self.app.edit_wardrobe(self.a,dict(skin=png,slim=True,toggleOnly=True))
        f,=self.sync()
        self.assertIn('.slim.',f.name)
        self.app.edit_wardrobe(self.a,dict(mode='friends'))
        self.assertFalse(self.sync())
        self.app.edit_wardrobe(self.a,dict(mode='microsoft'))
        self.assertFalse(self.sync())
        _,inventory,active=self.app.wardrobe(self.a)
        self.assertEqual(active,'')
        self.assertEqual(inventory['last'],png)
        self.assertTrue(inventory['items'][0]['slim'])
        self.app.edit_wardrobe(self.a,dict(skin=png,delete=True))
        self.assertFalse(self.app.wardrobe(self.a)[1]['items'])

    def test_import_pending_if_hub_offline(self):
        png,raw=texture()
        with patch.object(self.app,'talk',side_effect=OSError('offline')):
            result=self.app.edit_wardrobe(self.a,dict(skin=png,mode='egc'))
        self.assertTrue(result['pending'])
        _,data,active=self.app.wardrobe(self.a)
        self.assertEqual(active,png)
        self.assertEqual(len(data['items']),1)
        self.app.next_skin_retry=0
        with patch.object(self.app,'social_record',return_value=self.a):
            self.app.retry_wardrobe(self.a)
        self.assertFalse(self.app.wardrobe(self.a)[1].get('pending'))
        f,=self.sync()
        self.assertEqual(f.read_bytes(),raw)

    def test_no_microsoft(self):
        self.app.settings['profile']=None
        with self.assertRaises(ValueError):
            self.app.edit_wardrobe(self.a,dict(mode='microsoft'))
        self.assertEqual(self.app.wardrobe(self.a)[1]['mode'],'egc')

