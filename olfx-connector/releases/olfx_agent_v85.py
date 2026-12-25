"""OLFX Connect V8.5 candidate - Enterprise Adaptive Resource Engine, single-terminal AXI."""
from __future__ import annotations
import argparse
import ctypes
import hashlib
import json
import multiprocessing as mp
import os
import queue
import sqlite3
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import olfx_agent_v5_core as core
import olfx_release_control as release_control
from olfx_release_control import EXIT_UPDATE

VERSION = '20261210-parallel-v6'
core.AGENT_VERSION = VERSION
HOME = core.HOME
MAX_WORKERS = 1
POLL_SECONDS = .25
BUSY_POLL_SECONDS = 30.0
SMART_VERSION = "8.1"  # wire protocol stays compatible with API V37
RELEASE = "8.5"
RELEASE_SEQUENCE = 4
DELTA_TTL_SECONDS = 300
CACHE_MAINTENANCE_SECONDS = 900
CACHE_SCOPE_TTL_SECONDS = 86400
BUILD = "AXI-V78"
AXI_TERMINAL = None
CACHE_LOOKUP_CHUNK = 250


class _MemoryStatus(ctypes.Structure):
    _fields_ = [('length', ctypes.c_uint32), ('load', ctypes.c_uint32),
                ('total_physical', ctypes.c_uint64), ('available_physical', ctypes.c_uint64),
                ('total_page', ctypes.c_uint64), ('available_page', ctypes.c_uint64),
                ('total_virtual', ctypes.c_uint64), ('available_virtual', ctypes.c_uint64),
                ('available_extended_virtual', ctypes.c_uint64)]


def physical_memory_snapshot():
    """Windows physical RAM and available commit, in MiB; no memory trimming."""
    if os.name != 'nt':
        return None
    try:
        status = _MemoryStatus()
        status.length = ctypes.sizeof(status)
        if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return None
        if not status.total_physical or status.available_physical > status.total_physical:
            return None
        return (100.0 * (status.total_physical-status.available_physical)/status.total_physical,
                status.available_physical / 1048576, status.available_page / 1048576)
    except (AttributeError, OSError, ValueError):
        return None


def physical_memory_percent():
    sample = physical_memory_snapshot()
    return sample[0] if sample else None


class AdaptiveCadence:
    """Bound background work; preserve leased jobs, history and authenticated heartbeat."""
    MODES = ('fast', 'normal', 'adaptive', 'protect', 'critical')
    THRESHOLDS = (46, 61, 76, 90)
    def __init__(self, measure=physical_memory_snapshot, clock=time.monotonic):
        self.measure, self.clock = measure, clock
        self.mode = 'normal'
        self.next_sample = float('-inf')
        self.empty_streak = 0

    def refresh(self):
        now = self.clock()
        if now < self.next_sample:
            return self.mode
        self.next_sample = now + 5
        try:
            sample = self.measure()
            # Retain compatibility with percentage-only test/diagnostic callers.
            if isinstance(sample, (int, float)):
                used, available, commit = float(sample), float('inf'), float('inf')
            else:
                used, available, commit = sample if sample is not None else (None, 0, 0)
            valid = used is not None and 0 <= used <= 100 and available >= 0 and commit >= 0
        except (OSError, ValueError, TypeError, OverflowError):
            valid = False
        previous = self.mode
        if valid:
            severity = sum(used >= edge for edge in self.THRESHOLDS)
            previous_level = self.MODES.index(previous)
            # Require 3 percentage points of recovery before leaving a pressure tier.
            if previous_level and used >= self.THRESHOLDS[previous_level-1]-3:
                severity = max(severity, previous_level)
            # Absolute headroom matters even on a small host or with low commit.
            if available < 512 or commit < 512:
                severity = 4
            elif available < 768 or commit < 768:
                severity = max(severity, 3)
            if previous == 'critical' and (available < 768 or commit < 768):
                severity = 4
            self.mode = self.MODES[severity]
        elif previous not in ('protect', 'critical'):
            self.mode = 'normal'
        if previous != self.mode:
            detail = f'RAM {used:.1f}%' if valid else 'RAM unknown'
            if valid and available != float('inf'):
                detail += f' disponible {available:.0f} MiB commit {commit:.0f} MiB'
            print('ADAPTIVE V8.5: '+self.mode+' '+detail, flush=True)
        return self.mode

    def admit(self, busy=False):
        return not busy and self.refresh() != 'critical'

    def idle_interval(self, had_work):
        self.empty_streak = 0 if had_work else min(3, self.empty_streak+1)
        return {'fast':(1,2,3,5), 'normal':(2,3,4,5),
                'adaptive':(3,4,5,7), 'protect':(5,7,9,12),
                'critical':(10,10,10,10)}[self.refresh()][self.empty_streak]

    def watch_intervals(self, active):
        mode = self.refresh()
        if mode == 'critical':
            return (10, 30, 30)
        if mode == 'protect':
            return (5, 15, 20)
        if mode == 'adaptive':
            return (3, 8, 12)
        if mode == 'fast' and active:
            return (1, 5, 3)
        return (2, 5, 10)

    def signal_cooldown(self):
        return {'fast':10, 'normal':10, 'adaptive':15,
                'protect':25, 'critical':30}[self.refresh()]

    def signal_interval(self):
        return {'fast':1, 'normal':1, 'adaptive':2,
                'protect':4, 'critical':10}[self.refresh()]

    def secondary_allowed(self):
        return self.refresh() not in ('protect', 'critical')


