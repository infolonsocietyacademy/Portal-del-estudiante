import base64
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from copy_bot import Blocked
from install_vps import powershell, stop_script, registration_script


class InstallerTests(unittest.TestCase):
    def test_complete_unicode_script_and_explicit_success(self):
        script = "Write-Output 'instalación C:/Users/O''Brien/OLFX'"
        with patch('install_vps.subprocess.run', return_value=subprocess.CompletedProcess([], 0, 'OK', '')) as run:
            powershell(script)
        args, kwargs = run.call_args
        self.assertEqual(args[0][:4], ['powershell.exe', '-NoProfile', '-NonInteractive', '-EncodedCommand'])
        code = base64.b64decode(args[0][4]).decode('utf-16le')
        self.assertIn(script, code)
        self.assertIn('exit 0', code)
        self.assertIn('catch {', code)
        self.assertIn('exit 1', code)
        self.assertNotIn('input', kwargs)
        self.assertEqual(kwargs['timeout'], 90)

    def test_error_includes_phase_and_code_without_echoing_sensitive_output(self):
        result = subprocess.CompletedProcess([], 1,
            'PRIVATE-TEST-TOKEN\nOLFX_TASK_ERROR:{"code":-2147024891,"category":"PermissionDenied"}\n',
            'PRIVATE-TEST-PASSWORD')
        with patch('install_vps.subprocess.run', return_value=result):
            with self.assertRaises(Blocked) as raised:
                powershell('throw', 'registrar o iniciar la tarea')
        self.assertIn('registrar o iniciar', str(raised.exception))
        self.assertIn('0x80070005', str(raised.exception))
        self.assertNotIn('PRIVATE', str(raised.exception))

    def test_timeouts_missing_powershell_and_unstructured_errors_are_actionable(self):
        for error in (FileNotFoundError(), subprocess.TimeoutExpired('powershell.exe', 90)):
            with self.subTest(error=type(error).__name__), patch('install_vps.subprocess.run', side_effect=error):
                with self.assertRaisesRegex(Blocked, 'PowerShell no respondió'):
                    powershell('')
        with patch('install_vps.subprocess.run', return_value=subprocess.CompletedProcess([], 1, 'SECRET', 'SECRET')):
            with self.assertRaisesRegex(Blocked, 'salida 1'):
                powershell('')

    @unittest.skipUnless(sys.platform == 'win32', 'Windows PowerShell task provider')
    def test_first_install_without_existing_task_succeeds_without_mutation(self):
        # No task is created/deleted. The random name cannot match the real copier.
        powershell(stop_script('OLFX test missing ' + str(uuid.uuid4())))

    @unittest.skipUnless(sys.platform == 'win32', 'Windows PowerShell exception handling')
    def test_native_error_is_caught_even_if_followed_by_a_successful_command(self):
        with self.assertRaisesRegex(Blocked, 'código 0x'):
            powershell("throw 'PRIVATE-TEST-PASSWORD'\nWrite-Output 'must not run'")

    @unittest.skipUnless(sys.platform == 'win32', 'Windows ScheduledTasks parameter validation')
    def test_unicode_and_quoted_paths_build_valid_task_objects_without_registering(self):
        script = registration_script(Path("C:/Users/Andrés O'Brien/venv/pythonw.exe"),
                                     Path("C:/Users/Andrés O'Brien/app/copy_vps.py"))
        read_only = '\n'.join(line for line in script.splitlines()
                              if not line.startswith(('Register-ScheduledTask', 'Start-ScheduledTask')))
        powershell(read_only)


if __name__ == '__main__':
    unittest.main()
