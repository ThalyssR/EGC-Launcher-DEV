import argparse
import base64
import functools
import hmac
import hashlib
import json
import mimetypes
import os
import re
import secrets
import socket
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
import time
import webbrowser
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import parse_qs,urlsplit
from urllib.request import Request,urlopen

import game
import memory
import updates
import uuid
import zipfile
import lifecycle
import presence
import multi
from contextlib import nullcontext
from http.cookies import SimpleCookie
import voicebridge
from common import DATA,ROOT,VERSION,address,https,pack,read,save
from hub import Hub,JsonHandler

BASE=Path(os.getenv("EGC_BASE",ROOT))
PORT=37645
ORIGIN=f"http://127.0.0.1:{PORT}"
REDIRECT=ORIGIN+"/oauth/callback"

def startup(enabled):
    if sys.platform!="win32": return
    import winreg
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER,r"Software\Microsoft\Windows\CurrentVersion\Run") as key:
        if enabled:
            args=[sys.executable,str(BASE/"launcher.pyw"),"--startup"]
            winreg.SetValueEx(key,"EGC Launcher DEV",0,winreg.REG_SZ,subprocess.list2cmdline(args))
        else:
            try: winreg.DeleteValue(key,"EGC Launcher DEV")
            except FileNotFoundError: pass

def protect(value,decode=False):
    method="Unprotect" if decode else "Protect"
    script=f"Add-Type -AssemblyName System.Security; $v=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Console]::Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::{method}($v,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)))"
    result=subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",script],input=base64.b64encode(value),capture_output=True,check=True,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
    return base64.b64decode(result.stdout)

# Only look up the two known Minecraft sound events in the already-installed assets.
# Never accept a filename, hash or path from the HTTP client.
def local_arrow_sound(event, data=DATA):
    names={'shoot':('random/bow',), 'hit':('random/bowhit1','random/bowhit2','random/bowhit3','random/bowhit4'), 'snow':('random/bow',), 'snowhit':('dig/snow1','dig/snow2','dig/snow3','dig/snow4'), 'explode':('random/explode1','random/explode2','random/explode3','random/explode4'), 'eat':('random/eat1','random/eat2','random/eat3'),'oink':('mob/pig/say1','mob/pig/say2','mob/pig/say3'),'break':('dig/grass1','dig/grass2','dig/stone1'),'fuse':('random/fuse',)}
    if event not in names: return None
    roots=[data/'runtime',data/'runtime-2']
    if event in ('eat','oink'):
        import mascot
        roots.extend([mascot.GAME,mascot.CURSE/'Install'])
    for runtime in roots:
        assets=runtime/'assets'
        try:
            indexes=sorted((assets/'indexes').glob('*.json'),key=lambda p:p.stat().st_mtime,reverse=True)[:12]
        except OSError: continue
        for index in indexes:
            try:
                if index.stat().st_size>24*1024*1024: continue
                objects=json.loads(index.read_text(encoding='utf-8')).get('objects',{})
                for name in names[event]:
                    for key in ('minecraft/sounds/'+name+'.ogg','sounds/'+name+'.ogg'):
                        digest=objects.get(key,{}).get('hash','')
                        if not isinstance(digest,str) or not re.fullmatch('[0-9a-f]{40}',digest): continue
                        f=assets/'objects'/digest[:2]/digest
                        if not f.resolve().is_relative_to(assets.resolve()) or not f.is_file() or not 0<f.stat().st_size<=512*1024: continue
                        raw=f.read_bytes()
                        if raw.startswith(b'OggS') and hashlib.sha1(raw).hexdigest()==digest: return raw
            except (OSError,ValueError,TypeError,AttributeError): continue
    return None


# Fixed allowlist; textures are read only from installed game JARs, never distributed.
def local_item_texture(name, data=DATA):
    if name not in ('bow','bow_pulling_0','bow_pulling_1','bow_pulling_2','snowball','arrow','tnt'): return None
    for runtime in ('runtime','runtime-2'):
        root=data/runtime/'versions'
        try: jars=sorted(root.glob('*/*.jar'), key=lambda p:p.stat().st_mtime,reverse=True)[:30]
        except OSError: continue
        for jar in jars:
            try:
                if not jar.resolve().is_relative_to(root.resolve()): continue
                with zipfile.ZipFile(jar) as z:
                    info=z.getinfo('assets/minecraft/textures/block/tnt_side.png' if name=='tnt' else 'assets/minecraft/textures/item/'+name+'.png')
                    if not 24<=info.file_size<=256*1024: continue
                    raw=z.read(info)
                    if raw.startswith(b'\x89PNG\r\n\x1a\n') and raw[12:16]==b'IHDR' and all(0<int.from_bytes(raw[i:i+4],'big')<=1024 for i in (16,20)): return raw
            except (OSError,ValueError,KeyError,zipfile.BadZipFile): continue
    return None

