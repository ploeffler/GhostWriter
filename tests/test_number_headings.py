"""Überschriften ohne Nummer (#1400): typesetting.number_headings in Website, Auflage und beim Neuschreiben.

Die Vorgabe `true` lässt alles wie bisher; `false` nimmt die Nummer nur aus der Darstellung und aus den
Überschriften. Abschnitts-ID, Dateiname, Frontmatter-Nummer und Abschnittslisten behalten sie.
"""
import json
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import jsonschema
import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import assemble  # noqa: E402
import build_edition  # noqa: E402
import render_view  # noqa: E402
import sections  # noqa: E402
from test_build_site import BuildSiteCase, make_book  # noqa: E402
from test_matter import approve_chapter_1  # noqa: E402

FIXTURE = ROOT / 'tests' / 'fixtures' / 'adhs'
CHAPTER = 'chapters/01-endlich-eine-erklaerung'
SECTION_1 = 'Der Brief, der sechs Monate auf dem Küchentisch lag'


def set_number_headings(base, value):
    path = Path(base) / 'ghostwriter.yml'
    cfg = yaml.safe_load(path.read_text(encoding='utf-8'))
    cfg.setdefault('typesetting', {})['number_headings'] = value
    path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')


class BookCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(FIXTURE, self.base)
        approve_chapter_1(self.base)

    def config(self):
        return assemble.load(self.base)[1]

    def section_text(self, config, index=0):
        sec = config['structure']['chapters'][0]['sections'][index]
        return (self.base / sec['path']).read_text(encoding='utf-8')

    def readme(self, config):
        return (self.base / config['structure']['chapters'][0]['path'] / 'README.md').read_text(encoding='utf-8')


class TestVorgabe(BookCase):
    def test_ohne_angabe_nummern_wie_bisher(self):
        config = self.config()
        self.assertIs(render_view.number_headings(config), True)
        self.assertIn('\n# 1.1 ' + SECTION_1, self.section_text(config))
        self.assertTrue(self.readme(config).startswith('# Kapitel 1 – Endlich eine Erklärung\n'))

    def test_schema_kennt_das_feld_und_lehnt_andere_werte_ab(self):
        schema = json.loads((ROOT / 'schemas/ghostwriter.schema.json').read_text(encoding='utf-8'))
        ts = schema['properties']['typesetting']
        self.assertIn('number_headings', ts['properties'])
        self.assertEqual(ts['properties']['number_headings']['type'], 'boolean')
        validator = jsonschema.Draft202012Validator(
            {'type': 'object', 'properties': ts['properties'], 'additionalProperties': ts.get('additionalProperties', True)})
        for value in (True, False):
            self.assertEqual(list(validator.iter_errors({'number_headings': value})), [])
        self.assertTrue(list(validator.iter_errors({'number_headings': 'nein'})))

    def test_nummer_steht_im_formular_nicht_und_gilt_als_dateifeld(self):
        """#299: Einstellung im Schema, aber bewusst nur in der Datei, bis das Formular sie anbietet."""
        import settings_overview
        self.assertIn('typesetting.number_headings', settings_overview.FILE_ONLY)
        self.assertNotIn('typesetting.number_headings', {f'typesetting.{k}' for _, keys in render_view.OUTPUT_GROUPS for k in keys})


class TestAuflage(BookCase):
    def test_satz_ohne_nummern(self):
        set_number_headings(self.base, False)
        meta = assemble.metadata(self.config(), 1, '2026-12-22')
        self.assertIs(meta['typesetting']['number_headings'], False)
        tex = build_edition.layout_tex(meta['typesetting'], {'title': 'Buch'})
        self.assertIn('\\setcounter{secnumdepth}{-1}', tex)

    def test_satz_mit_vorgabe_unveraendert(self):
        meta = assemble.metadata(self.config(), 1, '2026-12-22')
        self.assertIs(meta['typesetting']['number_headings'], True)
        self.assertEqual(build_edition.layout_tex(meta['typesetting'], {'title': 'Buch'}), '')

    def test_ueberschriften_der_auflage_tragen_keine_nummer(self):
        """Die Auflage schreibt Überschriften ohne Nummer; beide Werte ändern daran nichts (Vorgabe bleibt)."""
        for value in (True, False):
            set_number_headings(self.base, value)
            config = self.config()
            parts = assemble.book_parts(self.base, config, proof=True)
            heads = [line for _, _, md, _, _ in parts for line in md.splitlines() if line.startswith('#')]
            self.assertTrue(heads)
            for line in heads:
                self.assertIsNone(re.match(r'#+ \d+(\.\d+)* ', line), f'{value}: {line}')

    def test_nummerierte_lesefassung_folgt_der_einstellung(self):
        chapter = self.config()['structure']['chapters'][0]
        numbered = assemble.chapter_markdown(self.base, chapter, 1, proof=True, plan=True, numbered=True)[0]
        self.assertTrue(numbered.startswith('# 1 Endlich eine Erklärung'))
        self.assertIn('\n## 1.1 ' + SECTION_1, numbered)
        set_number_headings(self.base, False)
        plain = assemble.chapter_markdown(self.base, self.config()['structure']['chapters'][0], 1,
                                          proof=True, plan=True, numbered=True)[0]
        self.assertTrue(plain.startswith('# Endlich eine Erklärung'))
        self.assertIn('\n## ' + SECTION_1, plain)
        self.assertNotIn('## 1.1 ', plain)


