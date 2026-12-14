"""Karte der Schauplätze mit Zeitachse (#648, Stufe 1): scripts/places_map.py."""
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import places_map  # noqa: E402
from render_view import load  # noqa: E402

PLACES = [
    {'id': 'pl-grado', 'name': 'Grado', 'sections': ['sec-01-01-der-brief-der-sechs-monate'],
     'position': {'lat': 45.66667, 'lon': 13.38333, 'accuracy': 0.7, 'accuracy_unit': 'sm', 'source': 'text'}},
    {'id': 'pl-triest', 'name': 'Triest', 'aliases': ['Trieste'],
     'position': {'lat': 45.6495, 'lon': 13.7768, 'source': 'confirmed'}},
    {'id': 'pl-pula', 'name': 'Pula',
     'position': {'lat': 44.8666, 'lon': 13.8496, 'accuracy': 2, 'accuracy_unit': 'km', 'source': 'estimate', 'note': 'Ersatzort'}},
    {'id': 'pl-insel', 'name': 'Nebelinsel'},
]
CH1 = 'ch-01-endlich-eine-erklaerung'
ENTRIES = [
    {'id': 'chr-001', 'kind': 'event', 'date': '1944-05', 'what': 'Abfahrt', 'status': 'reported', 'place': 'pl-grado',
     'characters': ['char-anna'], 'chapter': CH1},
    {'id': 'chr-002', 'kind': 'span', 'from': '1944-06', 'to': '1944-08', 'what': 'Aufenthalt', 'status': 'documented',
     'place': 'Trieste', 'characters': ['char-anna', 'char-ben']},
    {'id': 'chr-003', 'kind': 'event', 'date': '1945', 'what': 'Ankunft', 'status': 'uncertain', 'place': 'pl-pula',
     'characters': ['char-anna']},
    {'id': 'chr-004', 'kind': 'event', 'date': '1945-02', 'what': 'Versteck', 'status': 'invented', 'place': 'Nebelinsel',
     'characters': ['char-ben']},
    {'id': 'chr-005', 'kind': 'event', 'date': '1946', 'what': 'Ohne Ort', 'status': 'reported', 'place': 'Irgendwo'},
]


class PlacesMapTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        (self.base / 'story').mkdir(exist_ok=True)
        dump = lambda name, data: (self.base / 'story' / name).write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')
        dump('places.yml', {'places': PLACES})
        dump('chronology.yml', {'entries': ENTRIES})
        self.base, self.config = load(self.base)

    def test_stations_resolve_ids_names_and_aliases(self):
        with_pos, without, stations = places_map.select(self.base, self.config)
        self.assertEqual([p['id'] for p in with_pos], ['pl-grado', 'pl-triest', 'pl-pula'])
        self.assertEqual([p['id'] for p in without], ['pl-insel'])
        self.assertEqual([e['id'] for e, *_ in stations], ['chr-001', 'chr-002', 'chr-003', 'chr-004'])   # „Irgendwo“ ist kein Ort

    def test_routes_in_time_order_only_with_position(self):
        _, _, stations = places_map.select(self.base, self.config)
        route = places_map.routes(stations)
        self.assertEqual([p['id'] for p in route['char-anna']], ['pl-grado', 'pl-triest', 'pl-pula'])
        self.assertNotIn('char-ben', route)   # nur ein Ort mit Lage: keine Linie

    def test_filters(self):
        with_pos, without, stations = places_map.select(self.base, self.config, characters=['char-ben'])
        self.assertEqual(([p['id'] for p in with_pos], [p['id'] for p in without]), (['pl-triest'], ['pl-insel']))
        _, _, stations = places_map.select(self.base, self.config, date_from='1945')
        self.assertEqual([e['id'] for e, *_ in stations], ['chr-003', 'chr-004'])
        _, _, stations = places_map.select(self.base, self.config, date_to='1944-06')
        self.assertEqual([e['id'] for e, *_ in stations], ['chr-001', 'chr-002'])
        with_pos, _, stations = places_map.select(self.base, self.config, chapter=CH1)
        self.assertEqual([e['id'] for e, *_ in stations], ['chr-001'])
        self.assertEqual([p['id'] for p in with_pos], ['pl-grado'])
        with self.assertRaises(SystemExit):
            places_map.select(self.base, self.config, chapter='ch-99-gibt-es-nicht')

    def test_story_days(self):
        self.assertEqual(places_map.parse_bound('-3'), places_map.chron.day_interval(-3)[0])
        self.assertEqual(places_map.parse_bound('1944-05', upper=True).isoformat(), '1944-05-31')

    def test_coordinates_and_accuracy_text(self):
        pos = PLACES[0]['position']
        self.assertEqual(places_map.coord_text(pos), '45°40,0′ N, 13°23,0′ E')
        self.assertEqual(places_map.coord_text({'lat': -33.8568, 'lon': -151.2153}, 'en'), '33°51.4′ S, 151°12.9′ W')
        self.assertEqual(places_map.accuracy_text(pos), '±0,7 sm')
        self.assertEqual(places_map.accuracy_text(pos, 'en'), '±0.7 sm')

    def test_text_view(self):
        out = places_map.text_view(self.base, self.config)
        self.assertIn('3 mit Lage · 1 ohne Koordinate · 4 Stationen', out)
        self.assertIn('- Grado (`pl-grado`): 45°40,0′ N, 13°23,0′ E · aus der Vorlage · ±0,7 sm', out)
        self.assertIn('**Ohne Koordinate:** Nebelinsel', out)
        self.assertIn('1944-05 Grado → 1944-06–1944-08 Triest → 1945 Pula', out)
        self.assertIn('Nebelinsel (keine Lage)', out)
        en = places_map.text_view(self.base, self.config, language='en')
        self.assertIn('Who was where when', en)
        self.assertIn('confirmed', en)

    def test_export_html_and_svg(self):
        subprocess.run([sys.executable, str(ROOT / 'scripts/places_map.py'), str(self.base), 'export'], check=True, capture_output=True)
        page = (self.base / 'story/karte.html').read_text(encoding='utf-8')
        self.assertIn('<svg', page)
        self.assertNotIn('<script', page)
        self.assertNotIn('http://', page.replace('http://www.w3.org/2000/svg', ''))   # ohne Netz lesbar
        self.assertIn('<polyline', page)
        self.assertIn('stroke-dasharray', page)   # geschätzte Lage hohl und gestrichelt
        self.assertIn('Nebelinsel', page)
        self.assertIn('Wer war wann wo', page)
        subprocess.run([sys.executable, str(ROOT / 'scripts/places_map.py'), str(self.base), 'export', '--format', 'svg',
                        '--character', 'char-ben', '--language', 'en'], check=True, capture_output=True)
        svg = (self.base / 'story/karte.svg').read_text(encoding='utf-8')
        self.assertTrue(svg.startswith('<svg'))
        self.assertIn('Triest', svg)
        self.assertNotIn('Pula', svg)

    def test_render_view_map_text(self):
        out = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'map', '--text'],
                             check=True, capture_output=True, text=True)
        self.assertIn('Karte der Schauplätze', out.stdout)
        self.assertIn('Grado', out.stdout)

    def test_widget_values(self):
        values, blocks = places_map.widget_values(self.base, self.config)
        self.assertIn('<svg', values['MAP_SVG'])
        self.assertIn('3 Orte mit Lage · 1 ohne Koordinate · 4 Stationen', values['COUNT_TEXT'])
        self.assertEqual([p['P_ID'] for p in blocks['PLACES']], ['pl-grado', 'pl-triest', 'pl-pula'])
        self.assertEqual([p['W_ID'] for p in blocks['WITHOUT']], ['pl-insel'])
        self.assertEqual(len(blocks['STATIONS']), 4)
        self.assertEqual(blocks['STATIONS'][0]['S_WHO'], 'char-anna')
        self.assertEqual(blocks['ROUTES'][0]['R_ID'], 'char-anna')
        self.assertIn('"places"', values['MAP_JSON'])

    def test_png_and_book_image(self):
        try:
            import PIL  # noqa: F401
        except ImportError:
            self.skipTest('Pillow nicht installiert')
        png = places_map.export(self.base, self.config, 'png')
        self.assertTrue(png.startswith(b'\x89PNG\r\n\x1a\n'))
        self.config['structure']['back_matter'] = [{'id': 'mat-nachwort', 'title': 'Nachwort', 'path': 'matter/nachwort.md'}]
        ref = places_map.book_image(self.base, self.config, png, 'mat-nachwort', 'Übersichtskarte')
        self.assertEqual(ref, '![Übersichtskarte](bild:img-karte)')
        meta = yaml.safe_load((self.base / 'matter/images/mat-nachwort/img-karte.yml').read_text(encoding='utf-8'))
        self.assertEqual(meta['status'], 'draft')
        self.assertFalse(meta['ai_generated'])
        self.assertEqual(meta['places'], ['pl-grado', 'pl-triest', 'pl-pula'])
        self.assertTrue((self.base / 'matter/images/mat-nachwort/img-karte.png').is_file())

    def test_empty_book(self):
        (self.base / 'story/places.yml').unlink()
        (self.base / 'story/chronology.yml').unlink()
        out = places_map.text_view(self.base, self.config)
        self.assertIn('Noch kein Ort mit Koordinate', out)
        self.assertIn('Keine Stationen', out)
        self.assertIn('<svg', places_map.export(self.base, self.config, 'svg'))


if __name__ == '__main__':
    unittest.main()
