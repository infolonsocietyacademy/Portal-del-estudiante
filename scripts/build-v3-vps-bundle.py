"""Package reviewed V3 source and Python controls; never include local credentials/state."""
from __future__ import annotations
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import zipfile

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'copy-trading'


def digest(body):
    return hashlib.sha256(body.encode('utf-8')).hexdigest()


def wrapper(action):
    return '''from pathlib import Path
import os
import subprocess
import sys

def main():
    if sys.platform!='win32':
        raise RuntimeError('Ejecuta esta herramienta en la VPS Windows.')
    folder=Path(__file__).resolve().parent
    base=Path(os.environ['LOCALAPPDATA'])/'OLFXCopyEngineV3'
    action='''+repr(action)+'''
    if action=='prepare':
        sys.path.insert(0,str(folder/'app'))
        from update_v3_background import update
        update(folder/'app')
        return
    if not (base/'app'/'background_v3.py').is_file():
        raise RuntimeError('Ejecuta primero 1_PREPARAR_V3.py. Si no tienes V3, usa INSTALAR_V3.py.')
    sys.path.insert(0,str(base/'app'))
    if action in ('start','pause','resume','stop','status'):
        from windows_control_v3 import run
        run(action)
    else:
        python=base/'venv'/'Scripts'/'python.exe'
        if action=='authorize':
            command=[str(python),str(base/'app'/'local_runtime.py'),'--authorize-demo']
        elif action=='demo':
            command=[str(python),str(base/'app'/'validate_local_v3.py'),'--demo-verify','--output',str(base/'demo-validation.json')]
        elif action=='simulation':
            command=[str(python),str(base/'app'/'validate_local_v3.py'),'--simulation','--output',str(base/'simulation-v3.json')]
        else:
            raise RuntimeError('Control desconocido')
        subprocess.run(command,check=True)

if __name__=='__main__':
    exit_code=0
    try:main()
    except Exception as exc:
        exit_code=1
        print('ERROR:',str(exc))
    finally:
        try:input('Pulsa Enter para cerrar esta herramienta...')
        except EOFError:pass
    raise SystemExit(exit_code)
'''


README=r'''OLFX V3 — PAQUETE COMPLETO PARA TU VPS ACTUAL

1. Extrae TODO el ZIP a una carpeta de la VPS. No ejecutes desde dentro del ZIP.
2. Pausa el grupo en el portal y ejecuta 1_PREPARAR_V3.py con el mismo usuario Windows de OLFX Connect.
   Como ya tienes V3 instalado, esta es tu opción. Incluye los arreglos de medición y de consola.
3. La preparación respalda archivos, tareas y SQLite; detiene las instancias antiguas conocidas;
   actualiza V3 y arranca la tarea en segundo plano con PAUSA LOCAL activa.
4. Pulsa Enter para cerrar la herramienta. La consola permanente ya no debe abrirse sola.
   Si quedaron ventanas antiguas de herramientas, puedes cerrarlas una vez terminada la preparación.
5. Abre 3_VER_ESTADO_V3.py o el portal para ver estado y errores. El reporte HTTPS puede tardar unos segundos.
6. Cuando estés listo, ejecuta 5_REANUDAR_LOCAL_V3.py y luego inicia el grupo en SIMULACIÓN desde el portal.

CONTROLES INCLUIDOS
- 2_INICIAR_V3.py: inicia/habilita la tarea en segundo plano. No abre una consola permanente.
- 3_VER_ESTADO_V3.py: muestra estado y últimos errores en una ventana abierta por ti.
- 4_PAUSAR_V3.py: bloquea nuevos envíos localmente; un envío ya iniciado puede terminar.
- 5_REANUDAR_LOCAL_V3.py: retira la pausa local; no concede permisos del portal.
- 6_DETENER_V3.py: detiene y desactiva la tarea para que NO vuelva a arrancar automáticamente.
  2_INICIAR_V3.py vuelve a habilitarla. No retira la pausa local.
- 7_AUTORIZAR_DEMO_V3.py: autoriza solo una receptora demo; solicita su contraseña localmente.
- 8_VALIDAR_DEMO_V3.py: revisa el journal demo y genera el informe. No ejecuta operaciones ni habilita real.
- SIMULACION_LOCAL.py: prueba reproducible sin enviar órdenes al bróker.
- INSTALAR_V3.py: instalación completa si V3 no existe o falta su entorno Python. Deja pausa local activa.

VENTANAS Y ERRORES
La tarea automática usa pythonw.exe y background_v3.py. Los avisos normales y reinicios no crean ventanas.
Los errores se guardan bajo %LOCALAPPDATA%\OLFXCopy\logs y v3\last-background-error.json.
Las herramientas que abres tú conservan su ventana y los errores hasta que pulses Enter.
No ejecutes app\local_runtime.py directamente para uso diario: esa es la entrada de consola manual.

CONSERVACIÓN Y REQUISITOS
Se conservan el emparejamiento, claves, cuentas, membresías y journals. Las órdenes inciertas no se reenvían.
El respaldo queda bajo %LOCALAPPDATA%\OLFXCopy\backups\v3-background-...
Usa tu VPS Windows actual, Python 3.12 de 64 bits y MT5. Una instalación nueva necesita internet para pip.
No incluye Python, MT5 ni credenciales personales. No necesita otra VPS, MetaAPI ni Supabase Pro.
Puedes desconectar RDP; mantén iniciada la sesión Windows para los terminales MT5.
La copia en cuentas reales sigue bloqueada. La latencia de menos de 100 ms exige pruebas demo reales.
'''


