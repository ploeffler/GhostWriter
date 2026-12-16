"""Brücke Analyse → Prüfbericht (#1389, Q329 Teil B): ein Analyselauf wird zur Befunddatei, die `hinweise.py` liest."""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import analyse_bruecke  # noqa: E402
import checks  # noqa: E402
import hinweise  # noqa: E402
from render_view import load  # noqa: E402


def unique_phrase(text, n=5):
    """Zusammenhängender Ausschnitt, der im Manuskript genau einmal steht."""
    words = text.split()
    for i in range(len(words) - n):
        phrase = ' '.join(words[i:i + n])
        if text.count(phrase) == 1:
            return phrase
    raise AssertionError('kein eindeutiger Ausschnitt im Abschnitt')


class BrueckeTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        _, self.config = load(self.base)
        self.ch1 = self.config['structure']['chapters'][0]
        self.s11, self.s12 = self.ch1['sections'][:2]
        self.s21 = self.config['structure']['chapters'][1]['sections'][0]
        self.text11 = checks.manuscript(self.base, self.config, self.s11['id'])
        self.phrase = unique_phrase(self.text11)
        self.text12 = checks.manuscript(self.base, self.config, self.s12['id'])
        self.repeated = next(w for w in self.text12.split() if len(w) > 4 and self.text12.count(w) > 1)
        self.folder = self.base / 'analysis' / 'language'
        self.folder.mkdir(parents=True)
        (self.folder / 'run-001.md').write_text('# Sprache\n', encoding='utf-8')
        self.target = self.base / 'editorial' / 'analyse-language.yml'
        self.write_run()

    def write_run(self, name='run-001', items=None, scope='book'):
        data = {'kind': 'language', 'scope': scope, 'run': name, 'created_at': '2026-12-16T09:00:00+01:00',
                'items': items if items is not None else [
                    {'where': '1.1', 'kind': 'long_sentence', 'text': 'Satz mit 42 Wörtern', 'quote': self.phrase},
                    {'where': '1.1', 'kind': 'spelling', 'text': 'Unbekanntes Wort: „Etikette“',
                     'quote': '  '.join(self.phrase.split()[:3])},
                    {'where': '1.2', 'kind': 'repetition', 'text': f'„{self.repeated}“ 4× innerhalb von 60 Wörtern',
                     'quote': self.repeated},
                ]}
        (self.folder / f'{name}.json').write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
        return data

    def bridge(self, **kw):
        target, report, stats = analyse_bruecke.build(self.base, self.config, 'language', kw.pop('run', None))
        if not kw.pop('trocken', False):
            self.target.parent.mkdir(parents=True, exist_ok=True)
            self.target.write_text(yaml.safe_dump(report, allow_unicode=True, sort_keys=False), encoding='utf-8')
        return report, stats

    def test_uebersetzt_und_durchsicht_liest_mit(self):
        report, stats = self.bridge()
        self.assertEqual(report['bericht'], 'analysis/language/run-001.md')
        self.assertEqual([f['id'] for f in report['befunde']], ['b-001', 'b-002', 'b-003'])
        first, second, third = report['befunde']
        self.assertEqual((first['abschnitt'], first['art'], first['schweregrad']), (self.s11['id'], 'satzbau', 'gering'))
        self.assertEqual((first['frage'], first['muster'], first['status']), (analyse_bruecke.FRAGE['satzbau'], 'long-sentence', 'offen'))
        self.assertEqual(first['quelle'], 'analysis/language/run-001.json#1')
        self.assertEqual(first['alt'], self.phrase, 'Fundstelle wörtlich aus dem Manuskript')
        self.assertEqual(self.text11.count(first['alt']), 1)
        self.assertEqual(second['art'], 'rechtschreibung')
        self.assertEqual(second['schweregrad'], 'mittel')
        self.assertEqual(' '.join(second['alt'].split()), ' '.join(self.phrase.split()[:3]),
                         'Leerraum im Zitat wird zur wörtlichen Stelle')
        self.assertEqual((third['abschnitt'], third['art'], third['muster']), (self.s12['id'], 'wiederholung', 'repetition'))
        self.assertNotIn('alt', third, 'ein Wort, das mehrfach vorkommt, ist keine eindeutige Fundstelle')
        self.assertEqual(third['absatz'], 1, 'ohne Fundstelle nennt der Befund den Absatz als Zusammenhang')
        self.assertEqual((stats['befunde'], stats['abschnitte'], stats['ohne_fundstelle']), (3, 2, 1))

        # Die Hinweisdurchsicht liest den Bericht unverändert: keine Auslassungen, alles Autorenentscheidungen.
        path, data = hinweise.collect(self.base, self.config, date='2026-12-16', commit='abcdef1')
        self.assertEqual(data['quelle'], ['editorial/analyse-language.yml'])
        self.assertEqual(data['ohne_autor'], [], 'ohne Vorschlag entscheidet der Autor')
        self.assertEqual([e['befund'] for e in data['autorenentscheidung']],
                         ['editorial/analyse-language.yml#b-001', 'editorial/analyse-language.yml#b-002',
                          'editorial/analyse-language.yml#b-003'])
        self.assertNotIn('ausgelassen', data, 'jede Fundstelle steht genau einmal im Manuskript')
        first = data['autorenentscheidung'][0]
        self.assertEqual((first['art'], first['muster']), ('ton', 'long-sentence'),
                         'ohne Vorschlag entscheidet der Autor; die Durchsicht nennt das „ton“ und gruppiert nach Muster')
        self.assertEqual(first['frage'], analyse_bruecke.FRAGE['satzbau'])
        self.assertEqual(first['alt'], self.phrase, 'die Fundstelle kommt mit in die Durchsicht')
        self.assertTrue(data['autorenentscheidung'][2]['kontext'], 'auch ohne Fundstelle zeigt die Durchsicht den Absatz')
        self.assertEqual(hinweise.errors(self.base, self.config), [])

    def test_unbekannter_abschnitt_und_befund_wird_gemeldet_nicht_geraten(self):
        self.write_run(items=[
            {'where': '99.9', 'kind': 'long_sentence', 'text': 'Satz', 'quote': 'egal'},
            {'where': '1.1', 'kind': 'unbekannt', 'text': 'Satz', 'quote': 'egal'},
            {'where': '1.1', 'kind': 'filler', 'text': '   ', 'quote': 'egal'},
            {'where': '1.1', 'kind': 'filler', 'text': 'Füllwörter: eben (5)', 'quote': 'egal'},
        ])
        report, stats = self.bridge()
        self.assertEqual([f['abschnitt'] for f in report['befunde']], [self.s11['id']])
        self.assertEqual(len(stats['uebergangen']), 3)
        self.assertIn('Abschnitt „99.9“ unbekannt', ' '.join(stats['uebergangen']))
        self.assertIn('Analysebefund „unbekannt“ ohne Befundart', ' '.join(stats['uebergangen']))

    def test_derselbe_lauf_aendert_nichts(self):
        self.bridge()
        once = self.target.read_text(encoding='utf-8')
        self.bridge()
        self.assertEqual(self.target.read_text(encoding='utf-8'), once, 'stabile IDs und Reihenfolge')

    def test_status_bleibt_und_neue_befunde_kommen_dazu(self):
        self.bridge()
        data = yaml.safe_load(self.target.read_text(encoding='utf-8'))
        data['befunde'][0]['status'] = 'erledigt'
        data['befunde'][2]['status'] = 'entschieden'
        self.target.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
        self.write_run(name='run-002', items=[
            {'where': '1.1', 'kind': 'long_sentence', 'text': 'Satz mit 42 Wörtern', 'quote': self.phrase},
            {'where': '2.1', 'kind': 'same_start', 'text': '3 Sätze hintereinander beginnen mit „Die“', 'quote': 'Die'},
        ])
        report, stats = self.bridge(run='run-002')
        by_id = {f['id']: f for f in report['befunde']}
        self.assertEqual(by_id['b-001']['status'], 'erledigt', 'erledigt bleibt erledigt')
        self.assertEqual(by_id['b-001']['quelle'], 'analysis/language/run-002.json#1')
        self.assertEqual(by_id['b-003']['status'], 'entschieden', 'entschieden bleibt stehen')
        self.assertNotIn('b-002', by_id, 'offener Befund, den der Lauf nicht mehr meldet, fällt weg')
        self.assertEqual(by_id['b-004']['abschnitt'], self.s21['id'], 'neuer Befund mit nächster Nummer')
        self.assertEqual((stats['bekannt'], stats['neu'], stats['weggefallen']), (1, 1, 1))
        self.assertEqual(hinweise.errors(self.base, self.config), [])

    def test_offene_befunde_ausserhalb_des_umfangs_bleiben(self):
        self.write_run(items=[{'where': '1.1', 'kind': 'long_sentence', 'text': 'Satz A', 'quote': self.phrase},
                              {'where': '2.1', 'kind': 'long_sentence', 'text': 'Satz B', 'quote': 'Die'}])
        self.bridge()
        self.write_run(name='run-002', scope='1', items=[
            {'where': '1.1', 'kind': 'long_sentence', 'text': 'Satz A', 'quote': self.phrase}])
        report, stats = self.bridge(run='run-002')
        self.assertEqual([(f['abschnitt'], f['befund']) for f in report['befunde']],
                         [(self.s11['id'], 'Satz A'), (self.s21['id'], 'Satz B')],
                         'ein Kapitellauf lässt offene Befunde anderer Kapitel stehen')
        self.assertEqual((stats['weggefallen'], stats['stehen_gelassen']), (0, 1))

    def test_geteilter_abschnitt_und_leerer_lauf(self):
        self.write_run(items=[{'where': '1.1--part-0002', 'kind': 'long_sentences', 'text': 'Satz mit 33 Wörtern',
                               'quote': self.phrase}])
        report, stats = self.bridge()
        self.assertEqual([f['abschnitt'] for f in report['befunde']], [self.s11['id']],
                         'ein Teil eines überlangen Abschnitts gehört zum Abschnitt (#652)')
        self.assertEqual(report['befunde'][0]['art'], 'satzbau')
        self.write_run(name='run-002', items=[])
        report, stats = self.bridge(run='run-002')
        self.assertEqual(report['befunde'], [])
        self.assertEqual(hinweise.errors(self.base, self.config), [], 'auch ein leerer Bericht ist gültig')

    def test_trocken_schreibt_nichts(self):
        self.write_run()
        target, report, stats = analyse_bruecke.build(self.base, self.config, 'language')
        self.assertFalse(target.exists())
        self.assertEqual(len(report['befunde']), 3)
        self.assertEqual(analyse_bruecke.main([str(self.base), '--art', 'language', '--trocken']), 0)
        self.assertFalse(target.exists())

    def test_absatz_zaehlt_wie_die_durchsicht(self):
        text = 'Erster Absatz.\n\nZweiter Absatz mit Wörtern.\n\n  \nDritter Absatz.'
        self.assertEqual(analyse_bruecke.paragraph_of(text, 'Zweiter Absatz'), 2)
        self.assertEqual(analyse_bruecke.paragraph_of(text, 'Dritter Absatz'), 3)
        self.assertEqual(analyse_bruecke.paragraph_of(text, 'Dritter Absatz fehlt so'), 3,
                         'der längste Anfang entscheidet')
        self.assertIsNone(analyse_bruecke.paragraph_of(text, 'fehlt'))
        self.assertEqual(hinweise.paragraph(text, 2), 'Zweiter Absatz mit Wörtern.', 'dieselbe Zählung wie dort')

    def test_fehlender_lauf_wird_genannt(self):
        (self.folder / 'run-001.json').unlink()
        with self.assertRaises(SystemExit) as err:
            analyse_bruecke.build(self.base, self.config, 'language')
        self.assertIn('Kein Lauf', str(err.exception))
        with self.assertRaises(SystemExit) as err:
            analyse_bruecke.build(self.base, self.config, 'tension')
        self.assertIn('Keine Analyse der Art „tension“', str(err.exception))


if __name__ == '__main__':
    unittest.main()
