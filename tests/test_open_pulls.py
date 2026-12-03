"""#985: alle offenen Änderungspakete mit Ziel Buch-Branch (library.open_pull_groups, render_view --open-pulls)."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import library  # noqa: E402
from tests.widget_helpers import widget_data  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RENDER = ROOT / 'scripts' / 'render_view.py'


def pr(number, head, base='buch/gemuese', state='open', login='ploeffler', merged_at=None):
    return {'number': number, 'state': state, 'merged_at': merged_at, 'html_url': f'https://github.com/o/r/pull/{number}',
            'head': {'ref': head}, 'base': {'ref': base}, 'user': {'login': login}}


PULLS = [pr(587, 'claude/project-thread-8rezuk'), pr(588, 'claude/project-thread-dhywi1', state='closed'),
         pr(589, 'claude/project-thread-3k2n54'), pr(590, 'ghostwriter/buch/gemuese', login='chillyconcane'),
         pr(591, 'ghostwriter/chat/a1'), pr(592, 'feature/x'), pr(593, 'claude/y', base='main'),
         pr(594, 'claude/z', merged_at='2026-12-01T10:00:00Z', state='closed')]


class GroupsTest(unittest.TestCase):
    def test_groups_and_filters(self):
        g = library.open_pull_groups(PULLS, 'buch/gemuese', 'ghostwriter/buch/gemuese')
        self.assertEqual((g['total'], g['changes'], g['chat'], g['claude'], g['other']), (5, 1, 1, 2, 1))
        self.assertEqual([i['number'] for i in g['items'] if i['group'] == 'claude'], [587, 589])

    def test_duplicates_flat_rows_and_no_data(self):
        rows = [{'pull_request': 1, 'head': 'claude/a', 'base': 'b'}, {'pull_request': 1, 'head': 'claude/a', 'base': 'b'}]
        self.assertEqual(library.open_pull_groups(rows, 'b', 'ghostwriter/b')['claude'], 1)
        self.assertIsNone(library.open_pull_groups(None, 'b', 'ghostwriter/b'))
        self.assertEqual(library.open_pull_groups([], 'b', 'ghostwriter/b')['total'], 0)


class ViewTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name) / 'book'
        shutil.copytree(ROOT / 'tests/fixtures/leeres-projekt', self.base)

    def pulls(self, data):
        path = Path(self.tmp.name) / 'pulls.json'
        path.write_text(data if isinstance(data, str) else json.dumps(data), encoding='utf-8')
        return str(path)

    def view(self, *args, language='de'):
        r = subprocess.run([sys.executable, str(RENDER), str(self.base), 'project', '--repo', 'owner/book', '--language', language, *args],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def wrap(self, rows):
        return {'book_branch': 'buch/gemuese', 'work_branch': 'ghostwriter/buch/gemuese', 'pulls': rows}

    def test_notice_counts_claude_and_other_only(self):
        path = self.pulls(self.wrap(PULLS))
        text = self.view('--text', '--open-pulls', path)
        self.assertIn('3 weitere Änderungspakete (Claude-Threads oder andere Konten) noch nicht übernommen', text)
        data = widget_data(self.view('--open-pulls', path))
        self.assertEqual(data['OPENPULLS_COUNT'], 3)
        self.assertIn('base%3Abuch/gemuese', data['OPENPULLS_URL'])

    def test_single_package_links_to_it_and_english(self):
        path = self.pulls(self.wrap([pr(587, 'claude/a')]))
        text = self.view('--text', '--open-pulls', path, language='en')
        self.assertIn('1 more pull request (Claude thread or other account) not yet applied', text)
        self.assertIn('https://github.com/o/r/pull/587', text)

    def test_nothing_to_show(self):
        for content in (self.wrap([pr(1, 'ghostwriter/buch/gemuese'), pr(2, 'ghostwriter/chat/x')]), self.wrap([]), '{kaputt', '"text"'):
            self.assertNotIn('weitere Änderungspaket', self.view('--text', '--open-pulls', self.pulls(content)))
        self.assertNotIn('weitere Änderungspaket', self.view('--text', '--open-pulls', str(Path(self.tmp.name) / 'fehlt.json')))
        self.assertNotIn('OPENPULLS_COUNT', self.view())


if __name__ == '__main__':
    unittest.main()
