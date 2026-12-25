"""Tests für getrennte Buchmetadaten (#1016): Personen und Rollen, Textfassung, Rechte der Textgrundlage."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import book_metadata  # noqa: E402
import build_site  # noqa: E402
import validate_project  # noqa: E402

META = {'contributors': [
            {'name': 'Wilhelm Hauff', 'display': 'W. Hauff', 'role': 'original_author'},
            {'name': 'Alexander von Chamisso', 'display': 'A. von Chamisso', 'role': 'original_author'},
            {'name': 'Erika Mustermann', 'role': 'translator'}],
        'text_basis': {
            'version': 'adaptation', 'language_editing': ['spelling_modernised', 'simplified'], 'extent': 'complete',
            'rights': {'status': 'public_domain', 'scope': ['Österreich', 'Deutschland'], 'note': 'geprüft für diese Ausgabe'},
            'evidence': [{'basis': 'Hauffs Werke, Band 1 (1828)', 'source': 'https://example.org/hauff',
                          'scope': 'Österreich, Deutschland', 'rights_check': 'quellen/rechte-kaltherz.md'}]}}


def book(case, author='Nach W. Hauff', meta=None):
    tmp = tempfile.TemporaryDirectory()
    case.addCleanup(tmp.cleanup)
    base = Path(tmp.name) / 'buch'
    shutil.copytree(ROOT / 'tests/fixtures/adhs', base)
    cfg = base / 'ghostwriter.yml'
    config = yaml.safe_load(cfg.read_text(encoding='utf-8'))
    config['project']['author'] = author
    config['public'] = {'show': True}
    cfg.write_text(yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8')
    if meta is not None:
        book_metadata.write(base, meta)
    return base


class SchemaTest(unittest.TestCase):
    def test_schema_accepts_separated_entries_and_rejects_wrong_roles(self):
        self.assertEqual(book_metadata.schema_problems(META), [])
        self.assertTrue(book_metadata.schema_problems({'contributors': [{'name': 'X', 'role': 'autor'}]}))
        self.assertTrue(book_metadata.schema_problems({'text_basis': {'version': 'bearbeitung'}}))
        self.assertTrue(book_metadata.schema_problems({'unbekannt': 1}))
        self.assertTrue(book_metadata.schema_problems({}))   # ohne Angaben keine Datei

    def test_nach_is_not_a_name(self):
        problems = book_metadata.schema_problems({'contributors': [{'name': 'Nach W. Hauff', 'role': 'original_author'}]})
        self.assertEqual(len(problems), 1)
        self.assertIn('nicht in den Namen', problems[0])

    def test_validate_project_reports_broken_file(self):
        base = book(self)
        (base / 'buchmetadaten.yml').write_text(yaml.safe_dump({'contributors': [{'name': 'X', 'role': 'falsch'}]},
                                                               allow_unicode=True), encoding='utf-8')
        self.assertTrue(any('buchmetadaten.yml' in e for e in validate_project.check_project(base)))


class CommandTest(unittest.TestCase):
    def run_script(self, base, *args):
        return subprocess.run([sys.executable, str(ROOT / 'scripts/book_metadata.py'), str(base), *args],
                              capture_output=True, text=True)

    def test_roundtrip_stores_and_shows_separately(self):
        base = book(self)
        self.assertEqual(self.run_script(base, 'person', 'add', '--role', 'original_author', '--name', 'Wilhelm Hauff',
                                         '--display', 'W. Hauff').returncode, 0)
        self.assertEqual(self.run_script(base, 'text', 'set', '--version', 'adaptation',
                                         '--editing', 'spelling_modernised', 'simplified', '--extent', 'complete').returncode, 0)
        self.assertEqual(self.run_script(base, 'rights', 'set', '--status', 'public_domain',
                                         '--scope', 'Österreich', 'Deutschland').returncode, 0)
        self.assertEqual(self.run_script(base, 'evidence', 'add', '--basis', 'Hauffs Werke, Band 1 (1828)',
                                         '--source', 'https://example.org/hauff',
                                         '--rights-check', 'quellen/rechte-kaltherz.md').returncode, 0)
        data = book_metadata.read(base)
        self.assertEqual(data['contributors'], [{'name': 'Wilhelm Hauff', 'display': 'W. Hauff', 'role': 'original_author'}])
        self.assertEqual(data['text_basis']['language_editing'], ['spelling_modernised', 'simplified'])
        self.assertEqual(data['text_basis']['rights']['scope'], ['Österreich', 'Deutschland'])
        self.assertEqual(data['text_basis']['evidence'][0]['basis'], 'Hauffs Werke, Band 1 (1828)')
        out = self.run_script(base, 'show').stdout
        for expected in ('Wilhelm Hauff', 'W. Hauff', 'Bearbeitung', 'Rechtschreibung modernisiert, sprachlich vereinfacht',
                         'vollständig', 'Rechte der Textgrundlage: gemeinfrei (Österreich, Deutschland)',
                         'Hauffs Werke, Band 1 (1828)'):
            self.assertIn(expected, out)
        self.assertIn('Originalautor', out)
        self.assertIn('Im Autorenfeld steht ein „Nach …“-Vermerk ohne Personenangabe', out)
        self.assertEqual(validate_project.check_project(base), [])

    def test_legacy_author_alone_is_explained_as_note(self):
        base = book(self)
        out = self.run_script(base, 'show').stdout
        self.assertIn('„Nach W. Hauff“ ist ein Bearbeitungsvermerk, kein Name', out)
        self.assertIn('Noch keine Person eingetragen', out)
        self.assertIn('Rechte der Textgrundlage: ungeprüft', out)

    def test_missing_rights_stay_unchecked_and_no_blanket_public_domain(self):
        base = book(self)
        self.run_script(base, 'text', 'set', '--version', 'adaptation')
        out = self.run_script(base, 'show').stdout
        self.assertIn('Rechte der Textgrundlage: ungeprüft', out)
        self.assertNotIn('gemeinfrei', out)
        self.assertNotIn('Gemeinfrei', out)

    def test_nach_in_name_is_refused(self):
        base = book(self)
        r = self.run_script(base, 'person', 'add', '--role', 'original_author', '--name', 'Nach W. Hauff')
        self.assertEqual(r.returncode, 1)
        self.assertIn('kein Name', r.stderr)
        self.assertFalse((base / 'buchmetadaten.yml').exists())

    def test_removing_last_entry_removes_file(self):
        base = book(self, meta=META)
        self.run_script(base, 'person', 'remove', '--role', 'original_author', '--name', 'Wilhelm Hauff')
        self.assertEqual(len(book_metadata.read(base)['contributors']), 2)
        self.run_script(base, 'evidence', 'remove', '1')
        self.assertNotIn('evidence', book_metadata.read(base)['text_basis'])


class AuthorsTest(unittest.TestCase):
    def test_author_list_uses_names_without_nach(self):
        base = book(self, meta=META)
        meta = book_metadata.read(base)
        self.assertEqual(book_metadata.authors(meta), ['W. Hauff', 'A. von Chamisso'])
        self.assertEqual(book_metadata.authors(meta, display=False), ['Wilhelm Hauff', 'Alexander von Chamisso'])
        self.assertEqual(book_metadata.author_line(meta, 'Nach W. Hauff'), 'W. Hauff, A. von Chamisso')
        self.assertEqual(book_metadata.by_text('W. Hauff, A. von Chamisso', 'von'), 'von W. Hauff, A. von Chamisso')

    def test_legacy_note_without_people_is_not_prefixed(self):
        meta = {}
        self.assertEqual(book_metadata.author_line(meta, 'Nach W. Hauff'), 'Nach W. Hauff')
        self.assertEqual(book_metadata.by_text('Nach W. Hauff', 'von'), 'Nach W. Hauff')
        self.assertEqual(book_metadata.legacy_note({'author': 'Nach W. Hauff'}), 'Nach W. Hauff')
        self.assertEqual(book_metadata.legacy_note({'author': 'Wilhelm Hauff'}), '')

    def test_series_line_repeats_nach_once(self):
        self.assertEqual(book_metadata.series_by_text(['Nach W. Hauff', 'Nach A. von Chamisso', 'Nach L. Tieck'],
                                                      'von', 'Nach Werken von', ' und '),
                         'Nach Werken von W. Hauff, A. von Chamisso und L. Tieck')
        self.assertEqual(book_metadata.series_by_text(['W. Hauff', 'A. von Chamisso'], 'von', 'Nach Werken von'),
                         'von W. Hauff, A. von Chamisso')
        self.assertEqual(book_metadata.series_by_text([], 'von', 'Nach Werken von'), '')

    def test_cli_authors(self):
        base = book(self, meta=META)
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/book_metadata.py'), str(base), 'authors', '--byline'],
                           capture_output=True, text=True)
        self.assertEqual(r.stdout.strip(), 'von W. Hauff, A. von Chamisso')


class TextBasisTest(unittest.TestCase):
    def test_line_names_basis_and_rights(self):
        line = book_metadata.text_basis_line(META, 'de')
        self.assertEqual(line, 'Bearbeitung · Rechtschreibung modernisiert, sprachlich vereinfacht · vollständig · '
                               'Rechte der Textgrundlage: gemeinfrei (Österreich, Deutschland) · '
                               'Nachweis: Hauffs Werke, Band 1 (1828)')
        english = book_metadata.text_basis_line(META, 'en')
        self.assertIn('Rights of the text basis: public domain', english)
        self.assertIn('Evidence: Hauffs Werke, Band 1 (1828)', english)
        self.assertEqual(book_metadata.text_basis_line({}, 'de'), '')
        self.assertEqual(book_metadata.text_basis_line({'text_basis': {'extent': 'abridged'}}, 'de'),
                         'gekürzt · Rechte der Textgrundlage: ungeprüft')


class SiteTest(unittest.TestCase):
    def model(self, base):
        return build_site.book_model({'slug': 'b', 'branch': 'main', 'dir': str(base)}, {}, {})

    def test_site_uses_structured_names_and_shows_basis(self):
        base = book(self, meta=META)
        model = self.model(base)
        self.assertEqual(model['author'], 'W. Hauff, A. von Chamisso')
        self.assertEqual(book_metadata.by_text(model['author'], 'von'), 'von W. Hauff, A. von Chamisso')
        self.assertIn('Rechte der Textgrundlage: gemeinfrei', book_metadata.text_basis_line(model['book_meta'], 'de'))

    def test_site_without_metadata_keeps_old_author_and_no_von_nach(self):
        base = book(self, author='Nach W. Hauff')
        model = self.model(base)
        self.assertEqual(model['author'], 'Nach W. Hauff')
        self.assertEqual(book_metadata.by_text(model['author'], 'von'), 'Nach W. Hauff')
        self.assertEqual(book_metadata.text_basis_line(model['book_meta'], 'de'), '')


if __name__ == '__main__':
    unittest.main()
