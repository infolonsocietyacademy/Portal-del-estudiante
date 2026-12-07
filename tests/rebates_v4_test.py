import importlib.util
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'rebates-connect'))
import browser_bridge as bridge
import olfx_rebates_connect as service

class V4Tests(unittest.TestCase):
    @unittest.skipUnless(sys.platform=='win32','PowerShell syntax requires Windows')
    def test_v4_installer_powershell_syntax_without_installing(self):
        import ast,os,subprocess
        source=(Path(__file__).resolve().parents[1]/'rebates-connect'/'bridge_v4_installer.py').read_text(encoding='utf-8')
        scripts=[n.value for n in ast.walk(ast.parse(source)) if isinstance(n,ast.Constant) and isinstance(n.value,str) and ('$ErrorActionPreference' in n.value or n.value.startswith('Start-ScheduledTask') or n.value.startswith('Stop-ScheduledTask'))]
        for script in scripts:
            with tempfile.TemporaryDirectory() as root:
                path=Path(root)/'syntax.ps1';path.write_text(script,encoding='utf-8')
                env={**os.environ,'OLFX_PS_TEST_FILE':str(path)}
                subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',"$t=$null;$e=$null;[System.Management.Automation.Language.Parser]::ParseFile($env:OLFX_PS_TEST_FILE,[ref]$t,[ref]$e)|Out-Null;if($e.Count){$e|Write-Error;exit 1}"],env=env,check=True)

    def test_runtime_has_no_portal_tokens_and_expires_when_service_stops(self):
        with tempfile.TemporaryDirectory() as root:
            bridge.put_runtime(root,'service',{'mode':'browser_observed','accounts':[]})
            self.assertTrue(bridge.get_runtime(root,'service')['available'])
            self.assertFalse(bridge.get_runtime(root,'service',max_age=-1)['available'])

    def test_manual_job_survives_automatic_toggle_off_and_is_not_rescheduled(self):
        with tempfile.TemporaryDirectory() as root,patch.object(service,'ROOT',Path(root)):
            agent=service.Agent.__new__(service.Agent)
            agent.store=sqlite3.connect(':memory:');agent.store.execute('create table outbox(hash text,payload text,attempts int)')
            config={'mode':'axi_authorized','authorization_reference':'AXI-WRITTEN-REFERENCE','source_timezone':'+02:00','from_date':'2026-12-01','to_date':'2026-12-07','auto_sync':False,'frequency_seconds':300,'sync_requested_at':'2026-12-07T10:00:00Z','sync_acknowledged_at':None}
            def call(action,**fields):
                if action=='connector_state':return {'connector':config,'accounts':[]}
                if action=='heartbeat' and fields.get('sync_acknowledged_at'):config['sync_acknowledged_at']=fields['sync_acknowledged_at']
                return {}
            agent.call=call
            agent.cycle();job=bridge.poll(root)['job'];self.assertIsNotNone(job)
            agent.cycle();self.assertTrue(bridge.active(root,job['id'])['active'])
            bridge.finish(root,{'job_id':job['id'],'complete':True,'rows':[]})
            agent.cycle();self.assertIsNone(bridge.poll(root)['job'])
            agent.store.close()

    def test_permission_revocation_cancels_running_job(self):
        with tempfile.TemporaryDirectory() as root,patch.object(service,'ROOT',Path(root)):
            bridge.schedule(root,{});job=bridge.poll(root)['job']
            agent=service.Agent.__new__(service.Agent)
            agent.call=lambda action,**kw: {'connector':{'mode':'excel','authorization_reference':''}} if action=='connector_state' else {}
            agent.cycle();self.assertFalse(bridge.active(root,job['id'])['active'])

    def test_standalone_installer_contains_current_sources_without_credentials(self):
        import base64,zlib,ast
        base=Path(__file__).resolve().parents[1]
        tree=ast.parse((base/'downloads'/'OLFX_Rebates_Bridge_V4.py').read_text(encoding='utf-8'))
        payload=next(ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='PAYLOAD' for t in n.targets))
        files=json.loads(zlib.decompress(base64.b64decode(payload)))
        for name,content in files.items():self.assertEqual(content,(base/'rebates-connect'/name).read_text(encoding='utf-8'))
        self.assertNotIn('input(',files['browser_v4.py'])
        self.assertNotIn('refresh_token',files['browser_v4.py'])


class V4AxiTests(unittest.IsolatedAsyncioTestCase):
    async def test_pagination_never_delivers_partial_after_repeated_page(self):
        import browser_v4
        from unittest.mock import AsyncMock
        calls=[]
        async def local(token,route,body=None):
            calls.append((route,body))
            if route=='service-state':return {'available':True,'mode':'axi_authorized'}
            if route=='continue':return {'active':True}
            return {'ok':True}
        page=type('Page',(),{'evaluate':AsyncMock(return_value='<report>')})()
        parsed={'count':10,'fingerprint':'same','rows':[{'example':'not-delivered'}]}
        with patch.object(browser_v4,'local',side_effect=local),patch.object(browser_v4,'parse',new=AsyncMock(return_value=parsed)),patch.object(browser_v4.asyncio,'sleep',new=AsyncMock()):
            await browser_v4.authorized_job('local-only',{'id':'a'*64,'source_timezone':'+02:00'},page,None,'')
        results=[body for route,body in calls if route=='result']
        self.assertEqual(results,[{'job_id':'a'*64,'error':'pagination_repeated'}])

    async def test_stale_service_prevents_any_axi_query(self):
        import browser_v4
        from unittest.mock import AsyncMock
        async def local(token,route,body=None):return {'available':False} if route=='service-state' else {'ok':True}
        page=type('Page',(),{'evaluate':AsyncMock()})()
        with patch.object(browser_v4,'local',side_effect=local):
            await browser_v4.authorized_job('local-only',{'id':'a'*64,'source_timezone':'+02:00'},page,None,'')
        page.evaluate.assert_not_awaited()

