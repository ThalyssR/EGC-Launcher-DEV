"""Survival instances, versioned Horizon installs and party content."""
import base64, hashlib, json, os, re, shutil, tempfile, time, uuid, zipfile
from pathlib import Path
from urllib.request import Request, urlopen
from common import DATA, pack, read, save

BASE='https://github.com/horizon-rust/horizon/releases/download/'
BUILTIN='26.3'
def releases(refresh=False):
    path=DATA/'horizon/releases.json'
    saved=read(path,{})
    if refresh and time.time()-saved.get('time',0)>1800:
        try:
            req=Request('https://api.github.com/repos/horizon-rust/horizon/releases?per_page=100',headers={'User-Agent':'EGC-Launcher'})
            with urlopen(req,timeout=7) as f: rows=json.load(f)
            builds={}
            for r in rows:
                tag=r['tag_name']
                if r.get('draft') or not re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9._-]{0,74}',tag):continue
                for a in r['assets']:
                    sha=(a.get('digest') or '').removeprefix('sha256:')
                    if a['name']=='horizon-windows-x64.zip' and re.fullmatch('[a-f0-9]{64}',sha):
                        builds[tag]=sha
            saved={'time':time.time(),'builds':{**saved.get('builds',{}),**builds}}
            save(path,saved)
        except (OSError,ValueError,KeyError,TypeError):pass
    return saved.get('builds',{})

def horizon(tag,report):
    import game
    if not tag:return Path(__file__).resolve().parent/'native/horizon'
    sha=releases().get(tag) or releases(True).get(tag)
    if not sha or not re.fullmatch('[a-f0-9]{64}',sha):raise ValueError('Versão do Horizon indisponível.')
    folder=DATA/'horizon/builds'/sha
    if (folder/'installed.json').exists():return folder
    folder.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=folder.parent) as td:
        archive=Path(td)/'horizon.zip'
        game.download(BASE+tag+'/horizon-windows-x64.zip',archive,sha,'sha256',
            lambda n,total:report('Baixando Horizon '+tag,100*n/total if total else None),limit=600*1024**2)
        stage=Path(td)/'files'
        with zipfile.ZipFile(archive) as z:
            exe=next((n for n in z.namelist() if n.split('/')[-1]=='horizon-client.exe'),None)
            if not exe or sum(i.file_size for i in z.infolist())>2*1024**3:raise ValueError('Pacote Horizon inválido.')
            prefix=exe[:-len('horizon-client.exe')]
            for info in z.infolist():
                if info.is_dir() or not info.filename.startswith(prefix):continue
                rel=info.filename[len(prefix):]
                if not re.fullmatch(r'[a-zA-Z0-9_ .+/$-]+',rel) or '..' in rel or rel.startswith('/'):raise ValueError('Caminho Horizon inválido.')
                dest=stage/rel
                dest.parent.mkdir(parents=True,exist_ok=True)
                with z.open(info) as inp,dest.open('xb') as out:shutil.copyfileobj(inp,out)
        for file in ['horizon-client.exe','horizon-prepare.exe','research-lock.json']:
            if not (stage/file).is_file():raise ValueError('Esta versão do Horizon não inclui '+file)
        pins=read(stage/'research-lock.json',{})['minecraft']
        if not re.fullmatch(r'\d+(?:\.\d+)+',pins['version']):raise ValueError('Versão Minecraft incompatível.')
        save(stage/'installed.json',{'tag':tag,'sha256':sha})
        stage.rename(folder)
    return folder

def loader_list(app,loader,version):
    if loader=='vanilla':return []
    if version not in app.survival_versions(loader):raise ValueError('Versão incompatível.')
    from minecraft_launcher_lib.mod_loader import get_mod_loader
    return get_mod_loader(loader).get_loader_versions(version,False)

def image(value):
    if not value:return ''
    if not isinstance(value,str) or not value.startswith('data:image/png;base64,') or len(value)>125000:raise ValueError('Selecione outro PNG.')
    png=base64.b64decode(value.split(',',1)[1],validate=True)
    if png[:8]!=bytes.fromhex('89504e470d0a1a0a') or any(not 0<int.from_bytes(png[n:n+4],'big')<=1024 for n in (16,20)):raise ValueError('PNG inválido.')
    return value

def directory(app,key):
    if not re.fullmatch('survival-[0-9a-f]{16}',key):raise ValueError('Instância inválida.')
    return DATA/('instances' if app.slot==1 else 'instances-2')/key/'game'