def build():
    sys.path.insert(0,str(SOURCE))
    from install_local_v3 import RUNTIME
    spec=importlib.util.spec_from_file_location('build_installer',ROOT/'scripts'/'build-local-v3.py')
    builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
    installer=builder.build()
    files={name:(SOURCE/name).read_text(encoding='utf-8') for name in (*RUNTIME,'update_v3_background.py')}
    known={digest(files['local_runtime.py'])}
    for revision in ('791c4e91f451cac4516b03d0f719742be971c3a5','2f4c2ceff451589d7413c57ef2ae5bb105d40dc5','0b688991676ebe6a50ba3a73da8a4ccefc505bd0','925c17b01652965501385d9ad3ac5582fecca66c'):
        raw=subprocess.check_output(['git','show',revision+':copy-trading/local_runtime.py'],cwd=ROOT).decode('utf-8')
        known.add(digest(raw))
    manifest={'version':'3-background-1','runtime':{name:digest(body) for name,body in files.items()},'upgrade_from_runtime_sha256':sorted(known)}
    contents={'LEEME_PRIMERO.txt':README,'MANIFIESTO.json':json.dumps(manifest,indent=2),
              'INSTALAR_V3.py':installer.read_text(encoding='utf-8')}
    names={'1_PREPARAR_V3.py':'prepare','2_INICIAR_V3.py':'start','3_VER_ESTADO_V3.py':'status',
           '4_PAUSAR_V3.py':'pause','5_REANUDAR_LOCAL_V3.py':'resume','6_DETENER_V3.py':'stop',
           '7_AUTORIZAR_DEMO_V3.py':'authorize','8_VALIDAR_DEMO_V3.py':'demo','SIMULACION_LOCAL.py':'simulation'}
    contents.update({name:wrapper(action) for name,action in names.items()})
    contents.update({'app/'+name:body for name,body in files.items()})
    target=ROOT/'downloads'/'OLFX_V3_VPS_COMPLETO.zip'
    with zipfile.ZipFile(target,'w',compression=zipfile.ZIP_DEFLATED) as archive:
        for name,body in contents.items():
            if name.endswith('.py'):
                compile(body,name,'exec')
            entry=zipfile.ZipInfo('OLFX_V3_VPS/'+name,date_time=(2026,12,4,0,0,0));entry.compress_type=zipfile.ZIP_DEFLATED
            archive.writestr(entry,body.encode('utf-8'))
    with zipfile.ZipFile(target) as archive:
        if archive.testzip() is not None:
            raise RuntimeError('Corrupt ZIP')
    return target


if __name__=='__main__':
    print(build())
