from contextlib import closing
import copy
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from copy_bot import Blocked, MT5, Paper, State
from local_execution import LeaseGate, LocalEngine, fence_entries, lease_deadline, observe_closed
from local_store import SQLiteState, backup_sqlite, connect, flush_closed, metrics_for, summarize
from scenario import Quotes, example_config, snap, source
from validate_local_v3 import simulation, verify_demo


class LocalTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        self.cfg=example_config();self.f=self.cfg['followers'][0]
        self.path=self.root/'state.sqlite';self.legacy=self.root/'old.json'
        self.state=SQLiteState(self.path,self.legacy,self.cfg,'paper',self.f)
        self.data=self.state.follower(self.f['id']);self.quotes=Quotes()
        self.broker=Paper(self.quotes,self.data)
        self.enabled=threading.Event();self.enabled.set();self.deadline=SimpleNamespace(value=time.monotonic()+15)
        self.gate=LeaseGate(self.deadline,self.enabled,[self.root/'PAUSE'])
        self.engine=LocalEngine(self.cfg,self.state,self.gate,'paper')
        self.sync()

    def tearDown(self):
        self.state.close();self.temp.cleanup()

    def sync(self,*positions):
        value=snap(*positions);value['detected_mono']=time.perf_counter();value['detection_window']=10.2
        self.engine.sync(self.f,value,self.broker)

    def test_every_action_is_idempotent_including_restart(self):
        p=source();self.sync(p);self.sync(p)
        p['tp']=2506;self.sync(p);self.sync(p)
        p['volume']=.1;self.sync(p);self.sync(p)
        self.assertEqual(self.broker.positions()[0]['volume'],.05)
        self.state.close();self.state=SQLiteState(self.path,self.legacy,self.cfg,'paper',self.f)
        self.data=self.state.follower(self.f['id']);self.broker=Paper(self.quotes,self.data)
        self.engine=LocalEngine(self.cfg,self.state,self.gate,'paper')
        self.sync(p);self.sync();self.sync();self.sync()
        self.assertEqual(self.broker.positions(),[])
        self.assertEqual(self.state.db.execute('SELECT count(*) FROM journal').fetchone()[0],4)
        self.assertEqual(self.state.db.execute('SELECT count(*) FROM journal WHERE ready=1').fetchone()[0],4)

    def test_break_even_is_copied_when_broker_price_allows_it(self):
        p=source();self.sync(p)
        self.quotes.quote=lambda _: {'ask':2501.1,'bid':2501}
        p['sl']=p['price_open'];self.sync(p)
        self.assertEqual(self.broker.positions()[0]['sl'],2500.1)

    def test_local_pause_expiry_and_revocation_check_before_send(self):
        self.deadline.value=time.monotonic()-1
        with self.assertRaises(Blocked):self.sync(source())
        self.deadline.value=time.monotonic()+15;self.enabled.clear()
        with self.assertRaises(Blocked):self.sync(source())
        self.enabled.set();(self.root/'PAUSE').touch()
        with self.assertRaises(Blocked):self.sync(source())
        self.assertEqual(self.broker.positions(),[])

    def test_revoke_during_prepare_prevents_actual_send(self):
        def prepare(action):
            self.enabled.clear();return action
        with patch.object(self.broker,'prepare',side_effect=prepare),patch.object(self.broker,'execute') as send:
            with self.assertRaises(Blocked):self.sync(source())
        send.assert_not_called()
        self.assertIsNotNone(self.data['pending'])

    def test_uncertain_result_is_durable_and_never_retried(self):
        def uncertain(action,prepared):
            self.broker.data['paper'].append({'magic':action['magic']})
            raise RuntimeError('ACK lost after broker accepted')
        with patch.object(self.broker,'execute',side_effect=uncertain):
            with self.assertRaises(RuntimeError):self.sync(source())
        restored=SQLiteState(self.path,self.legacy,self.cfg,'paper',self.f)
        try:
            with patch.object(self.broker,'execute') as send:
                value=snap(source());value['detected_mono']=time.perf_counter()
                with self.assertRaises(Blocked):LocalEngine(self.cfg,restored,self.gate,'paper').sync(self.f,value,self.broker)
                send.assert_not_called()
            self.assertEqual(restored.db.execute("SELECT count(*) FROM journal WHERE status='uncertain'").fetchone()[0],1)
        finally:restored.close()

    def test_persisted_pending_exists_before_broker_call(self):
        original=self.broker.execute
        def verify(action,prepared):
            db=sqlite3.connect(self.path)
            try:
                data=json.loads(db.execute('SELECT body FROM state').fetchone()[0])
                self.assertEqual(data['followers'][self.f['id']]['pending']['kind'],'open')
                self.assertEqual(db.execute("SELECT count(*) FROM journal WHERE status='uncertain'").fetchone()[0],1)
            finally:db.close()
            return original(action,prepared)
        with patch.object(self.broker,'execute',side_effect=verify):self.sync(source())

    def test_history_is_not_released_before_close_and_ack_loss_replays_same_id(self):
        self.sync(source())
        network=Mock()
        self.assertEqual(flush_closed(self.path,'secret','g','a','paper',network),0)
        network.assert_not_called()
        self.sync();self.sync()
        received={};calls=[]
        def offline(token,body):
            calls.append(body)
            for event in body['events']:received[event['event_id']]=event
            if len(calls)==1:raise OSError('lost ACK')
            return {'accepted':len(body['events'])}
        with self.assertRaises(OSError):flush_closed(self.path,'secret','g','a','paper',offline)
        self.assertEqual(self.state.db.execute('SELECT count(*) FROM journal WHERE uploaded=0').fetchone()[0],2)
        self.assertEqual(flush_closed(self.path,'secret','g','a','paper',offline),2)
        self.assertEqual(calls[0],calls[1]);self.assertEqual(len(received),2)
        self.assertIsInstance(calls[1]['events'][0]['payload']['action']['magic'],str)

    def test_recovery_fence_skips_new_entries_and_keeps_existing_managed_positions(self):
        p=source();self.sync(p)
        newer=source(identifier=9002)
        fence_entries(self.data,snap(p,newer),self.state.save)
        self.sync(p,newer)
        self.assertEqual(len(self.broker.positions()),1)
        self.sync();self.sync();self.assertEqual(self.broker.positions(),[])

    def test_sqlite_backup_contains_wal_pending_and_state_identity(self):
        self.sync(source());target=self.root/'backup.sqlite';backup_sqlite(self.path,target)
        with closing(sqlite3.connect(target)) as db, db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0],'ok')
            self.assertEqual(db.execute('SELECT count(*) FROM journal').fetchone()[0],1)
        cfg=copy.deepcopy(self.cfg);cfg['master']['login']+=1
        with self.assertRaises(Blocked):SQLiteState(self.path,self.legacy,cfg,'paper',self.f)

    def test_legacy_json_import_preserves_trade_and_uncertain_intent(self):
        old=State(self.legacy,self.cfg,'paper');data=old.follower(self.f['id']);data['pending']={'kind':'open'};old.save()
        imported=SQLiteState(self.root/'import.sqlite',self.legacy,self.cfg,'paper',self.f)
        try:self.assertEqual(imported.follower(self.f['id'])['pending'],{'kind':'open'})
        finally:imported.close()

    def test_broker_metric_is_absent_for_simulation_and_outliers_are_preserved(self):
        self.sync(source());self.state.metric('engine',502.75)
        result=metrics_for(self.path)
        self.assertIsNone(result['broker']);self.assertEqual(result['engine']['max_ms'],502.75)
        self.assertIsNone(result['master_detection'])
        for value in (-1,float('nan'),float('inf')):
            with self.assertRaises(Blocked):self.state.metric('engine',value)

    def test_jitter_has_a_documented_exact_formula(self):
        s=summarize([(10,1),(30,2),(15,3)])
        self.assertEqual(s['jitter_ms'],17.5);self.assertEqual(s['max_ms'],30)

    def test_no_network_call_is_possible_inside_the_execution_module(self):
        import local_execution
        self.assertNotIn('http',vars(local_execution));self.assertNotIn('request',vars(local_execution))
        with patch('portal_transport.request',side_effect=AssertionError('network hot path')):
            self.sync(source());self.sync();self.sync()

    def test_monotonic_lease_rejects_delayed_invalid_or_wrong_revision(self):
        self.assertEqual(lease_deadline({'lease':{'revision':3,'ttl_seconds':15}},3,100,101),115)
        for value,rev,start,now in [({'revision':4,'ttl_seconds':15},3,100,101),({'revision':3,'ttl_seconds':15},3,100,116),({'revision':3,'ttl_seconds':16},3,100,101),({'revision':3,'ttl_seconds':float('nan')},3,100,101)]:
            with self.assertRaises(Blocked):lease_deadline({'lease':value},rev,start,now)

    def test_demo_real_account_and_expiry_during_identity_check_are_blocked(self):
        api=Mock();broker=MT5(api,self.cfg,self.f,demo=True,before_send=self.gate)
        broker.verify=Mock(side_effect=lambda:setattr(self.deadline,'value',time.monotonic()-1))
        with self.assertRaises(Blocked):broker.execute({}, {})
        api.order_send.assert_not_called()

    def test_demo_validation_does_not_pass_without_an_actual_journal(self):
        self.assertFalse(verify_demo(self.root)['passed'])

    def test_closed_history_is_released_even_when_lease_expires_before_next_sync(self):
        self.sync(source());self.sync()
        self.deadline.value=time.monotonic()-1
        with patch.object(self.broker,'execute',side_effect=AssertionError('must be read only')):
            observe_closed(self.data,self.broker,self.state)
        self.assertEqual(self.state.db.execute('SELECT count(*) FROM journal WHERE ready=1').fetchone()[0],2)
        self.assertEqual(self.data['records']['9001']['status'],'closed')


class SimulationTests(unittest.TestCase):
    def test_hundred_simulated_trades_cover_open_stops_partial_close_without_duplicates(self):
        report=simulation(100)
        self.assertEqual(report['duplicate_intents'],0);self.assertEqual(report['real_orders_sent'],0)


if __name__=='__main__':unittest.main()
