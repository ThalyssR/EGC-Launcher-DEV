"""Simple Voice Chat configuration and fail-open directional duplicate policy."""
import json
from pathlib import Path

def apply_devices(folder,audio):
    # WebRTC IDs are opaque; Simple Voice Chat accepts native device names, not those IDs.
    # Preserve existing mod choices unless the user explicitly picked a native name.
    path=Path(folder)/'config'/'voicechat'/'voicechat-client.properties'
    if not path.exists() and not any('voicechat' in p.name.lower() for p in (Path(folder)/'mods').glob('*.jar')): return False
    old=path.read_text(encoding='iso-8859-1') if path.exists() else ''
    values={}
    for key,label in [('microphone','inputLabel'),('speaker','outputLabel')]:
        if label not in audio: continue
        name=str(audio[label]); name='' if name.startswith('Padrão') else name
        if name.startswith('Dispositivo ') or '\n' in name or '\r' in name: continue
        # Java properties files use escaped non-ASCII; exact matching depends on native device backend.
        values[key]=''.join('\\u%04x'%ord(c) if ord(c)>127 else '\\\\' if c=='\\' else c for c in name)
    if not values: return False
    lines=[l for l in old.splitlines() if l.split('=',1)[0].strip() not in values]
    lines.extend(f'{k}={v}' for k,v in values.items()); path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text('\n'.join(lines)+'\n',encoding='iso-8859-1'); return True

def duplicate_pairs(rows,now):
    result=[]
    for sender in rows:
        if not sender['party'] or now-sender['seen']>8: continue
        a=json.loads(sender['voice'] or '{}')
        if not a.get('mic'): continue
        for receiver in rows:
            if sender['uid']==receiver['uid'] or sender['party']!=receiver['party'] or now-receiver['seen']>8: continue
            b=json.loads(receiver['voice'] or '{}')
            if b.get('hearing') and receiver['uid'] in a.get('connected',[]) and sender['uid'] in b.get('audible',[]):
                result.append({'sender':sender['player'],'receiver':receiver['player']})
    return result
