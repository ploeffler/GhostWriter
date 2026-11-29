"""#485: Testmodule parallel ausführen und Laufzeiten melden."""
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import run_tests


class RunTestsTest(unittest.TestCase):
    def test_typesetting_modules_first(self):
        ordered = run_tests.order(['test_select_tests', 'test_cover', 'test_workflow_pipefail'])
        self.assertEqual(ordered[0], 'test_cover')

    def test_runs_modules_and_reports(self):
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/run_tests.py'), 'test_workflow_pipefail',
                            'test_select_tests', '--jobs', '2'], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('in 2 Modulen', r.stdout)
        self.assertIn('Langsamste Module:', r.stdout)
        self.assertTrue(r.stdout.rstrip().endswith('OK'))

    def test_unknown_module_fails(self):
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/run_tests.py'), 'test_gibt_es_nicht'],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 1)
        self.assertIn('Unbekannte Testmodule', r.stderr)

    def test_count_reads_unittest_summary(self):
        self.assertEqual(run_tests.count('...\nRan 12 tests in 0.3s\n\nOK\n'), 12)

    def test_skipped_reasons_are_counted_from_verbose_output(self):   # #856
        out = ("test_a (m.C.test_a) ... ok\ntest_b (m.C.test_b) ... skipped 'pandoc fehlt'\n"
               "test_c (m.C.test_c)\nBeschreibung ... skipped \"Node nicht vorhanden\"\n"
               "test_d (m.C.test_d) ... skipped 'pandoc fehlt'\n")
        reasons = run_tests.skipped(out)
        self.assertEqual(dict(reasons), {'pandoc fehlt': 2, 'Node nicht vorhanden': 1})
        lines = run_tests.skipped_lines(reasons)
        self.assertIn('Übersprungen: 3 Tests', lines[0])
        self.assertIn('2 × pandoc fehlt', lines[1])
        self.assertEqual(run_tests.skipped_lines(run_tests.skipped('test_a ... ok\n')), [])

    def test_failure_text_drops_the_per_test_lines(self):
        out = 'test_a (m.C.test_a) ... ok\ntest_b (m.C.test_b) ... FAIL\n\n======================\nFAIL: test_b\nTraceback\n'
        self.assertTrue(run_tests.failure_text(out).lstrip().startswith('====='))
        self.assertNotIn('test_a', run_tests.failure_text(out))

    def test_end_message_lists_skipped_tests_of_a_real_run(self):   # #856: echter unittest-Lauf in einem Temp-Verzeichnis
        import contextlib
        import io
        import tempfile
        from unittest import mock
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, 'test_tmp_skip.py').write_text(
                "import shutil, unittest\n\n\nclass T(unittest.TestCase):\n"
                "    def test_ok(self):\n        pass\n\n"
                "    @unittest.skipUnless(shutil.which('programm-gibt-es-nicht'), 'Programm fehlt im Test')\n"
                "    def test_a(self):\n        pass\n\n"
                "    def test_b(self):\n        self.skipTest('Paket fehlt im Test')\n", encoding='utf-8')
            buf = io.StringIO()
            with mock.patch.object(run_tests, 'TESTS', Path(tmp)), contextlib.redirect_stdout(buf):
                code = run_tests.main(['test_tmp_skip', '--jobs', '1'])
        text = buf.getvalue()
        self.assertEqual(code, 0, text)
        self.assertIn('Übersprungen: 2 Tests', text)
        self.assertIn('1 × Programm fehlt im Test', text)
        self.assertIn('1 × Paket fehlt im Test', text)
        self.assertTrue(text.rstrip().endswith('OK'))


if __name__ == '__main__':
    unittest.main()
