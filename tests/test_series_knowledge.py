"""#1627 (Q477): Serienwissen abschnittsweise – Index ohne Volltext, Spoilerschutz über die Bandnummer,
Herkunft je Abschnitt, Hinweis „mögliche Textübernahme“ wie `books_knowledge.py`.

Die Beispielbibliothek hat acht Bände mit rund 400 KB synthetischem Wissen."""
import contextlib
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import characters  # noqa: E402
import series_knowledge as sk  # noqa: E402

FILLER = 'Die Chronik verzeichnet Beobachtungen, Namen und Ortsangaben, die für spätere Bände wichtig werden können. '
PASSAGE = 'Der Wächter am Nordtor senkt die Laterne und nennt dem Reisenden drei Namen, die sonst niemand kennt.'
SPOILER = 'Im achten Band verbrennt die Flotte im Hafen von Ostheim, und der Rat löst sich noch in derselben Nacht auf.'


def filler(volume, name, kb):
    """~kb Kilobyte Fülltext mit einem eindeutigen Merksatz je Band und Abschnitt."""
    sentence = f'In Band {volume} hält der Abschnitt {name} fest, dass Ereignis {volume}{name} nur hier vorkommt. '
    block = FILLER + sentence
    return block * max(1, (kb * 1024) // len(block))


def knowledge_file(volume, sections):
    head = f'---\nband: {volume}\n---\n\n# Band {volume}\n\nChronik des Bandes {volume}.\n\n'
    body = ''.join(f'## {title}\n\n{text}\n\n' for title, text in sections)
    return head + body


def write_library(root, volumes=8, kb=25):
    """Acht Bände, je Datei zwei Abschnitte; Band 2 und 7 tragen die Prüfpassagen."""
    (root / 'series/ser-synt/wissen').mkdir(parents=True)
    (root / 'series/ser-synt/series.yml').write_text(yaml.safe_dump({
        'id': 'ser-synt', 'title': 'Synthetische Reihe', 'kind': 'continuous',
        'volumes': [f'buch/band-{v}' for v in range(1, volumes + 1)]}, allow_unicode=True), encoding='utf-8')
    for v in range(1, volumes + 1):
        figuren = filler(v, 'figuren', kb)
        if v == 2:
            figuren = PASSAGE + '\n\n' + figuren
        if v == 7:
            figuren = SPOILER + '\n\n' + figuren
        text = knowledge_file(v, [(f'Überblick Band {v}', filler(v, 'ueberblick', kb)),
                                  (f'Figuren Band {v}', figuren)])
        (root / f'series/ser-synt/wissen/band-{v:02d}.md').write_text(text, encoding='utf-8')


class Library(unittest.TestCase):
    volumes = 8

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name)
        write_library(self.repo, self.volumes)

    def run_cli(self, *argv):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = sk.main([str(self.repo), *argv])
        return code, out.getvalue()

    def json_cli(self, *argv):
        code, out = self.run_cli(*argv)
        return code, json.loads(out)


