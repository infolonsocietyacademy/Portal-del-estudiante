import asyncio
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock
spec=importlib.util.spec_from_file_location('gateway',Path(__file__).resolve().parents[1]/'vps-charts'/'server.py')
gateway=importlib.util.module_from_spec(spec);spec.loader.exec_module(gateway)

class ConfigTests(unittest.TestCase):
    def check(self,cfg):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'settings.json';p.write_text(json.dumps(cfg));return gateway.read_config(p)
    def test_refuses_shared_terminal_or_unlicensed_feed(self):
        base={'dedicated_terminal':True,'mt5_path':'dedicated','provider':'broker','origins':['https://portal.example'],'symbols':{}}
        self.assertEqual(self.check(base)['symbols'],{})
        with self.assertRaises(ValueError):self.check({**base,'dedicated_terminal':False})
        with self.assertRaises(ValueError):self.check({**base,'symbols':{'GC':{'broker_symbol':'GCG7','price_basis':'last'}}})

class AuthTests(unittest.IsolatedAsyncioTestCase):
    async def test_authorization_checks_server_profile_not_client_claims(self):
        g=gateway.Gateway({},None)
        async def get(url,**kwargs):
            class R:
                status_code=200
                def json(self):return {'id':'user'} if '/auth/' in url else [{'role':'student','status':'active','market_data_enabled':False}]
            return R()
        await g.http.aclose();g.http=Mock();g.http.get=get
        self.assertFalse(await g.authorized('jwt'))
        g.executor.shutdown()
    async def test_shared_history_cache_reads_only_last_two_bars_on_refresh(self):
        g=gateway.Gateway({},None);calls=[]
        async def call(fn,asset,frame,count):
            calls.append(count);return ([{'time':10,'open':1,'high':2,'low':1,'close':2}],10000)
        g.call_mt=call
        await g.refresh('GC','1m');await g.refresh('GC','1m')
        self.assertEqual(calls,[1500])
        await g.refresh('GC','1m',force=True);self.assertEqual(calls,[1500,2])
        await g.http.aclose();g.executor.shutdown()
    async def test_futures_cannot_use_cfd_alias(self):
        mt=Mock();mt.terminal_info.return_value=Mock(connected=True);mt.symbol_info.return_value=Mock(expiration_time=0)
        mt.symbol_select.return_value=True
        g=gateway.Gateway({'symbols':{'GC':{'broker_symbol':'XAUUSD'}}},mt)
        with self.assertRaisesRegex(RuntimeError,'CFD'):g.read_market('GC','1m')
        await g.http.aclose();g.executor.shutdown()

if __name__=='__main__':unittest.main()

class WebSocketTests(unittest.IsolatedAsyncioTestCase):
    async def test_authenticated_transport_history_tick_and_round_trip(self):
        from websockets.asyncio.client import connect
        from websockets.asyncio.server import serve
        import time
        g=gateway.Gateway({'provider':'TRANSPORT TEST FIXTURE','symbols':{'XAUUSD':{'broker_symbol':'XAUUSD','price_basis':'bid'}}},None)
        async def auth(token):return token=='test-only'
        async def refresh(asset,frame,force=False):
            return {'bars':[{'time':1800000000,'open':1,'high':2,'low':1,'close':2}], 'tick_time':int(time.time()*1000)}
        g.authorized=auth;g.refresh=refresh
        async with serve(g.handle,'127.0.0.1',0,origins=['https://portal.example']) as server:
            port=server.sockets[0].getsockname()[1]
            async with connect(f'ws://127.0.0.1:{port}',origin='https://portal.example',proxy=None) as ws:
                await ws.send(json.dumps({'type':'auth','token':'test-only','symbol':'XAUUSD','timeframe':'1m'}))
                self.assertEqual(json.loads(await ws.recv())['type'],'ready')
                self.assertEqual(json.loads(await ws.recv())['type'],'history')
                await ws.send(json.dumps({'type':'ping','id':'123'}));self.assertEqual(json.loads(await ws.recv()),{'type':'pong','id':'123'})
                poll=asyncio.create_task(g.poll())
                self.assertEqual(json.loads(await ws.recv())['type'],'bar')
                poll.cancel()
                try:await poll
                except asyncio.CancelledError:pass
            async with connect(f'ws://127.0.0.1:{port}',origin='https://portal.example',proxy=None) as ws:
                await ws.send(json.dumps({'type':'auth','token':'invalid','symbol':'XAUUSD','timeframe':'1m'}))
                from websockets.exceptions import ConnectionClosedError
                with self.assertRaises(ConnectionClosedError):await ws.recv()
                self.assertEqual(ws.close_code,4401)
        await g.http.aclose();g.executor.shutdown()


