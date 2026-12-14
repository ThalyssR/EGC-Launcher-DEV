"""Private editorial console served through the administrator's loopback tunnel."""
import hmac
import os
import json
import re
from common import https, pack, gallery
import hashlib
import tempfile
import sqlite3
import threading
from contextlib import closing
from http.server import ThreadingHTTPServer
from pathlib import Path
from editorial import change
from hub import JsonHandler
from common import configured_secret


def store_media(root,stream,size):
    if not 12<=size<=150*1024**2:raise ValueError('Cada arquivo deve ter até 150 MiB.')
    first=stream.read(12)
    if first.startswith(b'\x89PNG\r\n\x1a\n'):ext='png'
    elif first.startswith(b'\xff\xd8\xff'):ext='jpg'
    elif first[:4]==b'RIFF' and first[8:]==b'WEBP':ext='webp'
    elif first[4:8]==b'ftyp' and first[8:] in (b'isom',b'iso2',b'mp41',b'mp42',b'avc1',b'M4V ',b'iso5',b'iso6'):ext='mp4'
    else:raise ValueError('Use JPG, PNG, WebP ou MP4.')
    if ext!='mp4' and size>12*1024**2:raise ValueError('Cada foto deve ter até 12 MiB.')
    root.mkdir(parents=True,exist_ok=True)
    sha=hashlib.sha256(first)
    with tempfile.NamedTemporaryFile(dir=root,delete=False) as file:
        tmp=Path(file.name)
    try:
        with tmp.open('wb') as out:
            out.write(first)
            left=size-12
            while left:
                block=stream.read(min(left,1024**2))
                if not block:raise ValueError('Envio interrompido.')
                out.write(block)
                sha.update(block)
                left-=len(block)
        name=sha.hexdigest()+'.'+ext
        os.replace(tmp,root/name)
        return {'src':'/packs/media/'+name,'kind':'video' if ext=='mp4' else 'image'}
    finally:tmp.unlink(missing_ok=True)


def start_admin(hub):
    key=os.environ.get('EGC_ADMIN_KEY','')
    if not configured_secret(key):raise ValueError('Chave administrativa inválida.')
    page=Path(__file__).with_name('admin-editorial.html').read_bytes()
    class Editor(JsonHandler):
        def do_GET(self):
            if self.path not in ('/','/carrossel'):return self.send({},404)
            self.send(page,kind='text/html; charset=utf-8')
        def do_POST(self):
            if self.path not in ('/editorial','/wallpaper','/upload-media'):return self.send({},404)
            if not hmac.compare_digest(self.headers.get('Authorization','').encode(),('Bearer '+key).encode()):return self.send({'error':'Chave de administrador inválida.'},403)
            try:
                if self.path=='/upload-media':
                    return self.send(store_media(hub.db.parent/'media',self.rfile,int(self.headers.get('Content-Length','0'))))
                d=self.payload()
                if self.path=='/wallpaper':
                    with hub.lock,closing(sqlite3.connect(hub.db)) as db,db:
                        if d.get('operation')=='maintenance':
                            row=db.execute('SELECT doc FROM packs WHERE id=?',(d.get('id'),)).fetchone()
                            if not row or type(d.get('enabled')) is not bool:raise ValueError('Instância ou estado inválido.')
                            doc=json.loads(row[0])
                            if d['enabled'] and doc.get('serverStatus')!='maintenance':
                                doc['beforeMaintenance']=doc.get('serverStatus','auto')
                            doc['maintenance']=d['enabled']
                            doc['serverStatus']='maintenance' if d['enabled'] else doc.pop('beforeMaintenance','auto')
                            db.execute('UPDATE packs SET doc=? WHERE id=?',(json.dumps(doc),doc['id']))
                        elif d.get('operation')=='save':
                            row=db.execute('SELECT doc FROM packs WHERE id=?',(d.get('id'),)).fetchone()
                            if not row:raise ValueError('Instância indisponível.')
                            doc=json.loads(row[0])
                            url=str(d['wallpaper']).strip()
                            if url:https(url)
                            if d['wallpaperFit'] not in ('contain','cover','art') or d['wallpaperType'] not in ('video','image') or not re.fullmatch('#[0-9a-fA-F]{6}',d['wallpaperBackground']):raise ValueError('Aparência inválida.')
                            for k,lo,hi in [('wallpaperZoom',25,250),('wallpaperX',0,100),('wallpaperY',0,100),('cropTop',0,45),('cropRight',0,45),('cropBottom',0,45),('cropLeft',0,45)]:doc[k]=max(lo,min(hi,int(d[k])))
                            for k in ('wallpaperType','wallpaperFit','wallpaperBackground'):doc[k]=d[k]
                            doc['wallpaper']=url
                            if 'gallery' in d:doc['gallery']=gallery(d['gallery'])
                            for field in ('contentAnchor','profileSide','profileWidth','notesHeight','avatarScale','frameLocked','titleAlign','descriptionAlign','buttonsAlign'):
                                if field in d:doc[field]=d[field]
                            checked=pack(doc)
                            for field in ('contentAnchor','profileSide','profileWidth','notesHeight','avatarScale','frameLocked','titleAlign','descriptionAlign','buttonsAlign'):doc[field]=checked[field]
                            db.execute('UPDATE packs SET doc=? WHERE id=?',(json.dumps(doc),doc['id']))
                        self.send([json.loads(row[0]) for row in db.execute('SELECT doc FROM packs ORDER BY id')])
                    return
                if d.get('operation') not in ('editorial-list','editorial-save','editorial-remove'):raise ValueError('Operação inválida.')
                with hub.lock,closing(sqlite3.connect(hub.db)) as db,db:
                    result=change(db,d['operation'],d)
                self.send(result)
            except (ValueError,KeyError) as e:self.send({'error':str(e)},400)
    server=ThreadingHTTPServer(('127.0.0.1',int(os.getenv('EGC_EDITOR_PORT','37644'))),Editor)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    return server