class IndexTest(Library):
    def test_index_ohne_volltext(self):
        code, out = self.run_cli('index', 'ser-synt')
        self.assertEqual(code, 0)
        self.assertIn('Synthetische Reihe', out)
        self.assertIn('[band-01/ueberblick-band-1]', out)
        self.assertIn('series/ser-synt/wissen/band-08.md', out)
        self.assertIn('24 Abschnitte', out)
        self.assertNotIn('Ereignis 1ueberblick', out)
        self.assertNotIn('Chronik des Bandes 3', out)
        size = sum(p.stat().st_size for p in (self.repo / 'series/ser-synt/wissen').glob('*.md'))
        self.assertGreaterEqual(size, 400_000)
        self.assertLess(len(out.encode('utf-8')), 20_000)

    def test_index_json_ohne_text(self):
        code, data = self.json_cli('index', 'ser-synt', '--json')
        self.assertEqual(code, 0)
        self.assertEqual(data['hidden'], 0)
        self.assertEqual(len(data['sections']), 24)
        self.assertTrue(all('text' not in sec for sec in data['sections']))
        self.assertEqual(data['sections'][0]['path'], 'series/ser-synt/wissen/band-01.md')

    def test_band_aus_ordner_frontmatter_und_ueberschrift(self):
        wissen = self.repo / 'series/ser-synt/wissen'
        (wissen / 'band-05').mkdir()
        (wissen / 'band-05/ordner.md').write_text('# Nur im Ordner\n\nText aus dem Ordner fünf.\n', encoding='utf-8')
        (wissen / 'allgemein.md').write_text('# Allgemein\n\nGilt in jedem Band.\n\n## Später {band: 6}\n\nErst ab Band sechs.\n',
                                            encoding='utf-8')
        _, data = self.json_cli('index', 'ser-synt', '--json')
        bands = {sec['id']: sec['band'] for sec in data['sections']}
        self.assertEqual(bands['ordner/nur-im-ordner'], 5)
        self.assertIsNone(bands['allgemein/allgemein'])
        self.assertEqual(bands['allgemein/spaeter'], 6)

    def test_unterabschnitt_ist_eigener_abschnitt(self):
        (self.repo / 'series/ser-synt/wissen/band-01.md').write_text(
            '# Kopf\n\nNur der Kopf.\n\n## Kind\n\nNur das Kind.\n', encoding='utf-8')
        code, out = self.run_cli('show', 'ser-synt', 'band-01/kopf', '--volume', '1')
        self.assertEqual(code, 0)
        self.assertIn('Nur der Kopf.', out)
        self.assertNotIn('Nur das Kind.', out)


class SpoilerTest(Library):
    def test_spaetere_baende_im_index_ohne_titel(self):
        code, out = self.run_cli('index', 'ser-synt', '--volume', '3')
        self.assertEqual(code, 0)
        self.assertIn('[band-03/figuren-band-3]', out)
        self.assertNotIn('band-04', out)
        self.assertNotIn('Figuren Band 6', out)
        self.assertIn('15 Abschnitte späterer Bände nicht geladen', out)

    def test_spaeterer_band_wird_nicht_gefunden(self):
        code, out = self.run_cli('find', 'ser-synt', 'Ereignis 6figuren', '--volume', '3')
        self.assertEqual(code, 0)
        self.assertIn('Keine passenden Abschnitte.', out)
        code, out = self.run_cli('find', 'ser-synt', 'Ereignis 6figuren', '--volume', '6')
        self.assertEqual(code, 0)
        self.assertIn('[band-06/figuren-band-6]', out)

    def test_spaeterer_band_wird_nicht_geladen(self):
        code, out = self.run_cli('show', 'ser-synt', 'band-06/figuren-band-6', '--volume', '3')
        self.assertEqual(code, 1)
        self.assertIn('Spoilerschutz', out)
        self.assertIn('Band 6', out)
        self.assertNotIn('Ereignis 6figuren', out)
        code, out = self.run_cli('show', 'ser-synt', 'band-06/figuren-band-6', '--volume', '6')
        self.assertEqual(code, 0)
        self.assertIn('Ereignis 6figuren', out)

    def test_band_aus_buch_branch(self):
        code, out = self.run_cli('index', 'ser-synt', '--book', 'buch/band-4')
        self.assertEqual(code, 0)
        self.assertIn('Gespräch in Band 4', out)
        self.assertIn('12 Abschnitte späterer Bände nicht geladen', out)
        code, out = self.run_cli('index', 'ser-synt', '--book', 'buch/band-9')
        self.assertEqual(code, 1)
        self.assertIn('gehört nicht zur Serie', out)

    def test_band_ausserhalb_der_reihe(self):
        code, out = self.run_cli('index', 'ser-synt', '--volume', '9')
        self.assertEqual(code, 1)
        self.assertIn('Bände 1–8', out)


