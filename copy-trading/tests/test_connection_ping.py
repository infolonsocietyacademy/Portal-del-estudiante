import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import unittest
from unittest.mock import Mock
from connection_ping import measure_ping, ping_loop

class ConnectionPingTests(unittest.TestCase):
    def test_real_elapsed_round_trip_is_reported_after_successful_probe(self):
        request=Mock();clock=Mock(side_effect=[2,2.042])
        self.assertEqual(measure_ping('local-token',request,clock),42)
        self.assertEqual(request.call_args_list[0].args,('local-token',{'action':'agent-ping'}))
        self.assertEqual(request.call_args_list[1].args,('local-token',{'action':'agent-ping','ping_ms':42}))
    def test_failed_probe_never_reports_a_successful_measurement(self):
        request=Mock(side_effect=OSError('offline'))
        with self.assertRaises(OSError):measure_ping('local-token',request)
        self.assertEqual(request.call_count,1)
    def test_stop_prevents_any_new_probe(self):
        stop=Mock();stop.is_set.return_value=True;request=Mock()
        ping_loop('local-token',request,stop);request.assert_not_called()
