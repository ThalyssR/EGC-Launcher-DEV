import hashlib,json,re,sys
from pathlib import Path
from common import VERSION

root=Path(__file__).parent
cfg=json.loads((root/'community.json').read_text(encoding='utf-8-sig'))
repo=cfg['releaseRepository'];channel=cfg['releaseChannel']
if not re.fullmatch(r'\d+\.\d+\.\d+',VERSION):raise ValueError('Versão inválida')
folder=Path(sys.argv[1]);base='EGC-Launcher'+('-DEV' if channel=='dev' else '')
def asset(name):
    path=folder/name
    with path.open('rb') as file: digest=hashlib.file_digest(file,'sha256').hexdigest()
    return {'url':f'https://github.com/{repo}/releases/download/v{VERSION}/{name}','sha256':digest,'size':path.stat().st_size}
data={'version':VERSION,'channel':channel,'repository':repo,'installer':asset(base+'.exe'),'update':asset(base+'.zip')}
(folder/'egc-release.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf-8')
