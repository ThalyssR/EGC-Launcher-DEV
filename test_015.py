import hashlib, tempfile, zipfile, unittest, sys, types
from pathlib import Path
from unittest.mock import Mock, patch
import instancezip, game
from common import save
class MoreTests(unittest.TestCase):
 def check(self,names,valid=True):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'p.zip'
   with zipfile.ZipFile(p,'w') as z:
    for n in names:z.writestr(n,b'test')
   with zipfile.ZipFile(p) as z:
    if valid:self.assertEqual(len(list(instancezip.checked(z))),len([n for n in names if not n.endswith('/')]))
    else:
     with self.assertRaises(ValueError):list(instancezip.checked(z))
 def test_art_and_mod_names(self):self.check(['config/fancymenu/slideshows/pokedex/images/SecretGarden.png','mods/SecretBlocks.jar','config/accountable.toml','resourcepacks/sample.zip'])
 def test_secret_names(self):
  for name in ['config/accessToken.json','config/password.png','config/credentials.json','config/private.key','config/client_secret.txt','config/accounts.json']:
   with self.subTest(name=name):self.check([name],False)
 def test_windows_paths(self):
  for name in ['mods/../test.jar','mods/CON.txt','mods/file:ads','mods/a.','mods/a ', 'mods/COM¹.jar','mods/AUX.png']:
   with self.subTest(name=name):self.check([name],False)
 def test_case_collision(self):self.check(['mods/A.jar','mods/a.jar'],False)
 def test_directory_collision(self):self.check(['mods/Folder/a.jar','mods/folder/b.jar'],False)
 def test_file_directory_collision(self):self.check(['config/a','config/a/b'],False)
 def test_symlink(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'p.zip';e=zipfile.ZipInfo('mods/link');e.create_system=3;e.external_attr=0o120777<<16
   with zipfile.ZipFile(p,'w') as z:z.writestr(e,'../../a')
   with zipfile.ZipFile(p) as z:
    with self.assertRaises(ValueError):list(instancezip.checked(z))
 def test_loader_cache(self):
  with tempfile.TemporaryDirectory() as d:
   rt=Path(d);mc=Mock();loader=Mock();loader.install.return_value='fabric-test';module=types.ModuleType('minecraft_launcher_lib.mod_loader');module.get_mod_loader=Mock(return_value=loader)
   with patch.dict(sys.modules,{'minecraft_launcher_lib.mod_loader':module}), patch.object(game,'private_java',return_value=str(rt/'runtime/java.exe')):
    self.assertEqual(game.ensure_runtime(mc,rt,'1.21.1',('fabric','0.16.0'),{}),'fabric-test')
    path=rt/'versions'/'fabric-test';path.mkdir(parents=True);(path/'fabric-test.json').write_text('{}')
    self.assertEqual(game.ensure_runtime(mc,rt,'1.21.1',('fabric','0.16.0'),{}),'fabric-test');loader.install.assert_called_once();self.assertEqual(mc.install.install_minecraft_version.call_count,2);self.assertEqual(loader.install.call_args.kwargs['java'],str(rt/'runtime/java.exe'))
 def test_bad_hash(self):
  with tempfile.TemporaryDirectory() as d:
   with self.assertRaises(ValueError):game.download('https://example.org/x',Path(d)/'x','oops','sha256',lambda a,b:None)
if __name__=='__main__':unittest.main()
