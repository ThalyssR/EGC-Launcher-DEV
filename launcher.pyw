"""Ponto de entrada estável, inclusive depois das atualizações."""
import json
import os
import re
import sys
import traceback
from pathlib import Path

base=Path(__file__).resolve().parent
data=Path(os.getenv("EGC_DATA") or Path(os.getenv("LOCALAPPDATA") or Path.home())/"EGCLauncher-DEV")
try:
    active=json.loads((data/"active.json").read_text()) if (data/"active.json").exists() else ""
    release=data/"releases"/active if isinstance(active,str) and re.fullmatch(r"\d+\.\d+\.\d+",active) else base
    def version_at(folder):
        try:
            match=re.search(r'^VERSION\s*=\s*"(\d+\.\d+\.\d+)"', (folder/"common.py").read_text(encoding="utf-8"),re.M)
            return tuple(map(int,match.group(1).split("."))) if match else (0,0,0)
        except OSError: return (0,0,0)
    if not (release/"desktop.py").exists() or version_at(release)<version_at(base): release=base
    os.environ["EGC_DATA"]=str(data)
    os.environ["EGC_BASE"]=str(base)
    sys.path.insert(0,str(release))
    import desktop
    desktop.main()
except Exception:
    data.mkdir(parents=True,exist_ok=True)
    (data/"startup-error.txt").write_text(traceback.format_exc(),encoding="utf-8")
    if sys.platform=="win32":
        import ctypes
        ctypes.windll.user32.MessageBoxW(0,f"Consulte {data/'startup-error.txt'}","EGC Launcher",16)

