import hashlib
import os
import re
import shutil
import zipfile
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from urllib.parse import urlsplit
import json
from common import DATA, VERSION, save
from game import download,safe_path

CHANNEL = 'dev'
REPOSITORY = 'ThalyssR/EGC-Launcher-DEV'
ASSET = 'EGC-Launcher-DEV.zip'

def latest(repo):
    if not repo: return None
    if repo != REPOSITORY: raise ValueError("Repositório de outro canal de atualização.")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+/[\w.-]+",repo): raise ValueError("Use dono/repositorio para as releases.")
    try:
        with urlopen(Request(f"https://api.github.com/repos/{repo}/releases/latest",headers={"User-Agent":"EGC-Launcher"}),timeout=8) as response: release=json.load(response)
    except HTTPError as exc:
        if exc.code==404: return None
        raise
    version=release["tag_name"].removeprefix("v")
    if not re.fullmatch(r"\d+\.\d+\.\d+",version) or tuple(map(int,version.split(".")))<=tuple(map(int,VERSION.split("."))): return None
    files={a["name"]:a for a in release["assets"]}
    name=ASSET
    if name not in files: return None
    asset=files[name]
    digest=asset.get("digest") or ""
    if not re.fullmatch(r"sha256:[0-9a-f]{64}",digest): raise ValueError("Release sem hash SHA-256 no GitHub.")
    url=asset["browser_download_url"]
    parsed=urlsplit(url)
    expected=f"/{repo}/releases/download/{release['tag_name']}/{ASSET}"
    if parsed.scheme!="https" or parsed.netloc!="github.com" or parsed.path.casefold()!=expected.casefold() or parsed.query or parsed.fragment: raise ValueError("Origem da release inválida.")
    return {"version":version,"url":url,"hash":digest[7:]}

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
        for name in ("desktop.py","common.py","hub.py","game.py","updates.py","overlay.py","web/index.html"):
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

