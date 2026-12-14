"""Tests für den Auszug als Teil-Auflage (#713)."""
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import jsonschema
import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import excerpt  # noqa: E402
from render_view import load  # noqa: E402


class ExcerptTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.a = self.make_book('a', 'Buch A', 'A')
        self.b = self.make_book('b', 'Buch B', 'B')

    def make_book(self, folder, title, short):
        base = self.base / 'books' / folder
        shutil.copytree(ROOT / 'tests/fixtures/adhs', base)
        cfg = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        cfg['project']['title'], cfg['project']['title_short'] = title, short
        (base / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        return base

    def approve(self, base, sections):
        cfg_path = base / 'ghostwriter.yml'
        cfg = yaml.safe_load(cfg_path.read_text(encoding='utf-8'))
        chapter = cfg['structure']['chapters'][0]
        chapter['status'] = 'approved'
        cfg_path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        ledger = {'entries': []}
        for index, section in enumerate(chapter['sections'], start=1):
            if index not in sections:
                continue
            path = base / section['path']
            text = path.read_text(encoding='utf-8')
            text = re.sub(r'(?m)^status: \w+', 'status: approved', text, count=1)
            text = re.sub(r'\*?\[(PLATZHALTER-ANEKDOTE|QUELLE PRÜFEN|MEDIZIN PRÜFEN|RECHT PRÜFEN)[^\]]*\]\*?', '', text)
            manuscript = text.split('## Manuskript\n', 1)[1].strip()
            digest = hashlib.sha256(manuscript.encode('utf-8')).hexdigest()
            text = re.sub(r'(?m)^  section: \w+', '  section: true', text, count=1)
            path.write_text(text, encoding='utf-8')
            ledger['entries'].append({'kind': 'section', 'id': section['id'], 'action': 'granted',
                                      'at': '2026-01-01T00:00:00Z', 'by': 'test', 'commit': '1234567',
                                      'note': 'content_sha256=' + digest})
        (base / 'approvals.yml').write_text(yaml.safe_dump(ledger, allow_unicode=True, sort_keys=False), encoding='utf-8')
        return chapter

    def request(self, **values):
        data = {'type': 'excerpt', 'excerpt': {'title': 'Mein Auszug', 'sources': [], 'formats': ['pdf']}}
        data['excerpt'].update(values)
        return data

    def test_two_books_given_order_and_origin(self):
        self.approve(self.a, {1, 2})
        self.approve(self.b, {1})
        request = self.request(sources=[
            {'book': 'books/a', 'units': ['sec-01-02-die-etiketten-die-wir-kennen',
                                          'sec-01-01-der-brief-der-sechs-monate']},
            {'book': 'books/b', 'units': ['sec-01-01-der-brief-der-sechs-monate']}])
        sources = [excerpt.load_book(self.base, s['book']) for s in request['excerpt']['sources']]
        parts, skipped, _ = excerpt.build_parts(self.base, request['excerpt'], sources)
        self.assertEqual(skipped, [])
        self.assertEqual(len(parts), 2)
        self.assertIn('*Auszug aus „Buch A“*{.excerpt-origin}', parts[0][2])
        self.assertIn('*Auszug aus „Buch B“*{.excerpt-origin}', parts[1][2])
        self.assertLess(parts[0][2].index('Die Etiketten'), parts[0][2].index('Der Brief'))

    def test_unapproved_section_is_named_and_omitted(self):
        self.approve(self.a, {1})
        request = self.request(sources=[{'book': 'books/a', 'units': [
            'sec-01-01-der-brief-der-sechs-monate', 'sec-01-03-was-hinter-den-etiketten-steckt']}])
        sources = [excerpt.load_book(self.base, s['book']) for s in request['excerpt']['sources']]
        parts, skipped, _ = excerpt.build_parts(self.base, request['excerpt'], sources)
        self.assertEqual(len(parts), 1)
        self.assertNotIn('Was hinter den Etiketten steckt', parts[0][2])
        self.assertTrue(any('Was hinter den Etiketten steckt' in line and 'nicht freigegeben' in line for line in skipped))

    def test_subsection_is_its_own_unit(self):
        chapter = self.approve(self.a, {1})
        path = self.a / chapter['sections'][0]['path']
        text = path.read_text(encoding='utf-8').rstrip() + '\n\n### Hafen\n\nAm Hafen lag ein Boot.\n\n#### Detail\n\nDer Mast knarrte.\n'
        path.write_text(text, encoding='utf-8')
        self.approve(self.a, {1})   # Freigabe nach der Änderung neu setzen
        request = self.request(sources=[{'book': 'books/a', 'units': ['sec-01-01-der-brief-der-sechs-monate#hafen']}])
        sources = [excerpt.load_book(self.base, s['book']) for s in request['excerpt']['sources']]
        parts, _, _ = excerpt.build_parts(self.base, request['excerpt'], sources)
        self.assertIn('### Hafen', parts[0][2])
        self.assertIn('Am Hafen lag ein Boot.', parts[0][2])
        self.assertIn('#### Detail', parts[0][2])
        self.assertNotIn('Auf meinem Küchentisch', parts[0][2])

    def test_imprint_has_sources_date_ai_and_not_an_edition(self):
        self.approve(self.a, {1})
        self.approve(self.b, {1})
        request = self.request(sources=[{'book': 'books/a', 'units': ['sec-01-01-der-brief-der-sechs-monate']},
                                        {'book': 'books/b', 'units': ['sec-01-01-der-brief-der-sechs-monate']}],
                               extras={'guide': {'map': True}})
        sources = [excerpt.load_book(self.base, s['book']) for s in request['excerpt']['sources']]
        lines = excerpt.imprint_lines({'title': 'Mein Auszug', 'date': '2026-12-14', 'author': 'Peter'},
                                      sources, request['excerpt'], [c for _, c in sources])
        text = '\n'.join(lines)
        self.assertIn('Auszug aus: Buch A; Buch B', text)
        self.assertIn('Nicht als Auflage des Buchs gezählt.', text)
        self.assertIn('Nicht zur Navigation geeignet.', text)
        self.assertIn('Funktionen einer KI', text)
        self.assertIn('14.12.2026', text)

    def test_schema_accepts_excerpt_request(self):
        schema = json.loads((ROOT / 'schemas/job.schema.json').read_text(encoding='utf-8'))
        request = self.request(sources=[{'book': 'books/a', 'units': ['sec-01-01-der-brief-der-sechs-monate']}])
        jsonschema.validate(request, schema)
        with self.assertRaises(jsonschema.ValidationError):
            jsonschema.validate({'type': 'excerpt'}, schema)

    def test_cli_check_does_not_need_pandoc(self):
        self.approve(self.a, {1})
        request_path = self.base / 'jobs' / 'request-001.yml'
        request_path.parent.mkdir(parents=True)
        request_path.write_text(yaml.safe_dump(self.request(sources=[
            {'book': 'books/a', 'units': ['sec-01-01-der-brief-der-sechs-monate']}]), allow_unicode=True),
            encoding='utf-8')
        out = subprocess.run([sys.executable, str(ROOT / 'scripts/build_edition.py'), str(self.base),
                              '--excerpt', str(request_path), '--check'], capture_output=True, text=True)
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn('1 Teil(e)', out.stdout)
        self.assertFalse((self.base / 'editions').exists())


if __name__ == '__main__':
    unittest.main()
