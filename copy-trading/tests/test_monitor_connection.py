import csv
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock,patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import monitor_connection as monitor

class MonitorTests(unittest.TestCase):
    def test_failures_clear_current_reading_and_do_not_count_as_zero_latency(self):
        stats=monitor.Stats();stats.add(100);stats.add(None);stats.add(200)
        self.assertEqual(stats.summary()['mean_ms'],150)
        self.assertEqual(stats.summary()['failures_total'],1)
        self.assertEqual(stats.summary()['p95_ms'],200)
        stats.add(float('nan'));self.assertIsNone(stats.current)
        self.assertEqual(monitor.quality(None),'Sin conexión')
        for value,label in [(99,'Excelente'),(100,'Buena'),(250,'Buena'),(251,'Mala')]:self.assertEqual(monitor.quality(value),label)
    def test_copy_heartbeat_expires_even_while_monitor_can_reach_the_server(self):
        with tempfile.TemporaryDirectory() as temp,patch.object(monitor,'DATA',Path(temp)):
            path=Path(temp)/'service-status.json';path.write_text(json.dumps({'last_contact':100,'workers':2,'queued':1}))
            self.assertEqual(monitor.service_status(110)['service'],'Activo')
            self.assertEqual(monitor.service_status(121)['service'],'Sin confirmación reciente')
    def test_probe_uses_read_only_action_and_redacts_failed_responses(self):
        probe=monitor.Probe()
        probe.transport=Mock();probe.transport._local.http_version='HTTP/2';probe.transport.request.return_value={'ok':True}
        with patch.object(monitor,'read_json',side_effect=[{'agent_token':'PRIVATE-TEST-TOKEN-'+'x'*40},{'region':'us-east-1'}]):
            ms,error=probe.sample()
        self.assertIsNotNone(ms);self.assertEqual(error,'');self.assertEqual(probe.protocol,'HTTP/2')
        self.assertEqual(probe.transport.request.call_args.args[1],{'action':'agent-ping'})
        probe.transport.request.side_effect=RuntimeError('PRIVATE-TEST-TOKEN')
        with patch.object(monitor,'read_json',side_effect=[{'agent_token':'x'*50},{}]):ms,error=probe.sample()
        self.assertIsNone(ms);self.assertNotIn('PRIVATE',error)
    def test_csv_is_bounded_by_retention_and_latest_state_has_no_credentials(self):
        with tempfile.TemporaryDirectory() as temp,patch.object(monitor,'ROOT',Path(temp)):
            folder=Path(temp)/'history';folder.mkdir();old=folder/'conexion_2000-01-01.csv';old.write_text('old')
            unrelated=folder/'notes.csv';unrelated.write_text('keep')
            row=dict.fromkeys(monitor.FIELDS);row.update(timestamp='2026-12-03T13:00:00-04:00',ping_ms=90,quality='Excelente')
            monitor.write_history(row);monitor.write_history(row)
            self.assertFalse(old.exists());self.assertTrue(unrelated.exists())
            path=next(folder.glob('conexion_*.csv'))
            with path.open() as stream:self.assertEqual(len(list(csv.DictReader(stream))),2)
            self.assertEqual(json.loads((Path(temp)/'latest.json').read_text())['ping_ms'],90)
            self.assertNotIn('agent_token',(Path(temp)/'latest.json').read_text())
    @unittest.skipUnless(sys.platform=='win32','Windows resource APIs')
    def test_windows_cpu_and_memory_metrics_are_valid(self):
        resources=monitor.WindowsResources();resources.sample();result=resources.sample()
        self.assertGreater(result['ram_total_gb'],0)
        self.assertGreaterEqual(result['ram_pct'],0);self.assertLessEqual(result['ram_pct'],100)
        if result['cpu_pct'] is not None:self.assertTrue(0<=result['cpu_pct']<=100)
    @unittest.skipUnless(sys.platform=='win32','Windows monitor locking')
    def test_only_one_monitor_can_write_history_at_a_time(self):
        with tempfile.TemporaryDirectory() as temp,patch.object(monitor,'ROOT',Path(temp)):
            with monitor.single_monitor():
                with self.assertRaises(RuntimeError):
                    with monitor.single_monitor():pass
            with monitor.single_monitor():pass
    @unittest.skipUnless(sys.platform=='win32','Windows task parameter validation')
    def test_task_objects_are_valid_without_registering_or_starting_any_task(self):
        source=monitor.task_script(Path("C:/Users/Andrés O'Brien/python.exe"),Path("C:/Users/Andrés O'Brien/monitor.py"))
        # No machine mutations: remove the only scheduler write operations.
        source='\n'.join(line for line in source.splitlines() if not line.strip().startswith(('Register-ScheduledTask','Start-ScheduledTask')))
        import base64
        code=base64.b64encode(source.encode('utf-16le')).decode()
        result=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-EncodedCommand',code],capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertNotIn('OLFX Copy VPS',source)

if __name__=='__main__':unittest.main()
