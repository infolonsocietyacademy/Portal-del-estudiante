"""Build a standalone repair for the known published V3 runtimes, without reinstall."""
import hashlib
from pathlib import Path
import subprocess

ROOT=Path(__file__).resolve().parents[1]


def build():
    payload=(ROOT/'copy-trading'/'local_runtime.py').read_text(encoding='utf-8')
    revisions=('791c4e91f451cac4516b03d0f719742be971c3a5','2f4c2ceff451589d7413c57ef2ae5bb105d40dc5','0b688991676ebe6a50ba3a73da8a4ccefc505bd0')
    known={hashlib.sha256(subprocess.check_output(['git','show',rev+':copy-trading/local_runtime.py'],cwd=ROOT)).hexdigest() for rev in revisions}
    # The readable source is fixed to this build; no code is fetched at runtime.
    code='''"""OLFX V3 — reparar medición de conexión y consola. Conserva estado y emparejamiento."""
from datetime import datetime, timezone
import hashlib
import os
from pathlib import Path
import shutil
import sys

'''
    code+='PAYLOAD = '+repr(payload)+'\nKNOWN = '+repr(sorted(known))+'\n'
    code+='''
def patch_file(target):
    current=target.read_text(encoding='utf-8-sig')
    if current==PAYLOAD:
        return None
    if hashlib.sha256(current.encode('utf-8')).hexdigest() not in KNOWN:
        raise RuntimeError('Esta versión local no coincide con las versiones revisadas. No se modificó ningún archivo.')
    if not (target.parent/'connection_ping.py').is_file():
        raise RuntimeError('Falta el módulo de medición de V3. No se modificó ningún archivo.')
    compile(PAYLOAD,str(target),'exec')
    stamp=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    backup=target.with_name(target.name+'.'+stamp+'.connection.bak')
    shutil.copy2(target,backup)
    temporary=target.with_name(target.name+'.connection.tmp')
    try:
        temporary.write_text(PAYLOAD,encoding='utf-8')
        os.replace(temporary,target)
    finally:
        temporary.unlink(missing_ok=True)
    return backup

def main():
    if sys.platform!='win32':
        raise RuntimeError('Ejecuta este parche en tu VPS Windows con el mismo usuario de OLFX Connect.')
    target=Path(os.environ['LOCALAPPDATA'])/'OLFXCopyEngineV3'/'app'/'local_runtime.py'
    if not target.is_file():
        raise RuntimeError('No se encontró V3 para este usuario de Windows.')
    backup=patch_file(target)
    print('Medidor de conexión V3 corregido.' if backup else 'V3 ya incluye esta corrección.')
    if backup:
        print('Respaldo:',backup)
    print('Incluye la limpieza de mensajes HTTP repetidos. Los errores siguen visibles.')
    print('Se conservan las mediciones reales, cuentas, claves, permisos y bases SQLite.')
    print('Pausa el grupo en el portal; pulsa Ctrl+C en la consola V3 y vuelve a abrir INICIAR_V3.py.')
    print('El medidor funciona aunque no hayas guardado un grupo. Actualiza el portal después de reiniciar V3.')
    print('Este valor mide VPS a Supabase. La ejecución del bróker sigue siendo una medición separada.')

if __name__=='__main__':
    exit_code=0
    try:
        main()
    except Exception as exc:
        exit_code=1
        print('ERROR:',str(exc))
    finally:
        try:input('La consola permanece abierta. Pulsa Enter para cerrar...')
        except EOFError:pass
    raise SystemExit(exit_code)
'''
    target=ROOT/'downloads'/'OLFX_V3_Conexion_y_Consola.py'
    compile(code,str(target),'exec')
    target.write_text(code,encoding='utf-8')
    return target


if __name__=='__main__':
    print(build())
