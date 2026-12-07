"""Build a self-contained Python installer. No credentials or live state included."""
import base64
import json
from pathlib import Path
import zlib

base=Path(__file__).resolve().parents[1]
source=base/'rebates-connect'
names=['olfx_rebates_connect.py','browser_bridge.py','browser_v4.py','browser-extension/report-parser.js']
resources={name:(source/name).read_text(encoding='utf-8') for name in names}
payload=base64.b64encode(zlib.compress(json.dumps(resources,sort_keys=True).encode(),9)).decode()
template=(source/'bridge_v4_installer.py').read_text()
result=template.replace('__EMBEDDED_PAYLOAD__',payload)
output=base/'downloads'/'OLFX_Rebates_Bridge_V4.py'
output.write_text(result,encoding='utf-8')
compile(result,str(output),'exec')
print(output.name,output.stat().st_size,'bytes')
