import logging
import os
import sys
from logging.handlers import RotatingFileHandler
from urllib.parse import urlsplit
from common import DATA

_started=False
_log=None

def record(url,method='GET',status=None,remaining=None,source='urllib'):
    try:
        if urlsplit(str(url)).hostname!='api.github.com': return
        _log.info('source=%s method=%s status=%s remaining=%s',source,method if method in ('GET','HEAD','POST','PUT','PATCH','DELETE') else '?',status if isinstance(status,int) else '-',remaining if str(remaining).isdigit() else '-')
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
    except Exception: pass
    try:
        import requests
        original=requests.sessions.Session.send
        def send(self,request,**kwargs):
            response=original(self,request,**kwargs)
            record(request.url,request.method,response.status_code,response.headers.get('X-RateLimit-Remaining'),'requests')
            return response
        requests.sessions.Session.send=send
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
