from contextlib import closing
import sqlite3
import tempfile
import unittest
from pathlib import Path
from hub import Hub
import editorial


class LauncherCommunity(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.hub=Hub(Path(folder.name))
        self.a=self.register('Alex')
        self.b=self.register('Steve')

    def register(self,name):
        return self.hub.dispatch('social/register',{'name':name,'pin':'1234'})

    def call(self,user,op,**data):
        return self.hub.dispatch('social/'+op,data,user['token'])

    def friends(self):
        self.call(self.a,'friend',target='steve')
        pending=self.call(self.b,'sync')['friends']
        self.assertTrue(pending[0]['incoming'])
        self.assertGreater(pending[0]['requested'],0)
        self.call(self.b,'friend',target=self.a['id'])

    def test_session_isolation_and_recovery(self):
        other=self.hub.dispatch('social/login',{'name':'aLeX','pin':'1234'})
        self.assertEqual(other['id'],self.a['id'])
        self.call(other,'logout')
        with self.assertRaises(PermissionError):self.call(other,'sync')
        self.assertEqual(self.call(self.a,'sync')['id'],self.a['id'])
        new=self.hub.dispatch('social/recover',{'name':'Alex','pin':'5678','recovery':self.a['recovery']})
        self.assertEqual(self.call(new,'sync')['id'],self.a['id'])
        with self.assertRaises(PermissionError):self.call(self.a,'sync')

    def test_contacts_chat_and_privacy(self):
        self.assertEqual(self.call(self.b,'search',query='al')[0]['id'],self.a['id'])
        with self.assertRaises(PermissionError):self.call(self.a,'chat-send',target=self.b['id'],body='Olá')
        self.friends()
        self.call(self.a,'create')
        with self.assertRaises(ValueError):self.call(self.b,'join',target=self.a['id'])
        self.call(self.a,'privacy',privacy='open')
        self.call(self.b,'join',target=self.a['id'])
        self.assertEqual(2,len(self.call(self.b,'sync')['members']))
        self.call(self.b,'leave')
        self.call(self.a,'privacy',privacy='private')
        self.call(self.a,'invite',target=self.b['id'])
        self.assertEqual(self.a['id'],self.call(self.b,'sync')['invites'][0]['id'])
        self.call(self.b,'join',target=self.a['id'])
        self.call(self.a,'chat-send',target=self.b['id'],body='Vamos jogar?')
        self.assertEqual('Vamos jogar?',self.call(self.b,'chat-read',target=self.a['id'])[0]['body'])
        self.assertGreater(self.call(self.b,'sync')['chatRevision'],0)
        self.call(self.b,'block',target=self.a['id'])
        self.assertFalse(self.call(self.b,'sync')['party'])
        self.assertFalse(self.call(self.a,'search',query='steve'))
        with self.assertRaises(PermissionError):self.call(self.a,'chat-read',target=self.b['id'])
        self.assertEqual(self.a['id'],self.call(self.b,'blocked')[0]['id'])
        self.call(self.b,'unblock',target=self.a['id'])
        self.assertFalse(self.call(self.b,'sync')['friends'])

    def test_compact_roster_delivers_changes_and_events(self):
        self.friends()
        self.call(self.a,'create')
        self.call(self.a,'invite',target=self.b['id'])
        self.call(self.b,'join',target=self.a['id'])
        before=self.call(self.a,'sync',compact=True)
        unchanged=self.call(self.a,'sync',compact=True,revision=before['revision'])
        self.assertTrue(unchanged['unchanged'])
        self.assertNotIn('friends',unchanged)
        self.call(self.b,'signal',target=self.a['id'],signal={'type':'test'})
        event=self.call(self.a,'sync',compact=True,revision=before['revision'])
        self.assertTrue(event['unchanged'])
        self.assertEqual('signal',event['events'][0]['kind'])
        self.call(self.b,'sync',game=True)
        self.call(self.b,'chat-send',target=self.a['id'],body='Oi')
        after=self.call(self.a,'sync',compact=True,revision=before['revision'])
        self.assertNotEqual(before['revision'],after['revision'])
        self.assertTrue(after['friends'][0]['in_game'])
        self.assertGreater(after['friends'][0]['lastMessage'],0)
        self.assertIn('seen',self.call(self.a,'sync')['friends'][0])

    def test_editorial_destination_and_order(self):
        with closing(sqlite3.connect(self.hub.db)) as db,db:
            doc=dict(kind='banner',title='Novo mundo',media='https://example.org/a.png',order=4,destination='settings')
            item=editorial.change(db,'editorial-save',doc)[0]
            self.assertEqual(('settings',4),(item['destination'],item['order']))
            with self.assertRaises(ValueError):editorial.change(db,'editorial-save',{**doc,'destination':'file:///example'})
            with self.assertRaises(ValueError):editorial.change(db,'editorial-save',{**doc,'destination':'pack:inexistente'})
