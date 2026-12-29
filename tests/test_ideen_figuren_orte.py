"""Ideenwerkzeug (#1683, Q598): Bereich Figuren und Orte mit festen KI-Antworten (GHOSTWRITER_FAKE_LLM)."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import ideen  # noqa: E402
import validate_project  # noqa: E402
from render_view import load, character_items  # noqa: E402


class FigurenOrteTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        (self.base / 'story').mkdir()
        (self.base / 'story/places.yml').write_text(yaml.safe_dump({'places': [
            {'id': 'pl-kueche', 'name': 'Küche', 'short': 'Hier liegt der Brief.',
             'position': {'lat': 1.0, 'lon': 2.0, 'source': 'confirmed'}}]}, allow_unicode=True), encoding='utf-8')
        fake = Path(tmp.name) / 'fake.json'
        fake.write_text(json.dumps({'ideen': {'answer': {'ideas': [
            {'title': 'Tante Rosa', 'kind': 'figur', 'text': 'Die Nachbarin, die alles sieht.'},
            {'title': 'Hafenkneipe', 'kind': 'ort', 'text': 'Ein Treffpunkt am Wasser.'},
            {'title': 'Mirabelle', 'kind': 'name', 'text': 'Name für eine Katze.'},
            {'title': 'Zweiter Ort', 'kind': 'ort', 'text': 'Wird verworfen.'}]}}}), encoding='utf-8')
        os.environ['GHOSTWRITER_FAKE_LLM'] = str(fake)
        self.addCleanup(os.environ.pop, 'GHOSTWRITER_FAKE_LLM', None)

    def test_bereich_ist_eingetragen_und_auch_als_skript_sichtbar(self):
        self.assertIn('figuren_orte', ideen.AREAS)
        out = subprocess.run([sys.executable, str(ROOT / 'scripts/ideen.py'), str(self.base), 'areas'],
                             capture_output=True, text=True, check=True).stdout
        self.assertIn('figuren_orte', out)
        self.assertIn('abschnitt', out)

    def test_kontext_nennt_vorhandenes_und_plan_schreibt_nichts(self):
        p = ideen.plan(self.base, 'figuren_orte', 'buch')
        self.assertGreater(p['input_tokens'], 0)
        _, config = load(self.base)
        context, _ = ideen.area_of('figuren_orte')['context'](self.base, config, 'buch')
        self.assertIn('Küche', context)
        self.assertIn('## Vorhandene Figuren', context)
        self.assertFalse((self.base / 'analysis/ideen').exists())
        for part in ('Buchprofil', 'Vorhandene Figuren', 'Vorhandene Orte', 'Regeln gegen KI-typische Muster'):
            self.assertIn(part, p['parts'])
            self.assertIn(part, p['sends'])

    def test_nichts_ohne_auswahl_und_uebernahme_ueber_die_schreibstellen(self):
        data = ideen.run(self.base, 'figuren_orte', 'buch')
        self.assertEqual(len(data['ideas']), 4)
        self.assertFalse((self.base / 'characters').exists())
        before = (self.base / 'story/places.yml').read_text(encoding='utf-8')
        changed = ideen.apply(self.base, 'figuren_orte', 'run-001', [
            {'index': 0, 'action': 'uebernehmen'}, {'index': 1, 'action': 'abwandeln', 'value': 'Eine laute Kneipe.'},
            {'index': 2, 'action': 'uebernehmen'}, {'index': 3, 'action': 'verwerfen'}])
        _, config = load(self.base)
        self.assertEqual([c['name'] for c in character_items(config)], ['Tante Rosa'])
        self.assertIn('characters/char-tante-rosa.md', changed)
        places = yaml.safe_load((self.base / 'story/places.yml').read_text(encoding='utf-8'))['places']
        self.assertEqual([p['name'] for p in places], ['Küche', 'Hafenkneipe'])
        new = places[1]
        self.assertNotIn('position', new)                       # Koordinaten nie erfinden
        self.assertEqual(new['short'], 'Eine laute Kneipe.')
        self.assertEqual(places[0], yaml.safe_load(before)['places'][0])   # Vorhandenes unverändert
        self.assertNotIn('Mirabelle', (self.base / 'story/places.yml').read_text(encoding='utf-8'))   # name: kein Ziel
        self.assertNotIn('Zweiter Ort', json.dumps(places, ensure_ascii=False))
        self.assertIsNone(ideen.latest(self.base, 'figuren_orte'))
        self.assertEqual(validate_project.check_project(self.base), [])

    def test_bekannter_ort_wird_nur_ergaenzt(self):
        fake = json.loads(Path(os.environ['GHOSTWRITER_FAKE_LLM']).read_text(encoding='utf-8'))
        fake['ideen']['answer']['ideas'] = [{'title': 'Küche', 'kind': 'ort', 'text': 'Andere Beschreibung.'}]
        Path(os.environ['GHOSTWRITER_FAKE_LLM']).write_text(json.dumps(fake), encoding='utf-8')
        ideen.run(self.base, 'figuren_orte', 'buch')
        ideen.apply(self.base, 'figuren_orte', 'run-001', [{'index': 0, 'action': 'uebernehmen'}])
        places = yaml.safe_load((self.base / 'story/places.yml').read_text(encoding='utf-8'))['places']
        self.assertEqual(len(places), 1)
        self.assertEqual(places[0]['short'], 'Hier liegt der Brief.')
        self.assertEqual(places[0]['position']['source'], 'confirmed')


if __name__ == '__main__':
    unittest.main()
