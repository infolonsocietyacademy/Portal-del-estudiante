import importlib.util
import json
from pathlib import Path
import sys
import subprocess
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from copy_bot import Blocked
import background_v3
import local_runtime
from update_v3_background import validate_package, sha
from windows_control_v3 import registration_script, write_launchers


class BackgroundTests(unittest.TestCase):
    def test_automatic_task_uses_gui_python_and_no_console_runtime_entry(self):
        code=registration_script(Path('C:/OLFX Space'))
        self.assertIn('pythonw.exe',code)
        self.assertIn('background_v3.py',code)
        self.assertNotIn('local_runtime.py',code)
        self.assertIn('-MultipleInstances IgnoreNew',code)
        self.assertIn('-LogonType Interactive',code)
        self.assertNotIn('Start-ScheduledTask',code)

    def test_background_failure_is_saved_without_opening_or_prompting_for_a_console(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            with patch.object(background_v3,'HOME',root),patch.object(background_v3,'BASE',root/'data'),patch.object(local_runtime,'main',side_effect=Blocked('test startup error')),patch('builtins.input',side_effect=AssertionError('background prompt')):
                self.assertEqual(background_v3.run_background(),1)
            saved=json.loads((root/'data'/'last-background-error.json').read_text())
            self.assertEqual(saved['error'],'test startup error')
            self.assertIn('test startup error',(root/'OLFXCopy'/'logs'/'v3-background.log').read_text())

    def test_manual_start_launcher_controls_task_instead_of_running_another_engine(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);write_launchers(root)
            code=(root/'INICIAR_V3.py').read_text()
            self.assertIn("run('start')",code)
            self.assertNotIn('subprocess',code)
            self.assertNotIn('local_runtime.py',code)
            self.assertIn('input(',code)
            for path in root.glob('*.py'):
                compile(path.read_text(),str(path),'exec')

    def test_update_rejects_changed_package_before_mutating_installation(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);app=root/'app';app.mkdir();file=app/'test.py';file.write_text('value=1\n')
            (root/'MANIFIESTO.json').write_text(json.dumps({'runtime':{'test.py':sha(file)}}))
            self.assertIn('runtime',validate_package(app))
            file.write_text('value=2\n')
            with self.assertRaises(Blocked):validate_package(app)

    @unittest.skipUnless(sys.platform=='win32','Windows Task Scheduler objects')
    def test_background_task_script_constructs_native_objects_without_registering_a_task(self):
        script=registration_script(Path('C:/OLFX Space'))
        read_only='\n'.join(line for line in script.splitlines() if not line.startswith('Register-ScheduledTask'))
        result=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command','-'],input=read_only,text=True,capture_output=True)
        self.assertEqual(result.returncode,0,result.stderr)


if __name__=='__main__':unittest.main()
