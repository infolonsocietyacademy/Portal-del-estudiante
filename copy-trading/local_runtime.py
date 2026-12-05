"""V3 Windows runtime: one persistent MT5 process per account; background control plane."""
from __future__ import annotations
import argparse
import json
import logging
import multiprocessing as mp
from pathlib import Path
import queue
import signal
import sys
import threading
import time

from copy_bot import Blocked, MT5, Paper, atomic_json, exclusive, snapshot
from copy_vps import logging_setup
from connection_ping import ping_loop
from portal_transport import request as network_request, network_route_loop
from local_execution import LeaseGate, LocalEngine, fence_entries, lease_deadline, observe_closed
from local_store import SQLiteState, connect, encode, flush_closed, metrics_for
from managed_accounts import DATA, account_id, local_config, resolve_group
from windows_job import WindowsChildJob

VERSION = 'local-3'
MAX_TERMINALS = 8
BASE = DATA / 'v3'
LOG = logging.getLogger('olfx.copy.local')


def request(token, body):
    try:
        return network_request(token,body,timeout=7,endpoint='https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olfx-copy-local-v3')
    except Exception as exc:
        raise Blocked('Servicio V3 no disponible o permiso rechazado') from exc


def db_path(group, follower):
    return BASE / (account_id(group['id']) + '.' + group['mode']) / (account_id(follower['account_id']) + '.sqlite')


def pause_paths(identifier):
    return (BASE / 'PAUSA_TOTAL.txt', BASE / ('PAUSA_' + account_id(identifier) + '.txt'))


def gate_for(group, deadline, enabled, master_seen=None):
    gate = LeaseGate(deadline, enabled, pause_paths(group['id']))
    def check():
        gate()
        if master_seen is not None and time.monotonic()-master_seen.value > .5:
            raise Blocked('Master sin lectura local reciente')
    return check


def receiver_main(group, f, deadline, enabled, master_seen, generation, stop, inbox, health):
    logging_setup('v3-receiver-' + f['account_id'])
    cfg = group['settings']
    legacy = DATA / 'states' / (group['id'] + '.' + group['mode'] + '.json')
    gate = gate_for(group, deadline, enabled, master_seen)
    try:
        with exclusive(BASE / 'locks' / (f['account_id'] + '.lock')):
            state = SQLiteState(db_path(group, f), legacy, cfg, group['mode'], f)
            try:
                with MT5(__import__('MetaTrader5'), cfg, f, demo=group['mode']=='demo', before_send=gate) as terminal:
                    broker = terminal if group['mode']=='demo' else Paper(terminal, state.follower(f['id']))
                    engine = LocalEngine(cfg, state, gate, group['mode'])
                    needs_fence = True
                    last_generation = -1
                    while not stop.is_set():
                        try:
                            snap = inbox.get(timeout=.25)
                        except queue.Empty:
                            continue
                        try:
                            data = state.follower(f['id'])
                            if generation.value != last_generation:
                                needs_fence = True
                                last_generation = generation.value
                            # A pause/gap fences all new positions, but keeps existing copy mappings.
                            try:
                                gate()
                            except Blocked:
                                needs_fence = True
                                health.value = 2
                                observe_closed(data, broker, state)
                                continue
                            if time.time()-snap['time'] > cfg['max_snapshot_age_seconds']:
                                needs_fence = True
                                health.value = 3
                                continue
                            if needs_fence:
                                fence_entries(data, snap, state.save)
                                needs_fence = False
                            engine.sync(f, snap, broker)
                            health.value = 3 if data['pending'] else 1
                        except Exception as exc:
                            health.value = 3
                            LOG.error('Receptora bloqueada: %s', type(exc).__name__)
                            if not state.follower(f['id'])['pending']:
                                try:
                                    terminal.verify()
                                except Blocked:
                                    return
                            # A broken connection is reopened only by a supervised process restart.
                            # A durable pending intent is deliberately NOT cleared on restart.
            finally:
                state.close()
    except Exception as exc:
        health.value = 3
        LOG.error('No se pudo preparar la receptora: %s', type(exc).__name__)


