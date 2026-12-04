"""Produce a single transparent .py installer from reviewed, pinned public sources."""
import hashlib
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
FILES=('install_local_v3.py','copy_bot.py','portal_agent.py','managed_accounts.py','copy_vps.py','windows_job.py',
       'connection_ping.py','portal_transport.py','install_vps.py','local_store.py','local_execution.py',
       'local_runtime.py','requirements.txt','scenario.py','config.example.json','validate_local_v3.py','README_LOCAL_V3.md',
       'windows_control_v3.py','background_v3.py')


def build():
    sources={name:(ROOT/'copy-trading'/name).read_text(encoding='utf-8') for name in FILES}
    hashes={name:hashlib.sha256(body.encode()).hexdigest() for name,body in sources.items()}
    code='''# OLFX COPY ENGINE V3 — instalador Windows Python 3.12 / 64 bits.
# Código fuente legible. Solo simulación/demo; conserva OLFX Connect.
# Guarda una copia de seguridad y queda PAUSADO después de instalar.
import hashlib
import json
from pathlib import Path
import runpy
import sys
import tempfile

'''
    code+='FILES = '+repr(sources)+'\nHASHES = '+repr(hashes)+'\n'
    code+='''
def main():
    if '--list-files' in sys.argv:
        print(json.dumps(HASHES,indent=2)); return
    with tempfile.TemporaryDirectory(prefix='OLFX_V3_') as temporary:
        root=Path(temporary)
        for name,body in FILES.items():
            if Path(name).name!=name or hashlib.sha256(body.encode()).hexdigest()!=HASHES[name]:
                raise RuntimeError('El instalador no supera su verificación de integridad')
            (root/name).write_text(body,encoding='utf-8')
        sys.path.insert(0,str(root))
        runpy.run_path(str(root/'install_local_v3.py'),run_name='__main__')

if __name__=='__main__':
    exit_code=0
    try:
        main()
    except BaseException as exc:
        if isinstance(exc,SystemExit) and exc.code in (None,0):
            pass
        else:
            exit_code=1
            print('Instalación detenida:',type(exc).__name__)
            print('V3 no habilita ejecución real. Conserva los estados y la vinculación original.')
    finally:
        if '--list-files' not in sys.argv:
            try: input('La consola permanece abierta. Pulsa Enter para cerrar...')
            except EOFError: pass
    raise SystemExit(exit_code)
'''
    target=ROOT/'downloads'/'OLFX_Copy_Engine_V3.py';target.parent.mkdir(exist_ok=True)
    compile(code,str(target),'exec')
    target.write_text(code,encoding='utf-8')
    return target


if __name__=='__main__':
    print(build())
