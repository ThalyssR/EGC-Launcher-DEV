"""Windows tray and process lifetime. No extra Python dependencies."""
import ctypes
import os
import subprocess
import sys
import threading
from ctypes import wintypes as w
from pathlib import Path


def bind_game(process):
    if sys.platform!='win32': return None
    k=ctypes.WinDLL('kernel32',use_last_error=True)
    class Basic(ctypes.Structure):
        _fields_=[('perProcess',ctypes.c_int64),('perJob',ctypes.c_int64),('flags',w.DWORD),('min',ctypes.c_size_t),('max',ctypes.c_size_t),('active',w.DWORD),('affinity',ctypes.c_size_t),('priority',w.DWORD),('schedule',w.DWORD)]
    class Extended(ctypes.Structure):
        _fields_=[('basic',Basic),('io',ctypes.c_uint64*6),('processMemory',ctypes.c_size_t),('jobMemory',ctypes.c_size_t),('peakProcess',ctypes.c_size_t),('peakJob',ctypes.c_size_t)]
    k.CreateJobObjectW.restype=w.HANDLE
    k.SetInformationJobObject.argtypes=[w.HANDLE,ctypes.c_int,ctypes.c_void_p,w.DWORD]
    k.AssignProcessToJobObject.argtypes=[w.HANDLE,w.HANDLE]
    k.CloseHandle.argtypes=[w.HANDLE]
    job=k.CreateJobObjectW(None,None); info=Extended(); info.basic.flags=0x2000
    if not job: raise ctypes.WinError(ctypes.get_last_error())
    if not k.SetInformationJobObject(job,9,ctypes.byref(info),ctypes.sizeof(info)) or not k.AssignProcessToJobObject(job,int(process._handle)):
        err=ctypes.get_last_error(); k.CloseHandle(job); raise ctypes.WinError(err)
    return job

def close_job(job):
    if job and sys.platform=='win32':
        k=ctypes.WinDLL('kernel32'); k.CloseHandle.argtypes=[w.HANDLE]; k.CloseHandle(job)
