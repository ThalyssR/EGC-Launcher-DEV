"""Automatic local Discord desktop IPC, with no account tokens or addresses."""
import json, os, re, struct, sys, threading, time, uuid
SITE='https://thalyssr.github.io/EGC-Site/'
APPLICATION_ID='1578440995656441966'

def activity(pack=None, started=None, server=None):
    result={'details':('Jogando '+str(pack))[:128] if pack else 'No EGC Launcher',
            'state':('Servidor: '+str(server))[:128] if server else ('Minecraft Java' if pack else 'Escolhendo uma aventura'),
            'assets':{'large_image':'egc_logo','large_text':'ElGatoCarioca','small_image':'egc_block','small_text':'EGC Launcher'},
            'buttons':[{'label':'Baixar EGC Launcher','url':SITE}]}
    if started: result['timestamps']={'start':int(started)}
    return result

def frame(op,obj):
    raw=json.dumps(obj,separators=(',',':')).encode('utf-8')
    return struct.pack('<II',op,len(raw))+raw

def read_frame(pipe, timeout=0):
    import ctypes, msvcrt
    from ctypes import wintypes
    peek=ctypes.WinDLL('kernel32',use_last_error=True).PeekNamedPipe
    peek.argtypes=[wintypes.HANDLE,ctypes.c_void_p,wintypes.DWORD,ctypes.c_void_p,ctypes.POINTER(wintypes.DWORD),ctypes.c_void_p]
    handle=msvcrt.get_osfhandle(pipe.fileno()); until=time.monotonic()+timeout
    while True:
        count=wintypes.DWORD();head=ctypes.create_string_buffer(8)
        if not peek(handle,head,8,None,ctypes.byref(count),None):raise OSError('Discord IPC desconectado')
        if count.value>=8:
            op,size=struct.unpack('<II',head.raw)
            if size>1024*1024:raise ValueError('Resposta RPC muito grande')
            if count.value>=8+size:
                raw=pipe.read(8+size)
                if len(raw)!=8+size:raise OSError('Resposta RPC incompleta')
                return op,json.loads(raw[8:] or b'{}')
        if time.monotonic()>=until:return None
        time.sleep(.04)

class Presence:
    def __init__(self):
        self.value=None;self.lock=threading.Lock();self.wake=threading.Event()
        if sys.platform=='win32': threading.Thread(target=self.run,daemon=True).start()
    def set(self,client_id,value):
        val=(client_id,value) if re.fullmatch(r'\d{17,22}',str(client_id or '')) and value else None
        with self.lock:
            if val==self.value:return
            self.value=val;self.wake.set()
    def run(self):
        pipe=None; connected=None; last=None
        def send(value):pipe.write(frame(1,{'cmd':'SET_ACTIVITY','args':{'pid':os.getpid(),'activity':value},'nonce':uuid.uuid4().hex}))
        while True:
            self.wake.wait(2 if pipe else 10);self.wake.clear()
            with self.lock: desired=self.value
            try:
                if pipe and (not desired or connected!=desired[0]):
                    send(None);pipe.close();pipe=None;last=None
                if not desired:continue
                if not pipe:
                    for i in range(10):
                        try:pipe=open(r'\\.\pipe\discord-ipc-'+str(i),'r+b',buffering=0);break
                        except OSError:continue
                    if not pipe:continue
                    connected=desired[0];pipe.write(frame(0,{'v':1,'client_id':connected}));last=None
                    ready=read_frame(pipe,3)
                    if not ready or ready[0]!=1 or ready[1].get('evt')!='READY':raise OSError('Discord não confirmou RPC')
                if desired!=last:send(desired[1]);last=desired
                for _ in range(16):
                    packet=read_frame(pipe)
                    if not packet:break
                    op,value=packet
                    if op==2:raise OSError('Discord encerrou RPC')
                    if op==3:pipe.write(frame(4,value))
                    if op==1 and value.get('evt')=='ERROR':raise OSError('Discord recusou atividade')
            except (OSError,ValueError):
                if pipe:
                    try:pipe.close()
                    except OSError:pass
                pipe=None;last=None
