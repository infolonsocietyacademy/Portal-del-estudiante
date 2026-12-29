"""Cold-history tests extracted from the real signed reader; no MT5/credentials required."""
import ast
from datetime import datetime, timezone, timedelta
from pathlib import Path
from types import SimpleNamespace
import unittest

SOURCE=Path(__file__).with_name("olfx_agent_v810.py").read_text(encoding="utf8")
tree=ast.parse(SOURCE)
nodes=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in {"history_count","partitioned_history","warm_complete"}]
NOW=datetime(2026,12,27,tzinfo=timezone.utc)
START=datetime(1970,1,1,tzinfo=timezone.utc)
DEAL={"ticket":1,"deal_id":"1","occurred_at":"2026-12-26T12:00:00Z","profit":50,"commission":0,"swap":0,"fee":0}
def verified(mt5,login,server):
    if not mt5.identity: raise RuntimeError("identity mismatch")
    return SimpleNamespace(balance=mt5.balance,equity=mt5.balance)
def deals(raw): return [dict(d) for d in raw]

class MockMT5:
    def __init__(self,balance=100,expected=1,mode="full"):
        self.balance=balance; self.expected=expected; self.mode=mode; self.identity=True;self.full_reads=0;self.window_reads=0
    def history_deals_total(self,start,end):
        if start==START and (end-start).days>10000:
            return None if self.mode=='window_counts' or (self.mode=='delayed' and self.full_reads<5) else self.expected
        if self.mode in ('no_count','wide_zero_missing'): return None
        return int(start <= NOW-timedelta(days=1) <= end) if self.mode not in ('empty',) else 0
    def history_deals_get(self,start,end):
        if start==START and (end-start).days>10000:
            self.full_reads+=1
            if self.mode=="delayed": return (DEAL,) if self.full_reads>=5 else None
            if self.mode in ("partition","partial","no_count","adaptive","window_counts","wide_zero","wide_zero_missing"): return None
            if self.mode=="empty": return ()
            if self.mode=="wrong": self.identity=False;return (DEAL,)
            return (DEAL,)
        self.window_reads+=1
        if self.mode=="partial" and start.year<=1980: return None
        if self.mode=="adaptive" and end.year>=2025 and (end-start).days>31: return None
        return (DEAL,) if start <= NOW-timedelta(days=1) <= end else ()

class WarmTests(unittest.TestCase):
    def setUp(self):
        self.delays=[]
        fake_datetime=SimpleNamespace(now=lambda tz:NOW)
        ns={"core":SimpleNamespace(verified_account=verified,deals_payload=deals,HISTORY_START=START),"datetime":fake_datetime,"timezone":timezone,"timedelta":timedelta,"time":SimpleNamespace(sleep=self.delays.append)}
        exec(compile(ast.Module(body=nodes,type_ignores=[]),"<warm>","exec"),ns);self.warm=ns["warm_complete"]
    def test_ordinary_sync_preserves_fast_path(self):
        t=MockMT5();raw,_=self.warm(t,"1","Axi-Test");self.assertEqual(len(raw),1);self.assertEqual(t.full_reads,2)
    def test_initial_cold_history_recovers(self):
        t=MockMT5(mode="delayed");raw,_=self.warm(t,"1","Axi-Test",initial=True);self.assertEqual(len(raw),1);self.assertGreaterEqual(t.full_reads,5)
    def test_partition_requires_count_and_complete_coverage(self):
        t=MockMT5(mode="partition");raw,_=self.warm(t,"1","Axi-Test",initial=True);self.assertEqual(len(raw),1);self.assertGreater(t.window_reads,5)
    def test_adaptive_subdivision_recovers(self):
        t=MockMT5(mode="adaptive");raw,_=self.warm(t,"1","Axi-Test",initial=True);self.assertEqual(len(raw),1);self.assertGreater(t.window_reads,60)
    def test_partial_windows_never_certify(self):
        t=MockMT5(mode="partial")
        with self.assertRaisesRegex(RuntimeError,"historial completo no disponible"):self.warm(t,"1","Axi-Test",initial=True)
    def test_count_mismatch_never_certifies(self):
        t=MockMT5(mode="partition",expected=2)
        with self.assertRaisesRegex(RuntimeError,"historial completo no disponible"):self.warm(t,"1","Axi-Test",initial=True)
    def test_funded_zero_wide_count_recovers_counted_partitions(self):
        t=MockMT5(mode="wide_zero",expected=0,balance=100)
        raw,_=self.warm(t,"1","Axi-Test",initial=True)
        self.assertEqual(len(raw),1)
        self.assertGreater(t.window_reads,10)
    def test_wide_zero_without_window_counts_never_certifies(self):
        with self.assertRaisesRegex(RuntimeError,"historial completo no disponible"):
            self.warm(MockMT5(mode="wide_zero_missing",expected=0,balance=100),"1","Axi-Test",initial=True)
    def test_funded_empty_history_never_certifies(self):
        t=MockMT5(mode="empty",expected=0,balance=100)
        with self.assertRaisesRegex(RuntimeError,"historial completo no disponible"):self.warm(t,"1","Axi-Test",initial=True)
        self.assertEqual(sum(self.delays),120)
    def test_empty_zero_balance_can_complete_after_wait(self):
        t=MockMT5(mode="empty",expected=0,balance=0);raw,_=self.warm(t,"1","Axi-Test",initial=True);self.assertEqual(raw,[]);self.assertEqual(sum(self.delays),120)
    def test_identity_switch_rejected(self):
        with self.assertRaisesRegex(RuntimeError,"identity mismatch"):self.warm(MockMT5(mode="wrong"),"1","Axi-Test",initial=True)
    def test_no_full_count_does_not_certify_partition(self):
        t=MockMT5(mode="no_count",expected=None)
        with self.assertRaisesRegex(RuntimeError,"historial completo no disponible"):self.warm(t,"1","Axi-Test",initial=True)
    def test_unavailable_wide_count_recovers_only_with_complete_counted_windows(self):
        t=MockMT5(mode='window_counts');raw,_=self.warm(t,'1','Axi-Test',initial=True);self.assertEqual(len(raw),1);self.assertGreater(t.window_reads,10)
    def test_signed_channel_and_single_worker_unchanged(self):
        for value in ('RELEASE_SEQUENCE = 9','MAX_WORKERS = 1','OLFX_RELEASE_READY','release_control.maybe_stage','BUILD = "AXI-V78"'):
            self.assertIn(value,SOURCE)



