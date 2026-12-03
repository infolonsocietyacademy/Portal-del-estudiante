"""Persistent, thread-isolated HTTPS sessions; never retry an uncertain request."""
from __future__ import annotations
import atexit
import json
from pathlib import Path
import statistics
import threading
import time
import httpx
from managed_accounts import DATA
from copy_bot import atomic_json

ENDPOINT='https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olfx-copy-control'
ROUTE=DATA/'network-route.json'
REGIONS=('us-east-1','us-west-2')
_local=threading.local()
_clients=[]
_lock=threading.Lock()


def _client():
    client=getattr(_local,'client',None)
    if client is None or client.is_closed:
        client=httpx.Client(verify=True,follow_redirects=False,timeout=7,http2=not getattr(_local,'http1_only',False),
            limits=httpx.Limits(max_connections=2,max_keepalive_connections=2,keepalive_expiry=30),
            headers={'User-Agent':'OLFXCopyVPS/managed-network-3'})
        _local.client=client
        with _lock:_clients.append(client)
    return client


def _discard_client():
    client=getattr(_local,'client',None)
    if client is not None:
        _local.client=None
        with _lock:
            if client in _clients:_clients.remove(client)
        client.close()


def close_clients():
    with _lock:clients=list(_clients);_clients.clear()
    for client in clients:client.close()


atexit.register(close_clients)


def selected_region():
    try:
        if ROUTE.stat().st_size>4096:return None
        region=json.loads(ROUTE.read_text(encoding='utf-8')).get('region')
        return region if region in REGIONS else None
    except (OSError,ValueError,AttributeError):return None


def post(token,body,*,region=None,timeout=7):
    headers={'Content-Type':'application/json','x-olfx-agent-token':token}
    if region:
        if region not in REGIONS:raise ValueError('Unsupported route')
        headers['x-region']=region
    try:
        # Per-call headers prevent credential leakage between threads or callers.
        response=_client().post(ENDPOINT,content=json.dumps(body,allow_nan=False).encode('utf-8'),headers=headers,timeout=timeout)
        _local.http_version=response.http_version
        response.raise_for_status()
        value=response.json()
        if not isinstance(value,dict) or value.get('error'):raise ValueError('Request rejected')
        return value
    except Exception as exc:
        if isinstance(exc,httpx.RemoteProtocolError):_local.http1_only=True
        _discard_client()
        # Do not resend: the server may already have accepted the operation.
        raise


def request(token,body,*,timeout=7):
    region=selected_region()
    failed_region,until=getattr(_local,'failed_route',(None,0))
    if region==failed_region and time.monotonic()<until:region=None
    try:return post(token,body,region=region,timeout=timeout)
    except (httpx.TransportError,httpx.HTTPStatusError) as exc:
        # Future cycles can use automatic routing. Never replay the failed call.
        if region and (not isinstance(exc,httpx.HTTPStatusError) or exc.response.status_code>=500):
            _local.failed_route=(region,time.monotonic()+60)
        raise


def choose_region(samples,current=None,control_samples=None):
    valid={k:v for k,v in samples.items() if isinstance(v,(int,float)) and v>=0}
    if not valid:return current
    preferred=current or 'automatic'
    score=valid
    if control_samples is not None:
        # Do not improve the badge at the expense of the real control requests.
        score={k:v for k,v in control_samples.items() if k in valid and isinstance(v,(int,float)) and v>=0}
        if preferred in valid:
            score={k:v for k,v in score.items() if valid[k]<=valid[preferred]+max(5,valid[preferred]*.05)}
        if not score:return current
    best=min(score,key=score.get)
    if preferred in score and score[preferred]-score[best]<=max(10,score[preferred]*.1):
        best=preferred
    return None if best=='automatic' else best


def optimize_network(token,probe=post,clock=time.perf_counter,stop=None):
    candidates=[(None,'automatic'),*[(r,r) for r in REGIONS]]
    actions=('agent-ping','agent-roster')
    raw={label:{action:[] for action in actions} for _,label in candidates};ready=set()
    deadline=time.monotonic()+20
    def cancelled():return time.monotonic()>=deadline or (stop is not None and stop.is_set())
    # Warm each route, then interleave both ping and representative control reads.
    for region,label in candidates:
        if cancelled():break
        try:
            for action in actions:probe(token,{'action':action},region=region,timeout=3)
            ready.add(label)
        except Exception:pass
    for _ in range(3):
        for region,label in candidates:
            if cancelled():break
            if label not in ready:continue
            try:
                for action in actions:
                    if cancelled():break
                    start=clock();probe(token,{'action':action},region=region,timeout=3)
                    raw[label][action].append((clock()-start)*1000)
            except Exception:ready.discard(label)
    def medians(action):return {k:statistics.median(v[action]) if len(v[action])==3 and k in ready else None for k,v in raw.items()}
    samples=medians('agent-ping');controls=medians('agent-roster')
    current=selected_region()
    region=choose_region(samples,current,controls)
    if stop is not None and stop.is_set():return samples,current
    atomic_json(ROUTE,{'version':2,'region':region or '',
                      'measured_at':time.time(),'median_ms':{k:round(v) if v is not None else None for k,v in samples.items()},
                      'control_median_ms':{k:round(v) if v is not None else None for k,v in controls.items()}})
    return samples,region


def maintain_route(token,stop):
    # Isolated from both the trade worker and displayed ping. No orders are sent.
    delay=60
    while not stop.wait(delay):
        try:optimize_network(token,stop=stop)
        except Exception:pass
        delay=300