class V4SessionTests(unittest.TestCase):
    def test_report_page_does_not_invalidate_dashboard_login(self):
        from browser_v4 import axi_session_state
        for url in ['https://partner.axi.com/IB/DashboardNew','https://partner.axi.com/Report/IBCustomerSettledRebateReportIB']:
            self.assertEqual(axi_session_state(url,False),'connected')
        self.assertEqual(axi_session_state('https://partner.axi.com/Customer/List',False),'unknown')
        self.assertEqual(axi_session_state('https://partner.axi.com/Customer/List',False,10),'connected')
        self.assertEqual(axi_session_state('https://partner.axi.com/Customer/List',False,61),'unknown')

    def test_login_evidence_overrides_recent_report_and_other_hosts_are_unknown(self):
        from browser_v4 import axi_session_state
        self.assertEqual(axi_session_state('https://partner.axi.com/Account/Login',False,10),'session_expired')
        self.assertEqual(axi_session_state('https://partner.axi.com/Report/Settled',True,10),'session_expired')
        self.assertEqual(axi_session_state('https://partner.axi.com.evil.example/IB/DashboardNew',False,10),'unknown')

class V4StartupTests(unittest.IsolatedAsyncioTestCase):
    async def test_startup_never_navigates_without_fresh_axi_authorization(self):
        import browser_v4
        from unittest.mock import AsyncMock
        for state in [{'available':False,'mode':'axi_authorized'},{'available':True,'mode':'browser_observed'}]:
            with patch.object(browser_v4,'open_settled_report',new=AsyncMock()) as opened:
                self.assertFalse(await browser_v4.prepare_startup('secret',state,None))
                opened.assert_not_awaited()

    async def test_authorized_startup_opens_report_then_requests_service_sync(self):
        import browser_v4
        from unittest.mock import AsyncMock
        with patch.object(browser_v4,'open_settled_report',new=AsyncMock(return_value=True)) as opened,patch.object(browser_v4,'local',new=AsyncMock(return_value={'ok':True})) as local:
            self.assertTrue(await browser_v4.prepare_startup('local-secret',{'available':True,'mode':'axi_authorized'},'page'))
            opened.assert_awaited_once_with('page')
            local.assert_awaited_once_with('local-secret','request-sync')

    async def test_report_navigation_uses_only_actual_same_origin_menu_links(self):
        from browser_v4 import settled_report_link
        links=[{'label':'Settled Rebate Report','href':'https://evil.example/Report/settled'},{'label':'Settled Rebate Report','href':'javascript:alert(1)'},{'label':'Settled Rebate Report','href':'https://partner.axi.com/Report/RealMenuLink'}]
        self.assertEqual(settled_report_link(links),'https://partner.axi.com/Report/RealMenuLink')
        self.assertIsNone(settled_report_link(links[:2]))

    async def test_loopback_startup_request_enforces_mode_and_fresh_service(self):
        with tempfile.TemporaryDirectory() as root:
            with self.assertRaises(ValueError):bridge.request_startup_sync(root)
            bridge.put_runtime(root,'service',{'mode':'browser_observed'})
            with self.assertRaises(ValueError):bridge.request_startup_sync(root)
            bridge.put_runtime(root,'service',{'mode':'axi_authorized'})
            result=bridge.request_startup_sync(root)
            self.assertEqual(result['request_id'],bridge.get_runtime(root,'startup-request')['request_id'])

class V4RawAutomationTests(unittest.TestCase):
    def test_automatic_session_reads_and_delivers_raw_rows_without_letter_or_timezone(self):
        with tempfile.TemporaryDirectory() as root,patch.object(service,'ROOT',Path(root)):
            agent=service.Agent.__new__(service.Agent)
            agent.store=sqlite3.connect(':memory:');agent.store.execute('create table outbox(hash text primary key,payload text,attempts integer default 0)')
            config={'mode':'axi_authorized','authorization_reference':'','source_timezone':None,'from_date':'2026-12-07','to_date':'2026-12-11','auto_sync':True,'frequency_seconds':300}
            calls=[]
            def call(action,**fields):
                calls.append((action,fields))
                if action=='connector_state':return {'connector':config}
                return {'received':len(fields.get('rows',[]))}
            agent.call=call
            agent.cycle();job=bridge.poll(root)['job'];self.assertIsNotNone(job);self.assertIsNone(job['source_timezone'])
            row={'account_number':'123456','order_id':'1','platform':'MT5','symbol':'XAUUSD','volume':'1','closed_at_raw':'2026-12-07T12:00:00','settlement_status':'Paid','amount':'45','currency':'USD'}
            bridge.finish(root,{'job_id':job['id'],'complete':True,'rows':[row]})
            agent.cycle()
            captured=[fields for action,fields in calls if action=='capture'];self.assertEqual(len(captured),1);self.assertEqual(captured[0]['rows'],[row])
            self.assertFalse(any(action=='import' for action,_ in calls))
            agent.store.close()

if __name__=='__main__':unittest.main()
