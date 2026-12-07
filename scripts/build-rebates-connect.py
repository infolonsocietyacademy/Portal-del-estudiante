"""Reproducible VPS installer bundle. No local credentials or runtime data."""
from pathlib import Path
import zipfile

base=Path(__file__).resolve().parents[1]
source=base/'rebates-connect'
files=[source/name for name in ('INSTALAR.cmd','Install.ps1','CONFIGURAR_ZONA.cmd','README.md','MONITOR_POST.md','olfx_rebates_connect.py','browser_bridge.py','portal-public.json')]
files+=list((source/'browser-extension').glob('*'))
output=base/'downloads'/'OLFX_Rebates_Connect.zip'
with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(files):
        if not path.is_file() or path.name=='bridge-config.js':
            continue
        info=zipfile.ZipInfo(str(path.relative_to(source)).replace('\\','/'),date_time=(2026,12,6,0,0,0))
        info.compress_type=zipfile.ZIP_DEFLATED
        info.external_attr=0o100644<<16
        archive.writestr(info,path.read_bytes())
print(output.name,output.stat().st_size,'bytes')
