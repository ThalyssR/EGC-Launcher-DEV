"""Validate installed-instance ZIPs before extraction (Windows-safe paths)."""
import re, stat, zipfile, shutil
from pathlib import Path
ROOTS={"mods","config","defaultconfigs","resourcepacks","shaderpacks","kubejs","scripts"}
DEFAULTS={"options.txt","servers.dat"}
RESERVED={'CON','PRN','AUX','NUL','CONIN$','CONOUT$',*(f'COM{i}' for i in '0123456789¹²³'),*(f'LPT{i}' for i in '0123456789¹²³')}
# Match credential-like words, including camelCase, not arbitrary substrings such as
# SecretGarden, Accountable or SecretBlocks in verified artwork/mod names.
SENSITIVE=re.compile(r'(?:credential|password|passwd|access.?token|refresh.?token|auth.?token|api.?key|client.?secret|private.?key|account|secret|token)s?',re.I)
EXACT_PRIVATE={'launcher_accounts.json','launcher_profiles.json','usercache.json','credentials.json','accounts.json','auth.json','authentication.json','.env','id_rsa','id_ed25519'}
def path_parts(path):
    parts=path.split('/')
    if len(path)>240 or any(not p or p in ('.','..') or p.endswith((' ','.')) or re.search(r'[\\:<>"|?*\x00-\x1f]',p) or p.split('.')[0].upper() in RESERVED for p in parts):
        raise ValueError('Caminho inválido: '+path)
    return parts
def sensitive_name(name):
    if name.casefold() in EXACT_PRIVATE: return True
    stem=name.rsplit('.',1)[0] if '.' in name and not name.startswith('.') else name
    if name.lower().endswith(('.pem','.pfx','.p12','.key','.kdbx')): return True
    # Keep broad detection of compound credential names, without classifying all
    # image names that contain "secret" or "account" as private data.
    return bool(SENSITIVE.fullmatch(stem) or re.search(r'credential|password|passwd|access.?token|refresh.?token|auth.?token|api.?key|client.?secret|private.?key',stem,re.I) or re.search(r'(?:^|[_. -])(?:secret|token|accounts?)(?:$|[_. -])',stem,re.I))
def is_artwork(z,e):
    ext=Path(e.filename).suffix.casefold()
    if ext not in ('.png','.jpg','.jpeg','.gif','.webp'):return False
    with z.open(e) as f: h=f.read(16)
    return (ext=='.png' and h==b'\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR' or ext in ('.jpg','.jpeg') and h.startswith(b'\xff\xd8\xff') or ext=='.gif' and h[:6] in (b'GIF87a',b'GIF89a') or ext=='.webp' and h[:4]==b'RIFF' and h[8:12]==b'WEBP')
def checked(z):
    entries=z.infolist()
    if any(e.filename.casefold()=='manifest.json' for e in entries): raise ValueError('Exportação CurseForge: contém referências a mods. Prepare a instância completa autorizada ou use .mrpack.')
    if len(entries)>30000 or sum(e.file_size for e in entries)>4*1024**3: raise ValueError('ZIP excede limites (30 mil entradas ou 4 GiB descompactados).')
    files=set(); dirs={}; explicit=set()
    for e in entries:
        path=e.filename[:-1] if e.is_dir() else e.filename
        parts=path_parts(path); low=path.casefold(); mode=stat.S_IFMT(e.external_attr>>16)
        if mode not in (0,stat.S_IFDIR if e.is_dir() else stat.S_IFREG) or e.flag_bits&1: raise ValueError('ZIP contém link, arquivo especial ou criptografado: '+path)
        if e.is_dir():
            if parts[0].lower() not in ROOTS: raise ValueError('Pasta não permitida: '+path)
        elif not ((len(parts)==1 and low in DEFAULTS) or (len(parts)>1 and parts[0].lower() in ROOTS)):
            raise ValueError('Arquivo não permitido: '+path)
        if any(sensitive_name(p) for p in parts[:-1]) or sensitive_name(parts[-1]):
            raise ValueError('Possível arquivo sensível: '+path)
        for i in range(1,len(parts)+(1 if e.is_dir() else 0)):
            parent='/'.join(parts[:i]); k=parent.casefold()
            if k in files or (k in dirs and dirs[k]!=parent): raise ValueError('Conflito de caminhos no ZIP: '+parent)
            dirs[k]=parent
        if e.is_dir():
            if low in explicit: raise ValueError('Pasta duplicada: '+path)
            explicit.add(low); continue
        if low in files or low in dirs: raise ValueError('Arquivo duplicado ou conflito de caminhos: '+path)
        files.add(low); yield e
    if not files: raise ValueError('ZIP vazio.')
def extract(archive,stage,report=None):
    managed=[]
    with zipfile.ZipFile(archive) as z:
        entries=list(checked(z))
        for i,e in enumerate(entries):
            if report: report("Extraindo "+e.filename.rsplit("/",1)[-1],45+20*i/max(1,len(entries)))
            dest=stage.joinpath(*e.filename.split('/'))
            if e.filename.casefold() in DEFAULTS and dest.exists(): continue
            if not dest.resolve().is_relative_to(stage.resolve()): raise ValueError('Caminho fora da instância: '+e.filename)
            for p in [dest,*dest.parents]:
                if p==stage:break
                if p.is_symlink() or getattr(p,'is_junction',lambda:False)():raise ValueError('Link na instância: '+e.filename)
            dest.parent.mkdir(parents=True,exist_ok=True)
            with z.open(e) as src,dest.open('wb') as out: shutil.copyfileobj(src,out)
            if e.filename.casefold() not in DEFAULTS: managed.append(e.filename)
    return managed
