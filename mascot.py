"""Read mascot art and sample the installed Fresh Animations pig walk cycle."""
import ast
import functools
import hashlib
import tempfile
import threading
from urllib.request import Request,urlopen
import json
import math
import operator
import os
from pathlib import Path
import re
import zipfile

from common import DATA

GAME = Path(os.getenv('APPDATA') or Path.home()) / '.minecraft'
CURSE = Path.home() / 'curseforge/minecraft'
OPS = {ast.Add:operator.add, ast.Sub:operator.sub, ast.Mult:operator.mul, ast.Div:operator.truediv}
FUN = {'sin':math.sin, 'cos':math.cos, 'torad':math.radians, 'max':max, 'min':min, 'choose':lambda condition,a,b:a if condition else b}


def scalar(node, values):
    if isinstance(node,ast.Constant) and type(node.value) in (float,int): return node.value
    if isinstance(node,ast.Name): return values.get(node.id,0)
    if isinstance(node,ast.UnaryOp) and isinstance(node.op,(ast.UAdd,ast.USub)):
        return scalar(node.operand,values)*(-1 if isinstance(node.op,ast.USub) else 1)
    if isinstance(node,ast.BinOp) and type(node.op) in OPS: return OPS[type(node.op)](scalar(node.left,values),scalar(node.right,values))
    if isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id in FUN and not node.keywords:
        return FUN[node.func.id](*(scalar(n,values) for n in node.args))
    raise ValueError('Expressão de animação incompatível.')


def member(z,name,limit):
    info=z.getinfo(name)
    if not 0<info.file_size<=limit: raise ValueError('Recurso incompatível.')
    return z.read(info)


_lock=threading.Lock()

def official_pack():
    url='https://cdn.modrinth.com/data/50dA9Sha/versions/HC1XRKGD/FreshAnimations_v1.11.2_1.20%2B.zip'
    digest='3a36e09638aa72f3b6e36fcfbcb4f9a3ba31a03b09e777466034bf75827c157e'
    target=DATA/'mascot'/'FreshAnimations.zip'
    with _lock:
        try:
            if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest()==digest:return target
            with urlopen(Request(url,headers={'User-Agent':'EGC-Launcher/0.2'}),timeout=6) as response:raw=response.read(1024*1024)
            if hashlib.sha256(raw).hexdigest()!=digest:return None
            target.parent.mkdir(parents=True,exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=target.parent,delete=False) as f:f.write(raw)
            os.replace(f.name,target)
            return target
        except OSError:return None

@functools.lru_cache(maxsize=1)
def pack_file():
    dirs=[GAME/'resourcepacks',DATA/'resourcepacks']
    dirs.extend(DATA.glob('instances/*/resourcepacks'))
    dirs.extend((CURSE/'Instances').glob('*/resourcepacks'))
    for folder in dirs:
        for p in sorted(folder.glob('*Fresh*Anim*.zip'),reverse=True):
            try:
                with zipfile.ZipFile(p) as z:
                    z.getinfo('assets/minecraft/optifine/cem/pig.jem')
                return p
            except (KeyError,OSError,zipfile.BadZipFile): continue
    return official_pack()


@functools.lru_cache(maxsize=1)
def gait():
    p=pack_file()
    if not p: return {}
    try:
        with zipfile.ZipFile(p) as z:
            base='assets/minecraft/optifine/cem/'
            model=json.loads(member(z,base+'pig.jem',1000000))
            part=next(m for m in model['models'] if str(m.get('model','')).endswith('animations.jpm'))
            anim=json.loads(member(z,base+part['model'],1000000))
            expressions={k:v for group in anim['animations'] for k,v in group.items()}
            legs=[ast.parse(re.sub(r'\bif\s*\(', 'choose(',expressions['leg%d.rx'%n].replace('var.','')),mode='eval').body for n in range(1,5)]
            result={}
            for mode in ('walk','run'):
                result[mode]=[[round(scalar(node,{'ls':i*math.tau/48,'pi':math.pi,'limb_speed':1,'move':1,mode:1}),4) for node in legs] for i in range(48)]
            for mode in ('air','jump','land'):
                frames=[]
                for i in range(48):
                    t=i/47
                    land=max(0,(t-.167)/.833)
                    values={'pi':math.pi,'St':math.tau*i/48/1.5,'t_fall':int(mode=='air'),
                            't_jump':t,'t_land':t,'jump':math.sin((2*t-t*t)*math.pi)*1.56 if mode=='jump' else 0,
                            'land':math.sin((2*land-land*land)*math.pi) if mode=='land' else 0}
                    frames.append([round(scalar(node,values),4) for node in legs])
                result[mode]=frames
            return result
    except (StopIteration,KeyError,SyntaxError,OSError,TypeError,ValueError,ArithmeticError,zipfile.BadZipFile): return {}


@functools.lru_cache(maxsize=5)
def texture(name):
    names={'pig':['entity/pig/pig','entity/pig/temperate_pig'],'carrot':['item/carrot'],'grass':['block/short_grass','block/grass','blocks/tallgrass'],'grass_top':['block/tall_grass_top','blocks/double_plant_grass_top'],'grass_bottom':['block/tall_grass_bottom','blocks/double_plant_grass_bottom']}
    if name not in names:return None
    archives=[]
    for folder in [DATA/'runtime',GAME,CURSE/'Install',DATA/'runtime-2']:
        archives.extend(sorted((folder/'versions').glob('*/*.jar'),reverse=True))
    pack=pack_file()
    if pack and name=="pig":archives.insert(0,pack)
    for path in archives:
        try:
            with zipfile.ZipFile(path) as z:
                for art in names[name]:
                    try:raw=member(z,'assets/minecraft/textures/'+art+'.png',262144)
                    except KeyError:continue
                    if raw.startswith(b'\x89PNG\r\n\x1a\n'):return raw
        except (OSError,ValueError,zipfile.BadZipFile):continue
