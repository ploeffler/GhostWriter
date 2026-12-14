"""Umbenanntes Repository (#1072): Hinweise im Tagesbericht, ohne automatische Änderung."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import update_from_upstream  # noqa: E402


class RepoNameWarningTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.d = Path(self.tmp.name)

    def write(self, name, data):
        (self.d / name).write_text(json.dumps(data) if name.endswith('.json') else f'repo: {data}\n', encoding='utf-8')

    def test_assistant_and_library_names_are_reported_once(self):
        self.write('assistant.yml', 'alt/name')
        self.write('library.json', {'format': 1, 'repo': 'alt/name', 'books': []})
        out = update_from_upstream.repo_name_warnings('neu/name', self.d)
        self.assertEqual(len(out), 1)
        self.assertIn('assistant.yml', out[0])
        self.assertIn('alt/name', out[0])
        self.assertIn('rename-repo neu/name', out[0])

    def test_case_only_is_not_a_warning(self):
        self.write('assistant.yml', 'Alt/Name')
        self.assertEqual(update_from_upstream.repo_name_warnings('alt/name', self.d), [])

    def test_library_alone_is_enough(self):
        self.write('library.json', {'format': 1, 'repo': 'alt/name', 'books': []})
        out = update_from_upstream.repo_name_warnings('neu/name', self.d)
        self.assertEqual(len(out), 1)
        self.assertIn('library.json', out[0])

    def test_origin_with_old_name_is_reported(self):
        subprocess.run(['git', 'init', '-q'], cwd=self.d, check=True)
        subprocess.run(['git', 'remote', 'add', 'origin', 'https://github.com/alt/name.git'], cwd=self.d, check=True)
        out = update_from_upstream.repo_name_warnings('neu/name', self.d)
        self.assertEqual(len(out), 1)
        self.assertIn('origin', out[0])
        self.assertIn('alt/name', out[0])

    def test_without_files_or_repo_name_no_warning(self):
        self.assertEqual(update_from_upstream.repo_name_warnings('', self.d), [])
        self.assertEqual(update_from_upstream.repo_name_warnings('neu/name', self.d), [])


if __name__ == '__main__':
    unittest.main()
