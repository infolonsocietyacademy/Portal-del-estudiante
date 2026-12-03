"""Persistent VPS supervisor + isolated per-group MT5 workers. Paper/demo only."""
from __future__ import annotations
import argparse
import json
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import signal
import subprocess
import sys
import time
import threading
from copy_bot import Blocked, MT5, State, atomic_json, exclusive
from managed_accounts import DATA, DemoAuthorizationRequired, account_id, local_config, resolve_group
from connection_ping import ping_loop
from portal_transport import request as network_request, optimize_network, maintain_route
from portal_agent import cycle
from windows_job import WindowsChildJob

ENDPOINT='https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olfx-copy-control'
VERSION='managed-1'
LOG=logging.getLogger('olfx.copy.vps')
MAX_WORKERS=8


def request(token, body):
    try:
        return network_request(token,body,timeout=7)
    except Exception as exc:
        raise Blocked('Servicio sin conexión o acceso revocado; ciclo detenido') from exc


def logging_setup(name):
    logs=DATA/'logs';logs.mkdir(parents=True,exist_ok=True)
    handler=RotatingFileHandler(logs/(name+'.log'),maxBytes=2_000_000,backupCount=3,encoding='utf-8')
    handler.setFormatter(logging.Formatter('%(asctime)s %(levelname)s %(message)s'))
    logging.getLogger().setLevel(logging.INFO)
    logging.getLogger().addHandler(handler)


def worker(identifier):
    identifier=account_id(identifier)
    logging_setup('group-'+identifier)
    local=local_config();token=local['agent_token']
    health=DATA/'health'/(identifier+'.json')
    validated=None
    with exclusive(DATA/'locks'/(identifier+'.lock')):
        while True:
            source=None
            atomic_json(health,{'time':time.time(),'phase':'checking'})
            try:
                result=request(token,{'action':'agent-group','group_id':identifier})
                source=result['group']
                group=resolve_group(source,result['accounts'],local)
                cfg=group['settings']
                statuses={f['id']:'paused' for f in cfg['followers']}
                def report(phase):
                    atomic_json(health,{'time':time.time(),'phase':phase})
                    request(token,{'action':'agent-managed-heartbeat','group_id':identifier,'revision':source['revision'],'state':phase,'followers':statuses})
                if validated != (source['revision'],source['mode']):
                    statuses={f['id']:'preparing' if f['enabled'] else 'paused' for f in cfg['followers']}
                    report('error')
                    with MT5(__import__('MetaTrader5'),cfg,cfg['master']):
                        pass
                    for f in cfg['followers']:
                        if f['enabled']:
                            with MT5(__import__('MetaTrader5'),cfg,f,demo=source['mode']=='demo'):
                                pass
                            statuses[f['id']]='paused'
                            report('error')
                    validated=(source['revision'],source['mode'])
                state=State(DATA/'states'/(identifier+'.'+source['mode']+'.json'),cfg,source['mode'])
                def gate():
                    request(token,{'action':'agent-permit','group_id':identifier,'revision':source['revision']})
                    atomic_json(health,{'time':time.time(),'phase':'working'})
                if not source['paused']:
                    statuses=cycle(group,__import__('MetaTrader5'),state,gate)
                else:
                    statuses={f['id']:'paused' for f in cfg['followers']}
                report('paused' if source['paused'] else 'error' if any(s not in ('ok','paused','blocked') for s in statuses.values()) else source['mode'])
            except Exception as exc:
                LOG.warning('Grupo detenido: %s',type(exc).__name__)
                validated=None
                if source:
                    status='authorization_required' if isinstance(exc,DemoAuthorizationRequired) else 'error'
                    try:
                        request(token,{'action':'agent-managed-heartbeat','group_id':identifier,'revision':source['revision'],'state':'error',
                                       'followers':{f['id']:status if f['enabled'] else 'paused' for f in source['settings']['followers']}})
                    except Blocked:
                        pass
            time.sleep(2 if source and not source['paused'] else 5)