class PrivatePreviewTests(unittest.IsolatedAsyncioTestCase):
    async def test_server_profile_enforces_admin_only_even_for_enabled_students(self):
        g=gateway.Gateway({'private_only':True},None)
        await g.http.aclose()
        profile={'role':'student','status':'active','market_data_enabled':True}
        async def get(url,**kwargs):
            return Mock(status_code=200,json=lambda:{'id':'synthetic-user'} if '/auth/' in url else [profile])
        g.http=Mock();g.http.get=get
        try:
            self.assertFalse(await g.authorized('SYNTHETIC-TEST'))
            profile.update(role='admin');self.assertTrue(await g.authorized('SYNTHETIC-TEST'))
            profile.update(status='blocked');self.assertFalse(await g.authorized('SYNTHETIC-TEST'))
        finally:g.executor.shutdown()

    async def test_private_config_requires_identity_and_cannot_enable_public_distribution(self):
        base={'dedicated_terminal':True,'mt5_path':'separate','provider':'AXI FIXTURE','origins':['https://portal.test'],'symbols':{'XAUUSD':{'broker_symbol':'XAUUSD','price_basis':'bid'}}}
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'settings.json'
            for cfg,allowed in [(base,False),({**base,'private_only':True},False),({**base,'private_only':True,'account_login':'123','account_server':'AXI TEST'},True)]:
                path.write_text(json.dumps(cfg))
                if allowed:self.assertTrue(gateway.read_config(path)['private_only'])
                else:
                    with self.assertRaises(ValueError):gateway.read_config(path)


class MemberSwitchTests(unittest.IsolatedAsyncioTestCase):
    async def test_market_data_switch_is_enforced_server_side_and_revocable(self):
        # Even a leftover legacy private flag cannot override explicit portal-members mode.
        g=gateway.Gateway({'access_mode':'portal_members','private_only':True},None)
        await g.http.aclose();profile={'role':'student','status':'active','market_data_enabled':False}
        async def get(url,**kwargs):
            return Mock(status_code=200,json=lambda:{'id':'synthetic-user'} if '/auth/' in url else [profile])
        g.http=Mock();g.http.get=get
        try:
            self.assertFalse(await g.authorized('SYNTHETIC-TEST'))
            profile['market_data_enabled']=True;self.assertTrue(await g.authorized('SYNTHETIC-TEST'))
            profile['market_data_enabled']=False;self.assertFalse(await g.authorized('SYNTHETIC-TEST'))
            profile.update(market_data_enabled=True,status='blocked');self.assertFalse(await g.authorized('SYNTHETIC-TEST'))
            profile.update(role='admin',status='active',market_data_enabled=False);self.assertTrue(await g.authorized('SYNTHETIC-TEST'))
        finally:g.executor.shutdown()

    async def test_member_feed_requires_known_mt5_account_and_explicit_symbols(self):
        cfg={'dedicated_terminal':True,'access_mode':'portal_members','provider':'AXI FIXTURE','mt5_path':'separate','origins':['https://portal.test'],'symbols':{'XAUUSD':{'broker_symbol':'XAUUSD.a','price_basis':'bid'}}}
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'settings.json';p.write_text(json.dumps(cfg))
            with self.assertRaises(ValueError):gateway.read_config(p)
            p.write_text(json.dumps({**cfg,'account_login':'123','account_server':'AXI TEST'}))
            self.assertEqual(gateway.read_config(p)['symbols']['XAUUSD']['broker_symbol'],'XAUUSD.a')
