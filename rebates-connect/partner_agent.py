"""OLFX Partner API v1 pilot. Python 3.12 + Playwright + Microsoft Edge.
Only run with authorization from Axi. No credential capture, no challenge bypass.
The pairing key is entered at startup and never written to disk by this program.
"""
import asyncio
import datetime as dt
import getpass
import json
import os
from pathlib import Path
import re
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit

API = "https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-partner-api-v1"
AXI = "https://partner.axi.com"
START = AXI + "/IB/DashboardNew"
REPORT = AXI + "/Report/GetIBCustomerSettledRebateReportIB"
PROFILE = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "OLFXPartnerAPI" / "EdgeProfile"
PARSER = Path(__file__).with_name("report-parser.js")
if not PARSER.exists():
    PARSER = Path(__file__).parent / "browser-extension" / "report-parser.js"

class ApiError(Exception):
    def __init__(self, status):
        self.status = status
        super().__init__(f"Virginia HTTP {status}")

def call(key, action, **data):
    req = urllib.request.Request(API, data=json.dumps({"action":action,**data}).encode(), headers={"Content-Type":"application/json","X-OLFX-Partner-Token":key}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=40) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        raise ApiError(exc.code) from None

async def api(key, action, **data):
    return await asyncio.to_thread(call,key,action,**data)

def format_date(value):
    return dt.date.fromisoformat(value).strftime("%d/%m/%Y")

FETCH = """async ({cfg,n,endpoint})=>{
 if(location.origin!=='https://partner.axi.com'||document.querySelector('input[type=password]'))return {status:401};
 const f=new URLSearchParams({FromDate:cfg.from_date,ToDate:cfg.to_date,OpenFromDate:'01/01/2000',OpenToDate:cfg.to_date,UserId:'',WithHeader:'true',PageNumber:String(n),PageSize:'10',SortColumn:'OrderID',SortOrder:'DESC',username:'',CustomerSearch:'',AccountNo:'',IBSearch:'',StrategyID:'',Mt4GroupID:'',CustomerID:'',Platform:''});
 const csrf=document.querySelector('input[name=__RequestVerificationToken]');if(csrf)f.set('__RequestVerificationToken',csrf.value);
 const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8','X-Requested-With':'XMLHttpRequest'},body:f,signal:AbortSignal.timeout(40000)});
 return {status:r.status,html:r.ok?await r.text():''};
}"""

async def state(page):
    if page.is_closed(): return "waiting_login"
    loc=urlsplit(page.url)
    if loc.scheme!="https" or loc.netloc!="partner.axi.com": return "waiting_login"
    if await page.locator("input[type=password]:visible").count() or re.search(r"/(?:login|logon|signin)/?$",loc.path,re.I):
        return "session_expired"
    return "checking" if loc.path.lower().startswith(("/ib/","/report/")) else "waiting_login"

async def report_headers(page):
    return await page.locator("table tr").evaluate_all("""rows=>{
      const required=['accountnumber','orderid','platform','symbol','volume','closedtime','settlementstatus','rebateamount'];
      const norm=s=>s.replace(/[^a-z0-9]/gi,'').toLowerCase();
      const matches=rows.map(r=>Array.from(r.children).filter(c=>['TH','TD'].includes(c.tagName)).map(c=>c.textContent.trim())).filter(h=>required.every(k=>h.map(norm).includes(k)));
      const unique=[...new Map(matches.map(h=>[JSON.stringify(h.map(norm)),h])).values()];
      return unique.length===1?unique[0]:null;
    }""")

async def open_report(page):
    if await state(page)=="checking" and await report_headers(page):
        print("Reporte Settled: columnas reconocidas en la ventana abierta.",flush=True)
        return
    links=await page.locator("a[href]").evaluate_all("nodes=>nodes.map(a=>({label:[a.textContent,a.title,a.getAttribute('aria-label')].filter(Boolean).join(' '),href:a.href}))")
    for link in links:
        label=" ".join(link["label"].lower().split())
        loc=urlsplit(link["href"])
        path=loc.path.lower()
        verified_label=re.search(r"\\bsettled\\b",label) and "rebate" in label and "unsettled" not in label
        verified_path="settled" in path and "rebate" in path and "unsettled" not in path and path!=urlsplit(REPORT).path.lower()
        if (verified_label or verified_path) and loc.scheme=="https" and loc.netloc=="partner.axi.com" and path.startswith(("/report/","/ib/")):
            response=await page.goto(link["href"],wait_until="domcontentloaded",timeout=60000)
            if response and response.status in (401,403,429): raise RuntimeError({401:"session_expired",403:"blocked",429:"rate_limited"}[response.status])
            print("Enlace Settled encontrado en el menu de Axi.",flush=True)
            return
    print("Diagnostico: no se encontro el enlace Settled ni las columnas del reporte. Abre Settled Rebate Report manualmente en esta ventana de Edge y solicita Sincronizar ahora.",flush=True)
    raise RuntimeError("schema_error")