def master_main(group, deadline, enabled, master_seen, stop, queues, health):
    logging_setup('v3-master-' + group['id'])
    cfg = group['settings']
    previous, events, last_read, last_publish = None, {}, None, 0
    try:
        with MT5(__import__('MetaTrader5'), cfg, cfg['master']) as terminal:
            while not stop.is_set():
                started = time.perf_counter()
                snap = snapshot(terminal, cfg)
                detected = time.perf_counter()
                if detected-started>.5:
                    raise Blocked('La lectura Master tardó más de 500 ms; se requiere recuperación')
                master_seen.value = time.monotonic()
                # Includes volume, SL, TP and identifier. Unchanged polls do not replace event clocks.
                fields=('identifier','ticket','symbol','type','volume','sl','tp','time_msc','time_update_msc','price_open')
                positions = {str(p['identifier']): {key:p[key] for key in fields if key in p} for p in snap['positions']}
                fingerprint = encode(positions)
                gap = (detected-last_read)*1000 if last_read is not None else None
                old = json.loads(previous) if previous is not None else {}
                for key in old.keys() | positions.keys():
                    if old.get(key) != positions.get(key):
                        p = positions.get(key)
                        stamp = (p.get('time_update_msc') or (p.get('time_msc') if key not in old else None)) if p else None
                        estimate = (snap['time']-stamp/1000)*1000 if stamp else None
                        events[key] = {'detected_mono': detected,
                                       'master_detection': estimate if estimate is not None and estimate>=0 else None,
                                       'detection_window': gap}
                snap.update(detected_mono=detected, event_times=dict(events), detection_window=gap)
                if fingerprint != previous or detected-last_publish >= .25:
                    for inbox in queues:
                        try:
                            inbox.put_nowait(snap)
                        except queue.Full as exc:
                            enabled.clear()
                            raise Blocked('Cola local llena; se pausa para no perder eventos') from exc
                    previous, last_publish = fingerprint, detected
                last_read = detected
                health.value = 1
                stop.wait(max(0, .01-(time.perf_counter()-started)))
    except Exception as exc:
        health.value = 3
        enabled.clear()
        LOG.error('Master detenida: %s', type(exc).__name__)


class GroupRunner:
    def __init__(self, group, ctx, job):
        self.group, self.ctx, self.job = group, ctx, job
        self.deadline, self.enabled, self.stop = ctx.Value('d', 0), ctx.Event(), ctx.Event()
        self.master_seen = ctx.Value('d', 0)
        self.generation = ctx.Value('i', 0)
        self.children, self.followers, self.queues = [], {}, []
        try:
            for f in group['settings']['followers']:
                if not f['enabled']:
                    continue
                inbox, health = ctx.Queue(maxsize=128), ctx.Value('i', 0)
                self.queues.append(inbox)
                args = (group, f, self.deadline, self.enabled, self.master_seen, self.generation, self.stop, inbox, health)
                p = ctx.Process(target=receiver_main, args=args, name='OLFX-receiver')
                p.start(); self.children.append(p); job.add(p)
                self.followers[f['id']] = (p, health)
            self.master_health = ctx.Value('i', 0)
            p = ctx.Process(target=master_main, args=(group, self.deadline, self.enabled, self.master_seen, self.stop, self.queues, self.master_health), name='OLFX-master')
            p.start(); self.children.append(p); job.add(p)
        except Exception:
            self.close()
            raise

    def grant(self, result, started):
        if not self.enabled.is_set() or time.monotonic()>=self.deadline.value:
            self.generation.value += 1
        self.deadline.value = lease_deadline(result, self.group['revision'], started, time.monotonic())
        if not self.group['paused']:
            self.enabled.set()

    def statuses(self):
        result = {}
        master_stale = self.master_seen.value>0 and time.monotonic()-self.master_seen.value>.5
        for f in self.group['settings']['followers']:
            pair = self.followers.get(f['id'])
            if not pair:
                result[f['id']] = 'paused'
            elif pair[0].exitcode is not None or pair[1].value == 3 or self.master_health.value == 3 or master_stale:
                result[f['id']] = 'error'
            else:
                result[f['id']] = {0:'preparing',1:'ok',2:'paused'}.get(pair[1].value, 'error')
        return result

    def close(self):
        self.enabled.clear(); self.stop.set()
        # Wait for any in-flight broker call to return. Forced exits preserve uncertain intents.
        for p in self.children:
            p.join(timeout=12)
            if p.is_alive():
                p.terminate(); p.join(timeout=3)
            if p.is_alive():
                raise Blocked('Proceso anterior no terminó; no se inicia otro')
        for inbox in self.queues:
            inbox.cancel_join_thread(); inbox.close()


def presence_loop(token, stop, worker_count):
    """Status reporting never runs ahead of lease renewals on the control thread."""
    while not stop.is_set():
        try:
            request(token, {'action':'agent-presence','worker_count':worker_count(),'version':VERSION})
        except Exception as exc:
            LOG.warning('Presencia remota pendiente: %s', type(exc).__name__)
        stop.wait(3)


