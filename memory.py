"""Memória física instalada e disponível, em GiB."""
import os, sys
GIB=1024**3

def info():
    total=available=0
    if sys.platform=='win32':
        import ctypes
        from ctypes import wintypes
        class Status(ctypes.Structure):
            _fields_=[('length',wintypes.DWORD),('load',wintypes.DWORD)]+[(n,ctypes.c_ulonglong) for n in ('total','avail','page','pageAvail','virtual','virtualAvail','extended')]
        status=Status(); status.length=ctypes.sizeof(status)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            total,available=status.total,status.avail
        installed=ctypes.c_ulonglong()
        if ctypes.windll.kernel32.GetPhysicallyInstalledSystemMemory(ctypes.byref(installed)):
            total=max(total,installed.value*1024)
    else:
        try:
            vals={k:int(v.split()[0])*1024 for k,v in (line.split(':',1) for line in open('/proc/meminfo')) if k in ('MemTotal','MemAvailable')}
            total,available=vals['MemTotal'],vals['MemAvailable']
        except (OSError,KeyError,ValueError):
            try: total=os.sysconf('SC_PHYS_PAGES')*os.sysconf('SC_PAGE_SIZE'); available=os.sysconf('SC_AVPHYS_PAGES')*os.sysconf('SC_PAGE_SIZE')
            except (AttributeError,OSError,ValueError): pass
    return {'total':round(total/GIB,2),'available':round(available/GIB,2),'max':max(0,total//GIB),'detected':bool(total)}

def validate(value, data=None):
    data=info() if data is None else data
    if type(value) is not int or (value!=0 and not 2<=value<=data['max']):
        raise ValueError(f"Use um número inteiro de 2 a {data['max']} GB, ou restaure o padrão.")
    return value

def effective(value, data=None):
    data=info() if data is None else data
    if data['max']<2: raise ValueError('Não foi possível detectar pelo menos 2 GB de RAM física.')
    return min(data['max'],max(2,int(value)))
