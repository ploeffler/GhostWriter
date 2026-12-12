"""Tests für den Stammbaum (#645, Stufe 1): Generationen aus relations, Ehe- und Geschwisterlinien,
Kennzeichnung unsicherer Angaben, kein Ergänzen von Figuren."""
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


if __name__ == '__main__':
    unittest.main()