class _ProcessMemory(ctypes.Structure):
    _fields_ = [('cb', ctypes.c_uint32), ('faults', ctypes.c_uint32)] + [
        (name, ctypes.c_size_t) for name in ('peak_working', 'working', 'peak_paged',
        'paged', 'peak_nonpaged', 'nonpaged', 'pagefile', 'peak_pagefile', 'private_usage')]


def process_memory_mib():
    """Read only the current process working set and private allocation."""
    if os.name != 'nt':
        return None
    try:
        counters = _ProcessMemory()
        counters.cb = ctypes.sizeof(counters)
        current = ctypes.windll.kernel32.GetCurrentProcess
        current.restype = ctypes.c_void_p
        read = ctypes.windll.psapi.GetProcessMemoryInfo
        read.argtypes = (ctypes.c_void_p, ctypes.POINTER(_ProcessMemory), ctypes.c_uint32)
        read.restype = ctypes.c_int
        if not read(current(), ctypes.byref(counters), counters.cb):
            return None
        return counters.working / 1048576, counters.private_usage / 1048576
    except (AttributeError, OSError, ValueError, TypeError):
        return None


class ProcessMemoryTrend:
    """Report sustained growth as a diagnostic, never treat it as a proven leak."""
    def __init__(self, label, measure=process_memory_mib, clock=time.monotonic):
        self.label, self.measure, self.clock = label, measure, clock
        self.next_sample = float('-inf')
        self.samples = []
        self.last_warning = float('-inf')

    def sample(self):
        now = self.clock()
        if now < self.next_sample:
            return False
        self.next_sample = now + 60
        try:
            reading = self.measure()
            if reading is None:
                self.samples.clear()
                return False
            working, private = reading
            if not (0 <= working < float('inf') and 0 <= private < float('inf')):
                self.samples.clear()
                return False
        except (OSError, TypeError, ValueError):
            self.samples.clear()
            return False
        self.samples.append((now, private))
        self.samples = self.samples[-6:]
        print(f'RESOURCE V8.5 {self.label}: working={working:.0f} MiB private={private:.0f} MiB', flush=True)
        if len(self.samples) < 6 or now-self.last_warning < 900:
            return False
        if not 300 <= now-self.samples[0][0] <= 420:
            return False
        if private-self.samples[0][1] >= 128 and all(b[1] >= a[1] for a,b in zip(self.samples,self.samples[1:])):
            self.last_warning = now
            print('RESOURCE V8.5 '+self.label+': crecimiento sostenido; revisar, no confirma fuga.', flush=True)
            return True
        return False


def configured_axi_path(cfg):
    expected = (Path(os.environ.get('ProgramFiles', r'C:\Program Files')) / 'Axi MetaTrader 5 Terminal' / 'terminal64.exe').resolve(strict=True)
    path = Path(cfg['mt5_path']).resolve(strict=True)
    if path != expected or not path.is_file() or path.is_relative_to(HOME.resolve()):
        raise RuntimeError('Solo se admite la instalacion oficial Axi MetaTrader 5 Terminal; ruta rechazada.')
    return path


def axi_config():
    global AXI_TERMINAL
    cfg = core.config()
    AXI_TERMINAL = configured_axi_path(cfg)
    return {**cfg, 'mt5_path': str(AXI_TERMINAL)}

# V5 reconciliation and broker/account identity checks remain authoritative.

class AxiUnavailable(RuntimeError):
    pass


