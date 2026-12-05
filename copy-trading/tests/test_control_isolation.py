"""Real threads, synthetic network: no credentials and no trading terminals."""
import contextlib
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import local_runtime as runtime


class ControlIsolationTests(unittest.TestCase):
    def test_blocked_presence_does_not_block_control_roster(self):
        stop=threading.Event();presence_started=threading.Event();release=threading.Event();roster_read=threading.Event()
        errors=[]
        def request(token,body):
            if body['action']=='agent-presence':
                presence_started.set();release.wait(3);return {'ok':True}
            self.assertEqual(body['action'],'agent-roster')
            roster_read.set();stop.set();return {'groups':[]}
        def run():
            try:runtime.control_loop(stop)
            except Exception as exc:errors.append(exc)
        with tempfile.TemporaryDirectory() as directory, patch.object(runtime,'BASE',Path(directory)),patch.object(runtime,'local_config',return_value={'agent_token':'synthetic-test-only'}),patch.object(runtime,'request',side_effect=request),patch.object(runtime,'WindowsChildJob',side_effect=lambda:contextlib.nullcontext(None)):
            thread=threading.Thread(target=run);thread.start()
            try:
                self.assertTrue(presence_started.wait(1))
                self.assertTrue(roster_read.wait(1),'Presence must not precede authorization work')
                self.assertFalse(release.is_set())
            finally:
                release.set();stop.set();thread.join(timeout=3)
            self.assertFalse(thread.is_alive());self.assertEqual(errors,[])

    def test_stopped_presence_never_makes_a_request(self):
        stop=threading.Event();stop.set()
        with patch.object(runtime,'request') as request:
            runtime.presence_loop('synthetic',stop,lambda:0)
            request.assert_not_called()
