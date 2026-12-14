"""#599 (Q269): Änderungspaket-Action legt für einen Push auf ghostwriter/<buch> den PR an. Nur Attrappen, kein Netz."""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import aenderungspaket as paket  # noqa: E402


class PureTest(unittest.TestCase):
    def test_book_from_work(self):
        self.assertEqual(paket.book_from_work('ghostwriter/buch/mein-buch'), 'buch/mein-buch')
        for bad in ('main', 'ghostwriter/', 'ghostwriter/chat/2026-12-14', 'ghostwriter/../x', 'ghostwriter/buch//x'):
            with self.subTest(bad=bad):
                with self.assertRaises(paket.PaketError):
                    paket.book_from_work(bad)

    def test_only_without_open_pr_and_with_changes(self):
        self.assertTrue(paket.needs_pull_request(0, 3))
        self.assertFalse(paket.needs_pull_request(1, 3))
        self.assertFalse(paket.needs_pull_request(0, 0))
        self.assertFalse(paket.needs_pull_request('x', 3))

    def test_payload(self):
        self.assertEqual(paket.pull_payload('buch/x', 'ghostwriter/buch/x'),
                         {'base': 'buch/x', 'head': 'ghostwriter/buch/x',
                          'title': 'GhostWriter: offene Änderungen',
                          'body': 'Offene Änderungen aus GhostWriter. Übernommen wird erst nach Bestätigung.'})


class CliTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.bin = self.root / 'bin'
        self.bin.mkdir()
        self.log = self.root / 'gh.log'
        (self.bin / 'gh').write_text(
            '#!/bin/bash\n'
            'printf "%s\\n" "$*" >> "$GH_LOG"\n'
            'case "$*" in\n'
            '  *"/pulls?state=open"*) if [ "${GH_QUERY_FAIL:-0}" = "1" ]; then exit 1; fi; printf "%s\\n" "${GH_OPEN:-[]}" ;;\n'
            '  *"/compare/"*) if [ "${GH_COMPARE_FAIL:-0}" = "1" ]; then exit 1; fi; printf "{\\"ahead_by\\": %s}\\n" "${GH_AHEAD:-3}" ;;\n'
            '  *"-X POST"*) if [ "${GH_CREATE_FAIL:-0}" = "1" ]; then exit 1; fi; printf "%s\\n" \'{"html_url":"https://github.com/o/r/pull/9"}\' ;;\n'
            '  *) exit 2 ;;\n'
            'esac\n', encoding='utf-8')
        (self.bin / 'gh').chmod(0o755)

    def run_cli(self, *args, **env_extra):
        env = os.environ.copy()
        env.update({'PATH': str(self.bin) + os.pathsep + os.defpath, 'GH_LOG': str(self.log),
                    'GITHUB_REPOSITORY': 'o/r'})
        env.update(env_extra)
        return subprocess.run([sys.executable, str(ROOT / 'scripts/aenderungspaket.py'), *args],
                              capture_output=True, text=True, env=env, cwd=ROOT)

    def log_text(self):
        return self.log.read_text(encoding='utf-8') if self.log.exists() else ''

    def test_creates_pull_request(self):
        result = self.run_cli('--book', 'buch/x', '--work', 'ghostwriter/buch/x')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Änderungspaket: https://github.com/o/r/pull/9', result.stdout)
        self.assertIn('-X POST', self.log_text())
        self.assertIn('head=ghostwriter/buch/x', self.log_text())

    def test_existing_pull_request_is_not_duplicated(self):
        result = self.run_cli('--book', 'buch/x', '--work', 'ghostwriter/buch/x',
                              GH_OPEN='[{"number":1}]')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Änderungspaket vorhanden', result.stdout)
        self.assertNotIn('-X POST', self.log_text())

    def test_without_changes_is_a_no_op(self):
        result = self.run_cli('--book', 'buch/x', '--work', 'ghostwriter/buch/x', GH_AHEAD='0')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Keine Änderungen', result.stdout)
        self.assertNotIn('-X POST', self.log_text())

    def test_api_errors_warn_but_do_not_abort_the_push(self):
        for env in ({'GH_QUERY_FAIL': '1'}, {'GH_COMPARE_FAIL': '1'}, {'GH_CREATE_FAIL': '1'}):
            with self.subTest(env=env):
                result = self.run_cli('--book', 'buch/x', '--work', 'ghostwriter/buch/x', **env)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertTrue(result.stdout.startswith('::warning::'), result.stdout)

    def test_invalid_work_branch_is_an_error(self):
        result = self.run_cli('--book', 'buch/x', '--work', 'ghostwriter/chat/abc')
        self.assertEqual(result.returncode, 2)
        self.assertIn('Kein Buch-Arbeits-Branch', result.stderr)


class WorkflowTest(unittest.TestCase):
    def test_push_on_work_branch_creates_pr(self):
        data = yaml.safe_load((ROOT / '.github/workflows/aenderungspaket.yml').read_text(encoding='utf-8'))
        on = data.get('on', data.get(True))
        self.assertEqual(on['push']['branches'], ['ghostwriter/**'])
        self.assertIn('workflow_dispatch', on)
        self.assertIn('workflow_call', on)
        self.assertEqual(data['permissions']['pull-requests'], 'write')
        self.assertEqual(data['permissions']['contents'], 'read')
        text = yaml.safe_dump(data, allow_unicode=True)
        self.assertIn('scripts/aenderungspaket.py --book', text)
        self.assertIn('GH_TOKEN: ${{ github.token }}', text)
        self.assertIn("vars.GHOSTWRITER_ACTIONS_PAUSED != 'true'", data['jobs']['paket']['if'])
        self.assertIn("!startsWith(github.ref_name, 'ghostwriter/chat/')", data['jobs']['paket']['if'])


if __name__ == '__main__':
    unittest.main()