def stop_child(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill();process.wait(timeout=5)


def supervisor():
    if sys.platform!='win32':
        raise Blocked('El servicio MT5 necesita Windows')
    local=local_config();token=local['agent_token']
    logging_setup('service')
    logging.getLogger().addHandler(logging.StreamHandler())
    children={};attempts={};stopping=False
    def stop(*_):
        nonlocal stopping
        stopping=True
    signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
    with exclusive(DATA/'managed-service.lock'), WindowsChildJob() as job:
        LOG.info('OLFX Copy VPS conectado al supervisor; simulación/demo, hasta %s grupos simultáneos.',MAX_WORKERS)
        ping_stop=threading.Event()
        threading.Thread(target=ping_loop,args=(token,request,ping_stop),daemon=True,name='olfx-connection').start()
        threading.Thread(target=maintain_route,args=(token,ping_stop),daemon=True,name='olfx-route').start()
        try:
            while not stopping:
                try:
                    # Presence works even before the first group has been saved.
                    request(token,{'action':'agent-presence','worker_count':sum(p.poll() is None for p,_ in children.values())})
                    roster=request(token,{'action':'agent-roster'})['groups']
                    wanted={account_id(g['id']) for g in roster[:MAX_WORKERS]}
                    for identifier,(process,started) in list(children.items()):
                        if identifier not in wanted:
                            stop_child(process);del children[identifier];continue
                        health=DATA/'health'/(identifier+'.json')
                        try:
                            last=json.loads(health.read_text())['time']
                        except (OSError,ValueError,KeyError):
                            last=started
                        # Initialization can take longer than a normal copy cycle.
                        if time.time()-max(last,started)>300:
                            LOG.warning('Reiniciando grupo que dejó de responder: %s',identifier)
                            stop_child(process)
                    for identifier in wanted:
                        previous=children.get(identifier)
                        if previous and previous[0].poll() is None:
                            continue
                        now=time.time();count,next_try=attempts.get(identifier,(0,0))
                        if now<next_try:
                            continue
                        if previous:
                            count=min(count+1,5)
                        attempts[identifier]=(count,now+min(30,2**count))
                        process=subprocess.Popen([sys.executable,str(Path(__file__).resolve()),'--group',identifier],
                                                 stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                                                 creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0),cwd=Path(__file__).resolve().parent)
                        job.add(process)
                        children[identifier]=(process,now)
                    atomic_json(DATA/'service-status.json',{'version':VERSION,'last_contact':time.time(),'workers':len(children),'queued':max(0,len(roster)-MAX_WORKERS)})
                except Exception as exc:
                    LOG.warning('Reintentando conexión del servicio: %s',type(exc).__name__)
                    # A known network/authorization failure never leaves workers placing orders.
                    for process,_ in children.values():
                        stop_child(process)
                    children.clear()
                for _ in range(5):
                    if stopping:break
                    time.sleep(1)
        finally:
            ping_stop.set()
            for process,_ in children.values():stop_child(process)


def main():
    parser=argparse.ArgumentParser(description='OLFX Copy VPS - conexiones administradas')
    parser.add_argument('--optimize-network',action='store_true');parser.add_argument('--group');parser.add_argument('--diagnostic',action='store_true')
    args=parser.parse_args()
    if args.optimize_network:
        samples,region=optimize_network(local_config()['agent_token'])
        for label,name in [('automatic','Ruta automática'),('us-east-1','Ruta costa este'),('us-west-2','Ruta junto al servidor')]:
            value=samples[label]
            print(name+': '+(str(round(value))+' ms' if value is not None else 'no disponible'))
        print('Ruta seleccionada: '+({'us-east-1':'costa este','us-west-2':'junto al servidor'}.get(region,'automática')))
    elif args.diagnostic:
        local=local_config()
        request(local['agent_token'],{'action':'agent-presence','worker_count':0})
        print('OK: vinculación original, MT5 y servidor de copia. No se muestran credenciales.')
    elif args.group:
        worker(args.group)
    else:
        supervisor()


if __name__=='__main__':
    try:main()
    except KeyboardInterrupt:pass
    except Exception as exc:
        print(str(exc) if isinstance(exc,Blocked) else 'El servicio no pudo iniciar. Revisa el diagnóstico local.')
        sys.exit(1)
