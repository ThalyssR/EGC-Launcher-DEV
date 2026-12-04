import tempfile,unittest,json
from pathlib import Path
from unittest.mock import patch,Mock
import desktop,presence
class Test021(unittest.TestCase):
 def test_same_social_route_and_token_storage(self):
  with tempfile.TemporaryDirectory() as tmp,patch.object(desktop,'DATA',Path(tmp)),patch.object(desktop,'protect',side_effect=lambda b,*a: b[::-1]):
   a=desktop.Desktop();a.talk=Mock(return_value={'id':'abc','name':'Tester','token':'test-token','recovery':'123'})
   result=a.social_auth('login',{'name':'Tester','pin':'7391'});self.assertNotIn('token',result);self.assertEqual(a.identity(),'test-token');self.assertNotIn(b'test-token',a.social_file(a.social_key()).read_bytes())
 def test_config(self):
  with tempfile.TemporaryDirectory() as tmp,patch.object(desktop,'DATA',Path(tmp)):
   a=desktop.Desktop();self.assertEqual(a.cfg['discordApplicationId'],'1578440995656441966');self.assertEqual(a.cfg['socialHub'],'https://egc-launcher.chilecentral.cloudapp.azure.com')
   response=Mock();response.__enter__=Mock(return_value=response);response.__exit__=Mock(return_value=False);response.read.return_value='{}'
   with patch.object(desktop,'urlopen',return_value=response) as u:
    a.talk('sync',{},'test');self.assertTrue(u.call_args.args[0].full_url.endswith('/api/social/sync'))
    a.talk('catalog',{});self.assertTrue(u.call_args.args[0].full_url.endswith('/api/catalog'))
 def test_discord_assets(self):
  self.assertEqual(presence.activity()['assets']['large_image'],'egc_logo')
if __name__=='__main__':unittest.main()
