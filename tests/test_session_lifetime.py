"""Lebenszeit einer Sitzung (#1412): Zustände, Verantwortliche und Übergänge in beiden Sprachen.

Der Abschnitt ist reine Doku. Der Test hält die beiden Fassungen zusammen: gleiche Zustände in
gleicher Reihenfolge, je Zustand ein Verantwortlicher und dieselben Übergänge.
"""
import re
import unittest
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / 'docs'
DE = DOCS / 'SITZUNGSSTART.md'
EN = DOCS / 'SESSION-LIFETIME.en.md'
STATES = ['neu', 'verbunden', 'arbeitet', 'unterbrochen', 'übergeben', 'abgelaufen', 'ersetzt']
TRANSITIONS = ['neu → verbunden', 'verbunden → arbeitet', 'arbeitet → unterbrochen',
               'unterbrochen → übergeben', 'arbeitet → übergeben', 'übergeben → abgelaufen',
               'abgelaufen → ersetzt']


def table_rows(text, header):
    """Zeilen der Tabelle, deren Kopfzeile `header` enthält, ohne Kopf und Trennzeile."""
    lines = text.splitlines()
    start = next(i for i, line in enumerate(lines) if line.startswith('|') and header in line)
    rows = []
    for line in lines[start + 2:]:
        if not line.startswith('|'):
            break
        rows.append([cell.strip() for cell in line.strip().strip('|').split('|')])
    return rows


class SessionLifetimeTest(unittest.TestCase):
    def setUp(self):
        self.de = DE.read_text(encoding='utf-8')
        self.en = EN.read_text(encoding='utf-8')

    def test_beide_fassungen_nennen_dieselben_zustaende(self):
        de = [row[0].strip('`') for row in table_rows(self.de, '| Zustand |')]
        en = [re.sub(r'\s*\(.*\)$', '', row[0]).strip('`') for row in table_rows(self.en, '| State |')]
        self.assertEqual(de, STATES)
        self.assertEqual(en, STATES)

    def test_jeder_zustand_hat_einen_verantwortlichen(self):
        for text, header in ((self.de, '| Zustand |'), (self.en, '| State |')):
            rows = table_rows(text, header)
            self.assertEqual(len(rows[0]), 3, 'Zustandstabelle braucht drei Spalten')
            for row in rows:
                self.assertTrue(row[1], f'Bedeutung fehlt bei {row[0]}')
                self.assertTrue(row[2], f'Verantwortlicher fehlt bei {row[0]}')

    def test_uebergaenge_stimmen_ueberein(self):
        for text, header in ((self.de, '| Übergang |'), (self.en, '| Transition |')):
            rows = table_rows(text, header)
            self.assertEqual([row[0].strip('`') for row in rows], TRANSITIONS)

    def test_jeder_uebergang_nennt_beleg_und_verantwortlichen(self):
        for text, header in ((self.de, '| Übergang |'), (self.en, '| Transition |')):
            rows = table_rows(text, header)
            for row in rows:
                self.assertEqual(len(row), 4, f'Spalten fehlen bei {row[0]}')
                self.assertTrue(row[2], f'Verantwortlicher fehlt bei {row[0]}')
                self.assertTrue(row[3], f'Beleg fehlt bei {row[0]}')

    def test_nachtrag_gespraech_kurz_sandbox_lang(self):
        self.assertIn('Gespräch kurz, Sandbox lang', self.de)
        self.assertIn('Conversation short, sandbox long', self.en)


if __name__ == '__main__':
    unittest.main()
