"""Real Windows CI smoke test; downloads official Minecraft/Fabric/Java, no login or launch."""
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
with tempfile.TemporaryDirectory(prefix='egc-clean-') as folder:
    os.environ['EGC_DATA']=folder
    os.environ.pop('JAVA_HOME',None)
    os.environ['PATH']=str(Path(os.environ['SystemRoot'])/'System32')
    import shutil
    assert shutil.which('java') is None,'Smoke test needs no Java on PATH'
    import game, httpdiag
    httpdiag.start()
    try:
        mc=game.engine()
        runtime=Path(folder)/'runtime'
        callbacks={'setStatus':lambda message: print(message,flush=True)}
        version=game.ensure_runtime(mc,runtime,'1.21.1',('fabric','0.16.0'),callbacks)
        java = mc.command.get_minecraft_command(version, str(runtime), {'username': 'Smoke', 'uuid': '0'*32, 'token': '0'})[0]
        assert Path(java).is_relative_to(runtime.resolve()/'runtime')
        assert (runtime/'versions'/version/(version+'.json')).is_file()
        assert not any('phase=attempt' in line for f in (Path(folder)/'diagnostics').glob('github-*.log*') for line in f.read_text(encoding='utf-8').splitlines()), 'GitHub REST used during clean runtime installation'
        print('Private Java + Fabric smoke test passed:',version)
    finally:
        # Windows will not delete an open RotatingFileHandler on temp cleanup.
        if httpdiag._log:
            for handler in list(httpdiag._log.handlers):
                handler.close();httpdiag._log.removeHandler(handler)
