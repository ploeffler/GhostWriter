"""Tests für den Stammbaum (#645, Stufe 1): Generationen aus relations, Ehe- und Geschwisterlinien,
Kennzeichnung unsicherer Angaben, kein Ergänzen von Figuren."""
import contextlib
import io
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import characters  # noqa: E402
import family_tree  # noqa: E402
from render_view import character_file, character_items, load  # noqa: E402


class FamilyTreeTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)

    def add_family(self):
        characters.add(self.base, 'Opi', 'main')
        characters.add(self.base, 'Omi', 'supporting')
        characters.add(self.base, 'Strolchi', 'main')
        characters.add(self.base, 'Wolf', 'minor')
        characters.update(self.base, 'char-opi', {
            'relations': [{'to': 'char-strolchi', 'kind': 'Vater'}, {'to': 'char-omi', 'kind': 'Ehemann'}]})
        characters.update(self.base, 'char-omi', {'relations': [{'to': 'char-opi', 'kind': 'Ehefrau'}]})
        characters.update(self.base, 'char-strolchi', {'relations': [{'to': 'char-wolf', 'kind': 'Vater'}]})
        characters.update(self.base, 'char-wolf', {'relations': [{'to': 'char-strolchi', 'kind': 'Sohn'}]})
        (self.base / 'story').mkdir(exist_ok=True)
        (self.base / 'story' / 'chronology.yml').write_text(
            'entries:\n- id: chr-001\n  kind: birth\n  date: "1900"\n  status: uncertain\n  characters: [char-opi]\n'
            '  what: Geburt\n', encoding='utf-8')

    def heads(self):
        _, config = load(self.base)
        return {item['id']: character_file(self.base, item)[0] for item in character_items(config)}

    def test_generationen_und_linien(self):
        self.add_family()
        heads = self.heads()
        parents, spouses, siblings, uncertain = family_tree.edges(heads)
        self.assertIn(('char-opi', 'char-strolchi'), parents)
        self.assertIn(('char-strolchi', 'char-wolf'), parents)
        self.assertIn(('char-opi', 'char-omi'), spouses)
        levels = family_tree.generations(list(heads), parents)
        self.assertLess(levels['char-opi'], levels['char-strolchi'])
        self.assertLess(levels['char-strolchi'], levels['char-wolf'])
        self.assertEqual(levels['char-opi'], levels['char-omi'])
        self.assertFalse(uncertain)

    def test_svg_und_unsichere_angabe(self):
        self.add_family()
        svg = family_tree.build(self.base)
        self.assertIn('<svg', svg)
        for name in ('Opi', 'Omi', 'Strolchi', 'Wolf'):
            self.assertIn(name, svg)
        self.assertIn('Opi (unsicher)', svg)
        self.assertIn('Doppelte Linie', svg)
        self.assertNotIn('Unbekannt', svg)

    def test_geschwister_und_unsichere_beziehung(self):
        heads = {'char-a': {'relations': [{'to': 'char-b', 'kind': 'Bruder'}]},
                 'char-b': {'relations': [{'to': 'char-a', 'kind': 'vermutlich Schwester'}]}}
        parents, spouses, siblings, uncertain = family_tree.edges(heads)
        self.assertFalse(parents)
        self.assertIn(('char-a', 'char-b'), siblings)
        self.assertIn(('char-b', 'char-a'), uncertain)

    def test_ohne_figuren(self):
        svg = family_tree.build(self.base)
        self.assertIn('Keine Figuren erfasst', svg)

    def test_cli_schreibt_datei(self):
        self.add_family()
        out = self.base / 'stammbaum.svg'
        self.assertEqual(family_tree.main([str(self.base), '--out', str(out)]), 0)
        self.assertTrue(out.read_text(encoding='utf-8').startswith('<svg'))

    def test_beziehungsarten_und_netz_kanten(self):
        self.assertEqual(family_tree.relation_category('Mutter von'),
                         ('elternteil', 'Mutter von', True))
        self.assertEqual(family_tree.relation_category('Freund von'),
                         ('freundschaft', 'Freund von', False))
        self.assertEqual(family_tree.relation_category('erfunden')[0], 'sonstig')
        heads = {'char-a': {'name': 'A', 'relations': [{'to': 'char-b', 'kind': 'Vater von'}]},
                 'char-b': {'name': 'B', 'relations': [{'to': 'char-a', 'kind': 'Sohn von'},
                                                       {'to': 'char-a', 'kind': 'vermutlich Freund von'}]}}
        rels = family_tree.relations(heads)
        self.assertEqual(len(rels), 3)
        edges = family_tree.graph_edges(rels)
        by_cat = {e['category']: e for e in edges}
        self.assertEqual(sorted(by_cat['elternteil']['labels']), ['Sohn von', 'Vater von'])
        self.assertTrue(by_cat['freundschaft']['unsure'])

    def test_netz_svg_und_text(self):
        self.add_family()
        svg = family_tree.build_network(self.base)
        self.assertIn('<svg', svg)
        self.assertIn('Beziehungsnetz', svg)
        for name in ('Opi', 'Omi', 'Strolchi', 'Wolf'):
            self.assertIn(name, svg)
        self.assertIn('Vater', svg)
        self.assertIn('Opi (unsicher)', svg)
        text = family_tree.text_view(self.base, 'network')
        self.assertIn('| Figur | Beziehung | Figur | Hinweis |', text)
        self.assertIn('Vater', text)
        self.assertIn('unsicher', text)

    def test_filter_nach_kapitel_und_zeitraum(self):
        self.add_family()
        (self.base / 'story' / 'chronology.yml').write_text(
            'entries:\n'
            '- id: chr-001\n  kind: birth\n  date: "1900"\n  status: uncertain\n  chapter: ch-01-endlich-eine-erklaerung\n'
            '  characters: [char-opi]\n  what: Geburt\n'
            '- id: chr-002\n  kind: event\n  date: "1950"\n  chapter: ch-02-der-blick-auf-sich-selbst\n'
            '  characters: [char-wolf]\n  what: Auftritt\n', encoding='utf-8')
        heads = self.heads()
        ids = list(heads)
        self.assertEqual(family_tree.filter_ids(self.base, ids, chapter='ch-01-endlich-eine-erklaerung'),
                         ['char-opi'])
        self.assertEqual(family_tree.filter_ids(self.base, ids, date_from='1945', date_to='1960'), ['char-wolf'])
        self.assertEqual(family_tree.filter_ids(self.base, ids, chapter='ch-01-endlich-eine-erklaerung',
                                                date_from='1945'), [])
        svg = family_tree.build_network(self.base, chapter='ch-02-der-blick-auf-sich-selbst')
        self.assertIn('Wolf', svg)
        self.assertNotIn('Opi', svg)

    def test_png_und_buchabbildung(self):
        self.add_family()
        png, width, height, ids = family_tree.build_png(self.base, 'network')
        self.assertTrue(png.startswith(b'\x89PNG'))
        self.assertGreater(width, 400)
        self.assertGreater(height, 250)
        self.assertIn('char-wolf', ids)
        config = {'structure': {'front_matter': [], 'back_matter': [{'id': 'mat-nachwort'}]}}
        ref = family_tree.book_image(self.base, config, png, 'mat-nachwort', 'Beziehungen', 'network', ids)
        self.assertEqual(ref, '![Beziehungen](bild:img-beziehungsnetz)')
        meta = (self.base / 'matter' / 'images' / 'mat-nachwort' / 'img-beziehungsnetz.yml').read_text(encoding='utf-8')
        self.assertIn('status: draft', meta)
        self.assertIn('ai_generated: false', meta)
        self.assertIn('char-wolf', meta)
        self.assertTrue((self.base / 'matter' / 'images' / 'mat-nachwort' / 'img-beziehungsnetz.png').is_file())

    def test_widget_werte_und_text_cli(self):
        self.add_family()
        _, config = load(self.base)
        values, blocks = family_tree.widget_values(self.base, config, 'network')
        self.assertIn('GRAPH_SVG', values)
        self.assertIn('Beziehungsnetz', values['GRAPH_TITLE'])
        self.assertTrue(blocks['EDGES'])
        self.assertTrue(blocks['NODES'])
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(family_tree.main([str(self.base), '--view', 'network', '--text']), 0)


if __name__ == '__main__':
    unittest.main()