def control_loop(stop):
    """All Supabase work is here, separate from MT5 execution processes."""
    local = local_config(); token = local['agent_token']
    ctx = mp.get_context('spawn')
    runners, retry = {}, {}
    presence_stop = threading.Event()
    presence = threading.Thread(target=presence_loop, args=(token,presence_stop,lambda:len(runners)),daemon=True,name='olfx-presence')
    with WindowsChildJob() as job:
        presence.start()
        try:
            while not stop.is_set():
                try:
                    roster = request(token, {'action':'agent-roster'})['groups']
                    admitted=[]; used=0
                    for item in roster:
                        needed=item.get('terminal_count',21)
                        if type(needed) is int and 1<=needed<=21 and used+needed<=MAX_TERMINALS:
                            admitted.append(item); used+=needed
                    wanted = {g['id'] for g in admitted}
                    for gid in set(runners)-wanted:
                        runners.pop(gid).close()
                    for item in admitted:
                        gid = account_id(item['id'])
                        current = runners.get(gid)
                        try:
                            started = time.monotonic()
                            # Lease endpoint checks accounts, current membership, pairing and revision.
                            result = request(token, {'action':'agent-local-lease','group_id':gid})
                            source = result['group']
                            if source['mode'] not in ('paper','demo'):
                                raise Blocked('Ejecución real deshabilitada en V3')
                            master_hung = current and current.master_seen.value>0 and time.monotonic()-current.master_seen.value>10
                            changed = current and (current.group['revision'] != source['revision'] or any(p.exitcode is not None for p in current.children) or master_hung)
                            if changed:
                                current.close(); del runners[gid]; current = None
                            if not current:
                                if time.monotonic() < retry.get(gid,0):
                                    continue
                                retry[gid] = time.monotonic()+10
                                group = resolve_group(source, result['accounts'], local)
                                group['settings'].update(poll_seconds=.01, max_snapshot_age_seconds=.5)
                                # No durable state is reset on revision or mode changes.
                                current = GroupRunner(group, ctx, job); runners[gid] = current
                            current.group['paused'] = source['paused']
                            if source['paused']:
                                current.enabled.clear()
                            else:
                                current.grant(result, started)
                            statuses = current.statuses()
                            phase = 'paused' if source['paused'] else 'error' if any(v not in ('ok','paused') for v in statuses.values()) or not current.enabled.is_set() or time.monotonic()>=current.deadline.value else source['mode']
                            atomic_json(BASE/'health'/(gid+'.json'), {'time':time.time(),'revision':source['revision'],'followers':statuses,'state':phase})
                        except Exception as exc:
                            # Explicit auth/revision errors revoke immediately; network loss uses only
                            # the remaining in-memory TTL, never an offline extension.
                            cause = exc.__cause__
                            status = getattr(getattr(cause,'response',None),'status_code',None)
                            if current and (status in (401,403,409) or cause is None):
                                current.enabled.clear()
                            LOG.warning('Renovación local pendiente: %s', type(exc).__name__)
                    atomic_json(BASE/'service.json', {'version':VERSION,'time':time.time(),'groups':len(runners),'live_enabled':False})
                except Exception as exc:
                    LOG.warning('Control remoto no disponible: %s; los permisos caducan en 15 s', type(exc).__name__)
                    cause = exc.__cause__
                    if getattr(getattr(cause,'response',None),'status_code',None) in (401,403):
                        for runner in runners.values():
                            runner.enabled.clear()
                stop.wait(3)
        finally:
            presence_stop.set()
            presence.join(timeout=1)
            for runner in runners.values():
                runner.close()


