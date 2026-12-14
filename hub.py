"""ServiÃ§o da comunidade. Usa apenas a biblioteca padrÃ£o do Python."""
import argparse
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import shutil
from pathlib import Path

import social_service
from voicebridge import duplicate_pairs
from common import DATA, ROOT, address, digest, pack, read, slug, configured_secret


def turn_credentials(uid, now):
    """Coturn REST: segredo somente no host; credencial temporÃ¡ria por usuÃ¡rio."""
    secret=os.getenv("EGC_TURN_SECRET", "")
    urls=[u.strip() for u in os.getenv("EGC_TURN_URLS", "").split(",") if u.strip()]
    if not configured_secret(secret) or not urls or any(not u.startswith(("turn:", "turns:")) for u in urls): return []
    username=f"{int(now)+86400}:{uid}"
    credential=base64.b64encode(hmac.new(secret.encode(),username.encode(),hashlib.sha1).digest()).decode()
    return [{"urls":urls,"username":username,"credential":credential}]


class Hub:
    def __init__(self, folder):
        folder.mkdir(parents=True, exist_ok=True)
        self.db = folder / "community.sqlite"
        self.lock = threading.RLock()
        with closing(sqlite3.connect(self.db)) as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS packs(id TEXT PRIMARY KEY, doc TEXT);
            CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, token TEXT UNIQUE, name TEXT, seen REAL DEFAULT 0, party TEXT, launcher REAL DEFAULT 0, call REAL DEFAULT 0, game REAL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS friends(a TEXT, b TEXT, accepted INT DEFAULT 0, PRIMARY KEY(a,b));
            CREATE TABLE IF NOT EXISTS invites(target TEXT, leader TEXT, PRIMARY KEY(target,leader));
            CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, target TEXT, sender TEXT, kind TEXT, doc TEXT, created REAL);
            CREATE TABLE IF NOT EXISTS downloads(pack TEXT PRIMARY KEY, total INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY, uid TEXT, expires REAL);
            CREATE TABLE IF NOT EXISTS bindings(pack TEXT, player TEXT, uid TEXT, PRIMARY KEY(pack,player), UNIQUE(pack,uid));
            """)
            if "voice" not in {row[1] for row in db.execute("PRAGMA table_info(users)")}:
                db.execute("ALTER TABLE users ADD COLUMN voice TEXT DEFAULT '{}'")
            if "session" not in {row[1] for row in db.execute("PRAGMA table_info(users)")}:
                db.execute("ALTER TABLE users ADD COLUMN session TEXT DEFAULT ''")
            if not db.execute("SELECT 1 FROM meta WHERE key='seeded'").fetchone():
                db.executemany("INSERT INTO packs VALUES(?,?)", [(i["id"], json.dumps(pack(i))) for i in read(ROOT/"catalog.json",[])])
                db.execute("INSERT INTO meta VALUES('seeded')")
            social_service.setup(db)
            db.commit()

    def dispatch(self, action, d, token=""):
        with self.lock, closing(sqlite3.connect(self.db)) as db, db:
            db.row_factory = sqlite3.Row
            run = db.execute
            now = time.time()
            def catalog():
                return sorted((json.loads(r[0]) for r in run("SELECT doc FROM packs")), key=lambda x:(x["order"],x["name"]))
            if action == "catalog": return catalog()
            if action == "editorial":
                from editorial import feed
                return feed(db)
            if action.startswith("plugin/"):
                instance=slug(d["id"])
                secret=os.getenv("EGC_PLUGIN_KEY_"+instance.upper().replace("-","_"),"")
                if not secret or not hmac.compare_digest(digest(token),digest(secret)): raise PermissionError("Chave do plugin invÃ¡lida.")
                row=run("SELECT doc FROM packs WHERE id=?",(instance,)).fetchone()
                if not row: raise ValueError("InstÃ¢ncia desconhecida.")
                item=json.loads(row[0])
                if action=="plugin/publish":
                    notes=str(d.get("log","")).strip()
                    if notes and not item["log"].startswith(notes): item["log"]=(notes+"\n\n"+item["log"])[:16000]
                    item.update(maintenance=bool(d.get("maintenance")),updated=time.strftime("%Y-%m-%d"))
                    run("UPDATE packs SET doc=? WHERE id=?",(json.dumps(pack(item)),instance))
                    return {"ok":True}
                if action=='plugin/voice-routes':
                    rows=run("SELECT b.player,b.uid,u.party,u.seen,u.voice FROM bindings b JOIN users u ON b.uid=u.id WHERE b.pack=?",(instance,)).fetchall()
                    return {"pairs":duplicate_pairs(rows,now)}
                player=str(d["player"])
                if not re.fullmatch(r"[0-9a-fA-F-]{36}",player): raise ValueError("UUID invÃ¡lido.")
                if action=="plugin/link":
                    row=run("SELECT uid FROM codes WHERE code=? AND expires>?",(digest(d["code"].upper()),now)).fetchone()
                    if not row: raise ValueError("CÃ³digo invÃ¡lido ou expirado.")
                    run("DELETE FROM codes WHERE uid=?",(row[0],))
                    run("INSERT OR REPLACE INTO bindings VALUES(?,?,?)",(instance,player,row[0]))
                    return {"ok":True}
                member=run("SELECT u.id,u.party,u.seen FROM bindings b JOIN users u ON b.uid=u.id WHERE b.pack=? AND b.player=?",(instance,player)).fetchone()
                if not member or not member["party"] or now-member["seen"]>90: return {"members":[]}
                members=run("SELECT id,name FROM users WHERE party=?",(member["party"],)).fetchall()
                if action=="plugin/join" and member["party"]==member["id"] and not item["maintenance"]:
                    for m in members:
                        if m["id"]!=member["id"]: run("INSERT INTO events(target,sender,kind,doc,created) VALUES(?,?,?,?,?)",(m["id"],member["id"],"play",json.dumps({"id":instance}),now))
                return {"members":[m["name"] for m in members]}
            if action.startswith("admin/"): raise PermissionError("AdministraÃ§Ã£o indisponÃ­vel nesta API.")
            scoped=action.startswith('social/')
            if scoped: action=action[7:]
            if action in ('register','login','recover'):
                return social_service.authenticate(db,action,d)
            me = run("SELECT u.* FROM social_sessions s JOIN users u ON u.id=s.uid WHERE s.hash=?",(digest(token),)).fetchone()
            if not me and not scoped:
                me=run("SELECT * FROM users WHERE token=?",(digest(token),)).fetchone()
            if not me: raise PermissionError("SessÃ£o EGC expirada. Entre novamente.")
            if action=='logout':
                run('DELETE FROM social_sessions WHERE hash=?',(digest(token),))
                return {'ok':True}
            if action in ('search','privacy','skin','skin-file','blocked','unblock','block','chat-read','chat-send'):
                return social_service.extra(db,action,d,me)
            uid, party = me["id"], me["party"]
            if action == "link-code":
                code=secrets.token_hex(5).upper()
                run("DELETE FROM codes WHERE uid=? OR expires<?",(uid,now))
                run("INSERT INTO codes VALUES(?,?,?)",(digest(code),uid,now+300))
                return {"code":code}
            def event(target,kind,data):
                run("INSERT INTO events(target,sender,kind,doc,created) VALUES(?,?,?,?,?)",(target,uid,kind,json.dumps(data),now))
            def leave():
                if party == uid:
                    run("UPDATE users SET party=NULL WHERE party=?",(uid,))
                    run("DELETE FROM invites WHERE leader=?",(uid,))
                else: run("UPDATE users SET party=NULL WHERE id=?",(uid,))
            target = str(d.get("target",""))
            if action in ("friend","invite"): target=social_service.resolve(db,uid,target)
            if action == "sync":
                if 'cosmetic_uuid' in d:
                    appearance=str(d['cosmetic_uuid'])
                    if len(appearance)!=32 or any(c not in '0123456789abcdef' for c in appearance): appearance=''
                    run('UPDATE users SET cosmetic_uuid=?,cosmetic_slim=? WHERE id=?',(appearance,int(bool(d.get('cosmetic_slim'))),uid))
                if 'accountSkin' in d:
                    url=str(d['accountSkin'] or '')
                    if len(url)<=1500 and (not url or url.startswith('https://')):
                        run("UPDATE users SET skin=? WHERE id=? AND skin!=? AND skin_custom=0",(url,uid,url))
                session=str(d.get("session",""))[:64]
                if session!=me["session"]:
                    run("UPDATE users SET session=? WHERE id=?",(session,uid))
                    run("DELETE FROM events WHERE kind='signal' AND (target=? OR sender=?)",(uid,uid))
                voice=d.get('voice',{})
                if not isinstance(voice,dict): voice={}
                clean={k:voice.get(k) is True for k in ('mic','hearing')}
                for k in ('connected','audible'):
                    v=voice.get(k,[]); clean[k]=[i for i in v[:8] if isinstance(i,str) and re.fullmatch(r'[a-f0-9]{12}',i)] if isinstance(v,list) else []
                run('UPDATE users SET voice=? WHERE id=?',(json.dumps(clean),uid))
                elapsed = max(0,now-me["seen"]) if d.get("telemetry") is True and session==me["session"] and now-me["seen"]<=20 else 0
                run("UPDATE users SET seen=?,in_game=?,launcher=launcher+?,call=call+?,game=game+? WHERE id=?",(now,int(d.get("game") is True),elapsed,elapsed if party and d.get("call") else 0,elapsed if d.get("game") else 0,uid))
                run("DELETE FROM events WHERE created<?",(now-120,))
                run("DELETE FROM invites WHERE leader IN (SELECT id FROM users WHERE seen<?)",(now-90,))
                run("UPDATE users SET party=NULL WHERE party IN (SELECT id FROM users WHERE id=party AND seen<?)",(now-90,))
                run("UPDATE users SET party=NULL WHERE seen<?",(now-90,))
                party = run("SELECT party FROM users WHERE id=?",(uid,)).fetchone()[0]
                friends=[dict(r) for r in run("SELECT u.id,u.name,u.seen,u.skin,u.cosmetic_uuid,u.cosmetic_slim,u.in_game,f.requested,u.party=(u.id) AND u.privacy=\'open\' AS joinable,f.accepted,f.b=? AS incoming FROM friends f JOIN users u ON u.id=CASE WHEN f.a=? THEN f.b ELSE f.a END WHERE f.a=? OR f.b=?",(uid,uid,uid,uid))]
                members=[dict(r) for r in run("SELECT id,name,skin,cosmetic_uuid,cosmetic_slim,session FROM users WHERE party=? ORDER BY name",(party,))] if party else []
                invites=[dict(r) for r in run("SELECT id,name,created FROM invites JOIN users ON users.id=leader WHERE target=?",(uid,))]
                events=[dict(r) for r in run("SELECT id,sender,kind,doc FROM events WHERE target=? AND id>? ORDER BY id LIMIT 100",(uid,int(d.get("cursor",0))))]
                previews={r[0]:r[1] for r in run("SELECT sender,MAX(id) FROM social_chat WHERE (a=? OR b=?) AND sender!=? GROUP BY sender",(uid,uid,uid))}
                latest=max(previews.values(),default=0)
                leader=run("SELECT privacy FROM users WHERE id=?",(party,)).fetchone()
                for f in friends:
                    f['lastMessage']=previews.get(f['id'],0) if f['accepted'] else 0
                snapshot={"id":uid,"name":me["name"],"skin":me["skin"],"privacy":leader[0] if leader else "private","chatRevision":latest,"friends":friends,"members":members,"party":party,"invites":invites}
                if d.get("compact") is True:
                    # Ignore changing heartbeat timestamps when computing the roster revision.
                    for f in friends:
                        f['online']=now-f.pop('seen')<35
                    stamp=[snapshot,int(now//21600) if party else 0]
                    revision=hashlib.sha256(json.dumps(stamp,sort_keys=True,separators=(',',':')).encode()).hexdigest()[:24]
                    if d.get("revision")==revision:return {"unchanged":True,"revision":revision,"now":now,"events":events}
                    snapshot["revision"]=revision
                return {**snapshot,"events":events,"now":now,"turn":turn_credentials(uid,now) if party else []}
            if action == "friend":
                if target==uid or not run("SELECT 1 FROM users WHERE id=?",(target,)).fetchone(): raise ValueError("CÃ³digo de amigo invÃ¡lido.")
                if run("SELECT 1 FROM friends WHERE a=? AND b=?",(target,uid)).fetchone():
                    run("UPDATE friends SET accepted=1 WHERE a=? AND b=?",(target,uid))
                else: run("INSERT OR IGNORE INTO friends(a,b,requested) VALUES(?,?,?)",(uid,target,now))
            elif action == "unfriend":
                run("DELETE FROM friends WHERE (a=? AND b=?) OR (a=? AND b=?)",(uid,target,target,uid))
                run("DELETE FROM invites WHERE (leader=? AND target=?) OR (leader=? AND target=?)",(uid,target,target,uid))
            elif action == "create":
                if party: raise ValueError("VocÃª jÃ¡ estÃ¡ em uma party.")
                run("UPDATE users SET party=id,privacy=\'private\' WHERE id=?",(uid,))
            elif action == "invite":
                if party!=uid or not run("SELECT 1 FROM friends WHERE accepted AND ((a=? AND b=?) OR (a=? AND b=?))",(uid,target,target,uid)).fetchone(): raise ValueError("Convide um amigo como lÃ­der da party.")
                if run('SELECT 1 FROM users WHERE id=? AND party=?',(target,uid)).fetchone():raise ValueError('Esse amigo jÃ¡ estÃ¡ no grupo.')
                run("INSERT OR IGNORE INTO invites(target,leader,created) VALUES(?,?,?)",(target,uid,now))
            elif action == "join":
                open_party=social_service.is_friend(db,uid,target) and run("SELECT 1 FROM users WHERE id=? AND party=id AND privacy='open' AND seen>?",(target,now-90)).fetchone()
                if social_service.blocked(db,uid,target) or run("SELECT 1 FROM users u JOIN social_blocks s ON ((s.owner=u.id AND s.target=?) OR (s.target=u.id AND s.owner=?)) WHERE u.party=?",(uid,uid,target)).fetchone(): raise ValueError("Grupo indisponÃ­vel.")
                if not open_party and not run("SELECT 1 FROM invites JOIN users ON users.id=leader WHERE target=? AND leader=? AND users.party=leader",(uid,target)).fetchone(): raise ValueError("Convite expirado.")
                if run("SELECT COUNT(*) FROM users WHERE party=?",(target,)).fetchone()[0]>=8: raise ValueError("A party estÃ¡ cheia.")
                leave()
                run("UPDATE users SET party=? WHERE id=?",(target,uid))
                run("DELETE FROM invites WHERE target=?",(uid,))
            elif action == "decline": run("DELETE FROM invites WHERE target=? AND leader=?",(uid,target))
            elif action == "leave": leave()
            elif action == "signal":
                if not party or not run("SELECT 1 FROM users WHERE id=? AND party=?",(target,party)).fetchone(): raise PermissionError("Jogador fora da party.")
                event(target,"signal",d["signal"])
            elif action == "play":
                obj=next((p for p in catalog() if p["id"]==d["id"]),None)
                if party!=uid or not obj or obj["maintenance"]: raise ValueError("InstÃ¢ncia ou lÃ­der indisponÃ­vel.")
                for row in run("SELECT id FROM users WHERE party=? AND id!=?",(uid,uid)).fetchall(): event(row[0],"play",{"id":obj["id"]})
            elif action == "world":
                if party!=uid: raise PermissionError("Somente o lÃ­der pode convidar para um mundo.")
                item=next((p for p in catalog() if p["id"]==d["id"]),None)
                if item is None and re.fullmatch('survival-[a-f0-9]{16}',str(d['id'])):
                    linked=hashlib.sha256((uid+'|'+d['id']).encode()).hexdigest()[:16]
                    item={'id':'survival-'+linked,'maintenance':False}
                if not item or item["maintenance"]: raise ValueError("InstÃ¢ncia indisponÃ­vel.")
                address(d["address"])
                for row in run("SELECT id FROM users WHERE party=? AND id!=?",(uid,uid)).fetchall():
                    event(row[0],"world",{"id":item["id"],"address":d["address"]})
            elif action == "downloaded":
                if not run("SELECT 1 FROM packs WHERE id=?",(d["id"],)).fetchone(): raise ValueError("InstÃ¢ncia desconhecida.")
                run("INSERT INTO downloads VALUES(?,1) ON CONFLICT(pack) DO UPDATE SET total=total+1",(d["id"],))
            else: raise ValueError("OperaÃ§Ã£o desconhecida.")
            return {"ok":True}


class JsonHandler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def send(self,value,status=200,kind="application/json; charset=utf-8"):
        body=value if isinstance(value,bytes) else json.dumps(value,ensure_ascii=False).encode()
        self.send_response(status)
        for key,val in {"Content-Type":kind,"Content-Length":str(len(body)),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer"}.items(): self.send_header(key,val)
        self.end_headers()
        self.wfile.write(body)
    def payload(self):
        size=int(self.headers.get("Content-Length",0))
        if size>160000 or size<0: raise ValueError("Mensagem muito grande.")
        data=json.loads(self.rfile.read(size) or b"{}")
        if not isinstance(data,dict): raise ValueError("Formato invÃ¡lido.")
        return data

def send_media(handler,root,name):
    if not re.fullmatch(r'[0-9a-f]{64}\.(jpg|png|webp|mp4)',name):return handler.send({},404)
    path=root/name
    if not path.is_file():return handler.send({},404)
    size=path.stat().st_size
    start,end=0,size-1
    spec=handler.headers.get('Range')
    if spec:
        m=re.fullmatch(r'bytes=(\d{1,12})-(\d{0,12})',spec)
        if not m:return handler.send({},416)
        start=int(m[1])
        end=min(end,int(m[2] or end))
        if start>end:return handler.send({},416)
    handler.send_response(206 if spec else 200)
    if spec:handler.send_header('Content-Range',f'bytes {start}-{end}/{size}')
    handler.send_header('Content-Type',{'.mp4':'video/mp4','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png'}[path.suffix])
    handler.send_header('Content-Length',str(end-start+1))
    handler.send_header('Accept-Ranges','bytes')
    handler.send_header('Cache-Control','public,max-age=31536000,immutable')
    handler.send_header('X-Content-Type-Options','nosniff')
    handler.end_headers()
    with path.open('rb') as src:
        src.seek(start)
        while start<=end:
            data=src.read(min(1024**2,end-start+1))
            if not data:break
            handler.wfile.write(data)
            start+=len(data)


def serve():
    parser=argparse.ArgumentParser()
    parser.add_argument("--bind",default="127.0.0.1")
    parser.add_argument("--port",type=int,default=37642)
    args=parser.parse_args()
    hub=Hub(DATA/"hub")
    admin_key=os.getenv("EGC_ADMIN_KEY", "")
    turn_key=os.getenv("EGC_TURN_SECRET", "")
    if admin_key and not configured_secret(admin_key):
        raise ValueError("EGC_ADMIN_KEY deve ser gerada com openssl rand -hex 32.")
    if turn_key and (not configured_secret(turn_key) or turn_key==admin_key):
        raise ValueError("EGC_TURN_SECRET deve ser uma chave aleatÃ³ria independente.")
    if admin_key:
        from admin_site import start_admin
        start_admin(hub)
    class Handler(JsonHandler):
        def do_GET(self):
            if self.path.startswith('/packs/media/'):return send_media(self,hub.db.parent/'media',self.path[13:])
            match=re.fullmatch(r"/packs/([a-f0-9]{64})\.mrpack",self.path)
            if not match: return self.send({},404)
            path=DATA/'hub'/'uploads'/(match[1]+'.mrpack')
            if not path.is_file(): return self.send({},404)
            with path.open('rb') as src:
                self.send_response(200)
                self.send_header('Content-Type','application/octet-stream')
                self.send_header('Content-Disposition','attachment; filename="modpack.mrpack"')
                self.send_header('Content-Length',str(path.stat().st_size))
                self.send_header('X-Content-Type-Options','nosniff')
                self.end_headers()
                try: shutil.copyfileobj(src,self.wfile,1024*1024)
                except (BrokenPipeError,ConnectionResetError): pass
        def do_POST(self):
            try:
                if self.path.startswith("/api/admin/"): raise PermissionError("Rota privada.")
                if not self.path.startswith("/api/"): raise ValueError("Rota invÃ¡lida.")
                self.send(hub.dispatch(self.path[5:],self.payload(),self.headers.get("Authorization","").removeprefix("Bearer ")))
            except PermissionError as e: self.send({"error":str(e)},403)
            except Exception as e: self.send({"error":str(e)},400)
    print(f"Hub em {args.bind}:{args.port}.",flush=True)
    ThreadingHTTPServer((args.bind,args.port),Handler).serve_forever()

if __name__=="__main__": serve()