def manage(app,action,d):
    if action=='horizon-list':return list(releases(True))
    if action=='loader-list':return loader_list(app,d['loader'],d['version'])
    key=d.get('id','')
    if action=='survival-create':key='survival-'+uuid.uuid4().hex[:16]
    directory(app,key)
    old=app.local_worlds().get(key)
    if action!='survival-create' and not old:raise ValueError('Instância indisponível.')
    if action!='survival-delete':
        name=str(d['name']).strip()
        if not 1<=len(name)<=64:raise ValueError('Escolha um nome com até 64 caracteres.')
        icon=image(d.get('icon',''))
        version=old['minecraft'] if old else d['version']
        executor=old['executor'] if old else d['executor']
        tag=old.get('rustBuild','') if old else d.get('rustBuild','')
        loader=old['loader'] if old else d['loader']
        if executor=='horizon':
            if tag and tag not in releases():raise ValueError('Versão Rust indisponível.')
            if loader!='vanilla' or not tag and version!=BUILTIN:raise ValueError('Escolha uma versão do Horizon.')
            version=BUILTIN if not old else old['minecraft']
        elif executor!='java' or not old and version not in app.survival_versions(loader):raise ValueError('Versão indisponível.')
        lv=d.get('loaderVersion','') if loader!='vanilla' else ''
        if loader!='vanilla' and (not old or lv!=old.get('loaderVersion')):
            if lv not in loader_list(app,loader,version):raise ValueError('Carregador incompatível.')
        item=pack(dict(id=key,name=name,minecraft=version,release='1',order=0,ram=3,packageType='zip',loader=loader,loaderVersion=lv))
        item.update(survival=True,executor=executor,icon=icon,rustBuild=tag if executor=='horizon' else '')
    with app.transaction():
        worlds=app.local_worlds()
        if worlds.get(key)!=old:raise ValueError('A lista mudou. Abra novamente.')
        if app.job.get('pack')==key and app.job['phase'] not in ('idle','error'):raise ValueError('Feche o jogo antes de editar.')
        if action=='survival-delete':
            archived=worlds.pop(key)
            save(DATA/'removed-worlds'/key/'instance.json',archived)
            item={}
        else:worlds[key]=item
        save(DATA/'survival-instances.json',worlds)
    return item

# A party never writes into a user's own local instance.
BLOCK=65536
def allowed(path):
    parts=path.split('/')
    if len(parts)!=2 or parts[0] not in ('mods','resourcepacks','shaderpacks'):return False
    name=parts[1]
    return (re.fullmatch(r'[\w+() \[\].,-]{1,145}',name) and not name.startswith('.') and
            not re.match(r'^(?:aux|nul|prn|con|com\d|lpt\d)\.',name,re.I) and
            name.lower().endswith('.jar' if parts[0]=='mods' else '.zip'))