class OfficialAxiMT5:
    """Bind only to the installed Axi executable. Never launch a clone or use auto discovery."""
    def __init__(self, mt5, path: Path):
        self.mt5 = mt5
        self.path = path.resolve(strict=True)
        if self.path != AXI_TERMINAL:
            raise AxiUnavailable('Ruta no autorizada')
        self.reused = False

    def _terminal(self):
        terminal = self.mt5.terminal_info()
        if terminal is None:
            return None
        if Path(str(terminal.path)).resolve() != self.path.parent:
            raise AxiUnavailable('IPC conectado a un terminal ajeno a Axi; no se enviaran credenciales')
        return terminal

    def _matches(self, login, server):
        t = self._terminal()
        account = self.mt5.account_info() if t is not None else None
        return bool(t is not None and t.connected and account is not None and str(account.login) == str(login) and str(account.server).casefold() == str(server).casefold())

    def _error_code(self):
        try:
            return str(int(self.mt5.last_error()[0]))
        except Exception:
            return 'desconocido'

    def initialize(self, path, *, login, password, server, timeout, portable=False):
        self.reused = False
        if Path(path).resolve(strict=True) != self.path or portable or not str(server).casefold().startswith('axi-'):
            raise AxiUnavailable('Solo se admite AXI oficial, modo normal')
        last = None
        for attempt in range(2):
            try:
                if self._matches(login, server):
                    self.reused = True
                    return True
                # Keep verified IPC attached when switching accounts: avoid opening another process.
                if self._terminal() is None:
                    # Use the original working V5 connection method, with an explicitly
                    # validated Axi path and login. Never call initialize() without a path.
                    self.mt5.shutdown()
                    if not self.mt5.initialize(str(self.path), login=int(login), password=password, server=server, timeout=60000, portable=False):
                        raise AxiUnavailable('AXI IPC/login no disponible; codigo '+self._error_code())
                    if self._terminal() is None:
                        raise AxiUnavailable('No se pudo verificar la ruta AXI despues de conectar')
                elif not self.mt5.login(int(login), password=password, server=server, timeout=45000):
                    raise AxiUnavailable('AXI no confirmo login; codigo '+self._error_code())
                deadline = time.monotonic() + 15
                while not self._matches(login, server):
                    if time.monotonic() >= deadline:
                        raise AxiUnavailable('AXI no confirmo identidad de la cuenta')
                    time.sleep(.5)
                print('AXI IPC verificado; cuenta ****'+str(login)[-4:]+' · '+str(server), flush=True)
                return True
            except AxiUnavailable as exc:
                last = exc
                self.mt5.shutdown()
                # A foreign terminal is never a candidate for retry or credential use.
                if 'ajeno' in str(exc):
                    raise
                if attempt == 0:
                    time.sleep(2)
        raise last or AxiUnavailable('AXI no disponible')

    def account_info(self):
        return self.mt5.account_info() if self._terminal() is not None else None

    def history_deals_get(self, *args):
        if self._terminal() is None:
            raise AxiUnavailable('AXI no disponible durante lectura')
        return self.mt5.history_deals_get(*args)

    def terminal_info(self):
        return self._terminal()

    def positions_get(self):
        if self._terminal() is None:
            raise AxiUnavailable('AXI no disponible durante lectura')
        return self.mt5.positions_get()

    def shutdown(self):
        # Keep the normal installed terminal open. Disconnect IPC only on worker exit/error.
        pass

def stable_incremental(mt5, login, server, start):
    reused = isinstance(mt5, OfficialAxiMT5) and mt5.reused
    previous = None
    for attempt in range(4):
        core.verified_account(mt5, login, server)
        history = mt5.history_deals_get(start, datetime.now(timezone.utc))
        account = core.verified_account(mt5, login, server)
        if history is not None:
            raw = core.deals_payload(history)
            signature = frozenset((d['deal_id'],d['occurred_at'],d['profit'],d['commission'],d['swap'],d['fee']) for d in raw)
            if signature == previous and (raw or reused):
                return raw, account
            previous = signature
        else:
            previous = None
        if attempt < 3:
            time.sleep(.65 if reused else 2)
    # A recently switched account with an empty recent window must reconcile history.
    return None

def warm_complete(mt5, login, server):
    previous = None
    # Never certify empty history for a funded account. Give a cold terminal time to load.
    delays = (2, 3, 5, 8, 12, 15, 15)
    for attempt in range(len(delays) + 1):
        core.verified_account(mt5, login, server)
        history = mt5.history_deals_get(core.HISTORY_START, datetime.now(timezone.utc))
        account = core.verified_account(mt5, login, server)
        if history is not None:
            raw = core.deals_payload(history)
            signature = frozenset((d['deal_id'], d['occurred_at'], d['profit'], d['commission'], d['swap'], d['fee']) for d in raw)
            if raw and signature == previous:
                return raw, account
            if attempt == len(delays) and not raw and not history and float(account.balance) == 0 and float(account.equity) == 0:
                return [], account
            previous = signature
        else:
            previous = None
        if attempt < len(delays):
            if attempt in (1,4):
                print('AXI: esperando carga del historial de ****'+str(login)[-4:], flush=True)
            time.sleep(delays[attempt])
    raise RuntimeError('AXI oficial: historial completo no disponible tras espera; datos anteriores conservados')

