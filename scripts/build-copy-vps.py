"""Package only reviewed public source. Never include live credentials or MT5 data."""
from pathlib import Path
import zipfile

ROOT=Path(__file__).resolve().parents[1]
FILES=('INSTALAR_VPS.cmd','DIAGNOSTICO_VPS.cmd','AUTORIZAR_DEMO.cmd','DETENER_VPS.cmd',
       'install_vps.py','copy_vps.py','managed_accounts.py','copy_bot.py','portal_agent.py','windows_job.py','connection_ping.py','portal_transport.py','requirements.txt','README_VPS.md')


def build():
    destination=ROOT/'downloads'/'OLFX_Copy_VPS.zip'
    with zipfile.ZipFile(destination,'w',compression=zipfile.ZIP_DEFLATED) as archive:
        for name in FILES:
            content=(ROOT/'copy-trading'/name).read_bytes()
            if name.endswith('.cmd'):
                content=content.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')
            info=zipfile.ZipInfo('OLFX_Copy_VPS/'+name,date_time=(2026,12,3,0,0,0))
            info.compress_type=zipfile.ZIP_DEFLATED
            archive.writestr(info,content)
    return destination


if __name__=='__main__':
    print(build())