class OriginTest(Library):
    def test_show_nennt_datei_und_abschnitt(self):
        code, out = self.run_cli('show', 'ser-synt', 'band-02/figuren-band-2', '--volume', '2')
        self.assertEqual(code, 0)
        self.assertIn('Herkunft: series/ser-synt/wissen/band-02.md, Abschnitt „Figuren Band 2“', out)
        self.assertIn('Band 2', out)
        self.assertIn(PASSAGE, out)
        self.assertNotIn('Ereignis 2ueberblick', out)

    def test_find_nennt_herkunft_und_keinen_volltext(self):
        code, out = self.run_cli('find', 'ser-synt', 'Ereignis 2figuren', '--volume', '2')
        self.assertEqual(code, 0)
        self.assertIn('[band-02/figuren-band-2]', out)
        self.assertIn('series/ser-synt/wissen/band-02.md:', out)
        self.assertLess(len(out), 2000)

    def test_mehrere_abschnitte_nacheinander(self):
        code, out = self.run_cli('show', 'ser-synt', 'band-01/ueberblick-band-1', 'band-02/ueberblick-band-2', '--volume', '2')
        self.assertEqual(code, 0)
        self.assertIn('Ereignis 1ueberblick', out)
        self.assertIn('Ereignis 2ueberblick', out)

    def test_unbekannter_abschnitt(self):
        code, out = self.run_cli('show', 'ser-synt', 'gibt-es-nicht', '--volume', '1')
        self.assertEqual(code, 1)
        self.assertIn('Abschnitt gibt es nicht', out)


class OverlapTest(Library):
    def check(self, text, *args):
        path = self.repo / 'antwort.md'
        path.write_text(text, encoding='utf-8')
        return self.run_cli('check', 'ser-synt', '--text', str(path), *args)

    def test_woertliche_passage_wird_gemeldet(self):
        code, out = self.check(f'Die Figur sagt: {PASSAGE}', '--volume', '3')
        self.assertEqual(code, 0)
        self.assertIn('mögliche Textübernahme', out)
        self.assertIn('series/ser-synt/wissen/band-02.md', out)
        self.assertIn('Abschnitt „Figuren Band 2“', out)
        self.assertIn('der wächter am nordtor', out)

    def test_eigene_worte_bleiben_ohne_hinweis(self):
        code, out = self.check('Der Wächter hebt die Lampe, sagt drei Namen und lässt den Fremden weitergehen.', '--volume', '3')
        self.assertEqual(code, 0)
        self.assertIn('Keine Hinweise.', out)
        self.assertIn('Geprüft gegen 9 sichtbare Abschnitte', out)

    def test_gesperrter_band_wird_nicht_geprueft(self):
        code, out = self.check(f'Die Figur sagt: {SPOILER}', '--volume', '3')
        self.assertEqual(code, 0)
        self.assertIn('Keine Hinweise.', out)
        code, out = self.check(f'Die Figur sagt: {SPOILER}', '--volume', '8')
        self.assertEqual(code, 0)
        self.assertIn('series/ser-synt/wissen/band-07.md', out)

    def test_check_als_json(self):
        path = self.repo / 'antwort.md'
        path.write_text(PASSAGE, encoding='utf-8')
        code, data = self.json_cli('check', 'ser-synt', '--text', str(path), '--volume', '3', '--json')
        self.assertEqual(code, 0)
        self.assertEqual(data['checked'], 9)
        self.assertEqual(data['hidden'], 15)
        self.assertTrue(data['hints'])
        self.assertEqual(data['hints'][0]['path'], 'series/ser-synt/wissen/band-02.md')


class ErrorTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name)
        (self.repo / 'series/ser-leer').mkdir(parents=True)
        (self.repo / 'series/ser-leer/series.yml').write_text(
            yaml.safe_dump({'id': 'ser-leer', 'title': 'Leere Reihe', 'kind': 'standalone', 'volumes': ['buch/eins']},
                           allow_unicode=True), encoding='utf-8')

    def run_cli(self, *argv):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = sk.main([str(self.repo), *argv])
        return code, out.getvalue()

    def test_unbekannte_serie(self):
        code, out = self.run_cli('index', 'ser-gibt-es-nicht')
        self.assertEqual(code, 1)
        self.assertIn('gibt es nicht', out)
        self.assertIn('ser-leer', out)

    def test_leeres_wissen(self):
        code, out = self.run_cli('index', 'ser-leer')
        self.assertEqual(code, 0)
        self.assertIn('Kein Serienwissen hinterlegt', out)

    def test_suche_ohne_begriff(self):
        code, out = self.run_cli('find', 'ser-leer', '   ')
        self.assertEqual(code, 1)
        self.assertIn('Bitte Suchbegriffe angeben', out)

    def test_fehlende_textdatei(self):
        code, out = self.run_cli('check', 'ser-leer', '--text', str(self.repo / 'fehlt.md'))
        self.assertEqual(code, 1)
        self.assertIn('gibt es nicht', out)


