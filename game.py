import hashlib
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED
import time
from http.client import HTTPException
from urllib.error import HTTPError
import io
import json
import os
import re
import shutil
import socket
import site
import sys
import struct
import subprocess
import uuid
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen
from common import DATA, VERSION, address, https, read, save, slug

def engine():
    private=DATA/"components"/f"py{sys.version_info.major}{sys.version_info.minor}-mc8"
    if private.is_dir() and str(private) not in sys.path: site.addsitedir(str(private))
    try:
        import minecraft_launcher_lib as mc
        import httpdiag
        httpdiag.start()
        return mc
    except ImportError:
        raise ValueError("Prepare o motor do Minecraft pelo botão Jogar agora.")

def prepare_engine(report):
    from multi import FileLock
    lock=FileLock(DATA/'sessions'/'engine.lock'); lock.acquire(True)
    try:
        try: return engine()
        except ValueError: return _prepare_engine(report)
    finally: lock.close()

def _prepare_engine(report):
    import ensurepip
    target=DATA/"components"/f"py{sys.version_info.major}{sys.version_info.minor}-mc8"
    target.parent.mkdir(parents=True,exist_ok=True)
    stage=target.with_suffix(".partial")
    if stage.exists(): shutil.rmtree(stage)
    env={**os.environ,"PYTHONIOENCODING":"utf-8"}
    wheel=next((Path(ensurepip.__file__).parent/"_bundled").glob("pip-*.whl"),None)
    if wheel: env["PYTHONPATH"]=str(wheel)
    cmd=[sys.executable,"-m","pip","--disable-pip-version-check","install","--no-input","--retries","1","--timeout","20","--target",str(stage),"minecraft-launcher-lib==8.0"]
    with subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding="utf-8",errors="replace",env=env,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0)) as proc:
        try:
            for line in proc.stdout:
                if line.startswith(("Collecting","Installing","Downloading")): report(line.strip()[:110],None)
        except InterruptedError:
            proc.terminate(); raise
        if proc.wait(): raise ValueError("O motor de jogo precisa de acesso ao PyPI. Confira a conexão e tente novamente.")
    if target.exists(): shutil.rmtree(target)
    stage.rename(target)
    return engine()

PARALLEL_MIN = 64*1024**2
DOWNLOAD_WORKERS = 4

