"""Local synthetic tests. No network, credentials, Windows IPC or broker operations."""
import importlib.util
import sys
import tempfile
import time
import tracemalloc
import unittest
import uuid
from pathlib import Path
from types import SimpleNamespace, ModuleType
from unittest.mock import patch

HERE = Path(__file__).resolve().parent


def load_reader(filename, name):
    core = ModuleType('olfx_agent_v5_core')
    core.HOME = HERE
    core.read_incremental_history = lambda *a, **k: None
    core.deals_payload = lambda x: x
    release = ModuleType('olfx_release_control')
    release.EXIT_UPDATE = 42
    with patch.dict(sys.modules, {'olfx_agent_v5_core': core, 'olfx_release_control': release}):
        spec = importlib.util.spec_from_file_location(name, HERE / filename)
        reader = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(reader)
    return reader


v84 = load_reader('olfx_agent_v84.py', 'olfx_v84_candidate')


class AdaptiveTests(unittest.TestCase):
    def setUp(self):
        self.now = 100.0
        self.ram = 48.0
        self.c = v84.AdaptiveCadence(lambda: self.ram, lambda: self.now)

    def step(self, ram):
        self.ram = ram
        self.now += 5
        return self.c.refresh()

    def test_fast_empty_backoff(self):
        self.assertEqual(self.c.refresh(), 'fast')
        self.assertEqual([self.c.idle_interval(x) for x in [True, False, False, False, False]], [1,2,3,5,5])
        self.assertEqual(self.c.watch_intervals(True), (1,5,3))
        self.assertEqual(self.c.watch_intervals(False), (2,5,10))

    def test_ram_hysteresis(self):
        self.assertEqual(self.c.refresh(), 'fast')
        self.assertEqual(self.step(75), 'balanced')
        self.assertEqual(self.step(70), 'balanced')
        self.assertEqual(self.step(67), 'fast')
        self.assertEqual(self.step(86), 'protect')
        self.assertEqual(self.step(80), 'protect')
        self.assertEqual(self.c.watch_intervals(True), (4,10,15))
        self.assertEqual(self.c.signal_cooldown(), 15)
        self.assertEqual([self.c.idle_interval(x) for x in [True, False, False, False]], [5,6,8,10])
        self.assertEqual(self.step(77), 'balanced')
        self.assertEqual(self.step(65), 'fast')

    def test_unknown_memory(self):
        self.assertEqual(self.step(None), 'balanced')
        self.assertEqual(self.c.idle_interval(False), 5)
        self.assertEqual(self.step(90), 'protect')
        self.assertEqual(self.step(None), 'protect')
        self.assertEqual(self.step(45), 'fast')

    def test_memory_sample_cached(self):
        self.assertEqual(self.c.refresh(), 'fast')
        self.ram = 99
        self.now += 4.9
        self.assertEqual(self.c.refresh(), 'fast')
        self.now += .2
        self.assertEqual(self.c.refresh(), 'protect')

    def test_single_worker_and_wire_protocol(self):
        self.assertEqual(v84.MAX_WORKERS, 1)
        self.assertEqual(v84.BUILD, 'AXI-V78')
        self.assertEqual(v84.SMART_VERSION, '8.1')
        self.assertEqual(v84.BUSY_POLL_SECONDS, 30)

    def test_outbox_does_not_starve_later_entries(self):
        with tempfile.TemporaryDirectory() as d, patch.object(v84, 'HOME', Path(d)):
            ids = [str(uuid.uuid4()) for _ in range(100)]
            for account in ids:
                v84.smart_mark(account)
            self.assertEqual(v84.next_smart_pending(dict.fromkeys(ids[:-1],100), 101, 10), ids[-1])
            self.assertIsNone(v84.next_smart_pending(dict.fromkeys(ids,100), 101, 10))
            v84.smart_done(ids[0])
            self.assertNotEqual(v84.next_smart_pending({}, 101, 10), ids[0])

    def test_watch_only_verified_account(self):
        position = SimpleNamespace(ticket=5, symbol='XAUUSD', type=0, volume=0.01, sl=0, tp=0)
        state = SimpleNamespace(valid=True, equity=100., calls=0)
        class Source:
            def _matches(self, *args): return state.valid
            def account_info(self): return SimpleNamespace(balance=100,credit=0,equity=state.equity)
            def positions_get(self):
                state.calls += 1
                return [position]
            def history_deals_get(self,*args): return []
        account = str(uuid.uuid4())
        watch = v84.SmartWatch(Source(), {'id': account}, ('test','Axi-Demo'), self.c)
        with patch.object(v84.time, 'monotonic', lambda: self.now), patch.object(v84, 'smart_mark') as mark:
            watch.scan()
            self.assertTrue(watch.active)
            self.assertEqual(state.calls,1)
            self.now += 1
            watch.scan()
            self.assertEqual(state.calls,2)
            state.equity = 101
            self.now += 2
            watch.scan()
            mark.assert_called_once_with(account)
            state.valid = False
            self.now += 1
            watch.scan()
            self.assertEqual(state.calls,3)
            self.assertEqual(mark.call_count,1)


class CacheTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.cache = v84.DeltaCache(Path(self.tmp.name)/'cache.sqlite')
        self.deals = [{'deal_id': str(i),'profit': i} for i in range(800)]
        self.assertFalse(self.cache.acknowledge('acct-A', self.deals, {'ok':True,'synced':800,'stored':800}, now=1000))

    def test_selective_lookup_chunks_and_order(self):
        values = list(reversed(self.deals))
        values[20] = {**values[20], 'profit': -20}
        values[510] = {**values[510], 'profit': -510}
        values.append({'deal_id':'new','profit':1})
        self.assertEqual(self.cache.filter('acct-A', values, True, now=1001), [values[20], values[510], values[-1]])

    def test_full_never_filtered_and_scope_isolated(self):
        self.assertEqual(self.cache.filter('acct-A', self.deals, False, now=1001), self.deals)
        self.assertEqual(self.cache.filter('acct-B', self.deals, True, now=1001), self.deals)

    def test_expiration_and_unacknowledged_payload(self):
        self.assertEqual(self.cache.filter('acct-A', self.deals, True, now=1001), [])
        self.assertEqual(self.cache.filter('acct-A', self.deals, True, now=1301), self.deals)
        self.cache.acknowledge('acct-A', self.deals, {'ok':False,'synced':800,'stored':800},now=1301)
        self.assertEqual(self.cache.filter('acct-A', self.deals, True, now=1302), self.deals)


if __name__ == '__main__':
    unittest.main(verbosity=2)