class Desktop:
    def __init__(self, sessions=None):
        self.sessions=sessions
        self.slot=sessions.slot if sessions else 1
        DATA.mkdir(parents=True,exist_ok=True)
        self.cfg=read(ROOT/"community.json",{})
        self.settings={"profile":None,"startup":False,"notifications":True,"ram":{},"follow":True,"overlay":True,"telemetry":False,"onboarded":False,"profiles":[],"audio":{},"discordServer":False,**read(DATA/"settings.json",{})}
        # Ignore obsolete settings from 0.1.21, including custom application IDs.
        self.settings.pop('discordPresence',None)
        self.settings.pop('discordApplicationId',None)
        if self.settings['profile'] and not self.settings['profiles']:
            self.settings['profiles']=[self.settings['profile']]
        if self.cfg.get('releaseChannel')!='dev':
            self.settings['profiles']=[p for p in self.settings['profiles'] if p.get('mode')=='microsoft']
            if (self.settings.get('profile') or {}).get('mode')=='guest': self.settings['profile']=None
        legacy=DATA/'account.bin' 
        active=self.settings.get('profile')
        if legacy.exists() and active and active['mode']=='microsoft':
            target=self.account_file(active); target.parent.mkdir(parents=True,exist_ok=True)
            if not target.exists(): legacy.replace(target)
        if sessions:
            if self.slot==2 or (active and sessions.busy(self.profile_id(active))): self.settings['profile']=None
            if self.slot==2: self.settings['audio']=read(DATA/'audio-2.json',{})
            if not read(DATA/'settings.json',{}).get('profiles') and self.settings['profiles']: self.persist(('profiles',))
            p=self.settings['profile']; sessions.claim(self.profile_id(p) if p else '',p['name'] if p else 'Sem conta')
        self.lock=threading.RLock()
        self.exiting=False
        self.game_job=None
        self.cancel_event=threading.Event()
        self.worker_active=False
        self.stop_requested=False
        self.presence=presence.Presence()
        self.presence_pack=None
        self.presence_started=None
        self.remote=(self.cfg.get("socialHub") or self.cfg.get("hub","")).rstrip("/")
        if self.remote and not self.remote.startswith("http://127.0.0.1:"): https(self.remote)
        self.hub=None if self.remote else Hub(DATA/"local-hub")
        self.auth={}
        self.secrets=read(DATA/"community-profiles.json",{})
        self.job={"phase":"idle","text":"","percent":0}
        self.process=None
        self.overlay=None
        self.overlay_value=None
        self.update=None
        self.touched=time.time()
        self.pending=None
        self.oauth_revision=0
        self.restarting=False
        if self.slot==1 and self.settings.get('startup') and sys.platform=='win32':
            try:startup(True)
            except OSError:pass
        self.update_presence()
    def talk(self,action,data,token=""):
        public=action in ('catalog','editorial')
        target=(self.cfg.get('catalogHub') or self.cfg.get('hub') or self.remote).rstrip('/') if public else self.remote
        if not target:raise ValueError('Hub EGC nÃ£o configurado.')
        if not target.startswith('http://127.0.0.1:'):https(target)
        req=Request(target+('/api/' if public else '/api/social/')+action,json.dumps(data).encode(),{"Content-Type":"application/json","Authorization":"Bearer "+('' if public else token)})
        try:
            with urlopen(req,timeout=4 if action=='skin' else 12) as response:return json.load(response)
        except HTTPError as e:
            try:msg=json.load(e)["error"]
            except Exception:msg=f"Hub EGC respondeu HTTP {e.code}."
            if action=='search' and (e.code in (404,405,501) or str(msg).lower().startswith('rota social indispon')):
                raise ValueError('Pesquisa indisponÃ­vel.') from None
            if e.code in (401,403) and action=="sync" : raise PermissionError("SessÃ£o EGC expirada.") from None
            raise ValueError(msg) from None
    def profile_id(self,p):
        return p['mode']+':'+(p.get('uuid') or p['name'].lower())
    def account_file(self,p):
        from common import digest
        return DATA/'accounts'/(digest(self.profile_id(p))+'.bin')
    def transaction(self): return self.sessions.transaction() if self.sessions else nullcontext()
    def refresh_profiles(self):
        if self.sessions:
            disk=read(DATA/'settings.json',{})
            self.settings['profiles']=[p for p in disk.get('profiles',self.settings['profiles']) if self.cfg.get('releaseChannel')=='dev' or p.get('mode')=='microsoft']
    def persist(self,keys=()):
        if not self.sessions: save(DATA/'settings.json',self.settings); return
        with self.transaction():
            path=DATA/'settings.json'; disk=read(path,{})
            disk.pop('discordPresence',None);disk.pop('discordApplicationId',None)
            for k in keys:
                if k=='profile' and self.slot==2: continue
                if k=='audio' and self.slot==2: save(DATA/'audio-2.json',self.settings[k]); continue
                disk[k]=self.settings[k]
            save(path,disk)
    def remember(self,p):
        self.refresh_profiles()
        self.settings['profiles']=[x for x in self.settings['profiles'] if self.profile_id(x)!=self.profile_id(p)]+[p]
        self.settings['profile']=p
        self.persist(('profiles','profile'))
    def switch(self,p):
        with self.transaction():
            if self.job['phase'] in ('install','starting','playing','updating'): raise ValueError('Encerre o jogo antes de trocar de conta.')
            if p and self.sessions and self.sessions.busy(self.profile_id(p)): raise ValueError('Esta conta jÃ¡ estÃ¡ em uso em outro EGC Launcher.')
            self.pending=None
            self.settings['profile']=p
            if self.sessions: self.sessions.claim(self.profile_id(p) if p else '',p['name'] if p else 'Sem conta')
            self.persist(('profile',))
    def update_presence(self):
        # Only share the catalog label, never an IP. The actual connection is not verified here.
        if not hasattr(self,'presence'):return
        client_id=presence.APPLICATION_ID
        if self.exiting or self.slot!=1:
            self.presence.set('',None);return
        pack=self.presence_pack if self.job.get('phase')=='playing' else None
        server=pack if pack and self.settings.get('discordServer') and self.job.get('serverConfirmed') else None
        self.presence.set(client_id,presence.activity(pack,self.presence_started if pack else None,server))
    def exit(self):
        with self.lock:
            if self.exiting: return
            self.exiting=True
            if hasattr(self,'presence'):self.presence.set('',None)
            if self.process and self.process.poll() is None: self.process.terminate()
        try: self.talk('leave',{},self.identity())
        except Exception: pass
    def social_key(self,profile=None):
        if profile is None: return self.launcher_session_key()
        return self.profile_id(profile)
    def social_file(self,key):
        return DATA/'social-v21'/(hashlib.sha256((self.remote+'|'+key).encode()).hexdigest()+'.bin')
    def launcher_session_key(self):
        install=os.getenv('EGC_INSTALL_ID')
        if not install and DATA.name!='EGCLauncher-Store':
            edition='DEV' if self.cfg.get('releaseChannel')=='dev' else 'Public'
            marker=Path(os.getenv('LOCALAPPDATA') or Path.home())/'EGCLauncher-Binaries'/edition/'installation.id'
            try: install=marker.read_text(encoding='ascii').strip()
            except OSError: pass
        return 'launcher-slot-'+str(self.slot)+'|'+(install or 'portable')
    def social_record(self,key=None):
        path=self.social_file(key or self.launcher_session_key())
        if not path.exists():return None
        try:
            stamp=path.stat().st_mtime_ns
            cache=getattr(self,'_social_cache',{})
            if path in cache and cache[path][0]==stamp:return cache[path][1]
            value=json.loads(protect(path.read_bytes(),True).decode());cache[path]=(stamp,value);self._social_cache=cache
            return value
        except Exception:return None
    def identity(self):
        record=self.social_record()
        if not record:raise ValueError('Entre na comunidade EGC com seu PIN.')
        return record['token']
    def social_auth(self,action,d,key=None):
        if action not in ('login','register','recover'):raise ValueError('OperaÃ§Ã£o invÃ¡lida.')
        result=self.talk(action,{k:d.get(k,'') for k in ('name','pin','recovery')})
        path=self.social_file(key or self.launcher_session_key());path.parent.mkdir(parents=True,exist_ok=True)
        temp=path.with_name('.'+secrets.token_hex(8)+'.tmp');temp.write_bytes(protect(json.dumps({k:result[k] for k in ('id','name','token')}).encode()));os.replace(temp,path)
        return {k:result[k] for k in ('id','name','recovery') if k in result}
    def report(self,label,progress):
        if self.cancel_event.is_set() and self.job.get("phase") in ("install","starting"): raise InterruptedError("OperaÃ§Ã£o cancelada.")
        self.job={**self.job,"text":label,"percent":progress}
    def game_profile(self,profile):
        if profile and profile.get('mode')=='microsoft': return profile
        if profile and profile.get('mode')=='guest':
            linked=profile.get('gameAccount')
            return next((p for p in self.settings['profiles'] if p.get('mode')=='microsoft' and self.profile_id(p)==linked),None)
        return None
    def cancel(self):
        with self.lock:
            if self.job['phase'] not in ('install','starting'): return self.job
            self.cancel_event.set()
            self.job={**self.job,'text':'Cancelandoâ€¦','canceling':True,'percent':None}
            if self.process and self.process.poll() is None: self.process.terminate()
            return self.job
    def journal_path(self, identity):
        key=hashlib.sha256(identity.encode()).hexdigest()
        return DATA/'journals'/(key+'.json')

    def local_worlds(self):
        return read(DATA/'survival-instances.json',{})

    def wardrobe(self,record):
        path=self.journal_path(record['id']).with_suffix('.skins.json')
        saved=read(path,[])
        active=self.settings.get('launcherSkins',{}).get(record['id'],'')
        if isinstance(saved,list):
            saved={'items':saved,'mode':'egc' if active or not self.game_profile(self.settings.get('profile')) else 'microsoft'}
        if active.startswith('data:image/png;base64,') and all(x['skin']!=active for x in saved['items']):
            saved['items'].append({'name':'Skin atual','skin':active,'slim':False})
        if saved['mode']=='microsoft' and not self.game_profile(self.settings.get('profile')):
            saved['mode']='egc'
        return path,saved,active

    def edit_wardrobe(self,record,d):
        path,data,active=self.wardrobe(record)
        mode=d.get('mode',data['mode'])
        profile=self.game_profile(self.settings.get('profile'))
        if mode not in ('microsoft','egc','friends'): raise ValueError('Modo invÃ¡lido.')
        if mode=='microsoft' and not profile: raise ValueError('Entre com Microsoft.')
        skin=d.get('skin',active)
        item=next((x for x in data['items'] if x['skin']==skin),None)
        if skin and not item:
            if not skin.startswith('data:image/png;base64,') or len(skin)>25000: raise ValueError('Use uma skin PNG.')
            raw=base64.b64decode(skin.split(',',1)[1],validate=True)
            if raw[:8]!=bytes.fromhex('89504e470d0a1a0a') or int.from_bytes(raw[16:20],'big')!=64 or int.from_bytes(raw[20:24],'big') not in (32,64): raise ValueError('Formato de skin invÃ¡lido.')
            item={'name':str(d.get('name','Skin'))[:64],'skin':skin,'slim':False}
            data['items'].append(item)
        if item and d.get('delete'):
            data['items'].remove(item)
            skin=active if active!=skin else next((x['skin'] for x in data['items']),'')
        elif item and 'slim' in d:
            item['slim']=bool(d['slim'])
            if d.get('toggleOnly'): skin=active
        if mode=='microsoft': skin=''
        data['mode']=mode
        data['last']=skin or data.get('last','')
        if not any(x['skin']==data['last'] for x in data['items']):data['last']=''
        source=(profile or {}).get('skin','') if mode=='microsoft' else skin
        data['pending']={'skin':source,'automatic':mode=='microsoft'}
        save(path,data)
        self.settings.setdefault('launcherSkins',{})[record['id']]=skin
        self.persist(('launcherSkins',))
        return {'ok':True,'pending':not self.publish_wardrobe(record,path,data)}

    def publish_wardrobe(self,record,path,data):
        pending=data.get('pending')
        if not pending:return True
        try:self.talk('skin',pending,record['token'])
        except (OSError,ValueError):
            self.next_skin_retry=time.monotonic()+12
            return False
        data.pop('pending',None)
        save(path,data)
        return True

    def retry_wardrobe(self,record):
        if time.monotonic()<getattr(self,'next_skin_retry',0):return
        with self.transaction():
            path,data,_=self.wardrobe(record)
            if data.get('pending') and self.social_record()==record:
                self.publish_wardrobe(record,path,data)

    def cosmetic_state(self,record,profile=None):
        _,data,active=self.wardrobe(record)
        p=self.settings.get('profile') or {}
        if self.cfg.get('releaseChannel')!='dev':p=self.game_profile(p) or {}
        if profile is not None:p=profile
        key=p.get('uuid','').replace('-','').lower()
        if p.get('mode')=='guest':
            key=uuid.UUID(bytes=hashlib.md5(('OfflinePlayer:'+p['name']).encode()).digest(),version=3).hex
        slim=any(x.get('slim') and x['skin']==active for x in data['items'])
        return {'cosmetic_uuid':key if active and data['mode']=='egc' else '', 'cosmetic_slim':slim,'skin':active}

    def prime_cosmetics(self,record,profile):
        # Local data first, even when sync is delayed or the pack was already present.
        own=self.cosmetic_state(record,profile) if record else {}
        self.cache_cosmetics(own,[],None)

    def cache_cosmetics(self,own,roster,token):
        with self.__dict__.setdefault("_cosmetic_lock",threading.RLock()):
            self._write_cosmetics(own,roster,token)

    def _write_cosmetics(self,own,roster,token):
        directory=DATA/'cosmetics'/str(self.slot)
        directory.mkdir(parents=True,exist_ok=True)
        keep={}
        for row in [own,*roster]:
            key=row.get('cosmetic_uuid','')
            if not re.fullmatch('[a-f0-9]{32}',key) or key in keep: continue
            skin=row.get('skin','')
            if not skin: continue
            model='slim' if row.get('cosmetic_slim') else 'classic'
            if skin.startswith('skin:'):
                digest=skin[5:]
                if not re.fullmatch('[a-f0-9]{64}',digest):continue
                if (directory/f'{key}.{model}.{digest}.png').exists():
                    keep[key]=f'{key}.{model}.{digest}.png'
                    continue
                skin=self.talk('skin-file',{'key':skin},token).get('skin','')
            if not skin.startswith('data:image/png;base64,') or len(skin)>25000:continue
            raw=base64.b64decode(skin.split(',',1)[1],validate=True)
            digest=hashlib.sha256(raw).hexdigest()
            if row is not own and row.get('skin')!='skin:'+digest:continue
            file=directory/f'{key}.{model}.{digest}.png'
            if not file.exists():
                tmp=file.with_suffix('.tmp')
                tmp.write_bytes(raw)
                os.replace(tmp,file)
            keep[key]=file.name
        for file in directory.glob('*.png'):
            key=file.name.split('.')[0]
            if keep.get(key)!=file.name:
                file.unlink(missing_ok=True)

    def survival_versions(self, loader):
        if loader not in ('vanilla','fabric','forge','neoforge'):
            raise ValueError('Carregador desconhecido.')
        cache=getattr(self,'version_lists',{})
        if loader in cache and time.monotonic()-cache[loader][0]<3600:
            return cache[loader][1]
        mc=game.engine()
        if loader=='vanilla':
            versions=[v['id'] for v in mc.utils.get_version_list() if v['type']=='release']
        else:
            from minecraft_launcher_lib.mod_loader import get_mod_loader
            versions=get_mod_loader(loader).get_minecraft_versions(True)
        versions=[v for v in versions if re.fullmatch(r'[0-9]+(?:[.][0-9]+)+',v)]
        versions.sort(key=lambda v:tuple(map(int,v.split('.'))),reverse=True)
        cache[loader]=(time.monotonic(),versions)
        self.version_lists=cache
        return versions

    def start(self,id,world=None,party_launch=False,download_only=False,repair=False):
        with self.lock:
            if self.worker_active or self.job["phase"] in ("install","starting","playing","updating","restart"): raise ValueError("JÃ¡ existe uma sessÃ£o em andamento.")
            item=self.local_worlds().get(id) if id.startswith('survival-') else None
            if item is None:
                item=next((pack(p) for p in self.talk("catalog",{}) if p["id"]==id),None)

            if not item or item["maintenance"]: raise ValueError("Esta instÃ¢ncia estÃ¡ indisponÃ­vel.")
            if world:
                address(world)
                item["server"]=world
            active=self.settings.get("profile")
            local_test=bool(active and active.get('mode')=='guest' and self.cfg.get('releaseChannel')=='dev')
            if item.get('executor','java')!='java':raise ValueError('Esta instÃ¢ncia antiga usa um executor descontinuado. Os arquivos estÃ£o preservados.')
            profile=active if local_test else self.game_profile(active)
            if not download_only and not profile: raise ValueError("Escolha um perfil para jogar em Gerenciar conta.")
            if not download_only and self.sessions and self.sessions.busy(self.profile_id(profile)): raise ValueError("A conta Minecraft vinculada estÃ¡ em uso em outra sessÃ£o.")
            record=self.social_record() if hasattr(self,'remote') else None
            stats_id=(record or {}).get('id') or (self.profile_id(profile) if profile else '')
            ram=None if download_only else memory.effective(self.settings["ram"].get(id,item["ram"]))
            self.cancel_event.clear()
            self.stop_requested=False
            self.worker_active=True
            self.job={"phase":"install" if download_only else "starting","text":"Reparando instÃ¢ncia" if repair else "Verificando instÃ¢ncia" if download_only else "Preparando Minecraft","percent":None,"pack":id,"download":False,"repair":repair,"operation":"repair" if repair else "download" if download_only else "play"}
        hide_after=time.time()+40 if item.get('survival') and not download_only else 0
        self.animation_end=None
        self.animation_id=secrets.token_hex(12) if hide_after else None
        if self.animation_id:self.job={**self.job,"animation":self.animation_id}
        def worker(item=item):
            launch_started=time.monotonic()
            def timing(phase):
                try:
                    path=DATA/"launch-timing.log"
                    if path.exists() and path.stat().st_size>128000:path.unlink()
                    with path.open("a",encoding="utf-8") as f:f.write(f"slot={self.slot} {phase} {time.monotonic()-launch_started:.3f}s\n")
                except OSError:pass
            license_lock=None
            auth_pool=None
            auth_future=None
            try:
                self.report("Verificando componentes do Minecraft",None)
                try: game.engine()
                except ValueError:
                    self.report("Preparando os componentes do Minecraft",None)
                    game.prepare_engine(self.report)
                timing("engine-ready")
                token=""
                if not download_only:
                    license_lock=multi.FileLock(DATA/'sessions'/('game-'+hashlib.sha256(self.profile_id(profile).encode()).hexdigest()+'.lock'))
                    if not license_lock.acquire(): raise ValueError("Esta conta Minecraft jÃ¡ estÃ¡ sendo usada para jogar.")
                    if local_test:
                        self.report("Preparando perfil local de teste",None)
                    else:
                        self.report("Validando conta Minecraft",None)
                        def validate_account():
                            ms=game.engine().microsoft_account
                            account_path=self.account_file(profile)
                            if not account_path.exists(): raise ValueError("SessÃ£o Microsoft indisponÃ­vel. Reconecte a conta em Gerenciar conta.")
                            sealed=account_path.read_bytes()
                            account=ms.complete_refresh(self.cfg["microsoftClientId"],None,REDIRECT,protect(sealed,True).decode())
                            if account.get("id")!=profile.get("uuid"): raise ValueError("A conta Microsoft retornada nÃ£o corresponde ao perfil salvo.")
                            account_path.write_bytes(protect(account["refresh_token"].encode()))
                            token=account["access_token"]
                            game.verify_entitlement(token,profile["uuid"])
                            timing("account-ready")
                            return token
                        installed,needs_update=game.instance_status(item,self.slot)
                        if installed and not needs_update and not repair:
                            # Installation verification and authentication are independent; both must succeed before launch.
                            auth_pool=ThreadPoolExecutor(max_workers=1,thread_name_prefix="egc-auth")
                            auth_future=auth_pool.submit(validate_account)
                        else:
                            token=validate_account()
                self.report("Validando conta e verificando arquivos" if auth_future else "Verificando arquivos da instÃ¢ncia",None)
                install_lock=multi.FileLock(DATA/'sessions'/'install.lock')
                try:
                    while not install_lock.acquire():
                        self.report("Aguardando outra instalaÃ§Ã£o",None)
                        time.sleep(.1)
                    if self.exiting: return
                    if auth_future and auth_future.done():token=auth_future.result()
                    folder,version,changed=game.install(item,self.report,slot=self.slot,repair=repair)
                finally: install_lock.close()
                timing("instance-ready")
                if auth_future:
                    self.report("Concluindo validaÃ§Ã£o da conta Minecraft",None)
                    token=auth_future.result()
                self.report("Arquivos da instÃ¢ncia verificados",100)
                if download_only:
                    self.job={"phase":"idle","text":"InstÃ¢ncia instalada.","percent":100,"pack":id,"installed":True,"download":changed,"repair":repair,"operation":"repair" if repair else "download"}
                    return
                if changed and not item.get("survival") and self.settings["telemetry"]:
                    try: self.talk("downloaded",{"id":id},self.identity())
                    except Exception: pass
                self.job={**self.job,"download":changed}
                with self.lock:
                    if self.exiting: return
                    self.report("Iniciando Minecraft",None)
                    if hasattr(self,'remote'):self.prime_cosmetics(record,profile)
                    launch_profile={**profile,'egcPort':PORT}
                    voicebridge.apply_devices(folder,self.settings.get('audio',{}))
                    if local_test:
                        self.process=game.launch_local(folder,version,launch_profile,ram,slot=self.slot)
                    else:
                        self.process=game.launch(item,folder,version,launch_profile,token,ram,slot=self.slot)
                    try: self.game_job=lifecycle.bind_game(self.process)
                    except OSError:
                        self.process.terminate()
                        raise ValueError('NÃ£o foi possÃ­vel vincular o processo do Minecraft ao launcher.')
                timing("java-created")
                self.job={**self.job,"phase":"starting","text":"Abrindo Minecraftâ€¦","percent":None}
                # Native host observes the real Java window before minimizing.
                if self.sessions:
                    (self.sessions.root/f'{self.slot}.game-ready.json').unlink(missing_ok=True)
                    while self.process.poll() is None and time.time()<hide_after and not self.cancel_event.is_set():
                        if self.animation_end is not None and time.time()>=self.animation_end+3:break
                        time.sleep(.08)
                    save(self.sessions.root/f'{self.slot}.game.json',{'pid':os.getpid(),'gamePid':self.process.pid,'hideAfter':self.animation_end+3 if self.animation_end else 0})
                started=time.monotonic()
                while self.process.poll() is None and not self.cancel_event.is_set():
                    if sys.platform!='win32' or '--headless' in sys.argv or not self.sessions or (self.sessions.root/f'{self.slot}.game-ready.json').exists() or time.monotonic()-started>120:
                        break
                    time.sleep(.25)
                if self.cancel_event.is_set():
                    if self.process.poll() is None: self.process.terminate()
                    self.process.wait()
                    raise InterruptedError("InicializaÃ§Ã£o cancelada.")
                if self.process.poll() is None:
                    self.job={**self.job,"phase":"playing","text":"Minecraft em execuÃ§Ã£o","percent":100}
                    self.presence_pack=item.get("name",id);self.presence_started=time.time();self.update_presence()
                timing("window-wait-finished")
                if party_launch and not item.get('survival') and self.process.poll() is None:
                    try: self.talk("play",{"id":id},self.identity())
                    except (ValueError,OSError,PermissionError): pass
                while self.process.poll() is None and self.settings.get('discordServer'):
                    if self.settings.get('discordServer'):
                        try:
                            with (folder/'logs'/'egc-launch.log').open('rb') as stream:
                                stream.seek(max(0,(folder/'logs'/'egc-launch.log').stat().st_size-131072));log=stream.read().decode('utf-8','replace')
                            connect=log.rfind('Connecting to ');disconnect=max(log.rfind('Disconnected'),log.rfind('lost connection'),log.rfind('disconnect_screen'))
                            joined=max(log.rfind('receiving_level_screen'),log.rfind('New world map session initialized'))
                            # Mark only connection to configured catalog host and only after level loading.
                            line=log[connect:].splitlines()[0] if connect>=0 else ''
                            host,port=address(item['server']) if item.get('server') else ('',0)
                            confirmed=bool(host and connect>disconnect and joined>connect and line.endswith('Connecting to '+host+', '+str(port)))
                            if confirmed!=self.job.get('serverConfirmed'):self.job={**self.job,'serverConfirmed':confirmed};self.update_presence()
                        except (OSError,ValueError,IndexError):pass
                    time.sleep(.5)
                played=self.job.get('phase')=='playing'
                code=self.process.wait()
                if played and stats_id:
                    with self.transaction():
                        path=self.journal_path(stats_id)
                        stats=read(path,{})
                        stats['seconds']=stats.get('seconds',0)+int(time.monotonic()-started)
                        stats['sessions']=stats.get('sessions',0)+1
                        stats['instances']=sorted(set(stats.get('instances',[]))|{id})
                        save(path,stats)
                if self.stop_requested and code==0: code=0
                self.job={"phase":"idle" if code==0 else "error","text":"Jogo encerrado" if code==0 else f"Minecraft fechou com cÃ³digo {code}. Consulte {folder/'logs'/'egc-launch.log'}.","percent":0}
            except InterruptedError:
                self.job={"phase":"idle","text":"OperaÃ§Ã£o cancelada. O download poderÃ¡ ser retomado.","percent":0,"pack":id}
            except Exception as e:
                import httpdiag
                httpdiag.failure(e,"game")
                self.job={"phase":"idle" if self.cancel_event.is_set() else "error","text":"OperaÃ§Ã£o cancelada." if self.cancel_event.is_set() else str(e),"percent":0,"pack":id}
            finally:
                if auth_pool:auth_pool.shutdown(wait=True,cancel_futures=True)
                if license_lock: license_lock.close()
                if self.sessions:
                    for name in ('game','game-ready'):
                        (self.sessions.root/f'{self.slot}.{name}.json').unlink(missing_ok=True)
                self.process=None
                self.presence_pack=None;self.presence_started=None;self.update_presence()
                lifecycle.close_job(self.game_job); self.game_job=None
                try: self.set_overlay([])
                finally:
                    with self.lock: self.worker_active=False
        threading.Thread(target=worker,daemon=True).start()
        return self.job
    def set_overlay(self,members):
        with self.lock:
            if not self.settings["overlay"] or self.job["phase"]!="playing": members=[]
            if members==self.overlay_value and (not members or self.overlay and self.overlay.poll() is None): return
            if members and (not self.overlay or self.overlay.poll() is not None):
                self.overlay=subprocess.Popen([sys.executable,str(ROOT/"overlay.py")],stdin=subprocess.PIPE,text=True,encoding="utf-8",creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0),env={**os.environ,"PYTHONIOENCODING":"utf-8"})
            if self.overlay and self.overlay.poll() is None:
                try:
                    self.overlay.stdin.write(json.dumps(members)+"\n")
                    self.overlay.stdin.flush()
                except OSError: pass
            self.overlay_value=members
    def api(self,action,d):
        if self.exiting: raise ValueError('O launcher estÃ¡ encerrando.')
        if action in ('accounts','account/select','account/delete','guest','logout','settings','audio','update','play','account/link-game'):
            with self.transaction():
                self.refresh_profiles()
                return self._api(action,d)
        return self._api(action,d)
    def _api(self,action,d):
        self.touched=time.time()
        if action=='mascot-motion':
            import mascot
            return mascot.gait()
        if action=='open-link':
            webbrowser.open(https(str(d.get('url',''))))
            return {'ok':True}
        if action=='journey':
            record=self.social_record()
            profile=self.settings.get('profile')
            key=(record or {}).get('id') or (self.profile_id(profile) if profile else '')
            return read(self.journal_path(key),{}) if key else {}
        if action=='warden-end':
            if getattr(self,'animation_id',None) and d.get('animation')==self.animation_id and self.job.get('pack')==d.get('id') and self.job.get('phase') in ('starting','install'):
                self.animation_end=time.time()
            return {}
        if action=='survival-versions':
            return self.survival_versions(d.get('loader'))
        if action=='survival-list':
            return [w for w in self.local_worlds().values() if w.get('executor','java')=='java']
        if action in ('survival-create','survival-edit','survival-delete','loader-list'):
            import survival
            return survival.manage(self,action,d)
        if action.startswith('transfer/'):
            import survival
            return survival.files(self,action.split('/')[1],d)
        if action=='survival-folder':
            key=d.get('id')
            if key not in self.local_worlds(): raise ValueError('Selecione uma instÃ¢ncia.')
            directory=DATA/('instances' if self.slot==1 else 'instances-2')/key/'game'
            directory.mkdir(parents=True,exist_ok=True)
            os.startfile(directory)
            return {}
        if action in ('skin-inventory','launcher-skin'):
            record=self.social_record()
            if not record: raise PermissionError('Entre na sua conta EGC.')
            with self.transaction(),self.lock:
                if action=='launcher-skin':return self.edit_wardrobe(record,d)
                _,data,active=self.wardrobe(record)
                profile=self.game_profile(self.settings.get('profile'))
                return {**data,'pending':bool(data.get('pending')),'active':active,'original':(profile or {}).get('skin',''),'connected':bool(profile)}
        if action=="memory": return memory.info()
        if action.startswith('community/'):
            op=action.split('/',1)[1]
            if op=='logout':
                record=self.social_record()
                if record:
                    try:self.talk('leave',{},record['token']);self.talk('logout',{},record['token'])
                    finally:self.social_file(self.launcher_session_key()).unlink(missing_ok=True)
                return {'ok':True}
            return self.social_auth(op,d)
        if action=="state":
            if self.job.get('stopping') and time.monotonic()-getattr(self,'stop_at',0)>15:
                self.job={**self.job,'stopping':False,'text':'Minecraft continua aberto. Feche pelo menu do jogo ou tente Parar novamente.'};self.stop_requested=False
            self.update_presence()
            social=self.social_record() or {}
            appearance=self.wardrobe(social)[1] if social and social.get('id') else {}
            active=self.settings.get('launcherSkins',{}).get((social or {}).get('id'),'')
            slim=any(x.get('slim') and x.get('skin')==active for x in appearance.get('items',[]))
            return {"skinMode":appearance.get("mode"),"skinSlim":slim,"memory":memory.info(),"settings":{**{k:v for k,v in self.settings.items() if k!="launcherSkins"},"launcherSkin":self.settings.get("launcherSkins",{}).get(social.get("id"),"")},"version":VERSION,"job":self.job,"update":self.update and self.update["version"],"discord":self.cfg.get("discord",""),"ice":self.cfg.get("iceServers",[]),"local":not self.remote,"catalogOrigin":self.remote or "Hub local","startup":"--startup" in sys.argv,"oauthRevision":self.oauth_revision,"slot":self.slot,"socialName":social.get("name",""),"socialSaved":bool(social),"socialId":social.get("id",""),"channel":self.cfg.get("releaseChannel")}
        if action=='exit':
            self.exit()
            return {}
        if action=='audio':
            audio={k:str(d.get(k,''))[:250] for k in ('inputDevice','outputDevice','inputLabel','outputLabel')}
            self.settings['audio']=audio; self.persist(('audio',)); return audio
        if action=='accounts':
            return [{'id':self.profile_id(p),'name':p['name'],'mode':p['mode'],'skin':p.get('skin',''),'gameAccount':p.get('gameAccount',''),'busy':bool(self.sessions and self.sessions.busy(self.profile_id(p)))} for p in self.settings['profiles']]
        if action=='account/link-game':
            active=self.settings.get('profile')
            if not active or active.get('mode')!='guest' or self.job['phase'] in ('install','starting','playing','updating'): raise ValueError('VÃ­nculo indisponÃ­vel durante uma sessÃ£o.')
            linked=next((p for p in self.settings['profiles'] if p.get('mode')=='microsoft' and self.profile_id(p)==d.get('id')),None)
            if not linked: raise ValueError('Escolha uma conta Microsoft salva.')
            self.remember({**active,'gameAccount':self.profile_id(linked)})
            return self.settings
        if action in ('account/select','account/delete'):
            p=next((p for p in self.settings['profiles'] if self.profile_id(p)==d.get('id')),None)
            if not p: raise ValueError('Conta nÃ£o encontrada.')
            if self.sessions and self.sessions.busy(self.profile_id(p)): raise ValueError('Esta conta jÃ¡ estÃ¡ em uso em outro EGC Launcher.')
            if action=='account/select': self.switch(p)
            else:
                if self.job['phase'] in ('install','starting','playing','updating'): raise ValueError('Encerre o jogo antes de remover uma conta.')
                if self.settings['profile'] and self.profile_id(self.settings['profile'])==self.profile_id(p): self.switch(None)
                self.settings['profiles'].remove(p)
                self.account_file(p).unlink(missing_ok=True)
                if self.sessions: self.secrets=read(DATA/'community-profiles.json',{})
                key='|'.join([self.remote,p['mode'],p.get('uuid') or p['name'].lower()]); self.secrets.pop(key,None)
                save(DATA/'community-profiles.json',self.secrets)
                if self.cfg.get('releaseChannel')=='dev':
                    self.social_file(self.social_key(p)).unlink(missing_ok=True)
                self.persist(('profiles','profile'))
            return self.settings
        if action=="catalog":
            result=self.talk("catalog",{})
            from common import gallery
            base=(self.cfg.get('catalogHub') or self.cfg.get('hub') or self.remote).rstrip('/')
            for p in result:
                p['gallery']=gallery(p.get('gallery',[]))
                for media in p['gallery']:
                    if media['src'].startswith('/packs/media/'):media['src']=base+media['src']
                p["installed"],p["needsUpdate"]=game.instance_status(pack(p),self.slot)
            return result
        if action=="editorial": return self.talk("editorial",{})
        if action=="window-preset":
            preset=d.get("preset")
            if preset not in ("small","normal","large"): raise ValueError("Tamanho invÃ¡lido.")
            save(DATA/"window-preset.json",preset)
            if self.sessions: save(self.sessions.root/f"{self.slot}.size.json",{"pid":os.getpid(),"preset":preset})
            return {"preset":preset}

        if action=="status": return game.ping(next(p["server"] for p in self.talk("catalog",{}) if p["id"]==d["id"]))
        if action=="download-pack": return self.start(d["id"],download_only=True)
        if action=="repair": return self.start(d["id"],download_only=True,repair=True)
        if action=="cancel-game": return self.cancel()
        if action=="stop-game":
            with self.lock:
                if self.job.get('phase')!='playing' or not self.process or self.process.poll() is not None: return self.job
                if self.stop_requested: return self.job
                self.stop_requested=True
                self.stop_at=time.monotonic()
                self.job={**self.job,'text':'Encerrando Minecraftâ€¦','stopping':True}
                # Ask the real window to close normally; never kill automatically on a timeout.
                if self.sessions and sys.platform=='win32':
                    save(self.sessions.command(self.slot),{'pid':os.getpid(),'action':'stop-game','gamePid':self.process.pid})
                else:
                    self.process.terminate()
                return self.job
        if action=="play": return self.start(d["id"],d.get("world"),bool(d.get("partyLaunch")))
        if action=="overlay":
            self.set_overlay([{"name":str(m.get("name",""))[:16],"talk":bool(m.get("talk"))} for m in d.get("members",[])[:8]])
            return {}
        if action=="settings":
            with self.lock:
                if self.sessions:
                    disk=read(DATA/"settings.json",{})
                    for k in ("startup","notifications","overlay","follow","telemetry","startupAsked","onboarded","ram","discordServer"):
                        if k in disk: self.settings[k]=disk[k]
                if "startup" in d: startup(bool(d["startup"]))
                for k in ("startup","notifications","overlay","follow","telemetry","startupAsked","onboarded","discordServer"):
                    if k in d: self.settings[k]=bool(d[k])
                if "ram" in d:
                    from common import slug
                    id=slug(d["id"]); ram=memory.validate(d["ram"])
                    if ram: self.settings["ram"][id]=ram
                    else: self.settings["ram"].pop(id,None)
                self.persist(tuple(k for k in ('startup','notifications','overlay','follow','telemetry','startupAsked','onboarded','ram','discordServer') if k in d))
            self.update_presence()
            return self.settings
        if action=="guest":
            if self.cfg.get('releaseChannel')!='dev': raise PermissionError('Use sua conta Microsoft para jogar.')
            record=self.social_record()
            if not record and d.get('pin'):
                record=self.social_auth(d.get('operation','login'),d)
            if not record: raise PermissionError('Entre na sua conta EGC.')
            p={'mode':'guest','name':record['name']}
            self.switch(p);self.remember(p)
            return {'ok':True}
        if action=="logout":
            self.switch(None)
            return {}
        if action=="microsoft":
            if self.job["phase"] in ("install","starting","playing","updating"): raise ValueError("Encerre o jogo antes de trocar de conta.")
            cid=self.cfg.get("microsoftClientId")
            if not cid: raise ValueError("O administrador precisa configurar microsoftClientId em community.json para liberar o login Microsoft.")
            try: mc=game.engine()
            except ValueError: mc=game.prepare_engine(lambda *args:None)
            url,state,verifier=mc.microsoft_account.get_secure_login_data(cid,REDIRECT)
            self.pending=(state,verifier,time.time()+600)
            webbrowser.open(url)
            return {}
        if action.startswith("hub/"):
            name=action[4:]
            if name.startswith(("admin/","plugin/")): raise PermissionError("OperaÃ§Ã£o indisponÃ­vel no launcher.")
            if name in ('friend','invite'):
                d={**d,'target':re.sub(r'^(?:id\s*:\s*|#)','',str(d.get('target','')).strip(),flags=re.I).strip().lower()}
            if name=="sync":
                record=self.social_record()
                social_id=(record or {}).get('id')
                own=self.cosmetic_state(record) if record else {}
                d.update({k:v for k,v in own.items() if k!='skin'})
                if not self.settings.get('launcherSkins',{}).get(social_id):
                    d['accountSkin']=(self.settings.get('profile') or {}).get('skin','')
                d["game"]=self.job["phase"]=="playing"
                d["telemetry"]=self.settings["telemetry"]
            token=self.identity()
            try:
                result=self.talk(name,d,token)
                if name=='sync' and record and self.social_record()==record:
                    self.retry_wardrobe(record)
                    if not result.get('unchanged'):
                        self.cosmetic_peers=[x for x in result.get('friends',[]) if x.get('accepted')]+result.get('members',[])
                        self.cosmetic_owner=record['id']
                    if getattr(self,'cosmetic_owner',None)!=record['id']:self.cosmetic_peers=[]
                    try:self.cache_cosmetics(own,getattr(self,'cosmetic_peers',[]),token)
                    except (ValueError,OSError,PermissionError):pass
                return result
            except PermissionError:
                if name=='sync' and (self.social_record() or {}).get('token')==token:
                    self.social_file(self.launcher_session_key()).unlink(missing_ok=True)
                raise
        if action=="check-update":
            self.update=updates.latest(read(ROOT/"community.json",{}).get("releaseRepository",""))
            return {"version":self.update and self.update["version"]}
        if action=="update":
            if self.sessions and len(self.sessions.active())>1: raise ValueError("Feche o outro EGC Launcher antes de atualizar.")
            with self.lock:
                if not self.update or self.job["phase"] in ("playing","install","starting","updating"): raise ValueError("AtualizaÃ§Ã£o indisponÃ­vel durante uma sessÃ£o.")
                self.job={"phase":"updating","text":"Atualizando EGC Launcher","percent":0}
            if self.sessions: self.sessions.update(updating=True)
            def work():
                try:
                    updates.apply(self.update,self.report)
                    self.job={"phase":"restart","text":"Reiniciandoâ€¦","percent":100}
                except Exception as e:
                    self.job={"phase":"error","text":str(e),"percent":0}
                    if self.sessions: self.sessions.update(updating=False)
            threading.Thread(target=work,daemon=True).start()
            return {}
        raise ValueError("OperaÃ§Ã£o desconhecida.")
    def oauth(self,url):
        pending=self.pending
        if not pending or pending[2]<time.time(): raise ValueError("Login expirado.")
        ms=game.engine().microsoft_account
        code=ms.parse_auth_code_url(url,pending[0])
        self.pending=None
        account=ms.complete_login(self.cfg["microsoftClientId"],None,REDIRECT,code,pending[1])
        game.verify_entitlement(account["access_token"],account["id"])
        skins=account.get("skins",[])
        skin=next((s["url"] for s in skins if s.get("state")=="ACTIVE"),"").replace("http://","https://")
        p={"mode":"microsoft","name":account["name"],"uuid":account["id"],"skin":skin}
        with self.transaction():
            if self.sessions and self.sessions.busy(self.profile_id(p)): raise ValueError('Esta conta jÃ¡ estÃ¡ em uso em outro EGC Launcher.')
            if self.job['phase'] in ('install','starting','playing','updating'): raise ValueError('Encerre o jogo antes de trocar de conta.')
            target=self.account_file(p); target.parent.mkdir(parents=True,exist_ok=True)
            target.write_bytes(protect(account['refresh_token'].encode()))
            self.switch(p); self.remember(p); self.oauth_revision+=1

