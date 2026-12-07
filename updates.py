import hashlib
import os
import re
import shutil
import zipfile
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from urllib.parse import urlsplit
import json
import time
from common import read
from multi import FileLock
from common import DATA, VERSION, save
from game import download,safe_path

CHANNEL = 'dev'
REPOSITORY = 'ThalyssR/EGC-Launcher-DEV'
ASSET = 'EGC-Launcher-DEV.zip'

MANIFEST = 'egc-release.json'
CACHE_SECONDS = 60

def parse_manifest(data):
    if not isinstance(data,dict) or data.get('channel')!=CHANNEL or data.get('repository')!=REPOSITORY:
        raise ValueError('Catálogo de outro canal de atualização.')
    version=data.get('version','')
    if not isinstance(version,str) or not re.fullmatch(r'\d+\.\d+\.\d+',version):
        raise ValueError('Versão inválida no catálogo.')
    asset=data.get('update') or {}
    digest=asset.get('sha256','')
    url=asset.get('url','')
    expected=f'https://github.com/{REPOSITORY}/releases/download/v{version}/{ASSET}'
    if url!=expected or not re.fullmatch(r'[0-9a-f]{64}',digest):
        raise ValueError('Link ou SHA-256 da atualização inválido.')
    if tuple(map(int,version.split('.')))<=tuple(map(int,VERSION.split('.'))): return None
    return {'version':version,'url':url,'hash':digest}

def latest(repo):
    if not repo: return None
    if repo!=REPOSITORY: raise ValueError('Repositório de outro canal de atualização.')
    cache=DATA/'release-catalog-cache.json'
    lock=FileLock(DATA/'sessions'/'release-catalog.lock'); lock.acquire(True)
    try:
        try: entry=read(cache,{})
        except (ValueError,OSError): entry={}
        now=time.time()
        if isinstance(entry,dict) and entry.get('repository')==REPOSITORY and 0<=now-entry.get('checked',0)<CACHE_SECONDS:
            if entry.get('error'): raise ValueError(entry['error'])
            return parse_manifest(entry['manifest'])
        url=f'https://github.com/{REPOSITORY}/releases/latest/download/{MANIFEST}'
        try:
            with urlopen(Request(url,headers={'User-Agent':'EGC-Launcher','Accept':'application/json'}),timeout=8) as response:
                raw=response.read(65537)
                if len(raw)>65536: raise ValueError('Catálogo muito grande.')
                data=json.loads(raw)
            result=parse_manifest(data)
        except Exception:
            message='Catálogo de atualização indisponível. Tente novamente em 1 minuto. Seus jogos instalados não foram alterados.'
            save(cache,{'repository':REPOSITORY,'checked':time.time(),'error':message})
            raise ValueError(message) from None
        save(cache,{'repository':REPOSITORY,'checked':time.time(),'manifest':data})
        return result
    finally: lock.close()

def apply(info,progress):
    work=DATA/"releases"
    work.mkdir(parents=True,exist_ok=True)
    stage=work/(info["version"]+".partial")
    archive=work/"release.partial"
    if stage.exists(): shutil.rmtree(stage)
    stage.mkdir()
    try:
        download(info["url"],archive,info["hash"],"sha256",lambda a,b:progress("Atualizando EGC Launcher",a*90/b if b else None),limit=128*1024**2)
        with zipfile.ZipFile(archive) as z:
            if sum(i.file_size for i in z.infolist())>256*1024**2: raise ValueError("Release muito grande.")
            for item in z.infolist():
                if item.is_dir(): continue
                path=stage/safe_path(item.filename)
                path.parent.mkdir(parents=True,exist_ok=True)
                with z.open(item) as src,path.open("wb") as out: shutil.copyfileobj(src,out)
        for name in ("desktop.py","common.py","hub.py","game.py","httpdiag.py","updates.py","overlay.py","web/index.html"):
            if not (stage/name).is_file(): raise ValueError("Release incompleta.")
        # Se a nova versão importa o conversor, o pacote precisa incluí-lo.
        if "import importer" in (stage/"desktop.py").read_text(encoding="utf-8") and not (stage/"importer.py").is_file():
            raise ValueError("Release sem o conversor de instâncias.")
        if "import lifecycle" in (stage/"desktop.py").read_text(encoding="utf-8"):
            for name in ("lifecycle.py","voicebridge.py","tray.ps1"):
                if not (stage/name).is_file(): raise ValueError("Release incompleta: "+name)
        if "import multi" in (stage/"desktop.py").read_text(encoding="utf-8") and not (stage/"multi.py").is_file(): raise ValueError("Release sem controle de sessões.")
        if "ROOT/'native'/" in (stage/"desktop.py").read_text(encoding="utf-8"):
            for name in ("EGC Launcher.exe","Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll","WebView2Loader.dll"):
                if not (stage/"native"/name).is_file(): raise ValueError("Atualização sem a janela nativa: "+name)
        config=json.loads((stage/'community.json').read_text(encoding='utf-8-sig'))
        if config.get('releaseChannel')!=CHANNEL or config.get('releaseRepository')!=REPOSITORY: raise ValueError('Pacote de outro canal.')
        version_match=re.search(r'^VERSION\s*=\s*"(\d+\.\d+\.\d+)"', (stage/'common.py').read_text(encoding='utf-8'),re.M)
        if not version_match or version_match.group(1)!=info['version']: raise ValueError('Versão interna não corresponde à release.')
        for file in stage.glob("*.py"): compile(file.read_bytes(),str(file),"exec")
        final=work/info["version"]
        if final.exists(): shutil.rmtree(final)
        stage.rename(final)
        save(DATA/"active.json",info["version"])
    finally: archive.unlink(missing_ok=True)

