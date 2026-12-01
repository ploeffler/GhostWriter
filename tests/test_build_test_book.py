"""Q59 (#905): build_test_book.py trägt die Freigaben mit, Prüfung und Website laufen ohne Handarbeit."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import build_site  # noqa: E402
import validate_project  # noqa: E402
from test_build_site import Args  # noqa: E402


class TestBookApprovalsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.book = Path(tmp.name) / 'book'
        cls.book.mkdir()
        (cls.book / 'tests/fixtures').mkdir(parents=True)
        shutil.copytree(ROOT / 'tests/fixtures/adhs', cls.book / 'tests/fixtures/adhs')
        shutil.copy(ROOT / 'tests/fixtures/test-book.yml', cls.book / 'tests/fixtures/test-book.yml')
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/build_test_book.py')], cwd=cls.book, capture_output=True, text=True)
        assert r.returncode == 0, r.stderr

    def test_every_approved_section_has_an_entry_marked_as_testdata(self):
        entries = yaml.safe_load((self.book / 'approvals.yml').read_text(encoding='utf-8'))['entries']
        granted = [e for e in entries if e['kind'] == 'section' and e['action'] == 'granted']
        self.assertTrue(granted)
        self.assertTrue(all(e['by'] == 'testdata' and e['note'].startswith('content_sha256=') for e in granted))
        approved = sum(1 for p in self.book.glob('chapters/*/sections/*.md') if '\nstatus: approved\n' in p.read_text(encoding='utf-8'))
        self.assertEqual(len(granted), approved)
        self.assertTrue([e for e in entries if e['kind'] == 'chapter'])

    def test_validation_has_no_approval_errors(self):
        errors = validate_project.validate(self.book) if hasattr(validate_project, 'validate') else None
        if errors is None:
            r = subprocess.run([sys.executable, str(ROOT / 'scripts/validate_project.py'), str(self.book)], capture_output=True, text=True)
            errors = [l for l in (r.stdout + r.stderr).splitlines() if 'approvals' in l]
        self.assertEqual([e for e in errors if 'approvals' in str(e)], [])

    def test_site_index_contains_the_approved_sections(self):
        book = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, book, True)
        shutil.copytree(self.book, book / 'b')
        cfg_path = book / 'b/ghostwriter.yml'
        cfg = yaml.safe_load(cfg_path.read_text(encoding='utf-8'))
        cfg['public'] = {'site': True, 'show': True, 'search': True}
        cfg_path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        out = book / 'site'
        with mock.patch.dict(os.environ, {'GHOSTWRITER_DEFAULT_BRANCH': 'main'}):
            self.assertEqual(build_site.build(Args(book / 'b', out)), 0)
        index = json.loads((out / 'search-index.json').read_text(encoding='utf-8'))
        approved = sum(1 for p in self.book.glob('chapters/*/sections/*.md') if '\nstatus: approved\n' in p.read_text(encoding='utf-8'))
        self.assertTrue(approved)
        self.assertEqual(len(index), approved)

if __name__ == '__main__':
    unittest.main()
