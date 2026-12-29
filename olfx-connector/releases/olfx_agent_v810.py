"""OLFX Connect V8.10 - verified AXI cold-history recovery."""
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
from datetime import datetime, timezone, timedelta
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
RELEASE = "8.10"
RELEASE_SEQUENCE = 9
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


def physical_memory_percent():
    """Cheap Windows physical RAM reading; unknown never enables fast mode."""
    if os.name != 'nt':
        return None
    try:
        status = _MemoryStatus()
        status.length = ctypes.sizeof(status)
        if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return None
        if not status.total_physical or status.available_physical > status.total_physical:
            return None
        return 100.0 * (status.total_physical-status.available_physical)/status.total_physical
    except (AttributeError, OSError, ValueError):
        return None


class AdaptiveCadence:
    """Back off only background work, never a leased read or its reconciliation."""
    def __init__(self, measure=physical_memory_percent, clock=time.monotonic):
        self.measure, self.clock = measure, clock
        self.mode = 'balanced'
        self.next_sample = float('-inf')
        self.empty_streak = 0

    def refresh(self):
        now = self.clock()
        if now < self.next_sample:
            return self.mode
        self.next_sample = now + 5
        try:
            used = self.measure()
        except (OSError, ValueError, TypeError):
            used = None
        previous = self.mode
        # Hysteresis prevents oscillating around the two thresholds.
        if used is None or not 0 <= used <= 100:
            if self.mode != 'protect': self.mode = 'balanced'
        elif used >= 85 or (self.mode == 'protect' and used >= 78):
            self.mode = 'protect'
        elif used >= 75 or (self.mode != 'fast' and used >= 68):
            self.mode = 'balanced'
        else:
            self.mode = 'fast'
        if self.mode != previous:
            print('ADAPTIVE: '+self.mode+' RAM '+(f'{used:.1f}%' if used is not None else 'unknown'), flush=True)
        return self.mode

    def idle_interval(self, had_work):
        self.empty_streak = 0 if had_work else min(3, self.empty_streak+1)
        mode = self.refresh()
        # Faster after a busy period; lack of work returns to the original 5s.
        if mode == 'fast':
            return (1.0, 2.0, 3.0, 5.0)[self.empty_streak]
        if mode == 'protect':
            return (5.0, 6.0, 8.0, 10.0)[self.empty_streak]
        return 5.0

    def watch_intervals(self, active):
        mode = self.refresh()
        if mode == 'protect':
            return (4.0, 10.0, 15.0)
        if mode == 'fast' and active:
            return (1.0, 5.0, 3.0)
        return (2.0, 5.0, 10.0)

    def signal_cooldown(self):
        return 15.0 if self.refresh() == 'protect' else 10.0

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

    def _history_read(self, method, args, count=False):
        if self._terminal() is None:
            raise AxiUnavailable('AXI no disponible durante lectura')
        result = method(*args)
        # Alternate encoding only for wide, empty/unavailable queries; preserve fast path.
        if (result is None or (type(result) is int and result <= 0 if count else not result)) and len(args) == 2 and all(isinstance(v, datetime) and v.tzinfo is not None for v in args) and args[1] - args[0] >= timedelta(days=30):
            if self._terminal() is None:
                raise AxiUnavailable('AXI no disponible durante lectura')
            alternative = method(*(int(v.timestamp()) for v in args))
            if count:
                if type(alternative) is int and alternative >= 0:
                    if result is None or alternative > result:
                        result = alternative
            elif alternative is not None and (result is None or alternative):
                result = alternative
        return result

    def history_deals_get(self, *args):
        return self._history_read(self.mt5.history_deals_get, args)

    def history_deals_total(self, *args):
        return self._history_read(self.mt5.history_deals_total, args, count=True)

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

def publish_verified_balance(mt5, login, server, item, token, api):
    # This observation does not certify any history or complete the lease.
    account = core.verified_account(mt5, login, server)
    currency = str(account.currency).upper()
    if len(currency) != 3 or not currency.isascii() or not currency.isalpha():
        raise ValueError("Moneda no reconocida")
    payload = {
        "accountId": item["id"], "leaseId": item["sync_lease_id"],
        "login": str(login), "server": str(server),
        "balance": float(account.balance), "equity": float(account.equity),
        "currency": currency,
    }
    core.verified_account(mt5, login, server)
    result = api("agent-balance-snapshot", payload, token, timeout=15)
    if result.get("ok") is not True:
        raise RuntimeError("Saldo no confirmado")
    print("AXI SALDO VERIFICADO ****"+str(login)[-4:], flush=True)


