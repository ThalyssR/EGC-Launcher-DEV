import io,json,tempfile,unittest,zipfile,struct
from pathlib import Path
from unittest.mock import patch
import desktop,updates
class Test017(unittest.TestCase):
 def test_channel(self):
  with self.assertRaises(ValueError):updates.latest('wrong/repo')
 def test_update_asset(self):
  version='9.9.9';url=f'https://github.com/{updates.REPOSITORY}/releases/download/v{version}/{updates.ASSET}'
  data={'version':version,'repository':updates.REPOSITORY,'channel':updates.CHANNEL,'update':{'sha256':'a'*64,'url':url}}
  with tempfile.TemporaryDirectory() as tmp,patch.object(updates,'DATA',Path(tmp)),patch.object(updates,'urlopen',return_value=io.BytesIO(json.dumps(data).encode())) as net:
   for _ in range(60):self.assertEqual(updates.latest(updates.REPOSITORY)['url'],url)
   net.assert_called_once()
   self.assertNotIn('api.github.com',net.call_args.args[0].full_url)
  data['update']['url']='https://example.com/not.zip'
  with self.assertRaises(ValueError):updates.parse_manifest(data)
 def test_catalog_failure_cached(self):
  with tempfile.TemporaryDirectory() as tmp,patch.object(updates,'DATA',Path(tmp)),patch.object(updates,'urlopen',side_effect=OSError('offline')) as net:
   for _ in range(10):
    with self.assertRaises(ValueError):updates.latest(updates.REPOSITORY)
   net.assert_called_once()
 def test_texture_allowlist(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);jar=root/'runtime/versions/1.21.1/client.jar';jar.parent.mkdir(parents=True)
   raw=b'\x89PNG\r\n\x1a\n'+b'\0\0\0\rIHDR'+struct.pack('>II',16,16)
   with zipfile.ZipFile(jar,'w') as z:z.writestr('assets/minecraft/textures/item/snowball.png',raw)
   self.assertEqual(desktop.local_item_texture('snowball',root),raw)
   self.assertIsNone(desktop.local_item_texture('../private',root))
   self.assertIsNone(desktop.local_item_texture('bow',root))
if __name__=='__main__':unittest.main()