def checksum(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def files(app,action,d):
    if action=='offer':
        key=d['id']
        item=app.local_worlds()[key]
        game=directory(app,key)
        rows=[]
        for sub in ('resourcepacks','shaderpacks','mods'):
            for f in sorted((game/sub).glob('*')):
                rel=sub+'/'+f.name
                if not f.is_file() or not allowed(rel) or f.resolve()!=f.absolute():continue
                rows.append(dict(path=rel,size=f.stat().st_size,sha=checksum(f)))
        if len(rows)>500 or sum(r['size'] for r in rows)>2**31:raise ValueError('Pacote da party muito grande.')
        app.share=(game,rows,uuid.uuid4().hex)
        return dict(token=app.share[2],world={k:item.get(k,'') for k in ('id','minecraft','loader','loaderVersion','name','executor','rustBuild','icon')},files=rows)
    if action=='send':
        game,rows,token=app.share
        if token!=d['token']:raise ValueError('Convite expirado.')
        row=rows[int(d['index'])]
        f=game/row['path']
        if f.resolve()!=f.absolute():raise ValueError('Caminho inválido.')
        with f.open('rb') as stream:
            stream.seek(int(d['offset']))
            return {'chunk':base64.b64encode(stream.read(BLOCK)).decode()}
    if action=='receive':
        w=d['world'];rows=d['files']
        directory(app,w['id'])
        if not isinstance(rows,list) or len(rows)>500:raise ValueError('Lista inválida.')
        seen=set()
        for r in rows:
            if not allowed(r['path']) or r['path'].casefold() in seen or type(r['size'])!=int or not 0<r['size']<=2**30 or not re.fullmatch('[0-9a-f]{64}',r['sha']):raise ValueError('Pacote inválido.')
            seen.add(r['path'].casefold())
        if sum(r['size'] for r in rows)>2**31:raise ValueError('O pacote excede 2 GB.')
        key='survival-'+hashlib.sha256((d['leader']+'|'+w['id']).encode()).hexdigest()[:16]
        old=app.local_worlds().get(key)
        if old and old.get('partySource')!=d['leader']:raise ValueError('Conflito com uma instância local.')
        if app.job['phase'] not in ('idle','error'):raise ValueError('Encerre a instância atual.')
        game=directory(app,key)
        if game.resolve()!=game.absolute():raise ValueError('Pasta inválida.')
        if w['executor']=='java':
            if w['minecraft'] not in app.survival_versions(w['loader']):raise ValueError('Versão indisponível.')
            if w['loader']!='vanilla' and w['loaderVersion'] not in loader_list(app,w['loader'],w['minecraft']):raise ValueError('Carregador inválido.')
        elif w['executor']!='horizon' or w['loader']!='vanilla' or w['rustBuild'] and w['rustBuild'] not in releases(True):raise ValueError('Executor incompatível.')
        item=pack(dict(id=key,name=str(w['name'])[:64],minecraft=w['minecraft'] if w['executor']=='java' else BUILTIN,release='1',order=0,ram=3,packageType='zip',loader=w['loader'],loaderVersion=w['loaderVersion']))
        item.update(executor=w['executor'],survival=True,icon=image(w['icon']),rustBuild=w['rustBuild'] if w['executor']=='horizon' else '',partySource=d['leader'])
        pending=[]
        for i,row in enumerate(rows):
            f=game/row['path']
            if f.resolve()!=f.absolute():raise ValueError('Link externo inválido.')
            if not f.is_file() or f.stat().st_size!=row['size'] or checksum(f)!=row['sha']:pending.append(i)
        folder=game.parent/'incoming'
        folder.mkdir(parents=True,exist_ok=True)
        if folder.resolve()!=folder.absolute():raise ValueError('Pasta inválida.')
        token=uuid.uuid4().hex
        app.incoming=(token,game,item,rows,pending,old)
        return dict(token=token,item=item,pending=pending)
    token,game,item,rows,pending,old=app.incoming
    if d.get('token')!=token:raise ValueError('Transferência expirada.')
    folder=game.parent/'incoming'
    if action=='chunk':
        i=d['index']
        if not pending or pending[0]!=i:raise ValueError('Arquivo inesperado.')
        r=rows[i];f=folder/(token+'-'+str(i))
        chunk=base64.b64decode(d['chunk'],validate=True)
        if len(chunk)!=min(BLOCK,r['size']-d['offset']) or not chunk:raise ValueError('Bloco inválido.')
        with f.open('xb' if d['offset']==0 else 'ab') as stream:
            if stream.tell()!=d['offset']:raise ValueError('Bloco fora de ordem.')
            stream.write(chunk)
        if f.stat().st_size==r['size']:
            if checksum(f)!=r['sha'] or not zipfile.is_zipfile(f):raise ValueError('Falha de integridade em '+r['path'])
            pending.pop(0)
        return {}
    if action!='commit' or pending:raise ValueError('Transferência incompleta.')
    with app.transaction():
        worlds=app.local_worlds()
        if worlds.get(item['id'])!=old or app.job['phase'] not in ('idle','error'):raise ValueError('A instância foi alterada.')
        saved=game.parent/'party-backup'/token
        moved=[];added=[]
        try:
            for rel in set((old or {}).get('synced',[]))|{r['path'] for r in rows}:
                if not allowed(rel):raise ValueError('Caminho inválido.')
                f=game/rel
                if f.resolve()!=f.absolute():raise ValueError('Pasta inválida.')
                if f.exists() and not any(r['path']==rel and not (folder/(token+'-'+str(i))).exists() for i,r in enumerate(rows)):
                    b=saved/rel;b.parent.mkdir(parents=True,exist_ok=True)
                    f.rename(b);moved.append((b,f))
            for i,r in enumerate(rows):
                f=game/r['path'];src=folder/(token+'-'+str(i))
                if src.exists():
                    f.parent.mkdir(parents=True,exist_ok=True)
                    src.rename(f);added.append((f,src))
            item['synced']=[r['path'] for r in rows]
            worlds[item['id']]=item
            save(DATA/'survival-instances.json',worlds)
        except Exception:
            for a,b in reversed(moved+added):
                if not b.exists():a.rename(b)
            for b,f in moved:
                if b.exists() and not f.exists():b.rename(f)
            raise
        app.incoming=None
    return item