ORIGINAL_INCREMENTAL = core.read_incremental_history


def smart_db():
    db = sqlite3.connect(HOME / 'smart_sync_v81.sqlite3', timeout=5)
    db.execute('PRAGMA busy_timeout=5000')
    db.execute('CREATE TABLE IF NOT EXISTS pending (account_id TEXT PRIMARY KEY, created REAL NOT NULL)')
    return db


def smart_mark(account_id):
    db = smart_db()
    try:
        with db:
            db.execute('INSERT OR IGNORE INTO pending VALUES (?,?)', (account_id, time.time()))
    finally:
        db.close()


def smart_done(account_id):
    db = smart_db()
    try:
        with db:
            db.execute('DELETE FROM pending WHERE account_id=?', (account_id,))
    finally:
        db.close()


def next_smart_pending(last_signal, now, cooldown):
    # Stream rows instead of accumulating the outbox in memory. Do not starve
    # later pending accounts just because earlier ones are in cooldown.
    db = smart_db()
    try:
        for (account_id,) in db.execute('SELECT account_id FROM pending ORDER BY created'):
            if now-last_signal.get(account_id,-1e9) >= cooldown:
                return account_id
        return None
    finally:
        db.close()


def stable_hash(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), default=str).encode()).hexdigest()


class DeltaCache:
    """Only successful server acknowledgements authorize temporary omission.
    Never suppress full reconciliation. No raw credentials or raw deals stored.
    A missing, expired or unreadable cache always sends the original payload.
    """
    def __init__(self, path):
        self.path = path

    def connect(self):
        db = sqlite3.connect(self.path, timeout=1)
        try:
            db.execute('PRAGMA busy_timeout=1000')
            db.execute('CREATE TABLE IF NOT EXISTS confirmed (scope TEXT NOT NULL, deal_id TEXT NOT NULL, digest TEXT NOT NULL, acknowledged REAL NOT NULL, PRIMARY KEY(scope,deal_id))')
            db.execute('CREATE TABLE IF NOT EXISTS totals (scope TEXT PRIMARY KEY, stored INTEGER NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS scope_activity (scope TEXT PRIMARY KEY, seen REAL NOT NULL)')
            return db
        except Exception:
            db.close()
            raise

    def maintain(self, now=None):
        # Only this rebuildable cache is touched. No history, credentials or outbox.
        now = time.time() if now is None else now
        db = self.connect()
        try:
            with db:
                expired = db.execute('DELETE FROM confirmed WHERE acknowledged<? OR acknowledged>?', (now-DELTA_TTL_SECONDS,now)).rowcount
                db.execute('INSERT OR IGNORE INTO scope_activity SELECT scope,? FROM totals', (now,))
                stale = db.execute('DELETE FROM totals WHERE scope IN (SELECT scope FROM scope_activity WHERE seen<?) AND NOT EXISTS (SELECT 1 FROM confirmed c WHERE c.scope=totals.scope)', (now-CACHE_SCOPE_TTL_SECONDS,)).rowcount
                db.execute('DELETE FROM scope_activity WHERE seen<? AND NOT EXISTS (SELECT 1 FROM totals t WHERE t.scope=scope_activity.scope) AND NOT EXISTS (SELECT 1 FROM confirmed c WHERE c.scope=scope_activity.scope)', (now-CACHE_SCOPE_TTL_SECONDS,))
                remaining = db.execute('SELECT count(*) FROM confirmed').fetchone()[0]
            db.execute('PRAGMA optimize')
            pages = db.execute('PRAGMA freelist_count').fetchone()[0]
            page_size = db.execute('PRAGMA page_size').fetchone()[0]
            return expired, stale, remaining, pages*page_size
        finally:
            db.close()

    def maintain_safe(self):
        try:
            expired, stale, remaining, reusable = self.maintain()
            print(f'CACHE V8.3: vencidos={expired} scopes_inactivos={stale} confirmados={remaining} bytes={self.path.stat().st_size} reutilizables={reusable}', flush=True)
        except (sqlite3.Error, OSError) as exc:
            # Fail open on all cache failures. Rebuild only proven corruption, and
            # only when no journal/WAL sidecars need recovery. Keep one quarantine.
            code = getattr(exc, 'sqlite_errorcode', 0) & 255
            if code in (sqlite3.SQLITE_CORRUPT, sqlite3.SQLITE_NOTADB):
                try:
                    if any(Path(str(self.path)+suffix).exists() for suffix in ('-wal','-shm','-journal')):
                        raise OSError('Cache recovery sidecars present')
                    if self.path.exists():
                        os.replace(self.path, self.path.with_name(self.path.name+'.corrupt'))
                        self.maintain()
                        print('CACHE V8.3: cache de confirmaciones reconstruido; reenvio seguro.', flush=True)
                        return
                except (sqlite3.Error, OSError):
                    pass
            print('CACHE V8.3: mantenimiento omitido ('+type(exc).__name__+'); reenvio seguro.', flush=True)

    @staticmethod
    def scope(payload, token):
        return stable_hash([str(core.SERVER_URL),str(payload['accountId']),str(payload['login']),str(payload['server']).casefold(),stable_hash(token)])

    def filter(self, scope, deals, incremental, now=None):
        if not incremental or not deals:
            return list(deals)
        now = time.time() if now is None else now
        db = self.connect()
        try:
            with db:
                db.execute('DELETE FROM confirmed WHERE acknowledged<? OR acknowledged>?', (now-DELTA_TTL_SECONDS,now))
                # Limit memory and SQL parameters to current deal IDs, not the
                # whole cached history. Preserve original order and duplicate semantics.
                selected = []
                for offset in range(0, len(deals), CACHE_LOOKUP_CHUNK):
                    chunk = deals[offset:offset+CACHE_LOOKUP_CHUNK]
                    ids = [str(d['deal_id']) for d in chunk]
                    placeholders = ','.join('?' for _ in ids)
                    confirmed = dict(db.execute(
                        'SELECT deal_id,digest FROM confirmed WHERE scope=? AND deal_id IN ('+placeholders+')',
                        (scope, *ids)))
                    selected.extend(d for d in chunk if confirmed.get(str(d['deal_id'])) != stable_hash(d))
            return selected
        finally:
            db.close()

    def acknowledge(self, scope, sent, response, now=None):
        # Check the same success contract used by the leased production API.
        if response.get('ok') is not True or response.get('synced') != len(sent):
            return False
        stored = response.get('stored')
        if type(stored) is not int or stored < len({str(d['deal_id']) for d in sent}):
            return False
        now = time.time() if now is None else now
        db = self.connect()
        try:
            with db:
                previous = db.execute('SELECT stored FROM totals WHERE scope=?',(scope,)).fetchone()
                dropped = bool(previous and stored < previous[0])
                if dropped:
                    db.execute('DELETE FROM confirmed WHERE scope=?',(scope,))
                db.execute('DELETE FROM confirmed WHERE acknowledged<? OR acknowledged>?',(now-DELTA_TTL_SECONDS,now))
                # Do not renew the TTL for omitted deals. They must be resent periodically.
                db.executemany('INSERT INTO confirmed VALUES (?,?,?,?) ON CONFLICT(scope,deal_id) DO UPDATE SET digest=excluded.digest,acknowledged=excluded.acknowledged',[(scope,str(d['deal_id']),stable_hash(d),now) for d in sent])
                db.execute('INSERT INTO totals VALUES (?,?) ON CONFLICT(scope) DO UPDATE SET stored=excluded.stored',(scope,stored))
                db.execute('INSERT INTO scope_activity VALUES (?,?) ON CONFLICT(scope) DO UPDATE SET seen=excluded.seen',(scope,now))
            return dropped
        finally:
            db.close()


