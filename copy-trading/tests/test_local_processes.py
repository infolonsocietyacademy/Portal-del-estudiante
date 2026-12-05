from contextlib import closing
"""Integration test with real OS processes and a fake MT5 demo exchange."""
import copy
import json
import multiprocessing as mp
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scenario import example_config, source
import local_runtime as runtime


class Job:
    def add(self,process):pass


class ProcessesTests(unittest.TestCase):
    def wait_until(self,fn,timeout=12):
        deadline=time.monotonic()+timeout
        while time.monotonic()<deadline:
            if fn():return
            time.sleep(.02)
        self.fail('Timed out waiting for isolated test processes')

    def test_slow_demo_receiver_does_not_delay_other_receiver_and_connections_persist(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);exchange=root/'exchange.sqlite'
            with closing(sqlite3.connect(exchange)) as db, db:
                db.executescript('PRAGMA journal_mode=WAL; CREATE TABLE positions(login INTEGER,body TEXT); CREATE TABLE sends(login INTEGER,action INTEGER,started REAL,ended REAL); CREATE TABLE initializations(login INTEGER);')
            cfg=example_config()
            f2=copy.deepcopy(cfg['followers'][0]);f2.update(id='SECOND',login=f2['login']+1)
            cfg['followers'].append(f2)
            for number,a in enumerate([cfg['master'],*cfg['followers']],1):
                aid='30000000-0000-0000-0000-'+str(number).zfill(12)
                executable=root/str(number)/'terminal64.exe';executable.parent.mkdir();executable.touch()
                a.update(account_id=aid,terminal_path=str(executable),_portable=True,_login_password='fake-test-only',
                         _terminal_lock=str(root/(str(number)+'.lock')))
            group={'id':'40000000-0000-0000-0000-000000000001','mode':'demo','revision':1,'paused':False,'settings':cfg}
            fixture=str(Path(__file__).parent/'fake_mt5')
            sys.path.insert(0,fixture)
            env={'OLFX_TEST_EXCHANGE':str(exchange),'OLFX_TEST_SLOW_LOGIN':str(cfg['followers'][0]['login']),'LOCALAPPDATA':str(root)}
            try:
                with patch.dict(os.environ,env),patch.object(runtime,'BASE',root/'OLFXCopy'/'v3'),patch.object(runtime,'DATA',root/'OLFXCopy'):
                    runner=runtime.GroupRunner(group,mp.get_context('spawn'),Job())
                    try:
                        runner.grant({'lease':{'revision':1,'ttl_seconds':15}},time.monotonic())
                        self.wait_until(lambda:all(health.value==1 for _,health in runner.followers.values()))
                        p=source()
                        with closing(sqlite3.connect(exchange)) as db, db:db.execute('INSERT INTO positions VALUES(?,?)',(cfg['master']['login'],json.dumps(p)))
                        def send_count():
                            with closing(sqlite3.connect(exchange)) as db, db:return db.execute('SELECT count(*) FROM sends').fetchone()[0]
                        self.wait_until(lambda:send_count()==2)
                        time.sleep(.3)
                        self.assertEqual(send_count(),2)
                        with closing(sqlite3.connect(exchange)) as db, db:
                            sends={login:(start,end) for login,start,end in db.execute('SELECT login,started,ended FROM sends')}
                            inits=db.execute('SELECT count(*) FROM initializations').fetchone()[0]
                        slow=sends[cfg['followers'][0]['login']];fast=sends[f2['login']]
                        self.assertLess(fast[1],slow[1]-.2)
                        self.assertEqual(inits,3) # exactly one initialize per account, not per poll
                        self.assertEqual(len(runner.children),3)
                    finally:runner.close()
                    self.assertTrue(all(not p.is_alive() for p in runner.children))
            finally:
                sys.path.remove(fixture)


if __name__=='__main__':unittest.main()
