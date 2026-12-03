"""#968: Hinweis auf offene Gesprächssicherungen in der Projektübersicht (render_view.py, --chat-backups)."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from tests.widget_helpers import widget_data

ROOT = Path(__file__).resolve().parents[1]
RENDER = ROOT / 'scripts' / 'render_view.py'


class ChatBackupsViewTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name) / 'book'
        shutil.copytree(ROOT / 'tests/fixtures/leeres-projekt', self.base)

    def backups(self, data):
        path = Path(self.tmp.name) / 'chat-backups.json'
        path.write_text(data if isinstance(data, str) else json.dumps(data), encoding='utf-8')
        return str(path)

    def view(self, *args, language='de'):
        r = subprocess.run([sys.executable, str(RENDER), str(self.base), 'project', '--repo', 'owner/book', '--language', language, *args],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def rows(self, *items):
        return {'book_branch': 'main', 'backups': [
            {'pull_request': n, 'head': head, 'base': base, 'url': f'https://github.com/owner/book/pull/{n}'} for n, head, base in items]}

    def test_without_option_or_backups_no_notice(self):
        for args in ([], ['--chat-backups', self.backups(self.rows())],
                     ['--chat-backups', self.backups(self.rows((5, 'ghostwriter/main', 'main')))]):
            self.assertNotIn('Gesprächssicherung', self.view('--text', *args))
            self.assertNotIn('CHATBACKUP_COUNT', self.view(*args))

    def test_filter_prefix_and_target_branch(self):
        path = self.backups(self.rows((7, 'ghostwriter/chat/a1', 'main'), (8, 'ghostwriter/chat/b2', 'buch/anderes'),
                                      (9, 'ghostwriter/main', 'main'), (7, 'ghostwriter/chat/a1', 'main')))
        text = self.view('--text', '--chat-backups', path)
        self.assertIn('1 Gesprächssicherung noch nicht übernommen', text)
        self.assertIn('https://github.com/owner/book/pull/7', text)
        data = widget_data(self.view('--chat-backups', path))
        self.assertEqual(data['CHATBACKUP_COUNT'], 1)
        self.assertEqual(data['CHATBACKUP_URL'], 'https://github.com/owner/book/pull/7')

    def test_plural_and_list_link(self):
        path = self.backups(self.rows((1, 'ghostwriter/chat/a', 'main'), (2, 'ghostwriter/chat/b', 'main')))
        text = self.view('--text', '--chat-backups', path)
        self.assertIn('2 Gesprächssicherungen noch nicht übernommen', text)
        self.assertIn('https://github.com/owner/book/pulls?q=', text)

    def test_english_text_and_widget(self):
        path = self.backups(self.rows((7, 'ghostwriter/chat/a1', 'main'), (8, 'ghostwriter/chat/b1', 'main')))
        text = self.view('--text', '--chat-backups', path, language='en')
        self.assertIn('2 chat backups not yet applied', text)
        data = widget_data(self.view('--chat-backups', path, '--ui-ref', 'a' * 40, language='en'))
        self.assertEqual(data['CHATBACKUP_TEXT'], '2 chat backups not yet applied')

    def test_read_errors_hide_notice(self):
        for content in ('{kaputt', '"text"', '[1, 2]'):
            out = self.view('--text', '--chat-backups', self.backups(content))
            self.assertNotIn('Gesprächssicherung', out)
        self.assertNotIn('Gesprächssicherung', self.view('--text', '--chat-backups', str(Path(self.tmp.name) / 'fehlt.json')))

    def test_order_after_pending_changes(self):
        changes = Path(self.tmp.name) / 'changes.json'
        changes.write_text(json.dumps({'pull_request': 3, 'book_branch': 'main', 'work_branch': 'ghostwriter/main',
                                       'commits': [{'sha': 'a' * 40, 'message': 'x', 'date': '2026-11-06T10:20:00Z'}]}))
        text = self.view('--text', '--changes', str(changes),
                         '--chat-backups', self.backups(self.rows((7, 'ghostwriter/chat/a1', 'main'))))
        self.assertLess(text.index('noch nicht übernommen** (Änderungspaket'), text.index('Gesprächssicherung'))


if __name__ == '__main__':
    unittest.main()