class LocalServer(ThreadingHTTPServer):
    allow_reuse_address=os.name!="nt"
    def server_bind(self):
        if os.name=="nt": self.socket.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
        super().server_bind()

def confirm_second():
    if '--startup' in sys.argv: return False
    if sys.platform=='win32':
        import ctypes
        return ctypes.windll.user32.MessageBoxW(0,'VocÃª tem certeza que deseja abrir outro launcher?','EGC Launcher',0x24|0x100)==6
    return '--second' in sys.argv

def main():
    global PORT,ORIGIN,REDIRECT
    sessions=multi.Sessions(DATA)
    if not sessions.acquire(confirm_second): return
    try:
        PORT=37645 if sessions.slot==1 else 37646
        ORIGIN=f'http://127.0.0.1:{PORT}'; REDIRECT=ORIGIN+'/oauth/callback'
        with sessions.transaction(): app=Desktop(sessions)
        if sessions.slot == 1 and '--headless' not in sys.argv:
            def auto_update():
                try:
                    if app.api('check-update', {}).get('version'):
                        with app.lock:
                            if not app.exiting and not app.worker_active and app.job['phase'] == 'idle':
                                app.api('update', {})
                except (ValueError, OSError):
                    pass  # Offline or another session is open.
            threading.Thread(target=auto_update, daemon=True).start()
        run_session(app,sessions)
    finally: sessions.close()
    if app.restarting: subprocess.Popen([sys.executable,str(BASE/'launcher.pyw')])

