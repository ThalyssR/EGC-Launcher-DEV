import json, re, time, uuid
from common import https, slug

def setup(db):
    db.execute("CREATE TABLE IF NOT EXISTS editorial(id TEXT PRIMARY KEY, doc TEXT NOT NULL)")

def feed(db):
    setup(db)
    return [json.loads(r[0]) for r in db.execute("SELECT doc FROM editorial ORDER BY rowid DESC LIMIT 200")]

def change(db, action, d):
    setup(db)
    if action == "editorial-list": return feed(db)
    if action == "editorial-remove":
        db.execute("DELETE FROM editorial WHERE id=?", (str(d.get("id","")),)); return feed(db)
    kind=d.get("kind")
    if kind not in ("news","note","mail","banner"): raise ValueError("Tipo inválido.")
    title=str(d.get("title", "")).strip(); body=str(d.get("body", "")).strip()
    if not title or len(title)>120 or (kind!="banner" and not body) or len(body)>8000: raise ValueError("Informe título e mensagem válidos.")
    packid=slug(d.get("packId","")) if kind=="note" else ""
    if packid and not db.execute("SELECT 1 FROM packs WHERE id=?",(packid,)).fetchone(): raise ValueError("Instância inexistente.")
    media=str(d.get("media", "")).strip(); icon=str(d.get("icon", "")).strip()[:24]
    if media: https(media)
    if len(media)>1500: raise ValueError("Link muito longo.")
    mediaType=d.get("mediaType","image")
    if mediaType not in ("image","video"): raise ValueError("Tipo de mídia inválido.")
    destination=str(d.get("destination","")).strip() if kind=="banner" else ""
    if kind=="banner":
        if not media or mediaType!="image": raise ValueError("Escolha uma imagem HTTPS para o carrossel.")
        if destination.startswith("pack:"):
            if not db.execute("SELECT 1 FROM packs WHERE id=?",(slug(destination[5:]),)).fetchone(): raise ValueError("Instância inexistente.")
        elif destination and destination not in ("home","settings"): https(destination)
        if len(destination)>1500: raise ValueError("Destino muito longo.")
    order=max(0,min(int(d.get("order",0) or 0),9999))
    id=str(d.get("id") or uuid.uuid4().hex)
    if not re.fullmatch(r"[a-f0-9]{32}",id): raise ValueError("ID inválido.")
    if db.execute("SELECT COUNT(*) FROM editorial").fetchone()[0]>=200 and not db.execute("SELECT 1 FROM editorial WHERE id=?",(id,)).fetchone(): raise ValueError("Limite de 200 publicações; exclua uma antiga.")
    previous=db.execute("SELECT doc FROM editorial WHERE id=?",(id,)).fetchone()
    old=json.loads(previous[0]) if previous else {}
    obj=dict(id=id,kind=kind,destination=destination,order=order,title=title,body=body,packId=packid,media=media,mediaType=mediaType,icon=icon,notify=bool(d.get("notify")) if kind!="mail" else True, created=old.get("created",int(time.time())), updated=int(time.time()))
    db.execute("INSERT INTO editorial VALUES(?,?) ON CONFLICT(id) DO UPDATE SET doc=excluded.doc",(id,json.dumps(obj,ensure_ascii=False)))
    return feed(db)
