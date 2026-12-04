"""Pack only allowed files from an installed Minecraft instance, not a CurseForge export."""
from pathlib import Path
import hashlib, zipfile, sys, uuid
from instancezip import checked, ROOTS, DEFAULTS

def export(source, output):
    source=source.resolve(); output=output.resolve()
    if not (source/'mods').is_dir(): raise ValueError('Selecione a pasta instalada que contém mods/, não o ZIP exportado do CurseForge.')
    if output.is_relative_to(source) or output.exists(): raise ValueError('Escolha um ZIP novo fora da pasta da instância.')
    temp=output.with_name(output.name+'.'+uuid.uuid4().hex+'.partial')
    try:
        with zipfile.ZipFile(temp,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as z:
            for child in sorted(source.iterdir()):
                if child.name.lower() not in ROOTS|DEFAULTS: continue
                for p in ([child] if child.is_file() else child.rglob('*')):
                    if p.is_symlink() or getattr(p,'is_junction',lambda:False)(): raise ValueError('Link não permitido: '+str(p))
                    if not p.is_file(): continue
                    if not p.resolve().is_relative_to(source): raise ValueError('Caminho fora da instância.')
                    z.write(p,p.relative_to(source).as_posix())
        with zipfile.ZipFile(temp) as z: list(checked(z))
        if temp.stat().st_size>=2*1024**3: raise ValueError('O ZIP precisa ter menos de 2 GiB para GitHub Releases.')
        temp.rename(output)
    finally: temp.unlink(missing_ok=True)
    with output.open('rb') as f: h=hashlib.file_digest(f,'sha256').hexdigest()
    print('Arquivo:',output,'\nSHA-256:',h)

if __name__=='__main__':
    print('Inclua apenas mods cuja licença permita redistribuição. Revise também configs e opções: podem conter dados pessoais.')
    if input('Confirma que revisou e tem autorização? Digite SIM: ').strip()!='SIM': sys.exit('Cancelado.')
    source=Path(input('Cole o caminho da pasta instalada do CurseForge: ').strip().strip('"'))
    output=Path(input('Caminho completo do novo ZIP (ex.: C:\\Users\\Thalyss\\Desktop\\El-Cobblemon-EGC.zip): ').strip().strip('"'))
    export(source,output)
