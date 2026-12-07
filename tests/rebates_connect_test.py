import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import unittest
import sys
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1] / 'rebates-connect'))
spec = importlib.util.spec_from_file_location('rebates_agent', Path(__file__).resolve().parents[1] / 'rebates-connect' / 'olfx_rebates_connect.py')
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)

class RebatesAgentTests(unittest.TestCase):
    def test_outbox_retained_on_failure_then_drained_after_recovery(self):
        instance = agent.Agent.__new__(agent.Agent)
        instance.store = sqlite3.connect(':memory:')
        instance.store.execute('create table outbox(hash text primary key,payload text,attempts integer default 0)')
        instance.store.execute('insert into outbox(hash,payload) values(?,?)', ('a',json.dumps({'action':'import','source':'axi_authorized'})))
        with patch.object(instance,'call',side_effect=RuntimeError('offline')):
            with self.assertRaises(RuntimeError): instance.drain()
        self.assertEqual(instance.store.execute('select attempts from outbox').fetchone()[0],1)
        with patch.object(instance,'call',return_value={'inserted':1}): instance.drain()
        self.assertEqual(instance.store.execute('select count(*) from outbox').fetchone()[0],0)
        instance.store.close()

    @unittest.skipUnless(os.name == 'nt','Windows DPAPI only')
    def test_windows_dpapi_roundtrip(self):
        value=b'local-test-credential'
        encrypted=agent.protect(value)
        self.assertNotIn(value,encrypted)
        self.assertEqual(agent.protect(encrypted,True),value)

if __name__ == '__main__': unittest.main()