class TestWebsite(BuildSiteCase):
    def build_book(self, value=None):
        book = self.tmp / 'buch'
        make_book(book, 'solo', show=True, site=True, search=True)
        if value is not None:
            set_number_headings(book, value)
        self.assertEqual(self.build(book), 0)
        return book

    def test_vorgabe_zeigt_nummern(self):
        self.build_book()
        page = self.page('buch/solo/1-1.html')
        self.assertIn(f'<h1>1.1 {SECTION_1}</h1>', page)
        self.assertIn(f'>1.1 {SECTION_1}</a>', page)      # Navigation
        self.assertIn('Kapitel 1: Endlich eine Erklärung', page)
        self.assertIn(f'1.1 {SECTION_1}', self.page('buch/solo/index.html'))

    def test_ohne_nummern_bleiben_id_und_dateiname(self):
        self.build_book(False)
        page = self.page('buch/solo/1-1.html')
        self.assertIn(f'<h1>{SECTION_1}</h1>', page)
        self.assertNotIn('1.1 ', page)
        self.assertNotIn('Kapitel 1:', page)
        self.assertIn('Endlich eine Erklärung', page)
        index = self.page('buch/solo/index.html')
        self.assertIn(SECTION_1, index)
        self.assertNotIn('1.1 ', index)
        self.assertTrue((self.out / 'buch/solo/1-1.html').is_file())
        search = json.loads(self.page('search-index.json'))
        self.assertTrue(any(entry['t'] == SECTION_1 for entry in search))


class TestNeuschreiben(BookCase):
    def test_umnummerieren_nimmt_die_nummer_aus_der_ueberschrift(self):
        set_number_headings(self.base, False)
        config = self.config()
        sections.renumber(self.base, config)
        text = self.section_text(config)
        self.assertIn('\n# ' + SECTION_1 + '\n', text)
        self.assertIn('number: "1.1"', text)          # Frontmatter behält die Nummer
        readme = self.readme(config)
        self.assertTrue(readme.startswith('# Endlich eine Erklärung\n'))
        self.assertIn(f'| 1.1 | {SECTION_1} |', readme)   # Liste behält die Nummer

    def test_umnummerieren_setzt_die_nummer_wieder(self):
        set_number_headings(self.base, False)
        sections.renumber(self.base, self.config())
        set_number_headings(self.base, True)
        config = self.config()
        sections.renumber(self.base, config)
        self.assertIn('\n# 1.1 ' + SECTION_1 + '\n', self.section_text(config))
        self.assertTrue(self.readme(config).startswith('# Kapitel 1 – Endlich eine Erklärung\n'))

    def test_neuer_abschnitt_folgt_der_einstellung(self):
        set_number_headings(self.base, False)
        sections.cmd_add(self.base, '1', 'Neuer Abschnitt')
        config = self.config()
        sections_1 = config['structure']['chapters'][0]['sections']
        new = sections_1[-1]
        text = (self.base / new['path']).read_text(encoding='utf-8')
        self.assertIn('\n# Neuer Abschnitt\n', text)
        self.assertIn(f'number: "1.{len(sections_1)}"', text)
        set_number_headings(self.base, True)
        sections.cmd_add(self.base, '1', 'Noch ein Abschnitt')
        config = self.config()
        sections_1 = config['structure']['chapters'][0]['sections']
        new = sections_1[-1]
        text = (self.base / new['path']).read_text(encoding='utf-8')
        self.assertIn(f'\n# 1.{len(sections_1)} Noch ein Abschnitt\n', text)

    def test_umbenennen_folgt_der_einstellung(self):
        set_number_headings(self.base, False)
        sections.renumber(self.base, self.config())
        sections.cmd_rename(self.base, '1.1', 'Anderer Titel')
        text = self.section_text(self.config())
        self.assertIn('\n# Anderer Titel\n', text)
        set_number_headings(self.base, True)
        sections.cmd_rename(self.base, '1.1', 'Dritter Titel')
        text = self.section_text(self.config())
        self.assertIn('\n# 1.1 Dritter Titel\n', text)


if __name__ == '__main__':
    unittest.main()
