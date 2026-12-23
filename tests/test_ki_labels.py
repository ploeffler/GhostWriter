"""Tests für KI-Labels aus Commit-Zeilen (#1828, Q526): Modelle und Arten lesen, fehlende Labels anlegen,
veraltete entfernen, keine geratenen Werte."""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import ki_labels  # noqa: E402


class ParseTest(unittest.TestCase):
    def test_modell_und_art(self):
        models, arts = ki_labels.parse_message('Abschnitt gespeichert\n\nKI: lokal-qwen35-08b\nKI-Art: sprache')
        self.assertEqual(models, {'lokal-qwen35-08b'})
        self.assertEqual(arts, {'sprache'})

    def test_handarbeit_ohne_art(self):
        models, arts = ki_labels.parse_message('Abschnitt gespeichert\n\nKI: keine')
        self.assertEqual(models, {'keine'})
        self.assertEqual(arts, set())

    def test_mehrere_modelle_und_weitestgehende_art(self):
        models, arts = ki_labels.parse_message('KI: lokal-qwen35-08b, openrouter-gpt-5\n'
                                               'KI-Art: korrektur\nKI-Art: inhalt')
        self.assertEqual(models, {'lokal-qwen35-08b', 'openrouter-gpt-5'})
        self.assertEqual(arts, {'inhalt'})
        self.assertEqual(ki_labels.parse_message('KI: unbekannt\nKI-Art: bild') [1], {'bild'})

    def test_ungueltige_angaben_werden_nicht_geraten(self):
        models, arts = ki_labels.parse_message('KI: Qwen3.5 0.8B\nKI-Art: erfunden')
        self.assertEqual(models, set())
        self.assertEqual(arts, set())

    def test_ableiten_ueber_mehrere_commits(self):
        wanted = ki_labels.derive([
            'Text\n\nKI: lokal-qwen35-08b\nKI-Art: sprache',
            'Text\n\nKI: keine',
            'Text\n\nKI: claude-sonnet-5-5\nKI-Art: bild',
        ])
        self.assertEqual(wanted, {'models': ['claude-sonnet-5-5', 'keine', 'lokal-qwen35-08b'],
                                  'arts': ['bild', 'sprache']})


class PlanTest(unittest.TestCase):
    def test_anlegen_setzen_entfernen(self):
        todo = ki_labels.plan({'ki:alt'}, {'ki:alt', 'ki-art:sprache'}, {'ki:neu', 'ki-art:inhalt'})
        self.assertEqual(todo['create'], ['ki-art:inhalt', 'ki:neu'])
        self.assertEqual(todo['add'], ['ki-art:inhalt', 'ki:neu'])
        self.assertEqual(todo['remove'], ['ki-art:sprache', 'ki:alt'])

    def test_nichts_zu_tun(self):
        todo = ki_labels.plan({'ki:a', 'ki-art:sprache'}, {'ki:a', 'ki-art:sprache'},
                              {'ki:a', 'ki-art:sprache'})
        self.assertEqual(todo, {'create': [], 'add': [], 'remove': []})

    def test_farbe_und_beschreibung(self):
        self.assertEqual(ki_labels.label_meta('ki:keine'), ('cccccc', 'KI-Modell: keine'))
        self.assertEqual(ki_labels.label_meta('ki-art:bild'), ('5319e7', 'KI-Art: bild'))

    def test_namen(self):
        self.assertEqual(ki_labels.label_name('model', 'qwen3.5-0.8b'), 'ki:qwen3.5-0.8b')
        self.assertEqual(ki_labels.label_name('art', 'sprache'), 'ki-art:sprache')

    def test_nachrichten_datei_ohne_netz(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'commits.json'
            path.write_text(json.dumps(['Text\n\nKI: keine']), encoding='utf-8')
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(ki_labels.main(['--messages', str(path)]), 0)


class WorkflowTest(unittest.TestCase):
    def setUp(self):
        self.path = ROOT / '.github' / 'workflows' / 'ki-labels.yml'
        self.data = yaml.safe_load(self.path.read_text(encoding='utf-8'))
        self.on = self.data.get('on', self.data.get(True))

    def test_pull_request_und_schreibrecht(self):
        self.assertIn('pull_request', self.on)
        self.assertEqual(self.data['permissions']['pull-requests'], 'write')

    def test_nur_buch_repositories_und_kein_force(self):
        job = self.data['jobs']['labels']
        self.assertIn("github.repository != 'ploeffler/GhostWriter'", job['if'])
        self.assertIn("head.repo.full_name == github.repository", job['if'])
        runs = ' '.join(step.get('run', '') for step in job['steps'])
        self.assertIn('scripts/ki_labels.py', runs)
        self.assertIn('--apply', runs)


if __name__ == '__main__':
    unittest.main()
