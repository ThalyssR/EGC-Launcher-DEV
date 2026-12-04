import io,json,tempfile,unittest,zipfile,struct
from pathlib import Path
from unittest.mock import patch
import desktop,updates
class Test017(unittest.TestCase):
 def test_channel(self):
  with self.assertRaises(ValueError):updates.latest('wrong/repo')
 def test_update_asset(self):
  tag='v9.9.9';url=f'https://github.com/{updates.REPOSITORY}/releases/download/{tag}/{updates.ASSET}'
  data={'tag_name':tag,'assets':[{'name':updates.ASSET,'digest':'sha256:'+'a'*64,'browser_download_url':url}]}
  with patch.object(updates,'urlopen',return_value=io.BytesIO(json.dumps(data).encode())):
   self.assertEqual(updates.latest(updates.REPOSITORY)['url'],url)
  data['assets'][0]['browser_download_url']='https://example.com/not.zip'
  with patch.object(updates,'urlopen',return_value=io.BytesIO(json.dumps(data).encode())):
   with self.assertRaises(ValueError):updates.latest(updates.REPOSITORY)
 def test_texture_allowlist(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);jar=root/'runtime/versions/1.21.1/client.jar';jar.parent.mkdir(parents=True)
   raw=b'\x89PNG\r\n\x1a\n'+b'\0\0\0\rIHDR'+struct.pack('>II',16,16)
   with zipfile.ZipFile(jar,'w') as z:z.writestr('assets/minecraft/textures/item/snowball.png',raw)
   self.assertEqual(desktop.local_item_texture('snowball',root),raw)
   self.assertIsNone(desktop.local_item_texture('../private',root))
   self.assertIsNone(desktop.local_item_texture('bow',root))
if __name__=='__main__':unittest.main()
