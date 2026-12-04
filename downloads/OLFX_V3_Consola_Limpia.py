"""OLFX V3: hide repetitive HTTP INFO lines without changing execution or metrics."""
from datetime import datetime, timezone
import os
from pathlib import Path
import shutil
import sys

ANCHOR = '    logging.getLogger().addHandler(logging.StreamHandler())'
ADDITION = '''
    # Routine HTTP responses are not copier activity or latency measurements.
    # Keep transport warnings/errors visible; SQLite measurements are unaffected.
    logging.getLogger('httpx').setLevel(logging.WARNING)
    logging.getLogger('httpcore').setLevel(logging.WARNING)'''


def patch_file(target):
    source = target.read_text(encoding='utf-8')
    if ADDITION in source:
        return None
    if source.count(ANCHOR) != 1:
        raise RuntimeError('No se reconoce esta versión de V3. No se modificó ningún archivo.')
    updated = source.replace(ANCHOR, ANCHOR + ADDITION, 1)
    compile(updated, str(target), 'exec')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    backup = target.with_name(target.name + '.' + stamp + '.bak')
    shutil.copy2(target, backup)
    temporary = target.with_name(target.name + '.console-fix.tmp')
    try:
        temporary.write_text(updated, encoding='utf-8')
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
    return backup


def main():
    if sys.platform != 'win32':
        raise RuntimeError('Ejecuta este archivo en la VPS Windows donde instalaste V3.')
    target = Path(os.environ['LOCALAPPDATA']) / 'OLFXCopyEngineV3' / 'app' / 'local_runtime.py'
    if not target.is_file():
        raise RuntimeError('No se encontró la instalación V3 para este usuario de Windows.')
    backup = patch_file(target)
    print('Corrección aplicada.' if backup else 'La consola ya tiene esta corrección.')
    if backup:
        print('Respaldo del archivo:', backup)
    print('Solo se silencian las líneas HTTP informativas repetidas.')
    print('Los errores y las mediciones de latencia se conservan.')
    print('No se modificaron cuentas, claves, permisos, operaciones ni bases SQLite.')
    print('Para aplicarlo a la consola abierta: pausa el grupo, pulsa Ctrl+C en V3 y vuelve a abrir INICIAR_V3.py.')


if __name__ == '__main__':
    exit_code = 0
    try:
        main()
    except Exception as exc:
        exit_code = 1
        print('ERROR:', str(exc))
    finally:
        try:
            input('La consola permanece abierta. Pulsa Enter para cerrar...')
        except EOFError:
            pass
    raise SystemExit(exit_code)
