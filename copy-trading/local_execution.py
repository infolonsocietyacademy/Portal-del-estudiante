"""Local authorization and measured sends: absolutely no network calls in this module."""
from __future__ import annotations
import math
import time
from copy_bot import Blocked, Engine, magic_for


class LeaseGate:
    def __init__(self, deadline, enabled, pause_files, clock=time.monotonic):
        self.deadline, self.enabled, self.pause_files, self.clock = deadline, enabled, pause_files, clock

    def __call__(self):
        if not self.enabled.is_set() or self.clock() >= self.deadline.value:
            raise Blocked('Permiso temporal vencido, pausado o revocado')
        if any(path.exists() for path in self.pause_files):
            raise Blocked('Pausa local activa')


def lease_deadline(result, revision, started, now):
    lease = result.get('lease') or {}
    ttl = lease.get('ttl_seconds')
    if lease.get('revision') != revision or not isinstance(ttl, (int, float)) or isinstance(ttl, bool) or not math.isfinite(ttl) or not 0 < ttl <= 15:
        raise Blocked('Permiso temporal inválido')
    deadline = started + ttl  # Network time consumes the grant; never adds grace time.
    if now >= deadline:
        raise Blocked('Permiso recibido después de caducar')
    return deadline


class MeasuredBroker:
    def __init__(self, inner, gate, state, mode, context, identifier):
        self.inner, self.gate, self.state, self.mode = inner, gate, state, mode
        self.context, self.identifier = context, identifier

    def __getattr__(self, key):
        return getattr(self.inner, key)

    def execute(self, action, prepared):
        # Recheck AFTER durable writes and order_check, immediately before order_send.
        self.gate()
        start = time.perf_counter()
        if self.mode=='demo':
            self.inner.last_send_started = self.inner.last_execution_ms = None
        success = False
        try:
            result = self.inner.execute(action, prepared)
            success = True
            return result
        finally:
            end = time.perf_counter()
            send_start = self.inner.last_send_started if self.mode=='demo' else start
            duration = self.inner.last_execution_ms if self.mode=='demo' else (end-start)*1000
            if send_start is not None:
                metrics = {'engine': (send_start-self.context['detected_mono'])*1000,
                           'copy': (end-self.context['detected_mono'])*1000,
                           'broker' if self.mode=='demo' else 'paper_execution': duration}
                if success:
                    self.state.confirm(self.identifier, metrics)
                # Includes failed/uncertain order_send attempts; no trimming of outliers.
                for key, value in metrics.items():
                    self.state.metric(key, value)
                for key in ('master_detection', 'detection_window'):
                    self.state.metric(key, self.context.get(key))


class LocalEngine(Engine):
    def __init__(self, cfg, state, gate, mode):
        super().__init__(cfg, state)
        self.gate, self.mode, self.context = gate, mode, None

    def send(self, data, broker, action):
        self.gate()
        context = dict(self.context)
        for key, event in self.context.get('event_times', {}).items():
            if magic_for(self.cfg['master'], self.state.f, key) == action['magic']:
                context.update(event)
                break
        # One journal row per deterministic request. Failure NEVER retries the broker send.
        identifier = self.state.begin(action, context.get('detected_mono', ''))
        measured = MeasuredBroker(broker, self.gate, self.state, self.mode, context, identifier)
        try:
            return super().send(data, measured, action)
        except Exception:
            # Even failures before send require review: fail safe over a possible duplicate.
            data['pending'] = action
            self.state.save()
            raise

    def sync(self, follower, snap, broker):
        self.context = snap
        self.gate()
        super().sync(follower, snap, broker)
        self.state.release_closed()


def fence_entries(data, snap, save):
    """No catch-up opens on restart, pause, authorization gaps or a stalled master."""
    for p in snap['positions']:
        data['records'].setdefault(str(p['identifier']), {'status': 'skipped', 'reason': 'abierta durante pausa o recuperación local'})
    data['started'] = snap['time']
    save()


def observe_closed(data, broker, state):
    """Read-only audit continues during pause/expired leases; never sends an order."""
    if data['pending']:
        return
    rows = broker.positions()
    for record in data['records'].values():
        if record.get('status') != 'active':
            continue
        matches = [p for p in rows if p['magic']==record['magic']]
        if len(matches)>1:
            raise Blocked('Más de una copia para la misma identidad')
        if not matches:
            record['status']='closed'
    state.save()
    state.release_closed()
