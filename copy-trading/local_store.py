"""V3 durable per-receiver state. No credentials or authorization are stored here."""
from __future__ import annotations
from contextlib import closing
import hashlib
import json
import math
from pathlib import Path
import sqlite3
import statistics
import time
import uuid
from copy_bot import Blocked, State


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)


def connect(path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=2)
    db.execute('PRAGMA journal_mode=WAL')
    db.execute('PRAGMA synchronous=FULL')
    db.executescript('''
      CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS journal (
        id TEXT PRIMARY KEY, fingerprint TEXT UNIQUE NOT NULL, magic TEXT NOT NULL,
        body TEXT NOT NULL, status TEXT NOT NULL, occurred_at REAL NOT NULL,
        ready INTEGER NOT NULL DEFAULT 0, uploaded INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS samples (
        id INTEGER PRIMARY KEY, metric TEXT NOT NULL, ms REAL NOT NULL, at REAL NOT NULL);
      CREATE INDEX IF NOT EXISTS pending_upload ON journal(ready,uploaded);
    ''')
    return db


class SQLiteState:
    def __init__(self, path, legacy, cfg, mode, follower):
        self.path, self.cfg, self.mode, self.f = Path(path), cfg, mode, follower
        self.db = connect(path)
        # Use the established identity checks, and import the legacy state once.
        try:
            old = State(Path(legacy), cfg, mode)
        except Exception:
            self.db.close()
            raise
        self.aliases = old.aliases
        row = self.db.execute('SELECT body FROM state WHERE id=1').fetchone()
        self.data = json.loads(row[0]) if row else old.data
        if self.data['scope'] != old.data['scope']:
            self.db.close()
            raise Blocked('Identidad maestra distinta del historial SQLite; se conserva el historial')
        if cfg.get('managed'):
            for key, identity in old.data['identities'].items():
                previous = self.data.setdefault('identities', {}).get(key)
                if previous and previous != identity:
                    self.db.close()
                    raise Blocked('Identidad receptora distinta del historial SQLite')
                self.data['identities'][key] = identity
        self._encoded = None
        self.save()

    def follower(self, name):
        key = self.aliases.get(name, name)
        return self.data['followers'].setdefault(key, {'started': None, 'records': {}, 'pending': None, 'paper': [], 'days': {}})

    def save(self):
        body = encode(self.data)
        if body != self._encoded:
            with self.db:
                self.db.execute('INSERT INTO state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body', (body,))
            self._encoded = body

    def begin(self, action, event_id=''):
        fingerprint = hashlib.sha256(encode([action,event_id]).encode()).hexdigest()
        identifier = str(uuid.uuid4())
        with self.db:
            try:
                self.db.execute('INSERT INTO journal(id,fingerprint,magic,body,status,occurred_at) VALUES(?,?,?,?,?,?)',
                                (identifier, fingerprint, str(action['magic']), encode({'action': action}), 'uncertain', time.time()))
            except sqlite3.IntegrityError as exc:
                raise Blocked('Intención ya registrada; no se repite una orden') from exc
        return identifier

    def confirm(self, identifier, metrics):
        with self.db:
            row = self.db.execute('SELECT body FROM journal WHERE id=?', (identifier,)).fetchone()
            body = json.loads(row[0]); body['metrics'] = metrics
            self.db.execute('UPDATE journal SET body=?,status=? WHERE id=?', (encode(body), 'confirmed', identifier))

    def release_closed(self):
        # Open/partial/stops records leave this VPS only after that copied position closes.
        for record in self.follower(self.f['id'])['records'].values():
            if record.get('status') == 'closed' and 'magic' in record:
                with self.db:
                    self.db.execute("UPDATE journal SET ready=1 WHERE magic=? AND status='confirmed'", (str(record['magic']),))

    def metric(self, name, ms):
        if ms is None:
            return
        if not isinstance(ms, (float, int)) or not math.isfinite(ms) or ms < 0:
            raise Blocked('Medición inválida; no se transforma en una latencia válida')
        with self.db:
            self.db.execute('INSERT INTO samples(metric,ms,at) VALUES(?,?,?)', (name, ms, time.time()))
            self.db.execute('DELETE FROM samples WHERE metric=? AND id NOT IN (SELECT id FROM samples WHERE metric=? ORDER BY id DESC LIMIT 256)', (name, name))

    def close(self):
        self.db.close()


def summarize(values):
    if not values:
        return None
    numbers = [v[0] for v in values]
    return {'last_ms': numbers[-1], 'avg_ms': statistics.mean(numbers), 'max_ms': max(numbers),
            'jitter_ms': statistics.mean(abs(b-a) for a,b in zip(numbers,numbers[1:])) if len(numbers)>1 else None,
            'count': len(numbers), 'at': values[-1][1]}


METRICS = ('master_detection', 'detection_window', 'engine', 'broker', 'copy', 'paper_execution', 'supabase')


def metrics_for(path):
    db = connect(path)
    try:
        return {key: summarize(db.execute('SELECT ms,at FROM samples WHERE metric=? ORDER BY id', (key,)).fetchall()) for key in METRICS}
    finally:
        db.close()


def flush_closed(path, token, group_id, account_id, mode, request):
    """Only this background caller talks to the network. Lost ACKs are safe to replay."""
    db = connect(path)
    try:
        rows = db.execute('SELECT id,body,occurred_at FROM journal WHERE ready=1 AND uploaded=0 ORDER BY occurred_at LIMIT 30').fetchall()
        if not rows:
            return 0
        events=[]
        for i,body,stamp in rows:
            payload=json.loads(body)
            for key in ('magic','ticket','position_id'):
                if key in payload['action']:
                    payload['action'][key]=str(payload['action'][key])
            events.append({'event_id':i,'account_id':account_id,'mode':mode,'payload':payload,'occurred_at':stamp})
        response = request(token, {'action': 'agent-local-history', 'group_id': group_id, 'events': events})
        if response.get('accepted') != len(events):
            raise Blocked('Historial sin acuse completo; se conserva pendiente')
        with db:
            db.executemany('UPDATE journal SET uploaded=1 WHERE id=?', [(i,) for i,_,_ in rows])
        return len(events)
    finally:
        db.close()


def backup_sqlite(source, target):
    # SQLite backup includes committed WAL pages, unlike copying only the .sqlite file.
    with closing(sqlite3.connect(source)) as incoming, closing(sqlite3.connect(target)) as outgoing:
        incoming.backup(outgoing)
