import copy
import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from copy_bot import Blocked, MT5, State, exclusive
import managed_accounts as managed
from install_vps import registration_script
from scenario import example_config

OWNER='10000000-0000-0000-0000-000000000001'
AGENT='20000000-0000-0000-0000-000000000001'
MASTER='30000000-0000-0000-0000-000000000001'
FOLLOWER='30000000-0000-0000-0000-000000000002'


class ManagedTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        self.template=self.root/'installed'/'terminal64.exe';self.template.parent.mkdir();self.template.write_bytes(b'MT5-test')
        (self.template.parent/'config').mkdir();(self.template.parent/'config'/'servers.dat').write_bytes(b'broker-directory')
        (self.template.parent/'config'/'accounts.dat').write_bytes(b'MUST-NOT-COPY')
        (self.template.parent/'logs').mkdir();(self.template.parent/'logs'/'secret.log').write_text('MUST-NOT-COPY')
        self.patch=patch.object(managed,'DATA',self.root/'data');self.patch.start()
        old=example_config()
        self.group={'id':'g','owner_id':OWNER,'agent_id':AGENT,'mode':'paper','paused':True,'revision':1,'settings':{
            **{k:v for k,v in old.items() if k not in ('master','followers')},'version':2,
            'master':{'account_id':MASTER},'followers':[{**old['followers'][0],'account_id':FOLLOWER,'enabled':True}]}}
        for key in ('login','server','terminal_path'):self.group['settings']['followers'][0].pop(key)
        self.rows=[{'id':identifier,'student_id':OWNER,'agent_id':AGENT,'platform':'mt5','broker_server':'Demo-Server',
                    'login_masked':'****'+str(login)[-4:],'status':'active','encrypted_payload':{'login':str(login),'brokerServer':'Demo-Server','investorPassword':'PRIVATE-TEST-PASSWORD'}}
                   for identifier,login in [(MASTER,100001),(FOLLOWER,100002)]]
        self.decrypt=patch.object(managed,'decrypt_account',side_effect=lambda payload:dict(payload));self.decrypt.start()

    def tearDown(self):
        self.decrypt.stop();self.patch.stop();self.temp.cleanup()

    def resolve(self):return managed.resolve_group(self.group,self.rows,{'mt5_path':str(self.template)})

    def test_terminals_are_automatic_separate_and_do_not_copy_credentials_or_history(self):
        group=self.resolve();cfg=group['settings']
        self.assertNotEqual(cfg['master']['terminal_path'],cfg['followers'][0]['terminal_path'])
        for account in [cfg['master'],*cfg['followers']]:
            root=Path(account['terminal_path']).parent
            self.assertTrue(root.is_relative_to(self.root/'data'))
            self.assertTrue((root/'config'/'servers.dat').is_file())
            self.assertFalse((root/'config'/'accounts.dat').exists());self.assertFalse((root/'logs').exists())
        state=State(self.root/'state.json',cfg,'paper');state.save()
        self.assertNotIn('PRIVATE-TEST-PASSWORD',(self.root/'state.json').read_text())
        self.assertEqual(cfg['master']['_login_password'],'PRIVATE-TEST-PASSWORD')

    def test_references_cannot_escape_directory_or_use_another_owner_or_agent(self):
        for field,value in [('student_id','foreign'),('agent_id','foreign'),('status','revoked'),('platform','mt4'),('broker_server','Changed')]:
            with self.subTest(field=field):
                rows=copy.deepcopy(self.rows);rows[0][field]=value
                with self.assertRaises(Blocked):managed.resolve_group(self.group,rows,{'mt5_path':str(self.template)})
        with self.assertRaises(Blocked):managed.prepare_terminal('../../escape',self.template)

    def test_investor_password_never_authorizes_demo_orders(self):
        self.group['mode']='demo'
        with self.assertRaises(managed.DemoAuthorizationRequired):self.resolve()

    def test_identity_or_terminal_replacement_is_not_silently_accepted(self):
        group=self.resolve();target=Path(group['settings']['master']['terminal_path']).parent
        (target/'olfx-managed.json').write_text('{}')
        with self.assertRaises(Blocked):self.resolve()

    def test_adding_and_readding_receivers_preserves_the_existing_trade_state(self):
        cfg=self.resolve()['settings'];path=self.root/'state.json';state=State(path,cfg,'paper')
        state.follower(cfg['followers'][0]['id'])['records']['position']='already-copied';state.save()
        cfg['followers'].append({**cfg['followers'][0],'id':'second','account_id':'30000000-0000-0000-0000-000000000003','login':100003,'terminal_path':'different.exe'})
        cfg['followers'][0]['id']='renamed-ui-id'
        restored=State(path,cfg,'paper')
        self.assertEqual(restored.follower('renamed-ui-id')['records']['position'],'already-copied')
        self.assertEqual(restored.follower('second')['records'],{})
        cfg['master']['login']=999999
        with self.assertRaises(Blocked):State(path,cfg,'paper')

    def test_portable_login_is_explicit_and_failed_initialize_releases_the_account_lock(self):
        cfg=self.resolve()['settings'];account=cfg['master'];api=Mock();api.initialize.return_value=True
        with patch.object(MT5,'verify',return_value={}):
            with MT5(api,cfg,account):pass
        api.initialize.assert_called_once_with(account['terminal_path'],timeout=10000,portable=True,login=100001,server='Demo-Server',password='PRIVATE-TEST-PASSWORD')
        api.initialize.side_effect=RuntimeError('broken bridge')
        with self.assertRaises(RuntimeError):
            with MT5(api,cfg,account):pass
        with exclusive(Path(account['_terminal_lock'])):pass

    def test_windows_task_has_no_duration_limit_and_restarts_without_changing_windows_login(self):
        code=registration_script(Path('C:/OLFX/venv/pythonw.exe'),Path('C:/OLFX/app/copy_vps.py'))
        self.assertIn('-LogonType Interactive',code)
        self.assertIn('-ExecutionTimeLimit ([TimeSpan]::Zero)',code)
        self.assertIn('-RestartInterval',code);self.assertIn('-MultipleInstances IgnoreNew',code)
        self.assertNotIn('AutoAdminLogon',code);self.assertNotIn('DefaultPassword',code)

    def test_original_rsa_aes_credentials_decrypt_only_with_the_existing_local_private_key(self):
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa, padding
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        private=rsa.generate_private_key(public_exponent=65537,key_size=2048)
        key=AESGCM.generate_key(bit_length=256);iv=os.urandom(12)
        payload={'login':'100001','brokerServer':'Demo-Server','investorPassword':'private-test-only'}
        encrypted={'wrappedKey':base64.b64encode(private.public_key().encrypt(key,padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None))).decode(),
                   'iv':base64.b64encode(iv).decode(),'ciphertext':base64.b64encode(AESGCM(key).encrypt(iv,json.dumps(payload).encode(),None)).decode()}
        connect=self.root/'connector';connect.mkdir();(connect/'private_key.pem').write_bytes(private.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
        self.decrypt.stop()
        try:
            with patch.object(managed,'CONNECT',connect):
                self.assertEqual(managed.decrypt_account(encrypted),payload)
                encrypted['ciphertext']=base64.b64encode(b'wrong-ciphertext').decode()
                with self.assertRaises(Blocked):managed.decrypt_account(encrypted)
        finally:self.decrypt.start()

    @unittest.skipUnless(sys.platform=='win32','Windows PowerShell parser')
    def test_generated_task_registration_is_valid_powershell_without_changing_the_machine(self):
        code=registration_script(Path('C:/OLFX/venv/pythonw.exe'),Path('C:/OLFX/app/copy_vps.py'))
        # Construct the native task objects, but never register or start a task in CI.
        read_only='\n'.join(line for line in code.splitlines() if not line.startswith(('Register-ScheduledTask','Start-ScheduledTask')))
        result=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command','-'],input=read_only,text=True,capture_output=True)
        self.assertEqual(result.returncode,0,result.stderr)

    @unittest.skipUnless(sys.platform=='win32','Windows process job')
    def test_worker_cannot_remain_running_when_supervisor_job_closes(self):
        from windows_job import WindowsChildJob
        process=subprocess.Popen([sys.executable,'-c','import time;time.sleep(60)'],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            job=WindowsChildJob();job.add(process);job.close()
            self.assertIsNotNone(process.wait(timeout=10))
        finally:
            if process.poll() is None:process.kill();process.wait(timeout=5)


if __name__=='__main__':unittest.main()