def start_shared_tray(sessions, executable):
    # Start the tray before the native shell so it wins the shell's named mutex.
    # Each session may request it; the mutex ensures only one visible icon.
    ready=sessions.root/f'tray-ready-{os.getpid()}-{secrets.token_hex(6)}.txt'
    powershell=Path(os.environ.get('SystemRoot',r'C:\Windows'))/'System32'/'WindowsPowerShell'/'v1.0'/'powershell.exe'
    log=DATA/'tray.log'
    try:
        with log.open('ab') as out:
            proc=subprocess.Popen([str(powershell),'-NoLogo','-NoProfile','-NonInteractive','-STA',
                '-ExecutionPolicy','RemoteSigned','-File',str(ROOT/'tray.ps1'),
                str(sessions.root),str(executable),str(ready)],
                stdout=out,stderr=out,creationflags=subprocess.CREATE_NO_WINDOW)
        until=time.monotonic()+15
        while time.monotonic()<until:
            if ready.exists(): return True
            if proc.poll() is not None: return ready.exists()
            time.sleep(.05)
        return ready.exists()
    except OSError as exc:
        with log.open('a',encoding='utf-8') as out: out.write(f'\nBandeja compartilhada: {exc}\n')
        return False
    finally:
        ready.unlink(missing_ok=True)