class SmartWatch:
    """Observe only the already-attached, previously verified official Axi account.
    Never initialize, switch accounts, open terminals or send orders from this watcher.
    Durable outbox contains notification IDs only; the original reader sends actual history.
    """
    def __init__(self, reader, item, identity, cadence=None):
        self.reader = reader
        self.account_id = str(uuid.UUID(item['id']))
        self.login, self.server = identity
        self.anchor = datetime.now(timezone.utc) - __import__('datetime').timedelta(minutes=10)
        self.last_scan = self.last_history = self.last_equity = float('-inf')
        self.baseline = None
        self.history = None
        self.equity = None
        self.active = False
        self.cadence = cadence or AdaptiveCadence()

    def scan(self):
        if self.cadence.refresh() == 'critical':
            return  # preserve durable notifications; resume observation after recovery
        now = time.monotonic()
        scan_every, _, _ = self.cadence.watch_intervals(self.active)
        if now-self.last_scan < scan_every:
            return
        self.last_scan = now
        if not self.reader._matches(self.login, self.server):
            return
        a = self.reader.account_info()
        positions = self.reader.positions_get()
        if a is None or positions is None:
            return
        # Faster sampling only for the currently verified account with positions.
        self.active = bool(positions)
        _, history_every, equity_every = self.cadence.watch_intervals(self.active)
        # Exclude floating prices/profit from the position signature.
        pos = sorted((int(p.ticket),str(p.symbol),int(p.type),str(p.volume),str(p.sl),str(p.tp)) for p in positions)
        fingerprint = stable_hash([str(a.balance),str(getattr(a,'credit',0)),pos])
        new_history = None
        if now-self.last_history >= history_every:
            raw = self.reader.history_deals_get(self.anchor, datetime.now(timezone.utc))
            self.last_history = now
            if raw is not None:
                new_history = stable_hash(sorted((str(d['deal_id']),stable_hash(d)) for d in core.deals_payload(raw)))
        if not self.reader._matches(self.login, self.server):
            return
        change = self.baseline is not None and fingerprint != self.baseline
        change = change or (self.history is not None and new_history is not None and new_history != self.history)
        if self.equity is None or now-self.last_equity >= equity_every:
            equity = float(a.equity)
            # Bound quote churn; notification remains limited by coordinator cooldown.
            change = change or (self.equity is not None and abs(equity-self.equity)>=.01)
            self.equity = equity
            self.last_equity = now
        self.baseline = fingerprint
        if new_history is not None:
            self.history = new_history
        if change:
            smart_mark(self.account_id)