class FigureRulesTest(unittest.TestCase):
    """Einschränkungen je Figur (#1624): Bände, die sie kennt, und gesperrte Abschnitte oder Stichwörter."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.book = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.book)
        write_library(self.book, 4)
        self.s, self.sections, self.files = sk.load(self.book, 'ser-synt')

    def rules(self, volumes=(), blocked=()):
        return {'id': 'char-opi', 'name': 'Opi', 'volumes': list(volumes), 'blocked': list(blocked)}

    def test_scope_begrenzt_baende(self):
        shown, later, blocked = sk.scope(self.sections, 4, self.rules(volumes=[2]))
        self.assertTrue(shown)
        self.assertTrue(all(x['band'] is None or x['band'] <= 2 for x in shown))
        self.assertEqual(later, [])
        self.assertTrue(blocked)
        self.assertTrue(all(x['band'] > 2 for x in blocked))

    def test_scope_blockt_stichwort(self):
        shown, _, blocked = sk.scope(self.sections, None, self.rules(blocked=['Ereignis 1figuren']))
        self.assertEqual([x['id'] for x in blocked], ['band-01/figuren-band-1'])
        self.assertNotIn('band-01/figuren-band-1', [x['id'] for x in shown])

    def test_scope_blockt_abschnitts_id(self):
        shown, _, blocked = sk.scope(self.sections, None, self.rules(blocked=['band-02/figuren-band-2']))
        self.assertEqual([x['id'] for x in blocked], ['band-02/figuren-band-2'])
        self.assertNotIn('band-02/figuren-band-2', [x['id'] for x in shown])

    def test_show_nennt_gesperrten_abschnitt_nicht(self):
        rows, missing = sk.show(self.sections, ['band-01/figuren-band-1'], 4, self.rules(blocked=['Ereignis 1figuren']))
        self.assertEqual(rows, [])
        self.assertIn('gesperrt', missing[0])

    def test_index_nennt_figur_ohne_titel(self):
        text = '\n'.join(sk.index(self.s, self.sections, self.files, 4, self.rules(volumes=[1], blocked=['Ereignis 1figuren'])))
        self.assertIn('Figur „Opi“', text)
        self.assertIn('durch die Figur gesperrt', text)
        self.assertNotIn('Figuren Band 1', text)

    def test_find_ueberspringt_gesperrtes(self):
        rows = sk.find(self.sections, 'Ereignis 1figuren', 4, 10, self.rules(blocked=['Ereignis 1figuren']))
        self.assertEqual(rows, [])

    def test_figure_rules_liest_kopf(self):
        characters.add(self.book, 'Opi', 'supporting')
        characters.update(self.book, 'Opi', {'series_knowledge': {'volumes': [1], 'blocked': ['Figuren', 'Ostheim']}})
        rules = sk.figure_rules(self.book, 'Opi')
        self.assertEqual(rules['name'], 'Opi')
        self.assertEqual(rules['volumes'], [1])
        self.assertEqual(rules['blocked'], ['Figuren', 'Ostheim'])

    def test_figure_ohne_einschraenkung(self):
        characters.add(self.book, 'Opi', 'supporting')
        rules = sk.figure_rules(self.book, 'Opi')
        self.assertEqual((rules['volumes'], rules['blocked']), ([], []))

    def test_figure_rules_ohne_buch(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(sk.Failure):
                sk.figure_rules(Path(tmp), 'Opi')

    def test_cli_mit_figur(self):
        characters.add(self.book, 'Opi', 'supporting')
        characters.update(self.book, 'Opi', {'series_knowledge': {'volumes': [1]}})
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = sk.main([str(self.book), 'index', 'ser-synt', '--volume', '4', '--figure', 'Opi'])
        self.assertEqual(code, 0)
        self.assertIn('Wissen bis Band 1', out.getvalue())


if __name__ == '__main__':
    unittest.main()
