"""Two local sessions; OS-held locks are released even after a crash."""
import os, time, threading
from contextlib import contextmanager
from pathlib import Path
from common import read, save

class FileLock:
    def __init__(self,path):
        path.parent.mkdir(parents=True,exist_ok=True)
        self.file=path.open('a+b'); self.held=False
        if not self.file.seek(0,2): self.file.write(b'0'); self.file.flush()
    def acquire(self,wait=False):
        while True:
            try:
                self.file.seek(0)
                if os.name=='nt':
                    import msvcrt
                    msvcrt.locking(self.file.fileno(),msvcrt.LK_NBLCK,1)
                else:
                    import fcntl
                    fcntl.flock(self.file,fcntl.LOCK_EX|fcntl.LOCK_NB)
                self.held=True; return True
            except OSError:
                if not wait: return False
                time.sleep(.05)
    def close(self):
        self.file.close(); self.held=False

class Sessions:
    def __init__(self,data):
        self.root=Path(data)/'sessions'; self.root.mkdir(parents=True,exist_ok=True)
        self.slot=None; self.slot_lock=None; self.tray_lock=None
        self.thread=threading.RLock(); self.depth=0
    @contextmanager
    def transaction(self):
        with self.thread:
            lock=None
            if not self.depth:
                lock=FileLock(self.root/'registry.lock'); lock.acquire(True)
            self.depth+=1
            try: yield
            finally:
                self.depth-=1
                if lock: lock.close()
    def path(self,n): return self.root/f'{n}.json'
    def command(self,n): return self.root/f'{n}.command.json'
    def active(self):
        with self.transaction():
            result=[]
            for n in (1,2):
                if n==self.slot: live=True
                else:
                    probe=FileLock(self.root/f'{n}.lock'); live=not probe.acquire(); probe.close()
                if live: result.append({'slot':n,**read(self.path(n),{})})
                else:
                    self.path(n).unlink(missing_ok=True); self.command(n).unlink(missing_ok=True); (self.root/f'{n}.quit.json').unlink(missing_ok=True)
            return result
    def visible(self,session):
        if os.name!='nt': return True
        import ctypes
        pid=session.get('shellPid')
        if not pid:return False
        user=ctypes.windll.user32
        found=[]
        @ctypes.WINFUNCTYPE(ctypes.c_int,ctypes.c_void_p,ctypes.c_void_p)
        def visit(hwnd,_):
            owner=ctypes.c_ulong()
            h=ctypes.c_void_p(hwnd)
            user.GetWindowThreadProcessId(h,ctypes.byref(owner))
            if owner.value==pid and user.IsWindowVisible(h) and not user.IsIconic(h):
                title=ctypes.create_unicode_buffer(256)
                user.GetWindowTextW(h,title,256)
                if title.value.startswith('EGC Launcher'):found.append(hwnd)
            return 1
        user.EnumWindows(visit,0)
        return bool(found)

    def acquire(self,confirm):
        # Keep registry locked only while reserving; never while showing a dialog.
        accepted=False
        while True:
            with self.transaction():
                active=self.active()
                if any(x.get('updating') for x in active):return False
                hidden=next((x for x in active if not self.visible(x)),None)
                if hidden or len(active)>=2:
                    session=hidden or active[0]
                    path=self.command(session['slot'])
                    if '--startup' not in __import__('sys').argv and not path.exists():
                        save(path,{'pid':session['pid'],'action':'show'})
                    return False
                if not active or accepted:
                    n=next(n for n in (1,2) if n not in {x['slot'] for x in active})
                    lock=FileLock(self.root/f'{n}.lock')
                    if not lock.acquire(): lock.close(); continue
                    self.slot=n; self.slot_lock=lock
                    save(self.path(n),{'pid':os.getpid(),'name':'Sem conta','account':'','title':f'EGC Launcher · ElGatoCarioca [{n}]','url':''})
                    self.command(n).unlink(missing_ok=True); (self.root/f'{n}.quit.json').unlink(missing_ok=True)
                    return True
            if not confirm(): return False
            accepted=True
    def update(self,**fields):
        with self.transaction():
            if self.slot: save(self.path(self.slot),{**read(self.path(self.slot),{}),**fields})
    def busy(self,account):
        return bool(account and any(x['slot']!=self.slot and x.get('account')==account for x in self.active()))
    def claim(self,account,name='Sem conta'):
        with self.transaction():
            if self.busy(account): raise ValueError('Esta conta já está em uso em outro EGC Launcher.')
            self.update(account=account or '',name=name)
    def take_tray(self):
        if self.tray_lock: return True
        lock=FileLock(self.root/'tray.lock')
        if not lock.acquire(): lock.close(); return False
        self.tray_lock=lock; return True
    def drop_tray(self):
        if self.tray_lock: self.tray_lock.close(); self.tray_lock=None
    def close(self):
        with self.transaction():
            self.drop_tray()
            if self.slot:
                self.path(self.slot).unlink(missing_ok=True); self.command(self.slot).unlink(missing_ok=True); (self.root/f'{self.slot}.quit.json').unlink(missing_ok=True)
                self.slot_lock.close(); self.slot=None