def history_count(mt5, login, server, start, finish):
    """A count can corroborate a read; it never authorizes an incomplete history."""
    core.verified_account(mt5, login, server)
    try:
        result = mt5.history_deals_total(start, finish)
    except (AttributeError, OSError, RuntimeError):
        result = None
    core.verified_account(mt5, login, server)
    return result if type(result) is int and result >= 0 else None


def partitioned_history(mt5, login, server, start, finish, expected, allow_zero_wide=False):
    """Recover full history with bounded adaptive windows and count reconciliation."""
    if expected is not None and expected <= 0:
        return None
    merged = {}
    left = start
    queries = 0
    # Keep the first pass economical, subdivide only windows MT5 cannot serve.
    span = timedelta(days=365 if expected is not None else 365 * 5)
    while left < finish:
        right = min(left + span, finish)
        stack = [(left, right)]
        while stack:
            lo, hi = stack.pop()
            queries += 1
            if queries > 256:
                return None
            core.verified_account(mt5, login, server)
            page = mt5.history_deals_get(lo, hi)
            core.verified_account(mt5, login, server)
            count = history_count(mt5, login, server, lo, hi)
            if page is None or (count is None and expected is None) or (count is not None and len(page) != count):
                if hi - lo <= timedelta(days=1):
                    return None
                mid = lo + (hi - lo) / 2
                stack.extend([(mid, hi), (lo, mid)])
                continue
            for deal in page:
                values = deal._asdict() if hasattr(deal, '_asdict') else dict(deal)
                ticket = str(values.get('ticket') or '')
                if not ticket:
                    return None
                if ticket in merged and merged[ticket] != deal:
                    return None
                merged[ticket] = deal
            if expected is not None and len(merged) > expected:
                return None
        left = right
    final_count = history_count(mt5, login, server, start, finish)
    if expected is not None and (len(merged) != expected or final_count != expected):
        return None
    if expected is None and final_count is not None and len(merged) != final_count:
        # Every partition must independently match its count; never ignore a positive count.
        if not (allow_zero_wide and final_count == 0 and merged):
            return None
    return tuple(merged.values())


