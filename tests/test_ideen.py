"""Ideenwerkzeug (#1683): Bereich Abschnitt mit festen KI-Antworten (GHOSTWRITER_FAKE_LLM)."""
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import ideen  # noqa: E402
import validate_project  # noqa: E402
from render_view import load  # noqa: E402


class IdeenTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        fake = Path(tmp.name) / 'fake.json'
        fake.write_text(json.dumps({'ideen': {'answer': {'ideas': [
            {'title': 'Der falsche Termin', 'kind': 'wendung', 'text': 'Ein Termin platzt und zwingt zum Umplanen.'},
            {'title': 'Streit am Küchentisch', 'kind': 'konflikt', 'text': 'Zwei Sichtweisen prallen aufeinander.'},
            {'title': '', 'text': 'ohne Titel'},
            {'title': 'Stille Szene', 'kind': 'szene', 'text': 'Ein ruhiger Moment am Fenster.'}]}}}), encoding='utf-8')
        os.environ['GHOSTWRITER_FAKE_LLM'] = str(fake)
        self.addCleanup(os.environ.pop, 'GHOSTWRITER_FAKE_LLM', None)

    def test_areas_are_separate_entries(self):
        self.assertIn('abschnitt', ideen.AREAS)
        self.assertEqual(set(ideen.AREAS['abschnitt']), {'name', 'label', 'system', 'context', 'apply', 'output_tokens', 'target_label'})
        ideen.register('test', 'Test', 'x', lambda *a: ('', []), lambda *a: [])
        self.addCleanup(ideen.AREAS.pop, 'test')
        self.assertEqual(ideen.area_of('test')['label'], 'Test')
        with self.assertRaises(SystemExit):
            ideen.area_of('gibtsnicht')

    def test_plan_run_apply(self):
        p = ideen.plan(self.base, 'abschnitt', '1.1')
        self.assertGreater(p['input_tokens'], 0)
        context, _ = ideen.AREAS['abschnitt']['context'](self.base, load(self.base)[1], '1.1')
        self.assertEqual(p['parts'], [l[3:] for l in context.splitlines() if l.startswith('## ')])   # nichts fehlt, nichts erfunden
        self.assertIn('Buchprofil', p['sends'])
        self.assertIn('Regeln gegen KI-typische Muster', p['sends'])
        self.assertFalse((self.base / 'analysis/ideen').exists())     # Voranschlag schreibt nichts
        data = ideen.run(self.base, 'abschnitt', '1.1', now='2026-12-29T13:00:00+01:00')
        self.assertEqual((data['run'], len(data['ideas']), data['dropped']), ('run-001', 3, 1))
        costs = yaml.safe_load((self.base / 'costs/project.yml').read_text(encoding='utf-8'))
        self.assertEqual(costs['entries'][-1]['activity_type'], 'brainstorming')
        _, config = load(self.base)
        ch, sec = ideen.section_target(self.base, config, '1.1')
        self.assertFalse((self.base / ch['path'] / 'brainstorming').exists())   # nichts ohne Auswahl
        self.assertEqual(ideen.latest(self.base, 'abschnitt')['run'], 'run-001')
        changed = ideen.apply(self.base, 'abschnitt', 'run-001', [
            {'index': 0, 'action': 'uebernehmen'}, {'index': 1, 'action': 'abwandeln', 'value': 'Streit, aber leise.'},
            {'index': 2, 'action': 'verwerfen'}])
        text = (self.base / changed[0]).read_text(encoding='utf-8')
        self.assertIn('Streit, aber leise.', text)
        self.assertIn('## Verworfene Ansätze\n\n- Stille Szene', text)
        self.assertEqual(changed[0], f'{ch["path"]}/brainstorming/{sec["id"]}/run-001.md')
        self.assertIsNone(ideen.latest(self.base, 'abschnitt'))
        self.assertEqual(validate_project.check_project(self.base), [])

    def test_sends_lists_manuscript_tail_and_series(self):
        _, config = load(self.base)
        sec = config['structure']['chapters'][0]['sections'][0]
        path = self.base / sec['path']
        text = path.read_text(encoding='utf-8')
        path.write_text(text.split('\n## Manuskript\n')[0] + '\n## Manuskript\n\n' + 'Ein langer Satz im Manuskript. ' * 80, encoding='utf-8')
        p = ideen.plan(self.base, 'abschnitt', '1.1')
        self.assertTrue(any(x.startswith('Bisheriger Text') for x in p['parts']))
        self.assertIn('Bisheriger Text', p['sends'])

    def test_bad_choices(self):
        ideen.run(self.base, 'abschnitt', '1.1')
        for bad in ({'index': 0, 'action': 'x'}, {'index': 9, 'action': 'uebernehmen'}, {'index': 0, 'action': 'abwandeln'}):
            with self.assertRaises(SystemExit):
                ideen.apply(self.base, 'abschnitt', 'run-001', [bad])

    def test_series_spoiler_guard(self):
        """Serienwissen kommt nur bis zum Band des Buchs in den Kontext."""
        import series
        import series_knowledge
        from unittest.mock import patch
        sections = [{'id': 'a', 'title': 'Hafen früh', 'text': 'Der Hafen im Nebel', 'band': 1, 'path': 'p.md'},
                    {'id': 'b', 'title': 'Hafen spät', 'text': 'Der Hafen brennt Spoiler', 'band': 3, 'path': 'p.md'}]
        s = {'id': 'ser-x', 'volumes': ['buch/eins', 'buch/zwei', 'buch/drei']}
        with patch.object(series, 'source', return_value=object()), patch.object(series, 'load_all', return_value={'ser-x': s}), \
                patch.object(series, 'branch_of', return_value='buch/zwei'), patch.object(series, 'continuity_context', return_value=''), \
                patch.object(series_knowledge, 'load', return_value=(s, sections, [])):
            notes = []
            out = ideen.series_context(self.base, {}, 'Hafen Nebel', notes)
        self.assertIn('Hafen früh', out)
        self.assertNotIn('Spoiler', out)
        self.assertTrue(any('Spoilerschutz' in n for n in notes))


if __name__ == '__main__':
    unittest.main()
