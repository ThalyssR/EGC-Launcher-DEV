import base64, json, os, tempfile, unittest, zipfile
from pathlib import Path
from types import SimpleNamespace
from contextlib import nullcontext
from unittest.mock import patch,Mock
from common import read
import multi, survival

class Survival(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data=Path(tmp.name)
        ctx=patch.object(survival,'DATA',self.data)
        ctx.start()
        self.addCleanup(ctx.stop)
        self.app=SimpleNamespace(slot=1,transaction=nullcontext,job={'phase':'idle'},
            local_worlds=lambda:read(self.data/'survival-instances.json',{}),
            survival_versions=lambda loader:['1.20.1'])
        self.w=survival.manage(self.app,'survival-create',dict(name='Teste',version='1.20.1',loader='vanilla',executor='java'))
    def test_party(self):
        folder=survival.directory(self.app,self.w['id'])
        for rel in ('mods/test.jar','resourcepacks/pack.zip','shaderpacks/s.zip','saves/personal.zip'):
            f=folder/rel;f.parent.mkdir(parents=True)
            with zipfile.ZipFile(f,'w') as z:z.writestr('example',os.urandom(79199))
        def transfer(op,**d):return survival.files(self.app,op,d)
        offer=transfer('offer',id=self.w['id'])
        self.assertEqual(len(offer['files']),3)
        result=transfer('receive',leader='tester',**offer)
        key=result['item']['id']
        for i in list(result['pending']):
            row=offer['files'][i]
            for offset in range(0,row['size'],survival.BLOCK):
                chunk=transfer('send',token=offer['token'],index=i,offset=offset)
                transfer('chunk',token=result['token'],index=i,offset=offset,**chunk)
        transfer('commit',token=result['token'])
        copy=survival.directory(self.app,key)
        self.assertFalse((copy/'saves').exists())
        self.assertEqual((copy/'mods/test.jar').read_bytes(),(folder/'mods/test.jar').read_bytes())
        again=transfer('receive',leader='tester',**offer)
        self.assertEqual(again['pending'],[])
        self.assertEqual(key,again['item']['id'])
        transfer('commit',token=again['token'])
        self.assertEqual(len(self.app.local_worlds()),2)
        for path in ['mods/../mod.jar','../bad.jar','mods/con.jar','mods/bad.exe','saves/save.zip','mods/test.jar:zone']:
            self.assertFalse(survival.allowed(path))
    def test_edit_delete(self):
        key=self.w['id']
        survival.manage(self.app,'survival-edit',dict(id=key,name='Teste B'))
        self.assertEqual(self.app.local_worlds()[key]['name'],'Teste B')
        survival.manage(self.app,'survival-delete',dict(id=key))
        self.assertNotIn(key,self.app.local_worlds())
    def test_restore(self):
        sessions=multi.Sessions(self.data)
        confirm=Mock(return_value=False)
        sessions.active=lambda:[dict(slot=1,pid=123)]
        sessions.visible=lambda s:False
        self.assertFalse(sessions.acquire(confirm))
        confirm.assert_not_called()
        self.assertEqual(read(sessions.command(1),{}),{'action':'show','pid':123})
        sessions.visible=lambda s:True
        self.assertFalse(sessions.acquire(confirm))
        confirm.assert_called_once()
    def test_incompatible_executor(self):
        with self.assertRaises(ValueError):
            survival.manage(self.app,'survival-create',dict(name='Teste',version='1.20.1',loader='vanilla',executor='unsupported'))
