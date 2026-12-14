"""Account sessions and social operations shared by all EGC editions."""
import base64
import hashlib
import hmac
import re
import secrets
import time

from common import digest, https


def setup(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS social_accounts(uid TEXT PRIMARY KEY, nick TEXT UNIQUE COLLATE NOCASE,
            salt BLOB, pin BLOB, recovery TEXT, failures INTEGER DEFAULT 0, retry REAL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS social_sessions(hash TEXT PRIMARY KEY, uid TEXT);
        CREATE INDEX IF NOT EXISTS social_sessions_uid ON social_sessions(uid);
        CREATE TABLE IF NOT EXISTS social_skins(hash TEXT PRIMARY KEY, png TEXT);
        CREATE TABLE IF NOT EXISTS social_blocks(owner TEXT, target TEXT, PRIMARY KEY(owner,target));
        CREATE TABLE IF NOT EXISTS social_chat(id INTEGER PRIMARY KEY, a TEXT, b TEXT, sender TEXT, body TEXT, at REAL);
        CREATE INDEX IF NOT EXISTS social_chat_pair ON social_chat(a,b,id);
        CREATE INDEX IF NOT EXISTS social_chat_recipient ON social_chat(b,id);
        CREATE INDEX IF NOT EXISTS social_chat_first ON social_chat(a,id);
    """)
    for table, column, definition in [
        ('users','cosmetic_uuid',"TEXT DEFAULT ''"), ('users','cosmetic_slim','INTEGER DEFAULT 0'),
        ('users','privacy',"TEXT DEFAULT 'private'"), ('users','skin',"TEXT DEFAULT ''"),('users','skin_custom','INTEGER DEFAULT 0'),
        ('users','in_game','INTEGER DEFAULT 0'), ('friends','requested','REAL DEFAULT 0'), ('invites','created','REAL DEFAULT 0')]:
        if column not in {r[1] for r in db.execute('PRAGMA table_info('+table+')')}:
            db.execute('ALTER TABLE '+table+' ADD COLUMN '+column+' '+definition)


def authenticate(db, op, data):
    name=str(data.get('name','')).strip()
    pin=str(data.get('pin',''))
    if not re.fullmatch(r'[a-zA-Z0-9_]{3,16}',name) or not re.fullmatch(r'[0-9]{4}',pin):
        raise ValueError('Informe seu nome EGC e um PIN de quatro dígitos.')
    now=time.time()
    account=db.execute('SELECT * FROM social_accounts WHERE nick=?',(name,)).fetchone()
    recovery=None
    if op=='register':
        if account or db.execute('SELECT 1 FROM users WHERE name=? COLLATE NOCASE',(name,)).fetchone():
            raise ValueError('Esse nome já está em uso.')
        uid=secrets.token_hex(6)
        recovery=secrets.token_hex(12)
        salt=secrets.token_bytes(16)
        db.execute('INSERT INTO users(id,token,name,seen) VALUES(?,?,?,?)',(uid,digest(secrets.token_urlsafe(48)),name,now))
        db.execute('INSERT INTO social_accounts(uid,nick,salt,pin,recovery) VALUES(?,?,?,?,?)',
                   (uid,name,salt,hashlib.scrypt(pin.encode(),salt=salt,n=16384,r=8,p=1),digest(recovery)))
    else:
        if not account or account['retry']>now:
            raise ValueError('Dados inválidos ou tentativas em excesso. Tente novamente mais tarde.')
        uid=account['uid']
        name=account['nick']
        candidate=hashlib.scrypt(pin.encode(),salt=account['salt'],n=16384,r=8,p=1)
        valid=hmac.compare_digest(candidate,account['pin']) if op=='login' else hmac.compare_digest(digest(str(data.get('recovery','')).strip()),account['recovery'])
        if not valid:
            count=account['failures']+1
            db.execute('UPDATE social_accounts SET failures=?,retry=? WHERE uid=?',(count,now+min(900,2**min(count,10)) if count>=4 else 0,uid))
            db.commit()
            raise ValueError('Nome, PIN ou código de recuperação incorreto.')
        db.execute('UPDATE social_accounts SET failures=0,retry=0 WHERE uid=?',(uid,))
        if op=='recover':
            recovery=secrets.token_hex(12)
            db.execute('UPDATE social_accounts SET pin=?,recovery=? WHERE uid=?',(candidate,digest(recovery),uid))
            db.execute('DELETE FROM social_sessions WHERE uid=?',(uid,))
    token=secrets.token_urlsafe(32)
    db.execute('INSERT INTO social_sessions VALUES(?,?)',(digest(token),uid))
    return {'name':name,'id':uid,'token':token,**({'recovery':recovery} if recovery else {})}


def is_friend(db,uid,target):
    return db.execute('SELECT 1 FROM friends WHERE accepted AND ((a=? AND b=?) OR (a=? AND b=?))',(uid,target,target,uid)).fetchone()


def blocked(db,uid,target):
    return db.execute('SELECT 1 FROM social_blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)',(uid,target,target,uid)).fetchone()


def normalize(value):
    return re.sub(r'^(?:id\s*:\s*|#)','',str(value).strip(),flags=re.I).strip().lower()


def resolve(db,uid,target):
    target=normalize(target)
    row=db.execute('SELECT id FROM users WHERE id=? OR name=? COLLATE NOCASE ORDER BY id=? DESC LIMIT 1',(target,target,target)).fetchone()
    if not row or row[0]==uid or blocked(db,uid,row[0]):
        raise ValueError('Jogador indisponível.')
    return row[0]


def extra(db,op,d,me):
    uid=me['id']
    target=str(d.get('target',''))
    if op=='search':
        term=normalize(d.get('query',''))
        if not re.fullmatch(r'[A-Za-z0-9_]{2,16}',term):raise ValueError('Informe ao menos dois caracteres do nome ou ID.')
        return [dict(r) for r in db.execute("""
            SELECT u.id,u.name FROM users u WHERE u.id<>? AND (u.id=? OR substr(u.name,1,length(?))=? COLLATE NOCASE)
            AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=? AND b.target=u.id) OR (b.target=? AND b.owner=u.id))
            ORDER BY u.id=? DESC,u.name COLLATE NOCASE LIMIT 12""",(uid,term.lower(),term,term,uid,uid,term.lower()))]
    if op=='privacy':
        mode=d.get('privacy')
        if mode not in ('open','private') or me['party']!=uid: raise ValueError('Somente o líder pode alterar o grupo.')
        db.execute('UPDATE users SET privacy=? WHERE id=?',(mode,uid))
    elif op=='skin':
        url=str(d.get('skin','')).strip()
        if url.startswith('data:image/png;base64,'):
            if len(url)>25000: raise ValueError('Skin muito grande.')
            raw=base64.b64decode(url.split(',',1)[1],validate=True)
            if raw[:8]!=bytes.fromhex('89504e470d0a1a0a') or raw[12:16]!=b'IHDR' or int.from_bytes(raw[16:20],'big')!=64 or int.from_bytes(raw[20:24],'big') not in (32,64): raise ValueError('PNG inválido.')
            key='skin:'+hashlib.sha256(raw).hexdigest()
            db.execute('INSERT OR IGNORE INTO social_skins VALUES(?,?)',(key,url))
            url=key
        elif url:
            if len(url)>1500: raise ValueError('Endereço muito longo.')
            https(url)
        old=me['skin']
        db.execute('UPDATE users SET skin=?,skin_custom=? WHERE id=?',(url,int(not d.get('automatic')),uid))
        if old and old.startswith('skin:'):
            db.execute('DELETE FROM social_skins WHERE hash=? AND NOT EXISTS(SELECT 1 FROM users WHERE skin=?)',(old,old))
    elif op=='skin-file':
        row=db.execute('SELECT png FROM social_skins WHERE hash=?',(str(d.get('key','')),)).fetchone()
        return {'skin':row[0] if row else ''}
    elif op=='blocked':
        return [dict(r) for r in db.execute('SELECT id,name FROM social_blocks JOIN users ON id=target WHERE owner=? ORDER BY name',(uid,))]
    elif op=='unblock':
        db.execute('DELETE FROM social_blocks WHERE owner=? AND target=?',(uid,target))
    elif op=='block':
        if target==uid or not db.execute('SELECT 1 FROM users WHERE id=?',(target,)).fetchone(): raise ValueError('Jogador desconhecido.')
        db.execute('INSERT OR IGNORE INTO social_blocks VALUES(?,?)',(uid,target))
        db.execute('DELETE FROM friends WHERE (a=? AND b=?) OR (a=? AND b=?)',(uid,target,target,uid))
        db.execute('DELETE FROM invites WHERE (leader=? AND target=?) OR (leader=? AND target=?)',(uid,target,target,uid))
        if me['party']:
            departing=target if me['party']==uid else uid
            db.execute('UPDATE users SET party=NULL WHERE id=? AND party=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND party=?)',(departing,me['party'],target,me['party']))
    elif op in ('chat-read','chat-send'):
        if not is_friend(db,uid,target) or blocked(db,uid,target): raise PermissionError('Conversa disponível apenas entre amigos.')
        a,b=sorted([uid,target])
        if op=='chat-send':
            body=str(d.get('body','')).strip()
            if not 1<=len(body)<=800: raise ValueError('Escreva até 800 caracteres.')
            db.execute('INSERT INTO social_chat(a,b,sender,body,at) VALUES(?,?,?,?,?)',(a,b,uid,body,time.time()))
            db.execute('DELETE FROM social_chat WHERE a=? AND b=? AND id < (SELECT id FROM social_chat WHERE a=? AND b=? ORDER BY id DESC LIMIT 1 OFFSET 99)',(a,b,a,b))
        before=int(d.get('before') or 9223372036854775807)
        return [dict(r) for r in reversed(db.execute('SELECT id,sender,body,at FROM social_chat WHERE a=? AND b=? AND id<? ORDER BY id DESC LIMIT 12',(a,b,before)).fetchall())]
    else:
        raise ValueError('Operação desconhecida.')
    return {'ok':True}