def worker(jobs, completed):
    import MetaTrader5 as mt5
    cfg = axi_config()
    original_api = core.api
    current = None
    watcher = None
    final_identity = None
    reader = OfficialAxiMT5(mt5, AXI_TERMINAL)
    incremental_verified = False
    delta_cache = DeltaCache(HOME / 'delta_confirmed_v82.sqlite3')
    next_cache_maintenance = time.monotonic()
    cadence = AdaptiveCadence()
    memory_trend = ProcessMemoryTrend('worker')

    def tracked_incremental(*args, **kwargs):
        nonlocal incremental_verified
        result = stable_incremental(*args, **kwargs)
        incremental_verified = result is not None
        return result

    def tracked_complete(*args, **kwargs):
        nonlocal incremental_verified
        incremental_verified = False
        return warm_complete(*args, **kwargs)

    core.read_incremental_history = tracked_incremental
    core.read_complete_history = tracked_complete

    def leased_api(action, data=None, token='', timeout=90):
        nonlocal final_identity
        payload = dict(data or {})
        if action in ('agent-push', 'agent-error'):
            if current is None or payload.get('accountId') != current['id']:
                raise RuntimeError('Solicitud sin reserva local')
            payload['leaseId'] = current['sync_lease_id']
        scope = None
        original_count = 0
        if action == 'agent-push':
            original_count = len(payload['deals'])
            try:
                scope = delta_cache.scope(payload, token)
                payload['deals'] = delta_cache.filter(scope, payload['deals'], incremental_verified)
            except (sqlite3.Error, OSError, ValueError, TypeError, KeyError):
                scope = None  # fail open: send original data, never block a sync
        # Even when every deal is confirmed, send the original balance/equity/metrics
        # and finished flag so the existing lease and calendar contract remains intact.
        result = original_api(action, payload, token, timeout)
        if scope is not None:
            try:
                dropped = delta_cache.acknowledge(scope, payload['deals'], result)
                if dropped:
                    print('DELTA V8.2: total remoto disminuyo; cache invalidado.', flush=True)
            except (sqlite3.Error, OSError, ValueError, TypeError, KeyError):
                print('DELTA V8.2: cache no disponible; reenvio seguro.', flush=True)
            if result.get('ok') is True:
                print(f'DELTA V8.2: leidos={original_count} enviados={len(payload["deals"])} omitidos={original_count-len(payload["deals"])} modo={"LIVE" if incremental_verified else "FULL"}', flush=True)
        if action == "agent-push" and payload.get("finished") is True and result.get("ok") is True:
            final_identity = (str(payload["login"]), str(payload["server"]))
        return result

    core.api = leased_api
    try:
        while True:
            memory_trend.sample()
            parent = mp.parent_process()
            if parent is not None and not parent.is_alive():
                return
            try:
                # Queue.get wakes immediately for a job even when watcher sleeps.
                watch_wait = cadence.watch_intervals(watcher.active)[0] if watcher else 2.0
                item = jobs.get(timeout=watch_wait)
            except queue.Empty:
                if time.monotonic() >= next_cache_maintenance:
                    if cadence.secondary_allowed():
                        next_cache_maintenance = time.monotonic() + CACHE_MAINTENANCE_SECONDS
                        delta_cache.maintain_safe()
                    else:
                        next_cache_maintenance = time.monotonic() + 60
                if watcher is not None:
                    try: watcher.scan()
                    except Exception as exc:
                        print('Smart watch: lectura local no confirmada ('+type(exc).__name__+')', flush=True)
                        watcher = None  # periodic reconciliation remains authoritative
                continue
            if item is None:
                return
            current = item
            watcher = None
            final_identity = None
            incremental_verified = False
            ok = False
            started = time.monotonic()
            try:
                uuid.UUID(str(item['id'])); uuid.UUID(str(item['sync_lease_id']))
                if not str(item.get('broker_server', '')).casefold().startswith('axi-'):
                    raise AxiUnavailable('Servidor no corresponde a AXI')
                core.sync_account(reader, item, cfg)
                ok = True
                # Only acknowledged final pushes permit clearing a durable notification.
                if final_identity is not None:
                    try:
                        smart_done(str(item['id']))
                        watcher = SmartWatch(reader,item,final_identity,cadence)
                        watcher.scan()
                    except Exception as exc:
                        print('Smart watch: no disponible ('+type(exc).__name__+')', flush=True)
                        watcher = None
            except Exception as exc:
                print(f'Cuenta {str(item.get("id"))[:8]}: error {str(exc)[:160]}', flush=True)
                try:
                    leased_api('agent-error', {'accountId':item['id'],'message':str(exc)[:160]}, cfg['agent_token'])
                except Exception as report:
                    print(f'No se pudo reportar el resultado: {type(report).__name__}', flush=True)
                mt5.shutdown()
            finally:
                print(f'AXI UNICO {str(item.get("id"))[:8]} {"OK" if ok else "ERROR"} {time.monotonic()-started:.2f}s', flush=True)
                completed.put((item.get('id'), item.get('sync_lease_id'), ok))
                current = None
    finally:
        mt5.shutdown()

