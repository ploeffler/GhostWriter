"""#963: Der Update-Lauf legt im Hauptrepository nie selbst ein Issue an, sondern bietet einen vorbereiteten Link an
(Titel und Text vorausgefüllt, bereinigt, ohne Buchinhalte). Nur Attrappen, kein Netz."""
import os
import sys
import unittest
from pathlib import Path
from unittest import mock
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import update_from_upstream as up  # noqa: E402
import test_update_eigene_dateien as base  # noqa: E402

MANIFEST = {'version': '1.9.21', 'upstream': {'repo': 'ploeffler/GhostWriter'}}


class PreparedLinkTest(unittest.TestCase):
    def test_link_names_repository_version_and_label(self):
        link = up.prepared_issue_link(MANIFEST, 'Prüfung fehlgeschlagen')
        parts = urlparse(link)
        self.assertEqual(parts.netloc, 'github.com')
        self.assertEqual(parts.path, '/ploeffler/GhostWriter/issues/new')
        query = parse_qs(parts.query)
        self.assertEqual(query['labels'], ['fehler:update'])
        self.assertIn('1.9.21', query['title'][0])
        self.assertIn('1.9.21', query['body'][0])
        self.assertIn('Prüfung fehlgeschlagen', query['body'][0])
        self.assertIn('nicht gesendet', query['body'][0])

    def test_without_upstream_repository_no_link(self):
        self.assertEqual(up.prepared_issue_link({'version': '1.9.21'}, 'Fehler'), '')
        self.assertEqual(up.prepared_issue_link(None, 'Fehler'), '')

    def test_paths_and_commits_are_cleaned(self):
        text = up.clean_error_text('Abbruch in /home/runner/work/x/y/scripts/a.py\n'
                                   'Commit 0123456789abcdef0123456789abcdef01234567 fehlt\n\n  Ende  ')
        self.assertNotIn('/home/runner', text)
        self.assertIn('<Pfad>', text)
        self.assertNotIn('0123456789abcdef', text)
        self.assertIn('<Commit>', text)
        self.assertNotIn('\n\n', text)

    def test_error_text_is_shortened(self):
        text = up.clean_error_text('\n'.join(f'Zeile {n}' for n in range(50)))
        self.assertEqual(len(text.splitlines()), 8)
        self.assertLessEqual(len(up.clean_error_text('x' * 5000)), 1200)


class FailureRunTest(base.LibraryUpdateTest):
    def test_failure_offers_link_and_creates_no_issue_in_the_main_repository(self):
        for n in range(1, 3):
            base.git(self.lib, 'push', '-q', 'origin', f'main:refs/heads/buch/b{n}')
        calls, lines = [], []
        keep = dict(os.environ)
        os.environ.update(GITHUB_REPOSITORY='me/lib', GHOSTWRITER_UPSTREAM_URL=str(self.up))
        os.environ.pop('GHOSTWRITER_UPDATE_TOKEN', None)
        cwd = os.getcwd()
        os.chdir(self.lib)
        try:
            broken = mock.patch.object(
                up, 'update_branch',
                side_effect=RuntimeError('Prüfung fehlgeschlagen\nDatei /home/runner/work/x/ghostwriter.yml'))
            api = mock.patch.object(up, 'api', side_effect=lambda m, u, d=None: calls.append((m, u, d)))
            summary = mock.patch.object(up, 'summary', side_effect=lambda l: lines.extend(l))
            with broken, api, summary:
                code = up.main(['x', '--channel', 'main'])
        finally:
            os.chdir(cwd)
            os.environ.clear()
            os.environ.update(keep)
        self.assertEqual(code, 1)
        text = '\n'.join(lines)
        self.assertIn('Vorbereitetes Issue im Hauptrepository öffnen', text)
        self.assertIn('https://github.com/ploeffler/GhostWriter/issues/new?', text)
        self.assertIn('1.0.0', text, 'Programmversion steht im vorbereiteten Text')
        self.assertNotIn('/home/runner', text, 'Pfade werden bereinigt')
        # Meldungen gehen weiter nur an das eigene Repository (Sammel- und Branch-Issue), nie an das Hauptrepository
        self.assertTrue(calls, 'der Fehler wird im eigenen Repository gemeldet')
        for method, url, _ in calls:
            self.assertTrue(url.startswith('/issues'), url)
        self.assertNotIn('ploeffler/GhostWriter', str(calls))


if __name__ == '__main__':
    unittest.main()