class BalanceTests(unittest.TestCase):
    def test_snapshot_is_sent_without_history(self):
        func=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=="publish_verified_balance")
        calls=[]
        ctx={"core":SimpleNamespace(verified_account=lambda *a:SimpleNamespace(balance=125.25,equity=126,currency="USD"))}
        exec(compile(ast.Module(body=[func],type_ignores=[]),"<balance>","exec"),ctx)
        ctx["publish_verified_balance"](None,"1234","Axi-Test",{"id":"test","sync_lease_id":"lease"},"mock",lambda *a,**kw: calls.append(a) or {"ok":True})
        self.assertEqual(calls[0][0],"agent-balance-snapshot")
        self.assertEqual(calls[0][1]["balance"],125.25)
        self.assertEqual(calls[0][1]["leaseId"],"lease")
        self.assertNotIn("deals",calls[0][1])
    def test_wrong_identity_never_sends_balance(self):
        func=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=="publish_verified_balance")
        def deny(*a): raise RuntimeError("wrong account")
        ctx={"core":SimpleNamespace(verified_account=deny)}
        exec(compile(ast.Module(body=[func],type_ignores=[]),"<balance>","exec"),ctx)
        with self.assertRaises(RuntimeError):
            ctx["publish_verified_balance"](None,"1234","Axi-Test",{},None,lambda *a,**kw:self.fail("unexpected request"))

class DateEncodingTests(unittest.TestCase):
    def setUp(self):
        cls=next(n for n in tree.body if isinstance(n,ast.ClassDef) and n.name=="OfficialAxiMT5")
        func=next(n for n in cls.body if isinstance(n,ast.FunctionDef) and n.name=="_history_read")
        ns={"datetime":datetime,"timedelta":timedelta,"AxiUnavailable":RuntimeError}
        exec(compile(ast.Module(body=[func],type_ignores=[]),"<date fallback>","exec"),ns)
        self.read=lambda method,args,count=False:ns["_history_read"](SimpleNamespace(_terminal=lambda:True),method,args,count)
    def test_empty_wide_datetime_recovers_integer_timestamp(self):
        self.assertEqual(self.read(lambda a,b:(DEAL,) if isinstance(a,int) else (), (START,NOW)),(DEAL,))
    def test_count_fallback(self):
        self.assertEqual(self.read(lambda a,b:1 if isinstance(a,int) else 0,(START,NOW),True),1)
    def test_positive_count_not_overridden(self):
        self.assertEqual(self.read(lambda a,b:7 if isinstance(a,int) else 2,(START,NOW),True),2)
    def test_empty_remains_empty(self):
        self.assertEqual(self.read(lambda a,b:(),(START,NOW)),())
    def test_short_incremental_range_unchanged(self):
        self.assertEqual(self.read(lambda a,b:(DEAL,) if isinstance(a,int) else (), (NOW-timedelta(days=1),NOW)),())
if __name__=="__main__":unittest.main()