def telemetry_loop(stop):
    local = local_config(); token = local['agent_token']
    while not stop.is_set():
        try:
            roster = request(token, {'action':'agent-roster'})['groups']
            # Drain every durable mode/account spool, including a receiver removed from current settings.
            for path in BASE.glob('*/*.sqlite'):
                gid,mode=path.parent.name.rsplit('.',1)
                try:
                    flush_closed(path,token,account_id(gid),account_id(path.stem),mode,request)
                except Exception as exc:
                    LOG.warning('Historial local pendiente: %s',type(exc).__name__)
            for item in roster[:8]:
                result = request(token, {'action':'agent-group','group_id':item['id']})
                source = result['group']; statuses = {}; measurements = {}
                for f in source['settings']['followers']:
                    path = db_path(source, f)
                    if path.exists():
                        measurements[f['id']] = metrics_for(path)
                    statuses[f['id']] = 'paused'
                # Health reads contain no credentials and are published by the supervisor.
                health_file = BASE/'health'/(item['id']+'.json')
                if health_file.exists():
                    health = json.loads(health_file.read_text())
                    if time.time()-health.get('time',0) < 15 and health.get('revision')==source['revision']:
                        statuses = health['followers']
                valid_health = health_file.exists() and time.time()-health.get('time',0)<10 and health.get('revision')==source['revision']
                phase = health['state'] if valid_health else 'error'
                started = time.perf_counter()
                try:
                    request(token, {'action':'agent-local-heartbeat','group_id':source['id'],'revision':source['revision'],
                                    'state':phase,'followers':statuses,'latency':{'mode':source['mode'],'receivers':measurements}})
                finally:
                    elapsed = (time.perf_counter()-started)*1000
                    for f in source['settings']['followers']:
                        path = db_path(source,f)
                        if path.exists():
                            db = connect(path)
                            with db:
                                db.execute('INSERT INTO samples(metric,ms,at) VALUES(?,?,?)',('supabase',elapsed,time.time()))
                                db.execute("DELETE FROM samples WHERE metric='supabase' AND id NOT IN (SELECT id FROM samples WHERE metric='supabase' ORDER BY id DESC LIMIT 256)")
                            db.close()
        except Exception as exc:
            LOG.warning('Sincronización pendiente conservada: %s',type(exc).__name__)
        stop.wait(5)


def start_background_monitors(local, stop):
    monitors=(
        threading.Thread(target=telemetry_loop,args=(stop,),daemon=True,name='olfx-history'),
        threading.Thread(target=ping_loop,args=(local['agent_token'],request,stop),daemon=True,name='olfx-connection'),
        threading.Thread(target=network_route_loop,args=(local['agent_token'],stop),
                         kwargs={'endpoint':'https://xanhhfashgkyrvphprts.supabase.co/functions/v1/olfx-copy-local-v3'},
                         daemon=True,name='olfx-network-route'),
    )
    for monitor in monitors:
        monitor.start()
    return monitors


def main():
    parser = argparse.ArgumentParser(description='OLFX Copy Engine V3 — local, simulación/demo')
    parser.add_argument('--pause', action='store_true'); parser.add_argument('--resume-local',action='store_true')
    parser.add_argument('--inspect',action='store_true'); parser.add_argument('--authorize-demo',action='store_true')
    args = parser.parse_args()
    BASE.mkdir(parents=True,exist_ok=True)
    if args.pause:
        atomic_json(BASE/'PAUSA_TOTAL.txt',{'time':time.time()}); print('Pausa local aplicada. Un envío ya iniciado puede terminar.'); return
    if args.resume_local:
        (BASE/'PAUSA_TOTAL.txt').unlink(missing_ok=True); print('Pausa local retirada; aún requiere permiso vigente del portal.'); return
    if args.inspect:
        for path in BASE.glob('*/*.sqlite'):
            db=connect(path)
            uncertain=db.execute("SELECT count(*) FROM journal WHERE status='uncertain'").fetchone()[0]
            pending=db.execute('SELECT count(*) FROM journal WHERE ready=1 AND uploaded=0').fetchone()[0]
            print(path.name, 'inciertos=',uncertain,'pendientes de sincronizar=',pending)
            print(json.dumps(metrics_for(path),ensure_ascii=False)); db.close()
        return
    if args.authorize_demo:
        from managed_accounts import authorize_demo
        authorize_demo(); return
    if sys.platform!='win32':
        raise Blocked('La ejecución MT5 requiere Windows; las simulaciones son multiplataforma')
    local = local_config(); logging_setup('v3-service')
    if sys.stderr is not None:
        logging.getLogger().addHandler(logging.StreamHandler())
    # Routine HTTP responses are not copier activity or latency measurements.
    # Keep transport warnings/errors visible; SQLite measurements are unaffected.
    logging.getLogger('httpx').setLevel(logging.WARNING)
    logging.getLogger('httpcore').setLevel(logging.WARNING)
    stop=threading.Event()
    signal.signal(signal.SIGINT,lambda *_:stop.set()); signal.signal(signal.SIGTERM,lambda *_:stop.set())
    with exclusive(DATA/'managed-service.lock'):
        LOG.info('V3 LOCAL: simulación/demo. Ejecución real bloqueada. Permisos: máximo 15 s.')
        start_background_monitors(local, stop)
        control_loop(stop)


if __name__=='__main__':
    mp.freeze_support()
    try:
        main()
    except Exception as exc:
        print('ERROR V3:', str(exc) if isinstance(exc,Blocked) else type(exc).__name__)
        if sys.stdin.isatty():
            input('La consola permanece abierta. Pulsa Enter para cerrar...')
        sys.exit(1)