async def read_report(page,parser,cfg,key):
    await open_report(page)
    if await state(page)!="checking": raise RuntimeError("session_expired")
    headers=await report_headers(page)
    print('Lectura de Settled: solicitando reporte con encabezados.',flush=True)
    rows=[]; seen=set(); orders=set()
    dates={"from_date":format_date(cfg["from_date"]),"to_date":format_date(cfg["to_date"])}
    for n in range(1,2001):
        if n>1 and n%10==0:
            current=await api(key,"poll")
            if not current["enabled"] or any(current[k]!=cfg[k] for k in ("from_date","to_date","source_timezone","request_id")):
                raise RuntimeError("paused")
        result=await page.evaluate(FETCH,{"cfg":dates,"n":n,"endpoint":REPORT})
        code=result["status"]
        if code!=200: raise RuntimeError({0:"session_expired",401:"session_expired",403:"blocked",429:"rate_limited"}.get(code,"network_error"))
        try:
            r=await parser.evaluate("({html,tz,headers})=>OLFXAxiReport.parse(html,tz,headers)",{"html":result["html"],"tz":cfg["source_timezone"],"headers":headers})
        except Exception as exc:
            reason=next((v for v in ("session_expired","report_schema_changed","invalid_report_value") if v in str(exc)),"parser_error")
            print(f"Diagnostico: pagina {n}, HTTP 200, {reason}; encabezados locales {'confirmados' if headers else 'no disponibles'}.",flush=True)
            raise RuntimeError("session_expired" if reason=="session_expired" else "schema_error") from None
        if r["count"]>10 or (r["count"] and r["fingerprint"] in seen):
            print(f"Diagnostico: paginacion incompatible o repetida en pagina {n}.",flush=True)
            raise RuntimeError("schema_error")
        seen.add(r["fingerprint"])
        for row in r["rows"]:
            ident=(row["platform"],row["account_number"],row["order_id"])
            if ident in orders: raise RuntimeError("schema_error")
            orders.add(ident);rows.append(row)
        print(f"Pagina {n}: {r[\'count\']} filas; {len(rows)} Paid acumuladas.",flush=True)
        if r["count"]<10: return rows
        await asyncio.sleep(1.0)
    raise RuntimeError("schema_error")

async def run(key):
    from playwright.async_api import async_playwright
    if not PARSER.is_file(): raise SystemExit("Falta report-parser.js junto al agente.")
    PROFILE.mkdir(parents=True,exist_ok=True)
    async with async_playwright() as pw:
        ctx=await pw.chromium.launch_persistent_context(str(PROFILE),channel="msedge",headless=False,accept_downloads=False)
        browser=await pw.chromium.launch(channel="msedge",headless=True)
        parser=await browser.new_page()
        await parser.route("**/*",lambda route:route.abort())
        await parser.add_script_tag(content=PARSER.read_text(encoding="utf-8"))
        page=ctx.pages[0] if ctx.pages else await ctx.new_page()
        try:
            await page.goto(START,wait_until="domcontentloaded",timeout=60000)
        except Exception:
            print("Abre el IB Portal de Axi manualmente en esta ventana.")
        print("Inicia sesión en Edge. Conserva esta ventana abierta. Ctrl+C detiene el agente.",flush=True)
        last_status=None;last_heartbeat=0;last_attempt=0;last_req=None;halt_request=None;was_login=False
        try:
            while not page.is_closed():
                try:
                    cfg=await api(key,"poll")
                    if not cfg["enabled"]:
                        idle=cfg.get("idle",False)
                        status="idle" if idle else "disabled"
                        if last_status!=status: print("Reporte completado. Próxima descarga programada: 8:00 AM PR en día hábil." if idle else "Sincronización desactivada en Admin.",flush=True)
                        last_status=status
                        await asyncio.sleep(60);continue
                    if not all(cfg.get(k) for k in ("from_date","to_date","source_timezone")):
                        await asyncio.sleep(60);continue
                    now=time.monotonic();s=await state(page)
                    if s!="checking":
                        was_login=True
                        if s!=last_status or now-last_heartbeat>=300:
                            await api(key,"status",state=s);last_status=s;last_heartbeat=now
                        await asyncio.sleep(30);continue
                    request=cfg.get("request_id")
                    if halt_request is not None and halt_request==request:
                        # Axi rejected or changed the report; no automatic attempts until operator reviews.
                        await asyncio.sleep(60);continue
                    due=last_req!=request or last_attempt==0 or now-last_attempt>=600 or was_login
                    if due:
                        last_attempt=now;last_req=request;was_login=False
                        await api(key,"status",state="checking")
                        try:
                            rows=await read_report(page,parser,cfg,key)
                            current=await api(key,"poll")
                            if not current["enabled"] or any(current[k]!=cfg[k] for k in ("from_date","to_date","source_timezone","request_id")): raise RuntimeError("paused")
                            response=await api(key,"snapshot",complete=True,rows=rows,**{k:cfg[k] for k in ("from_date","to_date","source_timezone","request_id")})
                            last_status="ready";last_heartbeat=time.monotonic()
                            print(f"Virginia confirmó {response['rows']} registros Paid.",flush=True)
                        except Exception as exc:
                            code=str(exc)
                            if code not in {"session_expired","blocked","rate_limited","schema_error","paused","network_error"}:code="network_error"
                            if code in {"blocked","rate_limited","schema_error"}:halt_request=request
                            await api(key,"status",state=code);last_status=code;last_heartbeat=time.monotonic()
                            print(f"Lectura detenida: {code}. Último reporte válido conservado.",flush=True)
                    elif now-last_heartbeat>=300:
                        await api(key,"status",state=last_status if last_status in {"ready","network_error","session_expired","paused"} else "checking");last_heartbeat=now
                    await asyncio.sleep(30)
                except ApiError as exc:
                    if exc.status==401:
                        print("Clave rechazada o revocada. Deteniendo el agente.",flush=True);break
                    print("Virginia no confirmó la solicitud.",flush=True);await asyncio.sleep(60)
                except Exception as exc:
                    print("Conexión interrumpida:",type(exc).__name__,flush=True);await asyncio.sleep(60)
        finally:
            await browser.close()
            await ctx.close()

