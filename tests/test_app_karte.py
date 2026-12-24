"""#1873 B: Die Karte der Schauplätze in der Web-App zeigt, was scripts/places_map.py rechnet.

apps/web/karte-web.js rechnet ohne Server: Orte, Auswahl, Maßstab und SVG. Damit App und Skript nicht
auseinanderlaufen, hält tests/data/karte_faelle.json die Ergebnisse des Skripts für vier Fälle fest;
apps/web/tests/gegenlesen-karte-auflage.test.cjs vergleicht die App damit. Dieser Test prüft die andere
Seite: dass die festgehaltenen Werte noch aus places_map.py kommen.
"""
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import chronology  # noqa: E402
import places_map  # noqa: E402

DATA = ROOT / 'tests' / 'data' / 'karte_faelle.json'
WEB = ROOT / 'apps' / 'web' / 'karte-web.js'
FAELLE = {'alle': {}, 'figur': {'characters': ['char-b']}, 'kapitel': {'chapter': 'ch-2'},
          'zeitraum': {'date_from': '1944-06', 'date_to': '1944-07'}}


class KarteTest(unittest.TestCase):
    def setUp(self):
        self.data = json.loads(DATA.read_text(encoding='utf-8'))
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        (self.base / 'story').mkdir()
        (self.base / 'story' / 'places.yml').write_text(self.data['places'], encoding='utf-8')
        (self.base / 'story' / 'chronology.yml').write_text(self.data['chronology'], encoding='utf-8')
        self.cfg = self.data['cfg']

    def tearDown(self):
        self.tmp.cleanup()

    def test_faelle_stimmen_mit_places_map_ueberein(self):
        names = chronology.char_names(self.cfg)
        for name, kw in FAELLE.items():
            want = self.data['faelle'][name]
            with_pos, without, stations = places_map.select(self.base, self.cfg, **kw)
            routes = places_map.routes(stations, kw.get('characters'))
            self.assertEqual([p['id'] for p in with_pos], want['with_pos'], name)
            self.assertEqual([p['id'] for p in without], want['without'], name)
            self.assertEqual([e['id'] for e, _, _, _ in stations], want['stations'], name)
            self.assertEqual({c: [p['id'] for p in seq] for c, seq in routes.items()}, want['routes'], name)
            self.assertEqual(places_map.svg_map(with_pos, routes, names), want['svg'], name)
            layout = places_map.map_layout(with_pos)
            for key in ('width', 'height', 'margin', 'inner'):
                self.assertEqual(layout[key], want['layout'][key], f'{name}: {key}')
            for key in ('k', 'lat0', 'lat1', 'lon0', 'lon1'):
                self.assertAlmostEqual(layout[key], want['layout'][key], places=4, msg=f'{name}: {key}')

    def test_app_kennt_dieselben_farben_und_toleranzen(self):
        js = WEB.read_text(encoding='utf-8')
        for name, color in places_map.SOURCE_COLOR.items():
            if name is None:   # Rückfallfarbe für Orte ohne Herkunft
                self.assertIn(color, js)
                continue
            self.assertIn(f'{name}:"{color}"', js.replace(' ', ''), name)
        for color in places_map.ROUTE_COLORS:
            self.assertTrue(color in js, color)
        # Rand, Mindest- und Höchsthöhe wie places_map.map_layout; sonst zeigt die App einen anderen Ausschnitt
        for number in ('0.15', '260', '900'):
            self.assertTrue(number in js, number)

    def test_app_nennt_alle_kopfzeilen_und_hinweise(self):
        js = WEB.read_text(encoding='utf-8')
        for text in ('Karte der Schauplätze', 'Ohne Koordinate', 'Eine Route verbindet nur Orte mit Koordinate',
                     '"view.map"', 'data-act="view.timeline"', 'story/places.yml', 'story/chronology.yml', 'keine Lage'):
            self.assertTrue(text in js, text)

    def test_quelle_und_genauigkeit_wie_das_skript(self):
        js = WEB.read_text(encoding='utf-8')
        for source in ('confirmed', 'text', 'estimate'):
            self.assertTrue(source in js, source)
        self.assertTrue('±' in js)
        self.assertTrue('km' in js)


if __name__ == '__main__':
    unittest.main()