def warm_complete(mt5, login, server, initial=False):
    previous = None
    # First registration may be cold. Extend only that first import and keep one terminal.
    # Established accounts retain their existing bounded 60-second path.
    delays = (2, 3, 5, 8, 12, 15, 15, 20, 20, 20) if initial else (2, 3, 5, 8, 12, 15, 15)
    for attempt in range(len(delays) + 1):
        core.verified_account(mt5, login, server)
        finish = datetime.now(timezone.utc)
        history = mt5.history_deals_get(core.HISTORY_START, finish)
        account = core.verified_account(mt5, login, server)
        expected = history_count(mt5, login, server, core.HISTORY_START, finish) if initial else None
        # Some cold terminals fail wide queries while a counted interval can be read in parts.
        # Reconcile ALL original date coverage and never accept a partial window alone.
        if initial and attempt >= 3 and expected != 0 and (not history or (expected is not None and len(history) != expected)):
            history = partitioned_history(mt5, login, server, core.HISTORY_START, finish, expected)
            account = core.verified_account(mt5, login, server)
        elif initial and attempt >= 3 and expected == 0 and not history and (float(account.balance) != 0 or float(account.equity) != 0):
            # A funded account with zero wide count is not an empty account.
            # Read and count the entire date range in independent partitions instead.
            history = partitioned_history(mt5, login, server, core.HISTORY_START, finish, None, allow_zero_wide=True)
            account = core.verified_account(mt5, login, server)
            if history:
                expected = None
                print('AXI: cobertura completa por ventanas contadas ****'+str(login)[-4:], flush=True)
        if history is not None and (expected is None or len(history) == expected):
            raw = core.deals_payload(history)
            signature = frozenset((d['deal_id'], d['occurred_at'], d['profit'], d['commission'], d['swap'], d['fee']) for d in raw)
            if raw and signature == previous:
                return raw, account
            if attempt == len(delays) and not raw and not history and float(account.balance) == 0 and float(account.equity) == 0:
                return [], account
            previous = signature
        else:
            previous = None
        if initial and attempt in (1, 4) and (history is None or not history):
            # Warm the terminal with a recent request, but never certify its result as complete.
            core.verified_account(mt5, login, server)
            mt5.history_deals_get(finish - timedelta(days=90), finish)
            core.verified_account(mt5, login, server)
        if attempt < len(delays):
            if attempt in (1,4):
                print('AXI: esperando carga del historial de ****'+str(login)[-4:]+'; total='+str(expected)+'; lectura='+('no disponible' if history is None else str(len(history))), flush=True)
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

    def tracked_incremental(*args, **kwargs):
        nonlocal incremental_verified
        result = stable_incremental(*args, **kwargs)
        incremental_verified = result is not None
        return result

    def tracked_complete(mt5, login, server):
        nonlocal incremental_verified
        incremental_verified = False
        initial = bool(current and not current.get('last_sync_at'))
        if initial:
            try:
                publish_verified_balance(mt5, login, server, current, cfg['agent_token'], original_api)
            except Exception as exc:
                print('AXI: saldo preliminar no confirmado ('+type(exc).__name__+')', flush=True)
        return warm_complete(mt5, login, server, initial=initial)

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
            parent = mp.parent_process()
            if parent is not None and not parent.is_alive():
                return
            try:
                # Queue.get wakes immediately for a job even when watcher sleeps.
                watch_wait = cadence.watch_intervals(watcher.active)[0] if watcher else 2.0
                item = jobs.get(timeout=watch_wait)
            except queue.Empty:
                if time.monotonic() >= next_cache_maintenance:
                    next_cache_maintenance = time.monotonic() + CACHE_MAINTENANCE_SECONDS
                    delta_cache.maintain_safe()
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
    release_check_at = time.monotonic() + 20
    release_ready = False
    # Preserve the existing coordinator lock so another managed version cannot run concurrently.
    with core.terminal_session(str(HOME / 'parallel-coordinator-v6')):
        try:
            print('OLFX V8.10 ADAPTIVE SYNC: '+cfg['mt5_path']+' | 1 terminal, 1 lector, sin copias.', flush=True)
            while True:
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
                if busy is None and not once and now >= next_signal_check:
                    mode = cadence.refresh()
                    next_signal_check = now + (3.0 if mode == 'protect' else 1.0)
                    # Only recent notifications need an in-memory cooldown.
                    last_signal = {a:t for a,t in last_signal.items() if now-t < 60}
                    try:
                        cooldown = cadence.signal_cooldown()
                        signal = next_smart_pending(last_signal, now, cooldown)
                    except sqlite3.Error:
                        pass
                if (not once or initial) and (initial or signal or time.monotonic()>=next_poll):
                    try:
                        payload = {'automatic':not once,'capacity':0 if busy else 1,'busyAccounts':[busy[0]] if busy else [],'host_metrics':core.host_metrics(),'agentBuild':BUILD,'startupSync':startup_pending and busy is None,'smartSyncVersion':SMART_VERSION}
                        if signal: payload['smartAccount'] = signal
                        result = core.api('agent-queue', payload, cfg['agent_token'], timeout=20)
                        if signal: last_signal[signal] = time.monotonic()
                        if result.get('upgradeRequired'):
                            raise RuntimeError('Protocolo V6 no reconocido')
                        if not release_ready:
                            print('OLFX_RELEASE_READY '+str(RELEASE_SEQUENCE),flush=True)
                            release_ready = True
                        if startup_pending and busy is None:
                            print('AXI inicio: '+str(result.get('startupQueued',0))+' cuenta(s) encoladas; primeras lecturas en curso.', flush=True)
                            startup_pending = False
                        items = result.get('accounts', [])
                        next_poll = time.monotonic()+(BUSY_POLL_SECONDS if busy else cadence.idle_interval(bool(items)))
                        if busy is None and items:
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
    parser=argparse.ArgumentParser(description='OLFX CONNECT V6 - AXI official single-terminal sync')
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


