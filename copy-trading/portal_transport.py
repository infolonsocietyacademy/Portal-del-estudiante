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
_local=threading.local()
_clients=[]
_lock=threading.Lock()


def _client():
    client=getattr(_local,'client',None)
    if client is None or client.is_closed:
        client=httpx.Client(verify=True,follow_redirects=False,timeout=7,
            limits=httpx.Limits(max_connections=2,max_keepalive_connections=2,keepalive_expiry=30),
            headers={'User-Agent':'OLFXCopyVPS/managed-network-2'})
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
        return region if region=='us-west-2' else None
    except (OSError,ValueError,AttributeError):return None


def post(token,body,*,region=None,timeout=7,endpoint=None):
    endpoint=ENDPOINT if endpoint is None else endpoint
    headers={'Content-Type':'application/json','x-olfx-agent-token':token}
    if region:
        if region!='us-west-2':raise ValueError('Unsupported route')
        headers['x-region']=region
    try:
        # Per-call headers prevent credential leakage between threads or callers.
        response=_client().post(endpoint,content=json.dumps(body,allow_nan=False).encode('utf-8'),headers=headers,timeout=timeout)
        response.raise_for_status()
        value=response.json()
        if not isinstance(value,dict) or value.get('error'):raise ValueError('Request rejected')
        return value
    except Exception:
        _discard_client()
        # Do not resend: the server may already have accepted the operation.
        raise


def request(token,body,*,timeout=7,endpoint=None):
    endpoint=ENDPOINT if endpoint is None else endpoint
    region=selected_region()
    if getattr(_local,'region_failed',False):region=None
    try:
        if endpoint==ENDPOINT:
            return post(token,body,region=region,timeout=timeout)
        if endpoint!='https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olfx-copy-local-v3':
            raise ValueError('Unsupported endpoint')
        return post(token,body,region=region,timeout=timeout,endpoint=endpoint)
    except (httpx.TransportError,httpx.HTTPStatusError) as exc:
        # Future cycles can use automatic routing. Never replay the failed call.
        if region and (not isinstance(exc,httpx.HTTPStatusError) or exc.response.status_code>=500):
            _local.region_failed=True
        raise


def choose_region(samples):
    auto=samples.get('automatic');near=samples.get('us-west-2')
    if near is not None and (auto is None or near+max(10,auto*.1)<auto):return 'us-west-2'
    return None


def optimize_network(token,probe=post,clock=time.perf_counter,*,endpoint=None):
    options={} if endpoint is None else {'endpoint':endpoint}
    samples={}
    for region,label in [(None,'automatic'),('us-west-2','us-west-2')]:
        try:
            # Exclude the first TLS handshake / cold start from warmed comparisons.
            probe(token,{'action':'agent-ping'},region=region,timeout=3,**options)
            timings=[]
            for _ in range(3):
                start=clock();probe(token,{'action':'agent-ping'},region=region,timeout=3,**options)
                timings.append((clock()-start)*1000)
            samples[label]=statistics.median(timings)
        except Exception:samples[label]=None
    region=choose_region(samples)
    # Local preference only; no broker credentials or tokens are written here.
    atomic_json(ROUTE,{'version':1,'region':region or '',
                      'measured_at':time.time(),'median_ms':{k:round(v) if v is not None else None for k,v in samples.items()}})
    return samples,region


def network_route_loop(token,stop,*,endpoint=None):
    """Probe only; independent of authorization, reporting and the order path."""
    while not stop.is_set():
        try:
            optimize_network(token,endpoint=endpoint)
        except Exception:
            # Keep the previous route on local I/O failure. Requests retain their fallback.
            pass
        stop.wait(6*60*60)
