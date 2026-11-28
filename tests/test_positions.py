"""Koordinaten am Ort (#707): Feld `position` in story/places.yml, Prüfung und Hinweis zur Herleitung."""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import positions  # noqa: E402
import validate_project  # noqa: E402

GRADO = {'id': 'pl-grado', 'name': 'Grado',
         'position': {'lat': 45.66667, 'lon': 13.38333, 'accuracy': 0.7, 'accuracy_unit': 'sm', 'source': 'text',
                      'note': 'Koordinate der Vorlage, Minutengenauigkeit'}}


def derived(lat, lon, bearing=135, distance=2.4):
    return {'id': 'pl-tonne', 'name': 'Tonne', 'position': {
        'lat': lat, 'lon': lon, 'accuracy': 0.2, 'accuracy_unit': 'sm', 'source': 'derived',
        'derived': {'from': 'pl-grado', 'bearing': bearing, 'distance': distance}}}


class PositionsTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)

    def write(self, *places):
        (self.base / 'story').mkdir(exist_ok=True)
        (self.base / 'story/places.yml').write_text(yaml.safe_dump({'places': list(places)}, allow_unicode=True),
                                                     encoding='utf-8')
        return validate_project.check_project(self.base)

    def expected(self):
        return positions.destination(45.66667, 13.38333, 135, 2.4 * 1852)

    def test_destination_and_distance(self):
        lat, lon = self.expected()
        self.assertAlmostEqual(positions.distance((45.66667, 13.38333), (lat, lon)), 2.4 * 1852, delta=1)
        self.assertLess(lat, 45.66667)
        self.assertGreater(lon, 13.38333)

    def test_valid_position_passes(self):
        lat, lon = self.expected()
        self.assertEqual(self.write(GRADO, derived(round(lat, 5), round(lon, 5))), [])
        self.assertEqual(validate_project.position_warnings(self.base), [])

    def test_ranges_from_schema(self):
        bad = {'id': 'pl-x', 'name': 'X', 'position': {'lat': 91, 'lon': -181}}
        errors = self.write(bad)
        self.assertTrue(errors and all('places.yml' in e for e in errors), errors)
        bad = derived(45.6, 13.4, bearing=361)
        self.assertTrue(self.write(GRADO, bad))
        bad = {'id': 'pl-x', 'name': 'X', 'position': {'lat': 1, 'lon': 1, 'accuracy_unit': 'yard'}}
        self.assertTrue(self.write(bad))

    def test_derived_needs_known_origin_with_position(self):
        lat, lon = self.expected()
        errors = self.write(derived(lat, lon))
        self.assertTrue(any('Ort pl-grado unbekannt' in e for e in errors), errors)
        errors = self.write({'id': 'pl-grado', 'name': 'Grado'}, derived(lat, lon))
        self.assertTrue(any('hat keine Position' in e for e in errors), errors)
        self_ref = derived(lat, lon)
        self_ref['position']['derived']['from'] = 'pl-tonne'
        self.assertTrue(any('auf den Ort selbst' in e for e in self.write(self_ref)))

    def test_source_and_derived_must_match(self):
        pos = {'id': 'pl-x', 'name': 'X', 'position': {'lat': 1, 'lon': 1, 'source': 'derived'}}
        self.assertTrue(any('Herleitung (derived) fehlt' in e for e in self.write(pos)))
        lat, lon = self.expected()
        other = derived(lat, lon)
        other['position']['source'] = 'estimate'
        self.assertTrue(any('nur bei source: derived' in e for e in self.write(GRADO, other)))

    def test_contradiction_is_hint_not_error(self):
        self.assertEqual(self.write(GRADO, derived(45.70, 13.45)), [])
        hints = validate_project.position_warnings(self.base)
        self.assertEqual(len(hints), 1)
        self.assertIn('pl-tonne: Koordinate weicht', hints[0])
        self.assertIn('sm von der Herleitung ab', hints[0])


if __name__ == '__main__':
    unittest.main()
