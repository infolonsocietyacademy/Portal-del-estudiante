import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import ssl
import sys
import tempfile
import threading
import unittest
from unittest.mock import Mock,patch
import httpx
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import portal_transport as transport

class Handler(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.server.calls.append((self.client_address[1],self.headers.get('x-olfx-agent-token'),self.headers.get('x-region'),body))
        status=401 if body.get('reject') else 200
        data=json.dumps({'ok':True}).encode()
        self.send_response(status);self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    def log_message(self,*args):pass

class TransportTests(unittest.TestCase):
    def setUp(self):
        self.proxy=patch.dict(os.environ,{key:'' for key in ['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy']})
        self.proxy.start()
        self.temp=tempfile.TemporaryDirectory()
        self.route=patch.object(transport,'ROUTE',Path(self.temp.name)/'network-route.json');self.route.start()
        transport._local.client=None;transport._local.failed_route=(None,0);transport._local.http1_only=False
    def tearDown(self):
        transport.close_clients();transport._local.client=None
        self.route.stop();self.temp.cleanup();self.proxy.stop()
    def test_session_reuses_tcp_and_refreshes_credentials_without_replaying_rejection(self):
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler);server.calls=[]
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        try:
            with patch.object(transport,'ENDPOINT',f'http://127.0.0.1:{server.server_port}/test'):
                transport.post('first-token',{'action':'probe'})
                transport.post('second-token',{'action':'probe'})
                self.assertEqual(server.calls[0][0],server.calls[1][0])
                self.assertEqual([row[1] for row in server.calls],['first-token','second-token'])
                with self.assertRaises(httpx.HTTPStatusError):transport.post('token',{'reject':True})
                self.assertEqual(len(server.calls),3)
                transport.post('third-token',{'action':'probe'})
                self.assertEqual(len(server.calls),4)
        finally:
            transport.close_clients();server.shutdown();server.server_close();thread.join(2)
    def test_clients_are_isolated_between_ping_and_worker_threads_and_verify_tls(self):
        main=transport._client();items=[]
        thread=threading.Thread(target=lambda:items.append(transport._client()));thread.start();thread.join()
        self.assertIsNot(main,items[0])
        context=main._transport._pool._ssl_context
        self.assertTrue(context.check_hostname);self.assertEqual(context.verify_mode,ssl.CERT_REQUIRED)
    def test_region_selection_ignores_small_differences_and_uses_large_improvement(self):
        for samples,want in [({'automatic':302,'us-west-2':150},'us-west-2'),({'automatic':100,'us-west-2':95},None),({'automatic':100,'us-west-2':120},None),({'automatic':None,'us-west-2':150},'us-west-2'),({'automatic':100,'us-west-2':None},None)]:
            self.assertEqual(transport.choose_region(samples),want)
    def test_optimizer_uses_three_warmed_samples_and_writes_no_credentials(self):
        elapsed=[0]
        def record(*args,region=None,**kwargs):
            elapsed[0]+={None:.3,'us-east-1':.15,'us-west-2':.1}[region]
            return {'ok':True}
        probe=Mock(side_effect=record)
        clock=lambda:elapsed[0]
        values,region=transport.optimize_network('PRIVATE-TOKEN',probe,clock)
        self.assertEqual(region,'us-west-2');self.assertEqual(probe.call_count,24)
        self.assertAlmostEqual(values['automatic'],300);self.assertAlmostEqual(values['us-west-2'],100)
        self.assertNotIn('PRIVATE-TOKEN',transport.ROUTE.read_text())
        self.assertEqual(transport.selected_region(),'us-west-2')
    def test_outage_falls_back_on_next_call_without_replaying_this_call(self):
        transport.ROUTE.write_text(json.dumps({'region':'us-west-2'}))
        request=httpx.Request('POST',transport.ENDPOINT)
        with patch.object(transport,'post',side_effect=[httpx.ReadTimeout('uncertain',request=request),{'ok':True}]) as post:
            with self.assertRaises(httpx.ReadTimeout):transport.request('token',{'action':'agent-permit'})
            self.assertEqual(post.call_count,1)
            transport.request('token',{'action':'agent-permit'})
            self.assertIsNone(post.call_args.kwargs['region'])
    def test_all_failed_benchmarks_leave_automatic_routing_and_invalid_config_is_ignored(self):
        probe=Mock(side_effect=OSError())
        _,region=transport.optimize_network('token',probe)
        self.assertIsNone(region);self.assertIsNone(transport.selected_region())
        transport.ROUTE.write_text('[]');self.assertIsNone(transport.selected_region())

    def test_east_route_can_win_but_small_changes_keep_the_current_route(self):
        self.assertEqual(transport.choose_region({'automatic':140,'us-east-1':70,'us-west-2':115},'us-west-2'),'us-east-1')
        self.assertEqual(transport.choose_region({'automatic':105,'us-east-1':110,'us-west-2':115},'us-west-2'),'us-west-2')
        transport.ROUTE.write_text(json.dumps({'region':'us-east-1'}));self.assertEqual(transport.selected_region(),'us-east-1')
    def test_benchmark_interleaves_only_read_only_authenticated_probes(self):
        probe=Mock(return_value={'ok':True})
        transport.optimize_network('local-token',probe)
        routes=[call.kwargs['region'] for call in probe.call_args_list]
        self.assertEqual(routes,[None,None,'us-east-1','us-east-1','us-west-2','us-west-2']*4)
        self.assertTrue(all(call.args[0]=='local-token' and call.args[1]['action'] in ('agent-ping','agent-roster') for call in probe.call_args_list))
    def test_stopping_background_optimizer_preserves_current_route_and_does_not_probe(self):
        transport.ROUTE.write_text(json.dumps({'region':'us-west-2'}))
        stop=Mock();stop.is_set.return_value=True;probe=Mock()
        _,region=transport.optimize_network('token',probe,stop=stop)
        self.assertEqual(region,'us-west-2');probe.assert_not_called()
        self.assertEqual(transport.selected_region(),'us-west-2')
        stop.wait.return_value=True
        with patch.object(transport,'optimize_network') as optimize:
            transport.maintain_route('token',stop);optimize.assert_not_called()
    def test_protocol_error_does_not_replay_request_and_allows_http1_for_future_calls(self):
        client=Mock();client.post.side_effect=httpx.RemoteProtocolError('stream failed')
        with patch.object(transport,'_client',return_value=client),patch.object(transport,'_discard_client'):
            with self.assertRaises(httpx.RemoteProtocolError):transport.post('token',{'action':'agent-permit'})
        self.assertEqual(client.post.call_count,1);self.assertTrue(transport._local.http1_only)

    def test_better_ping_never_justifies_materially_slower_control_requests(self):
        ping={'automatic':90,'us-east-1':50,'us-west-2':100}
        control={'automatic':220,'us-east-1':400,'us-west-2':120}
        self.assertEqual(transport.choose_region(ping,'us-west-2',control),'us-west-2')
        control['us-east-1']=70
        self.assertEqual(transport.choose_region(ping,'us-west-2',control),'us-east-1')
