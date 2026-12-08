"""#1023: Das Update unterscheidet fehlenden Schreibzugang von vorübergehenden Fehlern, bricht nach dem ersten
Zugangsfehler ab und meldet genau einmal. Nur Attrappen, kein Netz."""
import os
import stat
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import update_from_upstream as up  # noqa: E402
import test_update_eigene_dateien as base  # noqa: E402

git = base.git

DENIED = ('remote: Permission to chillyconcane/Portolan.git denied to chillyconcane.\n'
          'fatal: unable to access \'https://github.com/chillyconcane/Portolan/\': The requested URL returned error: 403')


class PushKindTest(unittest.TestCase):
    def test_denied_is_recognised(self):
        self.assertEqual(up.push_kind(DENIED), 'denied')
        self.assertEqual(up.push_kind('remote: Write access to repository not granted.'), 'denied')

    def test_plain_403_and_rate_limit_are_not_denied(self):
        self.assertEqual(up.push_kind('fatal: unable to access: The requested URL returned error: 403'), 'other')
        self.assertEqual(up.push_kind('remote: Permission to a/b.git denied. secondary rate limit exceeded'), 'other')

    def test_transient_and_stale_unchanged(self):
        self.assertEqual(up.push_kind('remote: Internal Server Error'), 'transient')
        self.assertEqual(up.push_kind('! [rejected] (non-fast-forward)'), 'stale')

    def test_error_text_names_cause_and_way(self):
        text = up.push_error('main', DENIED)
        self.assertTrue(text.startswith(up.DENIED_HEAD))
        self.assertIn('GHOSTWRITER_UPDATE_TOKEN', text)
        self.assertNotIn('versucht es erneut', text)


class StopAfterDeniedTest(base.LibraryUpdateTest):
    def test_stops_after_first_denied_push_and_reports_once(self):
        for n in range(1, 6):
            git(self.lib, 'push', '-q', 'origin', f'main:refs/heads/buch/b{n}')
        hook = self.origin / 'hooks' / 'pre-receive'
        hook.write_text('#!/bin/sh\necho "Permission to me/lib.git denied to bob." >&2\nexit 1\n')
        hook.chmod(hook.stat().st_mode | stat.S_IEXEC)
        self.new_program_state()
        issues = []
        with mock.patch.object(up, 'api', side_effect=lambda m, u, d=None: issues.append((m, u, d)) or None):
            status = self.tmp / 'status.json'
            import json
            env_keep = dict(os.environ)
            os.environ.update(GITHUB_REPOSITORY='me/lib', GHOSTWRITER_UPSTREAM_URL=str(self.up), GHOSTWRITER_UPDATE_TOKEN='lokal')
            cwd = os.getcwd()
            os.chdir(self.lib)
            try:
                code = up.main(['x', '--channel', 'main', '--status', str(status)])
            finally:
                os.chdir(cwd)
                os.environ.clear()
                os.environ.update(env_keep)
            results = json.loads(status.read_text(encoding='utf-8'))
        self.assertEqual(code, 1)
        failed = [r for r in results if r['status'] == 'failed']
        skipped = [r for r in results if r['status'] == 'skipped']
        self.assertEqual(len(failed), 1)
        self.assertGreaterEqual(len(skipped), 4)
        self.assertTrue(all('Token ohne Schreibrecht' in r['text'] for r in skipped))
        posts = [i for i in issues if i[0] == 'POST' and i[1] == '/issues']
        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0][2]['title'], up.ACCESS_ISSUE_TITLE)


if __name__ == '__main__':
    unittest.main()
