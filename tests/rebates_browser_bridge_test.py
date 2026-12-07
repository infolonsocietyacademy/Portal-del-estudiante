import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import urllib.request
import urllib.error

spec=importlib.util.spec_from_file_location('bridge',Path(__file__).resolve().parents[1]/'rebates-connect'/'browser_bridge.py')
bridge=importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
    def tearDown(self):
        self.tmp.cleanup()
    def test_single_lease_complete_ack_and_no_duplicate_schedule(self):
        config={'source_timezone':'+02:00','from_date':'01/12/2026','to_date':'07/12/2026'}
        bridge.schedule(self.tmp.name,config)
        job=bridge.poll(self.tmp.name)['job']
        self.assertIsNone(bridge.poll(self.tmp.name)['job'])
        bridge.finish(self.tmp.name,{'job_id':job['id'],'complete':True,'rows':[]})
        self.assertEqual(bridge.completed(self.tmp.name),[(job['id'],[])])
        bridge.acknowledge(self.tmp.name,job['id'])
        bridge.schedule(self.tmp.name,config)
        self.assertIsNone(bridge.poll(self.tmp.name)['job'])
    def test_partial_and_personal_payloads_rejected(self):
        bridge.schedule(self.tmp.name,{})
        key=bridge.poll(self.tmp.name)['job']['id']
        with self.assertRaises(ValueError):bridge.finish(self.tmp.name,{'job_id':key,'rows':[]})
        with self.assertRaises(ValueError):bridge.finish(self.tmp.name,{'job_id':key,'complete':True,'rows':[{'email':'private'}]})
    def test_passive_capture_is_durable_and_rejects_personal_data(self):
        row={'account_number':'123','order_id':'1','platform':'MT5','symbol':'XAUUSD','volume':'0.1','closed_at_raw':'2026-12-04T01:37:00.000','settlement_status':'Paid','amount':'0.18','currency':'USD'}
        result=bridge.capture(self.tmp.name,{'rows':[row]})
        bridge.capture(self.tmp.name,{'rows':[row]})
        self.assertEqual(len(bridge.capture_pending(self.tmp.name)),1)
        bridge.capture_ack(self.tmp.name,result['capture_id'])
        self.assertEqual(bridge.capture_pending(self.tmp.name),[])
        with self.assertRaises(ValueError):bridge.capture(self.tmp.name,{'rows':[{**row,'email':'private'}]})

    def test_loopback_auth_rejects_site_origins_and_missing_secret(self):
        server=bridge.start(self.tmp.name,'test-only-secret',port=0)
        url=f'http://127.0.0.1:{server.server_port}/poll'
        try:
            for headers in [{},{'X-OLFX-Bridge':'test-only-secret','Origin':'https://partner.axi.com'}]:
                with self.assertRaises(urllib.error.HTTPError) as raised:urllib.request.urlopen(urllib.request.Request(url,data=b'{}',headers=headers),timeout=5)
                self.assertEqual(raised.exception.code,403)
            req=urllib.request.Request(url,data=b'{}',headers={'X-OLFX-Bridge':'test-only-secret','Origin':'chrome-extension://'+'a'*32})
            with urllib.request.urlopen(req,timeout=5) as response:self.assertEqual(json.load(response),{'job':None})
        finally:
            server.shutdown()
            server.server_close()

if __name__=='__main__':unittest.main()