def run_session(app,sessions):
    global PORT,ORIGIN,REDIRECT
    cookie_name=f'egcDevSession{sessions.slot}'
    title=f'EGC Launcher DEV Â· ElGatoCarioca [{sessions.slot}-{os.getpid()}]'
    cookie=secrets.token_urlsafe(32)
    entry=secrets.token_urlsafe(32)
    class Handler(JsonHandler):
        def authorized(self):
            cookies=SimpleCookie()
            try: cookies.load(self.headers.get('Cookie',''))
            except Exception: return False
            return self.headers.get('Host')==f'127.0.0.1:{PORT}' and cookie_name in cookies and hmac.compare_digest(cookies[cookie_name].value,cookie)
        def do_GET(self):
            loc=urlsplit(self.path)
            if self.headers.get("Host")!=f"127.0.0.1:{PORT}": return self.send({},403)
            if loc.path=="/open" and parse_qs(loc.query).get("k")==[entry]:
                self.send_response(303)
                self.send_header("Set-Cookie",f"{cookie_name}={cookie}; HttpOnly; SameSite=Strict; Path=/")
                self.send_header("Location","/"); self.end_headers(); return
            if loc.path=="/oauth/callback":
                try: app.oauth(ORIGIN+self.path); msg="Conta conectada. Volte para o EGC Launcher."
                except ValueError as e: msg=str(e)
                except Exception: msg="Falha ao conectar a conta. Verifique a permissÃ£o do aplicativo e tente novamente."
                return self.send(msg.encode(),kind="text/plain; charset=utf-8")
            if re.fullmatch('/egc-texture/[0-9a-f]{64}',loc.path):
                digest=loc.path.rsplit('/',1)[1]
                for png in (DATA/'cosmetics'/str(app.slot)).glob('*.'+digest+'.png'):
                    raw=png.read_bytes()
                    if hashlib.sha256(raw).hexdigest()==digest: return self.send(raw,kind='image/png')
                return self.send({},404)
            if not self.authorized(): return self.send({"error":"Abra Iniciar.cmd."},403)
            if loc.path in ('/mascot/pig.png','/mascot/carrot.png','/mascot/grass.png','/mascot/grass_top.png','/mascot/grass_bottom.png'):
                import mascot
                raw=mascot.texture(loc.path.split('/')[-1][:-4])
                return self.send(raw or b'',200 if raw else 404,'image/png')
            if loc.path in ('/audio/arrow/shoot','/audio/arrow/hit','/audio/arrow/snow','/audio/arrow/snowhit','/audio/arrow/explode','/audio/arrow/fuse','/audio/arrow/eat','/audio/arrow/break','/audio/arrow/oink'):
                raw=local_arrow_sound(loc.path.rsplit('/',1)[-1])
                return self.send(raw,kind='audio/ogg') if raw else self.send({},404)
            if loc.path in tuple('/item/'+name+'.png' for name in ('bow','bow_pulling_0','bow_pulling_1','bow_pulling_2','snowball','arrow','tnt')):
                raw=local_item_texture(loc.path.rsplit('/',1)[-1][:-4])
                return self.send(raw,kind='image/png') if raw else self.send({},404)
            root=(ROOT/"web").resolve()
            path=(root/(loc.path.lstrip("/") or "index.html")).resolve()
            if not path.is_relative_to(root) or not path.is_file(): return self.send({},404)
            kind={".js":"text/javascript; charset=utf-8",".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".svg":"image/svg+xml"}.get(path.suffix)
            content=path.read_bytes()
            if path.name=="index.html": content=content.replace("EGC Launcher Â· ElGatoCarioca</title>".encode(),(title+"</title>").encode())
            return self.send(content,kind=kind or mimetypes.guess_type(path.name)[0] or "application/octet-stream")
        def do_POST(self):
            if not self.authorized() or self.headers.get("Origin")!=ORIGIN or self.headers.get("Content-Type","").split(";")[0]!="application/json": return self.send({},403)
            try: self.send(app.api(self.path.removeprefix("/api/"),self.payload()))
            except PermissionError as e: self.send({"error":str(e)},403)
            except Exception as e: self.send({"error":str(e) or "Falha na operaÃ§Ã£o."},400)
    try:
        server=LocalServer(('127.0.0.1',PORT),Handler)
    except OSError as exc:
        import errno
        if exc.errno not in (errno.EADDRINUSE,10048): raise
        server=LocalServer(('127.0.0.1',0),Handler)
        PORT=server.server_address[1]
        ORIGIN=f'http://127.0.0.1:{PORT}'
        REDIRECT=ORIGIN+'/oauth/callback'
    url=ORIGIN+'/open?k='+entry
    sessions.update(url=url,title=title)
    def watch():
        while True:
            time.sleep(.5)
            if app.exiting or app.job['phase']=='restart':
                app.restarting=app.job['phase']=='restart'
                if not app.restarting: app.exit()
                server.shutdown(); return
            if shell is not None and shell.poll() is not None:
                app.exit()
                continue
            command=sessions.root/f'{sessions.slot}.quit.json'
            if command.exists():
                try:
                    d=read(command,{}); command.unlink(missing_ok=True)
                    if d.get('action')=='quit' and d.get('pid')==os.getpid(): app.exit()
                except OSError: pass
            if sys.platform!='win32' and '--headless' not in sys.argv and time.time()-app.touched>100: app.exit()
    shell=None
    try:
        if '--headless' in sys.argv:
            print(url,flush=True)
        elif sys.platform=='win32':
            hidden='--startup' in sys.argv and app.settings['onboarded']
            executable=ROOT/'native'/'EGC Launcher.exe'
            shell=subprocess.Popen([str(executable),str(sessions.root),str(sessions.slot),str(os.getpid()),'hidden' if hidden else 'show'],creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            sessions.update(shellPid=shell.pid)
        else:
            webbrowser.open(url)
        threading.Thread(target=watch,daemon=True).start()
        server.serve_forever()
    finally:
        if shell is not None and shell.poll() is None:
            save(sessions.command(sessions.slot),{'action':'shutdown','pid':os.getpid()})
            try: shell.wait(timeout=5)
            except subprocess.TimeoutExpired: shell.terminate()
        if app.process and app.process.poll() is None: app.process.terminate()
        lifecycle.close_job(app.game_job)
        server.server_close()
        if app.overlay and app.overlay.stdin: app.overlay.stdin.close()
if __name__=='__main__': main()