def prepare_database():
    HOME.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(HOME / 'live_sync.sqlite3', timeout=10) as db:
        db.execute('PRAGMA journal_mode=WAL')
        db.execute('PRAGMA busy_timeout=10000')
        db.execute('CREATE TABLE IF NOT EXISTS full_checkpoint (account_id TEXT PRIMARY KEY, confirmed REAL NOT NULL)')


def coordinator(once=False):
    cfg = axi_config()
    if not core.KEY_FILE.is_file():
        raise RuntimeError('Falta clave privada original')
    prepare_database()
    ctx = mp.get_context('spawn')
    jobs = ctx.Queue(maxsize=1)
    completed = ctx.Queue()
    proc = None
    busy = None
    started = 0.0
    initial = True
    startup_pending = True
    failure_delay = 2.0
    next_poll = 0.0
    last_signal = {}
    next_signal_check = 0.0
    cadence = AdaptiveCadence()
    memory_trend = ProcessMemoryTrend('coordinator')
    release_check_at = time.monotonic() + 20
    release_ready = False
    # Preserve the existing coordinator lock so another managed version cannot run concurrently.
    with core.terminal_session(str(HOME / 'parallel-coordinator-v6')):
        try:
            print('OLFX V8.5 ENTERPRISE RESOURCE CANDIDATE: '+cfg['mt5_path']+' | 1 terminal, 1 lector, sin copias.', flush=True)
            while True:
                memory_trend.sample()
                while True:
                    try:
                        account_id, lease, ok = completed.get_nowait()
                    except queue.Empty:
                        break
                    if busy == (account_id, lease):
                        busy = None
                        next_poll = 0.0
                        cadence.empty_streak = 0
                        if ok: last_signal.pop(account_id,None)
                if proc is not None and busy and time.monotonic()-started > 300:
                    print('Watchdog: lectura excedio 5 minutos; se reiniciara el lector AXI.', flush=True)
                    proc.terminate(); proc.join(timeout=10)
                    if proc.is_alive():
                        proc.kill(); proc.join(timeout=5)
                    if not proc.is_alive():
                        try: core.api('agent-error', {'accountId':busy[0], 'leaseId':busy[1], 'message':'AXI: lector detenido por watchdog; reintento requerido'}, cfg['agent_token'], timeout=15)
                        except Exception: pass
                if proc is not None and not proc.is_alive():
                    proc.join(timeout=1); proc = None; busy = None; next_poll=0.0
                    # A killed worker may leave its IPC queue invalid. Recreate before new work.
                    jobs.close(); completed.close()
                    jobs = ctx.Queue(maxsize=1); completed = ctx.Queue()
                if once and not initial and busy is None:
                    break
                if busy is None and not once and time.monotonic() >= release_check_at:
                    release_check_at = time.monotonic() + release_control.CHECK_SECONDS
                    try:
                        if release_control.maybe_stage(cfg['agent_token'], RELEASE_SEQUENCE):
                            raise SystemExit(EXIT_UPDATE)
                    except Exception as exc:
                        print('AUTO UPDATE: consulta omitida ('+type(exc).__name__+')',flush=True)
                signal = None
                now = time.monotonic()
                can_claim = cadence.admit(busy is not None)
                if can_claim and not once and now >= next_signal_check:
                    next_signal_check = now + cadence.signal_interval()
                    # Only recent notifications need an in-memory cooldown.
                    last_signal = {a:t for a,t in last_signal.items() if now-t < 60}
                    try:
                        cooldown = cadence.signal_cooldown()
                        signal = next_smart_pending(last_signal, now, cooldown)
                    except sqlite3.Error:
                        pass
                if (not once or initial) and (initial or signal or time.monotonic()>=next_poll):
                    try:
                        payload = {'automatic':not once,'capacity':1 if can_claim else 0,'busyAccounts':[busy[0]] if busy else [],'host_metrics':core.host_metrics(),'agentBuild':BUILD,'startupSync':startup_pending and can_claim,'smartSyncVersion':SMART_VERSION}
                        if signal: payload['smartAccount'] = signal
                        result = core.api('agent-queue', payload, cfg['agent_token'], timeout=20)
                        if signal: last_signal[signal] = time.monotonic()
                        if result.get('upgradeRequired'):
                            raise RuntimeError('Protocolo V6 no reconocido')
                        if not release_ready:
                            print('OLFX_RELEASE_READY '+str(RELEASE_SEQUENCE),flush=True)
                            release_ready = True
                        if startup_pending and can_claim:
                            print('AXI inicio: '+str(result.get('startupQueued',0))+' cuenta(s) encoladas; primeras lecturas en curso.', flush=True)
                            startup_pending = False
                        items = result.get('accounts', [])
                        next_poll = time.monotonic()+(BUSY_POLL_SECONDS if busy else cadence.idle_interval(bool(items)))
                        if can_claim and items:
                            item = items[0]
                            account_id = str(uuid.UUID(item['id'])); lease = str(uuid.UUID(item['sync_lease_id']))
                            if proc is None:
                                proc = ctx.Process(target=worker,args=(jobs,completed),name='OLFX-AXI-UNICO',daemon=False)
                                proc.start()
                            busy = (account_id, lease); started = time.monotonic()
                            jobs.put(item,timeout=2)
                            next_poll = time.monotonic()+BUSY_POLL_SECONDS
                        failure_delay=2.0
                    except Exception as exc:
                        print(f'AXI comunicacion: {str(exc)[:150]}', flush=True)
                        time.sleep(failure_delay); failure_delay=min(30,failure_delay*2)
                    initial=False
                time.sleep(POLL_SECONDS if busy else .5)
        finally:
            if proc is not None:
                try: jobs.put_nowait(None)
                except queue.Full: pass
                proc.join(timeout=10)
                if proc.is_alive(): proc.terminate(); proc.join(timeout=5)
            jobs.close(); completed.close()

def main():
    parser=argparse.ArgumentParser(description='OLFX CONNECT V8.5 - AXI official single-terminal sync')
    parser.add_argument('command',choices=('init','configure','once','run','watch','doctor'))
    args=parser.parse_args()
    if args.command=='init': core.init()
    elif args.command=='configure':
        axi_config()
        print('Configuracion Axi verificada. No se modificaron credenciales.')
    elif args.command=='doctor':
        cfg = axi_config()
        print('Origen Axi verificado: ' + cfg['mt5_path'] + ' (sin iniciar sesion ni cambiar cuenta)', flush=True)
    else: coordinator(once=args.command=='once')

if __name__=='__main__':
    mp.freeze_support()
    try: main()
    except KeyboardInterrupt: print('OLFX AXI detenido.',flush=True)
    except Exception as exc:
        print('OLFX AXI ERROR:',str(exc)[:180],flush=True)
        sys.exit(1)