def prompt_key():
    import sys
    if "--console" in sys.argv:
        return getpass.getpass("Clave OLFX Partner (no se muestra): ").strip()
    try:
        import tkinter as tk
        from tkinter import ttk, filedialog
        root=tk.Tk()
    except Exception:
        return getpass.getpass("Clave OLFX Partner (no se muestra): ").strip()
    root.title("OLFX Partner API - Emparejamiento")
    root.geometry("560x260")
    root.resizable(False,False)
    box=ttk.Frame(root,padding=20);box.pack(fill="both",expand=True)
    ttk.Label(box,text="Pega la clave privada generada en OLFX Administrator.",wraplength=430).pack(anchor="w")
    field=ttk.Entry(box,show="*",width=55);field.pack(fill="x",pady=12)
    status=ttk.Label(box,text="64 caracteres requeridos.",wraplength=430);status.pack(anchor="w")
    answer=[]
    def paste():
        try:
            value=root.clipboard_get().strip()
            field.delete(0,"end");field.insert(0,value);field.focus_set()
            status.configure(text=f"Caracteres pegados: {len(value)}/64")
        except tk.TclError:
            status.configure(text="Portapapeles vacío o no disponible. Copia la clave en la VPS.")
    def connect(event=None):
        value=field.get().strip()
        if not re.fullmatch(r"[0-9a-f]{64}",value):
            status.configure(text="Clave inválida: deben ser 64 caracteres hexadecimales.")
            return
        answer.append(value);field.delete(0,"end");root.destroy()
    def load_key_file():
        filename=filedialog.askopenfilename(parent=root,title="Selecciona el archivo privado de conexión",filetypes=[("OLFX Partner Key","*.olfxkey"),("Todos los archivos","*.*")])
        if not filename:return
        try:
            path=Path(filename)
            with path.open("rb") as stream:
                value=stream.read(256).decode("ascii").strip()
            if not re.fullmatch(r"[0-9a-f]{64}",value):
                status.configure(text="Archivo inválido. Descarga uno nuevo desde OLFX Administrator.")
                return
            field.delete(0,"end");field.insert(0,value)
            status.configure(text="Archivo válido: 64/64. Pulsa Conectar y elimina el archivo cuando termine.")
        except (OSError,UnicodeError):
            status.configure(text="No se pudo leer el archivo. Selecciónalo de nuevo.")
    buttons=ttk.Frame(box);buttons.pack(fill="x",pady=12)
    ttk.Button(buttons,text="Abrir archivo de conexión",command=load_key_file).pack(side="left",padx=(0,8))
    ttk.Button(buttons,text="Pegar clave",command=paste).pack(side="left")
    ttk.Button(buttons,text="Conectar",command=connect).pack(side="right")
    field.bind("<Return>",connect);field.focus_set()
    root.mainloop()
    return answer[0] if answer else ""

if __name__=="__main__":
    key=prompt_key()
    if not re.fullmatch(r"[0-9a-f]{64}",key):raise SystemExit("Clave inválida o cancelada.")
    print("Clave recibida: 64/64. Verificando con Virginia...",flush=True)
    try:
        config=call(key,"poll")
    except ApiError as exc:
        raise SystemExit("Clave rechazada o revocada." if exc.status==401 else f"Virginia no disponible: HTTP {exc.status}") from None
    except Exception:
        raise SystemExit("No se pudo conectar con Virginia. Revisa Internet.") from None
    print("Emparejamiento confirmado. Abriendo Edge...",flush=True)
    try:asyncio.run(run(key))
    except KeyboardInterrupt:pass
