import hashlib
import json
import os
import re
import uuid
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("EGC_DATA") or Path(os.getenv("LOCALAPPDATA") or Path.home()) / "EGCLauncher-DEV")
VERSION = "0.2.10"

def read(path, default):
    return json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else default

def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}-{uuid.uuid4().hex}")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temp, path)

def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()

def slug(value):
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,47}", value or "") or value.upper() in {"CON","PRN","AUX","NUL",*(f"COM{i}" for i in range(10)),*(f"LPT{i}" for i in range(10))}:
        raise ValueError("Use um identificador curto com letras minúsculas, números e hífen.")
    return value

def https(url):
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.password:
        raise ValueError("Informe um link HTTPS.")
    return url

def address(raw):
    if not re.fullmatch(r"[a-zA-Z0-9._-]+(?::[0-9]{1,5})?", raw):
        raise ValueError("Use endereço ou endereço:porta do servidor Java.")
    host, _, port = raw.partition(":")
    port = int(port or 25565)
    if not 1 <= port <= 65535:
        raise ValueError("Porta de servidor inválida.")
    return host, port

def gallery(rows):
    if not isinstance(rows,list) or len(rows)>12:raise ValueError('Use até 12 mídias por instância.')
    result=[]
    for row in rows:
        if not isinstance(row,dict):raise ValueError('Mídia inválida.')
        kind=row.get('kind')
        src=str(row.get('src','')).strip()
        if len(src)>1500:raise ValueError('Link de mídia muito longo.')
        if kind=='youtube':
            from urllib.parse import parse_qs
            u=urlsplit(https(src))
            if u.hostname=='youtu.be':code=u.path.lstrip('/')
            elif u.hostname in ('youtube.com','www.youtube.com','m.youtube.com'):
                code=parse_qs(u.query).get('v',[''])[0] if u.path=='/watch' else u.path.split('/')[-1] if u.path.startswith(('/shorts/','/embed/','/live/')) else ''
            else:code=''
            if not re.fullmatch('[a-zA-Z0-9_-]{11}',code):raise ValueError('Confira o link do YouTube.')
            src='https://www.youtube.com/watch?v='+code
        elif kind in ('image','video'):
            if not re.fullmatch(r'/packs/media/[a-f0-9]{64}\.(jpg|png|webp|mp4)',src):https(src)
        else:raise ValueError('Tipo de mídia inválido.')
        result.append({'kind':kind,'src':src})
    return result


def pack(data):
    item = {k: str(data.get(k, "")).strip() for k in ("id","name","description","minecraft","release","server","url","sha256","theme","log","updated","iconUrl","wallpaper")}
    slug(item["id"])
    item["gallery"]=gallery(data.get("gallery",[]))
    if not item["name"] or len(item["name"]) > 64 or not re.fullmatch(r"[\w.-]{1,40}",item["release"]) or not re.fullmatch(r"\d[\w.-]{1,39}",item["minecraft"]):
        raise ValueError("Revise o nome e as versões da instância.")
    if item["url"]:
        https(item["url"])
        if not re.fullmatch(r"[a-fA-F0-9]{64}",item["sha256"]):
            raise ValueError("Informe o SHA-256 do .mrpack (64 caracteres).")
    if item["server"]:
        address(item["server"])
    for key in ("iconUrl","wallpaper"):
        if item[key]: https(item[key])
    item.update(ram=int(data["ram"]), order=int(data["order"]), maintenance=bool(data.get("maintenance")))
    if not 1 <= item["ram"] <= 1024 or len(item["log"]) > 16000:
        raise ValueError("Revise a RAM e o tamanho das notas.")
    def choice(key, values, default):
        v=data.get(key) or default
        if v not in values: raise ValueError("Opção inválida: "+key)
        return v
    def color(key,default):
        v=data.get(key) or default
        if not re.fullmatch(r"#[0-9a-fA-F]{6}",v): raise ValueError("Cor inválida: "+key)
        return v
    item.update(wallpaperType=choice("wallpaperType",("image","video"),"image"), titleEffect=choice("titleEffect",("none","gradient","rainbow"),"none"), serverStatus=choice("serverStatus",("auto","online","offline","maintenance"),"maintenance" if item["maintenance"] else "auto"), packageType=choice("packageType",("mrpack","zip"),"mrpack"), loader=choice("loader",("vanilla","fabric","quilt","forge","neoforge"),"vanilla"))
    for key,default in (("titleColor1","#b6ed7a"),("titleColor2","#69b9ed"),("selectedColor","#283622"),("tagColor1","#b6ed7a"),("tagColor2","#303630")):
        item[key]=color(key,default)
    for key,n in (("titleIcon",300),("tag1",32),("tag2",32),("sideName",64),("loaderVersion",100)):
        item[key]=str(data.get(key) or "").strip()[:n]
    item['wallpaperFit']=choice('wallpaperFit',('contain','cover','art'),'contain')
    for key in ('wallpaperX','wallpaperY'):
        item[key]=max(0,min(100,int(data.get(key,50))))
    for k in ('cropTop','cropRight','cropBottom','cropLeft'):item[k]=max(0,min(45,int(data.get(k,0))))
    item['wallpaperZoom']=max(25,min(250,int(data.get('wallpaperZoom',100))))
    item['wallpaperBackground']=str(data.get('wallpaperBackground','#17161c')) if re.fullmatch('#[0-9a-fA-F]{6}',str(data.get('wallpaperBackground',''))) else '#17161c'
    item['contentAnchor']=choice('contentAnchor',('bottom-left','bottom-right','top-left','top-right','center'),'bottom-left')
    item['profileSide']=choice('profileSide',('left','right'),'right')
    for field in ('titleAlign','descriptionAlign','buttonsAlign'):
        item[field]=choice(field,('inherit','start','center','end'),'inherit')
    item['frameLocked']=data.get('frameLocked',True) is not False
    for key,lo,hi,default in [('notesHeight',100,200,145),('profileWidth',20,34,24),('avatarScale',80,140,115)]:
        item[key]=max(lo,min(hi,int(data.get(key,default))))
    if item["titleIcon"]: https(item["titleIcon"])
    if item["loader"]!="vanilla" and not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._+-]{0,99}",item["loaderVersion"]): raise ValueError("Informe a versão do carregador.")
    item["maintenance"]=item["serverStatus"]=="maintenance" or (item["serverStatus"]=="auto" and item["maintenance"])
    return item



def configured_secret(value):
    """Production keys must be independently generated with openssl rand -hex 32."""
    return isinstance(value,str) and bool(re.fullmatch(r"[0-9a-fA-F]{64}",value)) and len(set(value.lower()))>=8