def parallel_ranges(url,part,meta,size,etag,progress):
    """Four bounded HTTP ranges; keep contiguous prefix on interruption.
    A server that ignores ranges or changes its entity falls back to normal GET.
    The caller always verifies the final cryptographic digest.
    """
    if shutil.disk_usage(part.parent).free < 2*size+64*1024**2: return False
    stop=threading.Event()
    counts=[0]*DOWNLOAD_WORKERS
    bounds=[(size*i//DOWNLOAD_WORKERS,size*(i+1)//DOWNLOAD_WORKERS-1) for i in range(DOWNLOAD_WORKERS)]
    with tempfile.TemporaryDirectory(prefix='egc-ranges-',dir=part.parent) as tmp:
        pieces=[Path(tmp)/str(i) for i in range(DOWNLOAD_WORKERS)]
        def fetch(i):
            start,end=bounds[i]
            headers={'User-Agent':'EGC-Launcher/0.1','Accept-Encoding':'identity','Range':f'bytes={start}-{end}','If-Range':etag}
            with urlopen(Request(https(url),headers=headers),timeout=30) as r:
                https(r.geturl())
                if r.status!=206 or r.headers.get('Content-Range')!=f'bytes {start}-{end}/{size}' or r.headers.get('ETag')!=etag or r.headers.get('Content-Encoding','identity').lower()!='identity':
                    raise OSError('Servidor não confirmou o intervalo solicitado.')
                with pieces[i].open('wb') as f:
                    while counts[i]<end-start+1:
                        if stop.is_set(): raise InterruptedError('Download interrompido.')
                        block=r.read(min(1024*1024,end-start+1-counts[i]))
                        if not block: raise OSError('Intervalo incompleto.')
                        f.write(block);counts[i]+=len(block)
                    if r.read(1): raise OSError('Intervalo excedeu tamanho esperado.')
        failure=None
        with ThreadPoolExecutor(max_workers=DOWNLOAD_WORKERS) as pool:
            pending={pool.submit(fetch,i) for i in range(DOWNLOAD_WORKERS)}
            try:
                while pending:
                    done,pending=wait(pending,timeout=.2,return_when=FIRST_COMPLETED)
                    for task in done: task.result()
                    progress(sum(counts),size)
            except BaseException as exc:
                failure=exc;stop.set()
                for task in pending: task.cancel()
        # Store only the contiguous prefix, so the ordinary Range resume is valid.
        # Do not preserve ranges from a failed/invalid entity unless each was validated.
        save(meta,{'url':url,'etag':etag})
        with part.open('wb') as out:
            for i,piece in enumerate(pieces):
                if not piece.is_file():break
                with piece.open('rb') as f: shutil.copyfileobj(f,out,1024*1024)
                if counts[i]!=bounds[i][1]-bounds[i][0]+1:break
        if isinstance(failure,InterruptedError): raise failure
        if failure is not None:
            if not isinstance(failure,(OSError,HTTPException,ValueError)):raise failure
            return False
        return True

def download(url, dest, expected, algorithm, progress, limit=2*1024**3, *, allow_parallel=True):
    # The partial file is scoped to the expected digest, never trusted without full verification.
    if not re.fullmatch(r'[a-fA-F0-9]{%d}' % (hashlib.new(algorithm).digest_size*2), expected):
        raise ValueError("Hash do download inválido.")
    dest.parent.mkdir(parents=True,exist_ok=True)
    part=dest.with_name(dest.name+'.'+expected.lower()+'.part')
    meta=part.with_suffix('.json')
    def verified(path):
        if not path.is_file() or path.stat().st_size>limit: return False
        h=hashlib.new(algorithm)
        with path.open('rb') as f:
            for block in iter(lambda:f.read(1024*1024),b''): h.update(block)
        return h.hexdigest().lower()==expected.lower()
    if verified(dest):
        progress(dest.stat().st_size,dest.stat().st_size); return
    if verified(part):
        os.replace(part,dest); meta.unlink(missing_ok=True); progress(dest.stat().st_size,dest.stat().st_size); return
    try: previous=read(meta,{})
    except (ValueError,OSError): previous={}
    if not isinstance(previous,dict): previous={}
    if not isinstance(previous.get('etag'),str) or previous.get('etag','').startswith('W/') or any(c in previous.get('etag','') for c in '\r\n'): previous={}
    offset=part.stat().st_size if part.exists() else 0
    if offset>=limit or previous.get('url')!=url or not previous.get('etag'):
        offset=0
    headers={'User-Agent':'EGC-Launcher/0.1','Accept-Encoding':'identity'}
    if offset: headers.update({'Range':f'bytes={offset}-','If-Range':previous['etag']})
    try:
        response=urlopen(Request(https(url),headers=headers),timeout=45)
    except Exception as e:
        if offset and getattr(e,'code',None)==416:
            part.unlink(missing_ok=True); meta.unlink(missing_ok=True)
            return download(url,dest,expected,algorithm,progress,limit,allow_parallel=allow_parallel)
        raise
    with response:
        https(response.geturl())
        length=int(response.headers.get('Content-Length') or 0)
        if length<0: raise ValueError('Tamanho HTTP inválido.')
        if response.headers.get('Content-Type','').split(';')[0].strip().lower() in ('text/html','application/xhtml+xml'):
            raise ValueError('O link retornou uma página HTML em vez do arquivo. Use o link direto de download.')
        etag=response.headers.get('ETag','')
        if etag.startswith('W/'): etag=''
        if response.status==206:
            match=re.fullmatch(r'bytes (\d+)-(\d+)/(\d+)',response.headers.get('Content-Range',''))
            if not offset or not match or int(match[1])!=offset or int(match[2])+1!=int(match[3]) or (length and length!=int(match[3])-offset) or etag!=previous['etag']:
                part.unlink(missing_ok=True); meta.unlink(missing_ok=True)
                raise OSError('Resposta de retomada inválida. Reiniciando download.')
            size=int(match[3])
        elif response.status==200:
            offset=0; size=length
        else: raise ValueError('Resposta HTTP inesperada.')
        if size>limit: raise ValueError('O arquivo excedeu o limite de tamanho.')
        if allow_parallel and not offset and size>=PARALLEL_MIN and response.status==200 and response.headers.get('Accept-Ranges','').lower()=='bytes' and re.fullmatch(r'"[^"\r\n]+"',etag) and response.headers.get('Content-Encoding','identity').lower()=='identity':
            response.close()
            if parallel_ranges(url,part,meta,size,etag,progress):
                if not verified(part):
                    part.unlink(missing_ok=True);meta.unlink(missing_ok=True)
                    raise ValueError('A integridade do download não confere. Verifique o SHA-256.')
                os.replace(part,dest);meta.unlink(missing_ok=True);return
            # A limited or incompatible CDN must not prevent the usual download.
            return download(url,dest,expected,algorithm,progress,limit,allow_parallel=False)
        save(meta,{'url':url,'etag':etag})
        received=offset; progress(received,size)
        with part.open('ab' if offset else 'wb') as out:
            while block:=response.read(1024*1024):
                received+=len(block)
                if received>limit or (size and received>size): raise ValueError('O arquivo excedeu o limite de tamanho.')
                out.write(block); progress(received,size)
        if size and received!=size: raise OSError('Download interrompido. Clique para continuar.')
    if not verified(part):
        part.unlink(missing_ok=True); meta.unlink(missing_ok=True)
        raise ValueError('A integridade do download não confere. Verifique o SHA-256.')
    os.replace(part,dest); meta.unlink(missing_ok=True)

def safe_path(rel):
    if not isinstance(rel,str) or not rel or len(rel)>240: raise ValueError("Caminho de pacote inválido.")
    parts=rel.split("/")
    if any(not p or p in (".","..") or re.search(r'[\\:<>"|?*\x00-\x1f]',p) or p.endswith((" ",".")) or p.split(".")[0].upper() in {"CON","PRN","AUX","NUL",*(f"COM{i}" for i in range(10)),*(f"LPT{i}" for i in range(10))} for p in parts):
        raise ValueError("O pacote contém um caminho inválido.")
    return Path(*parts)

def managed(rel):
    p=safe_path(rel)
    if p.parts[0].lower() in {"saves","screenshots","logs","backups","egc-instance.json","servers.dat","options.txt"}:
        raise ValueError(f"O modpack tenta substituir dados pessoais: {rel}")
    return p

def prepare_pack(archive,stage,mc_version,report):
    paths=set()
    with zipfile.ZipFile(archive) as z:
        if len(z.infolist())>30000 or sum(i.file_size for i in z.infolist())>4*1024**3: raise ValueError("Pacote grande demais.")
        if z.getinfo("modrinth.index.json").file_size>8*1024**2: raise ValueError("Índice do pacote grande demais.")
        index=json.loads(z.read("modrinth.index.json"))
        deps=index["dependencies"]
        if index.get("game")!="minecraft" or index.get("formatVersion")!=1 or deps["minecraft"]!=mc_version: raise ValueError("A versão do painel precisa ser igual à do .mrpack.")
        loaders={"fabric-loader":"fabric","quilt-loader":"quilt","forge":"forge","neoforge":"neoforge"}
        extras=set(deps)-{"minecraft"}
        if len(extras)>1 or extras-set(loaders): raise ValueError("Carregador do modpack incompatível.")
        if any(not isinstance(v,str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._+-]{0,100}",v) for v in deps.values()):
            raise ValueError("Versão de dependência inválida.")
        files=[f for f in index["files"] if f.get("env",{}).get("client","required")=="required"]
        if len(files)>15000: raise ValueError("O pacote contém arquivos demais.")
        targets=[]; seen=set(); directories=set()
        for file in files:
            rel=file['path']; dest=stage/managed(rel); key=rel.casefold()
            parents={'/'.join(key.split('/')[:i]) for i in range(1,len(key.split('/')))}
            if key in seen or key in directories or parents & seen: raise ValueError('Caminhos duplicados ou conflitantes no modpack.')
            seen.add(key);directories.update(parents);targets.append((rel,dest,file))
        lock=threading.Lock();stop=threading.Event(); fractions=[0.0]*len(targets);aggregate=0.0;completed=0
        def fetch(n,entry):
            rel,dest,file=entry
            if stop.is_set():raise InterruptedError('Instalação cancelada.')
            dest.parent.mkdir(parents=True,exist_ok=True)
            algo='sha512' if 'sha512' in file['hashes'] else 'sha1'
            def progress(a,b):
                nonlocal aggregate,completed
                if stop.is_set():raise InterruptedError('Instalação interrompida.')
                with lock:
                    old=fractions[n];new=min(1,a/b) if b else 0
                    aggregate+=new-old;completed+=int(new>=1)-int(old>=1);fractions[n]=new
                    report(f'Baixando mods · {completed}/{len(targets)} · {dest.name}',45+20*aggregate/max(1,len(targets)))
            for url in file['downloads']:
                try:
                    download(url,dest,file['hashes'][algo],algo,progress,allow_parallel=False)
                    progress(1,1);return rel
                except InterruptedError:raise
                except (OSError,HTTPException,ValueError):
                    if url==file['downloads'][-1]:raise
            raise ValueError('Mod sem endereço de download.')
        with ThreadPoolExecutor(max_workers=DOWNLOAD_WORKERS) as pool:
            pending={pool.submit(fetch,n,e) for n,e in enumerate(targets)}
            try:
                while pending:
                    done,pending=wait(pending,return_when=FIRST_COMPLETED)
                    for task in done: paths.add(task.result())
            except BaseException:
                stop.set()
                for task in pending:task.cancel()
                raise
        for prefix in ("overrides/","client-overrides/"):
            for entry in z.infolist():
                if entry.is_dir() or not entry.filename.startswith(prefix): continue
                rel=entry.filename[len(prefix):]
                dest=stage/managed(rel)
                dest.parent.mkdir(parents=True,exist_ok=True)
                with z.open(entry) as src,dest.open("wb") as out: shutil.copyfileobj(src,out)
                paths.add(rel)
    key=next(iter(extras),None)
    return (loaders[key],deps[key]) if key else None,sorted(paths)

def ensure_runtime(mc, runtime_dir, minecraft, loader, callbacks, repair=False):
    # One shared runtime per launcher slot, independent from each modpack's game directory.
    # The library checks existing assets/libraries and repairs missing files.
    runtime_dir=Path(runtime_dir)
    runtime_dir.mkdir(parents=True, exist_ok=True)
    runtime=str(runtime_dir)
    if not loader:
        mc.install.install_minecraft_version(minecraft,runtime,callback=callbacks)
        return minecraft
    key=json.dumps([minecraft,*loader],separators=(',',':'))
    cache=runtime_dir/'egc-loader-cache.json'
    try: known=read(cache,{})
    except (ValueError,OSError): known={}
    if not isinstance(known,dict): known={}
    version=known.get(key)
    if not repair and isinstance(version,str) and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._+-]{0,180}',version) and (runtime_dir/'versions'/version/(version+'.json')).is_file():
        # Use the existing loader profile, rather than executing the loader installer again.
        try:
            mc.install.install_minecraft_version(version,runtime,callback=callbacks)
            return version
        except InterruptedError: raise
        except Exception:
            pass  # repair via the official loader installer
    mc.install.install_minecraft_version(minecraft,runtime,callback=callbacks)
    java=mc.runtime.get_executable_path(minecraft,runtime)
    if isinstance(java,(str,Path)):
        p=Path(java)
        if p.name.lower()=='javaw.exe' and p.with_name('java.exe').is_file():
            java=str(p.with_name('java.exe'))
    if not (isinstance(java,(str,Path)) and Path(java).is_file()) and (runtime_dir/'runtime').is_dir():
        found=next((runtime_dir/'runtime').rglob('java.exe' if os.name=='nt' else 'java'),None)
        if found: java=str(found)
    from minecraft_launcher_lib.mod_loader import get_mod_loader
    kwargs={'loader_version':loader[1],'callback':callbacks}
    if isinstance(java,(str,Path)) and Path(java).is_file():
        kwargs['java']=str(java)
    version=get_mod_loader(loader[0]).install(minecraft,runtime,**kwargs)
    known[key]=version
    save(cache,known)
    return version

def instance_signature(item):
    signature=[item[k] for k in ("minecraft","release","url","sha256")]
    if item.get("packageType")=="zip": signature += ["zip",item["loader"],item["loaderVersion"]]
    return signature

def instance_status(item,slot=1):
    folder=DATA/("instances" if slot==1 else "instances-2")/slug(item["id"])/"game"
    try:
        old=read(folder/"egc-instance.json",{})
        version=old.get("version","")
        if not isinstance(version,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._+-]{0,180}',version): return False,False
        runtime=DATA/("runtime" if slot==1 else "runtime-2")/"versions"/version/(version+".json")
        if not runtime.is_file(): return False,False
        return True,old.get("signature")!=instance_signature(item)
    except (ValueError,OSError,AttributeError): return False,False

def install(item,report,slot=1,repair=False):
    mc=engine()
    base=DATA/("instances" if slot==1 else "instances-2")/slug(item["id"])
    runtime_dir=DATA/("runtime" if slot==1 else "runtime-2")
    base.mkdir(parents=True,exist_ok=True)
    game,backup,stage=base/"game",base/"previous",base/"staging"
    if backup.exists() and not game.exists(): backup.rename(game)
    old=read(game/"egc-instance.json",{})
    signature=instance_signature(item)
    if not repair and isinstance(old,dict) and old.get("signature")==signature and isinstance(old.get("version"),str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._+-]{0,180}",old["version"]) and (runtime_dir/"versions"/old["version"]/(old["version"]+".json")).is_file():
        report("Verificando arquivos compartilhados do Minecraft",None)
        try:
            mc.install.install_minecraft_version(old["version"],str(runtime_dir),callback={"setStatus":lambda msg:report(str(msg),None)})
            return game,old["version"],False
        except InterruptedError: raise
        except Exception:
            # If a custom loader cannot be repaired directly, rebuild the instance normally.
            pass
    if stage.exists(): shutil.rmtree(stage)
    if backup.exists(): shutil.rmtree(backup)
    if game.exists(): shutil.copytree(game,stage)
    else: stage.mkdir()
    for rel in old.get("managed",[]): (stage/managed(rel)).unlink(missing_ok=True)
    loader,paths=None,[]
    archive=None
    if item.get('survival') and item['loader']!='vanilla':
        loader=(item['loader'],item['loaderVersion'])
    if item["url"]:
        archive=base/(item['sha256'].lower()+'.archive')
        last_time=time.monotonic();last_bytes=None;rate=0.0
        def pack_progress(a,b):
            nonlocal last_time,last_bytes,rate
            now=time.monotonic()
            if last_bytes is None or a<last_bytes:
                last_time=now;last_bytes=a;rate=0.0
            elif now-last_time>=.5:
                sample=(a-last_bytes)/(now-last_time)
                rate=sample if not rate else .65*rate+.35*sample
                last_time=now;last_bytes=a
            text=f"Baixando modpack · {a/1048576:.1f} / {b/1048576:.1f} MiB" if b else f"Baixando modpack · {a/1048576:.1f} MiB"
            if rate>0 and (not b or a<b):
                text+=f" · {rate/1048576:.2f} MiB/s"
                if b:text+=f" · ~{int((b-a)/rate)} s restantes"
            report(text,45*a/b if b else None)
        for attempt in range(3):
            try:
                download(item['url'],archive,item['sha256'],"sha256",pack_progress)
                break
            except (OSError,HTTPException) as exc:
                if isinstance(exc,InterruptedError): raise
                if attempt==2 or isinstance(exc,HTTPError) and exc.code not in (408,429,500,502,503,504): raise
                report("Conexão interrompida. Retomando download…",None)
                time.sleep(2*(attempt+1))
        report("Verificando e extraindo modpack",None)
        if not zipfile.is_zipfile(archive): raise ValueError("O download não é um ZIP válido. Confira o arquivo publicado.")
        if item.get("packageType")=="zip":
            from instancezip import extract
            paths=extract(archive,stage,report=report)
            loader=(item["loader"],item["loaderVersion"]) if item["loader"]!="vanilla" else None
        else: loader,paths=prepare_pack(archive,stage,item["minecraft"],report)
    total=0
    label="Preparando Minecraft"
    def maximum(n):
        nonlocal total
        total=n
    def status(msg):
        nonlocal label
        label=str(msg)
        report(label,None)
    callbacks={"setStatus":status,"setMax":maximum,"setProgress":lambda n:report(label,min(99,65+34*n/total) if total else None)}
    report("Reutilizando arquivos do Minecraft quando disponíveis",None)
    version=ensure_runtime(mc,runtime_dir,item["minecraft"],loader,callbacks,repair=repair)
    report("Finalizando instalação",99)
    save(stage/"egc-instance.json",{"signature":signature,"version":version,"managed":paths})
    if game.exists(): game.rename(backup)
    try: stage.rename(game)
    except OSError:
        if backup.exists(): backup.rename(game)
        raise
    if backup.exists(): shutil.rmtree(backup)
    # Keep the last verified pack for repair; discard obsolete managed archives only.
    if archive:
        for old_archive in base.glob('*.archive'):
            if old_archive!=archive and re.fullmatch(r'[a-f0-9]{64}\.archive',old_archive.name):
                try:old_archive.unlink(missing_ok=True)
                except OSError:pass
    return game,version,True

def verify_entitlement(token,uuid):
    # Não confiar em dados de perfil enviados pelo cliente; consultar Minecraft Services.
    def query(path):
        req=Request("https://api.minecraftservices.com/"+path,headers={"Authorization":"Bearer "+token,"User-Agent":"EGC-Launcher"})
        try:
            with urlopen(req,timeout=15) as response: return json.load(response)
        except Exception:
            raise PermissionError("Não foi possível verificar a licença Minecraft.") from None
    ent=query("entitlements/mcstore")
    if not any(x.get("name") in ("game_minecraft","product_minecraft") for x in ent.get("items",[]) if isinstance(x,dict)):
        raise PermissionError("Licença Minecraft Java não verificada.")
    profile=query("minecraft/profile")
    if str(profile.get("id","")).replace("-","").lower()!=str(uuid).replace("-","").lower():
        raise PermissionError("Identidade Minecraft não corresponde à sessão.")

def cosmetic_options(profile,slot):
    agent=Path(__file__).resolve().parent/'native'/'egc-skins.jar'
    if not profile.get('egcPort') or not agent.is_file(): return []
    directory=DATA/'cosmetics'/str(slot)
    directory.mkdir(parents=True,exist_ok=True)
    return [f'-Degc.cosmetics={directory}',f"-Degc.port={profile['egcPort']}",f'-javaagent:{agent}']


def horizon_work(slot,bundled):
    base=DATA/'horizon'/str(slot)
    return base if bundled.name=='horizon' else base/bundled.name

def prepare_horizon(slot, report, bundled=None):
    bundled=bundled or Path(__file__).resolve().parent/'native'/'horizon'
    version=read(bundled/'research-lock.json',{})['minecraft']['version']
    work=horizon_work(slot,bundled)
    runtime=DATA/('runtime' if slot==1 else 'runtime-2')
    output=work/'resources'
    tool=bundled/'horizon-prepare.exe'
    flags=getattr(subprocess,'CREATE_NO_WINDOW',0)
    stamp=work/'egc-build.json'
    log=work/'preparation.log'
    work.mkdir(parents=True,exist_ok=True)
    current=read(stamp,{})
    args=[str(tool),'--root',str(work),'--output',str(output)]
    if current.get('version')==VERSION and (output/'horizon-resources.json').exists():
        if subprocess.run(args+['--check'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=flags).returncode==0:return
    report('Preparando recursos do Horizon '+version,None)
    for folder in ('mods','exporters'):
        if (bundled/folder).is_dir():shutil.copytree(bundled/folder,work/folder,dirs_exist_ok=True)
    shutil.copy2(bundled/'research-lock.json',work/'research-lock.json')
    pins=read(work/'research-lock.json',{})['minecraft']
    def progress(n,total): report('Preparando arquivos originais do Horizon',100*n/total if total else None)
    manifest=runtime/'versions'/version/(version+'.json')
    if hashlib.sha1(manifest.read_bytes()).hexdigest() not in [pins['manifest_sha1'],*pins.get('accepted_manifest_sha1',[])]:
        manifest=work/(version+'.json')
        download('https://piston-meta.mojang.com/v1/packages/'+pins['manifest_sha1']+'/'+version+'.json',manifest,pins['manifest_sha1'],'sha1',progress)
    meta=read(manifest,{})
    server=work/'server.jar'
    download(meta['downloads']['server']['url'],server,pins['server_sha1'],'sha1',progress)
    assets=runtime/'assets'
    index=meta['assetIndex']
    local_index=assets/'indexes'/(index['id']+'.json')
    if not local_index.exists() or hashlib.sha1(local_index.read_bytes()).hexdigest() not in [index['sha1'],*pins.get('accepted_asset_index_sha1',[])]:
        assets=work/'assets'
        local_index=assets/'indexes'/(index['id']+'.json')
        download(index['url'],local_index,index['sha1'],'sha1',progress)
        for name,entry in read(local_index,{})['objects'].items():
            if '/sounds/' not in name and '/lang/' not in name and '/font/' not in name: continue
            key=entry['hash']
            source=runtime/'assets'/'objects'/key[:2]/key
            target=assets/'objects'/key[:2]/key
            if source.is_file() and not target.exists():
                target.parent.mkdir(parents=True,exist_ok=True)
                try:os.link(source,target)
                except OSError:shutil.copy2(source,target)
            if not target.exists():download('https://resources.download.minecraft.net/'+key[:2]+'/'+key,target,key,'sha1',progress)
    java=Path(engine().command.get_minecraft_command(version,str(runtime),{})[0])
    args+=['--prepare','--complete','--minecraft-dir',str(runtime),'--assets-dir',str(assets),'--version-json',str(manifest),
           '--server-jar',str(server),'--java-home',str(java.parent.parent),'--progress','json']
    with log.open('w',encoding='utf8') as stream:
        proc=subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf8',errors='replace',creationflags=flags)
        try:
            for line in proc.stdout:
                stream.write(line)
                try:event=json.loads(line)
                except ValueError:continue
                if 'fraction' in event:report('Preparando Horizon',event['fraction']*100)
            if proc.wait():raise ValueError(f'Falha na preparação do Horizon. Consulte {log}')
        finally:
            if proc.poll() is None:proc.terminate();proc.wait()
    save(stamp,{'version':VERSION})


def launch_horizon(folder,profile,token,slot,report,bundled=None):
    if not token or profile.get('mode')!='microsoft':raise ValueError('Conecte sua conta Minecraft Java.')
    verify_entitlement(token,profile['uuid'])
    bundled=bundled or Path(__file__).resolve().parent/'native/horizon'
    exe=bundled/'horizon-client.exe'
    resources=horizon_work(slot,bundled)/'resources'
    args=[str(exe),'--resources',str(resources),'--game-dir',str(folder),'--home',str(folder),'--session-stdin']
    session={'name':profile['name'],'uuid':profile['uuid'],'access_token':token,'user_type':'msa'}
    env={**os.environ,'EGC_SKIN_DIR':str(DATA/'cosmetics'/str(slot))}
    (folder/'logs').mkdir(exist_ok=True)
    with (folder/'logs/egc-launch.log').open('wb') as log:
        proc=subprocess.Popen(args,cwd=folder,env=env,stdin=subprocess.PIPE,stdout=log,stderr=log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        try:
            with proc.stdin as pipe:pipe.write(json.dumps(session).encode())
        except OSError:
            if proc.poll() is None:proc.terminate()
            proc.wait()
            raise ValueError('O Horizon não conseguiu iniciar a sessão.')
    return proc


def start_java(command,game,log):
    try:
        return subprocess.Popen(command,cwd=game,stdout=log,stderr=log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    except FileNotFoundError as exc:
        raise ValueError('Não foi possível encontrar o Java ou a pasta da instância. Use Reparar instância e confira o runtime do Minecraft.') from exc

def launch(item,game,version,profile,token,ram,slot=1):
    mc=engine()
    if profile.get("mode") != "microsoft" or not re.fullmatch(r"[0-9a-fA-F]{32}",str(profile.get("uuid","" )).replace("-","")) or not token or token=="0":
        raise PermissionError("É necessária uma sessão Minecraft válida.")
    verify_entitlement(token,profile["uuid"])
    options={"username":profile["name"],"uuid":profile["uuid"],"token":token,"gameDirectory":str(game),"jvmArguments":[f"-Xmx{ram}G","-Xms512M"],"launcherName":"EGC Launcher","launcherVersion":VERSION}
    if item["server"]:
        parts=item["minecraft"].split(".")
        try: modern=tuple(int(n) for n in parts)>=(1,20)
        except ValueError: modern=True
        if modern: options["quickPlayMultiplayer"]=item["server"]
        else: options["server"],port=address(item["server"]); options["port"]=str(port)
    options['jvmArguments'].extend(cosmetic_options(profile,slot))
    command=mc.command.get_minecraft_command(version,str(DATA/("runtime" if slot==1 else "runtime-2")),options)
    out=game/"logs"
    out.mkdir(exist_ok=True)
    with (out/"egc-launch.log").open("wb") as log:
        return start_java(command,game,log)

def launch_local(game,version,profile,ram,slot=1):
    """DEV local test profile. No Microsoft session or multiplayer quick-join."""
    cfg=read(Path(__file__).resolve().parent/'community.json',{})
    if cfg.get('releaseChannel')!='dev' or profile.get('mode')!='guest':
        raise PermissionError('Perfil local disponível somente na edição DEV.')
    name=profile.get('name','')
    if not isinstance(name,str) or not re.fullmatch(r'[A-Za-z0-9_]{3,16}',name):
        raise ValueError('Nick local inválido.')
    # This identity is local only; it does not claim a Microsoft or Mojang session.
    local_id=uuid.UUID(bytes=hashlib.md5(('OfflinePlayer:'+name).encode('utf-8')).digest(),version=3).hex
    options={'username':name,'uuid':local_id,'token':'','gameDirectory':str(game),
             'jvmArguments':[f'-Xmx{ram}G','-Xms512M'],'launcherName':'EGC Launcher DEV','launcherVersion':VERSION}
    options['jvmArguments'].extend(cosmetic_options(profile,slot))
    command=engine().command.get_minecraft_command(version,str(DATA/('runtime' if slot==1 else 'runtime-2')),options)
    out=game/'logs';out.mkdir(exist_ok=True)
    with (out/'egc-launch.log').open('wb') as log:
        return start_java(command,game,log)

def varint(value):
    buf=bytearray()
    while value>=128:
        buf.append((value&127)|128)
        value>>=7
    return bytes(buf)+bytes([value])

def readvar(stream):
    result=0
    for n in range(5):
        b=stream.read(1)
        if not b: raise EOFError()
        result|=(b[0]&127)<<(7*n)
        if not b[0]&128: return result
    raise ValueError("Resposta de status inválida.")

def ping(raw):
    if not raw: return {"status":"Sem endereço"}
    host,port=address(raw)
    try:
        with socket.create_connection((host,port),timeout=2.5) as sock, sock.makefile("rb") as stream:
            name=host.encode()
            body=b"\0"+varint(767)+varint(len(name))+name+struct.pack(">H",port)+b"\1"
            sock.sendall(varint(len(body))+body+b"\1\0")
            length=readvar(stream)
            if length>2097152 or readvar(stream)!=0: raise ValueError()
            size=readvar(stream)
            if size>length: raise ValueError()
            d=json.loads(stream.read(size))
            return {"status":"Online","online":d["players"]["online"],"max":d["players"]["max"],"version":str(d["version"]["name"])[:80]}
    except (OSError,EOFError,ValueError,KeyError): return {"status":"Offline"}
