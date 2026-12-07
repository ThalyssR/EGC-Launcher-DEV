import logging
import os
import sys
import traceback
from logging.handlers import RotatingFileHandler
from urllib.parse import urlsplit
from common import DATA

_started=False
_log=None

def record(url,method='GET',status=None,remaining=None,source='urllib',phase='attempt'):
    try:
        parsed=urlsplit(str(url))
        if parsed.hostname!='api.github.com' or _log is None: return
        # Never store query strings, authorization, raw URLs or account data.
        segments=parsed.path.strip('/').split('/')
        if segments[0]=='repos' and len(segments)>3:
            route='repos/'+(segments[3] if segments[3] in ('releases','contents','git','commits','tags','branches','issues') else 'other')
        else: route=segments[0] if segments[0] in ('rate_limit','search','user','users','graphql','meta') else 'other'
        frames=traceback.extract_stack(limit=28)[:-1]
        origin=next((os.path.basename(f.filename)+':'+str(f.lineno)+':'+f.name for f in reversed(frames) if os.path.basename(f.filename) in ('game.py','desktop.py','updates.py','hub.py','common.py')), 'external-or-library')
        _log.info('phase=%s source=%s route=%s caller=%s method=%s status=%s remaining=%s',phase,source,route,origin,method if method in ('GET','HEAD','POST','PUT','PATCH','DELETE') else '?',status if isinstance(status,int) else '-',remaining if str(remaining).isdigit() else '-')
    except Exception: pass


def start():
    global _started,_log
    if _started:return
    _started=True
    try:
        folder=DATA/'diagnostics';folder.mkdir(parents=True,exist_ok=True)
        _log=logging.getLogger('egc.github.'+str(os.getpid()));_log.setLevel(logging.INFO);_log.propagate=False
        handler=RotatingFileHandler(folder/('github-'+str(os.getpid())+'.log'),maxBytes=65536,backupCount=1,encoding='utf-8')
        handler.setFormatter(logging.Formatter('%(asctime)s %(message)s'));_log.addHandler(handler)
        def audit(event,args):
            if event=='urllib.Request' and len(args)>=4: record(args[0],args[3])
        sys.addaudithook(audit)
        _log.info("session-start pid=%s",os.getpid())
    except Exception: pass
    try:
        import requests
        original=requests.adapters.HTTPAdapter.send
        def send(self,request,**kwargs):
            record(request.url,request.method,source='requests',phase='attempt')
            try: response=original(self,request,**kwargs)
            except Exception:
                record(request.url,request.method,source='requests',phase='failed')
                raise
            record(request.url,request.method,response.status_code,response.headers.get('X-RateLimit-Remaining'),'requests','response')
            return response
        requests.adapters.HTTPAdapter.send=send
    except ImportError: pass


def failure(exc,operation):
    try:
        import traceback
        folder=DATA/'diagnostics';folder.mkdir(parents=True,exist_ok=True)
        frames=traceback.extract_tb(exc.__traceback__)[-8:]
        trace=' > '.join(os.path.basename(f.filename)+':'+str(f.lineno)+':'+f.name for f in frames)
        log=logging.getLogger('egc.failures.'+str(os.getpid()))
        if not log.handlers:
            log.setLevel(logging.INFO);log.propagate=False
            handler=RotatingFileHandler(folder/('failure-'+str(os.getpid())+'.log'),maxBytes=65536,backupCount=1,encoding='utf-8')
            handler.setFormatter(logging.Formatter('%(asctime)s %(message)s'));log.addHandler(handler)
        log.info('%s %s winerror=%s %s',operation,type(exc).__name__,getattr(exc,'winerror',None),trace)
    except Exception: pass
