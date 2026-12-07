"""Loopback-only bridge. The browser retains the Axi session; only report rows cross."""
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import sqlite3
import threading
import time

PORT = 18865
WAKE = threading.Event()

def database(root):
    db = sqlite3.connect(Path(root) / 'browser-bridge.sqlite', timeout=20)
    db.execute('create table if not exists jobs(id text primary key, created real not null, status text not null, config text not null, result text, lease_until real, error text)')
    return db

def schedule(root, config):
    db = database(root)
    try:
        db.execute('begin immediate')
        latest = db.execute('select created,status from jobs order by created desc limit 1').fetchone()
        if latest and (time.time()-latest[0]<300 or latest[1] in ('pending','running','complete')):
            return
        key = hashlib.sha256((str(time.time_ns())+json.dumps(config,sort_keys=True)).encode()).hexdigest()
        db.execute('insert into jobs(id,created,status,config) values(?,?,?,?)',(key,time.time(),'pending',json.dumps(config)))
        db.commit()
    finally:
        db.close()

def cancel(root):
    db=database(root)
    try:
        db.execute("update jobs set status='cancelled',result=null where status in ('pending','running','complete')")
        db.commit()
    finally:
        db.close()

def active(root,key):
    db=database(root)
    try:
        return {'active':bool(db.execute("select 1 from jobs where id=? and status='running'",(key,)).fetchone())}
    finally:
        db.close()


def completed(root):
    db = database(root)
    try:
        return [(key,json.loads(result)) for key,result in db.execute("select id,result from jobs where status='complete' order by created")]
    finally:
        db.close()

def acknowledge(root,key):
    db = database(root)
    try:
        db.execute("update jobs set status='imported',result=null where id=? and status='complete'",(key,))
        db.execute("delete from jobs where status in ('imported','error') and created<?",(time.time()-30*86400,))
        db.commit()
    finally:
        db.close()

def state(root):
    db = database(root)
    try:
        r = db.execute('select status,error from jobs order by created desc limit 1').fetchone()
        return r or ('waiting_browser',None)
    finally:
        db.close()

def poll(root):
    db = database(root)
    try:
        db.execute('begin immediate')
        db.execute("update jobs set status='pending' where status='running' and lease_until<?",(time.time(),))
        r = db.execute("select id,config from jobs where status='pending' order by created limit 1").fetchone()
        if r:
            db.execute("update jobs set status='running',lease_until=? where id=?",(time.time()+7200,r[0]))
        db.commit()
        return {'job':{'id':r[0],**json.loads(r[1])} if r else None}
    finally:
        db.close()

def finish(root, body):
    key = body.get('job_id','')
    if not re.fullmatch('[a-f0-9]{64}',key):
        raise ValueError('Invalid job')
    rows = body.get('rows')
    error = body.get('error')
    allowed_errors = {'session_expired','report_schema_changed','pagination_repeated','pagination_limit','invalid_report_value','axi_http_error','axi_rate_limited','network_error'}
    if error and error not in allowed_errors:
        raise ValueError('Invalid status')
    if not error:
        if body.get('complete') is not True or not isinstance(rows,list) or len(rows)>20000:
            raise ValueError('Incomplete report')
        required={'account_number','order_id','platform','symbol','volume','closed_at','settlement_status','amount','currency'}
        if any(not isinstance(r,dict) or set(r)!=required or r['settlement_status']!='Paid' or r['currency']!='USD' for r in rows):
            raise ValueError('Unexpected report fields')
    db=database(root)
    try:
        changed=db.execute("update jobs set status=?,result=?,error=? where id=? and status='running'",('error' if error else 'complete',None if error else json.dumps(rows),error,key)).rowcount
        if changed!=1:
            raise ValueError('Job not running')
        db.commit()
    finally:
        db.close()
    WAKE.set()
    return {'ok':True}

def start(root,token,port=PORT):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass
        def origin(self):
            origin=self.headers.get('Origin','')
            return origin if re.fullmatch(r'chrome-extension://[a-p]{32}',origin) else None
        def send(self,value,status=200):
            raw=json.dumps(value).encode()
            self.send_response(status)
            self.send_header('Content-Type','application/json')
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Length',str(len(raw)))
            if self.origin():
                self.send_header('Access-Control-Allow-Origin',self.origin())
                self.send_header('Access-Control-Allow-Headers','Content-Type,X-OLFX-Bridge')
                self.send_header('Access-Control-Allow-Methods','POST,OPTIONS')
            self.end_headers()
            self.wfile.write(raw)
        def do_OPTIONS(self):
            self.send({},200 if self.origin() else 403)
        def do_POST(self):
            self.connection.settimeout(10)
            if self.headers.get('Host')!=f'127.0.0.1:{self.server.server_port}' or (self.headers.get('Origin') and not self.origin()) or not hmac.compare_digest(self.headers.get('X-OLFX-Bridge',''),token):
                self.send({'error':'Unauthorized'},403)
                return
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=8_000_000:
                    self.send({'error':'Invalid size'},413)
                    return
                body=json.loads(self.rfile.read(size))
                if not isinstance(body,dict):
                    raise ValueError('Invalid body')
                if self.path=='/poll':
                    result=poll(root)
                elif self.path=='/continue':
                    result=active(root,body.get('job_id',''))
                elif self.path=='/result':
                    result=finish(root,body)
                else:
                    self.send({'error':'Unknown route'},404)
                    return
                self.send(result)
            except (ValueError,TypeError,TimeoutError):
                self.send({'error':'Invalid request'},400)
    server=ThreadingHTTPServer(('127.0.0.1',port),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    return server
