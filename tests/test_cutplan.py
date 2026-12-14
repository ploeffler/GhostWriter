"""#802: Schnittplan als Datei, Kostenblick und je Einstellung ein fal-Medienauftrag."""
import io
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import characters  # noqa: E402
import cutplan  # noqa: E402
import fal_media  # noqa: E402
import jobs  # noqa: E402
import validate_project  # noqa: E402
from tests.test_fal_media import FakeFal  # noqa: E402
from tests.test_figurenbild import Base as BookBase  # noqa: E402
from tests.test_jobs import Base  # noqa: E402

MODEL = 'minimax/h3-max-turbo/image-to-video'


class CutplanTest(Base):
    def setUp(self):
        super().setUp()
        characters.add(self.base, 'Opi', 'supporting', 'Ein alter Mann')
        characters.update(self.base, 'opi', {'provider_names': {'fal': [{'name': '@opi', 'kind': 'character'}]}})

    def write_plan(self, **overrides):
        plan = {
            'id': 'trailer-1', 'title': 'Trailer', 'model': MODEL, 'output': 'media/trailer-1',
            'params': {'resolution': '768p'},
            'shots': [
                {'id': 'shot-001', 'number': 1, 'duration': 5, 'description': 'Opi am Waldrand',
                 'place': 'Wald', 'camera': 'weite Totale', 'audio': 'leise Musik', 'characters': ['Opi']},
                {'id': 'shot-002', 'number': 2, 'duration': 5, 'description': 'Opi geht den Weg entlang',
                 'characters': [{'id': 'char-opi'}]},
            ]}
        plan.update(overrides)
        path = self.base / 'story' / 'schnittplan.yml'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(yaml.safe_dump(plan, allow_unicode=True, sort_keys=False), encoding='utf-8')
        return plan

    def run_cli(self, *args):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = cutplan.main([str(self.base), *args])
        return code, out.getvalue() + err.getvalue()

    def jobs_data(self):
        return [yaml.safe_load(p.read_text(encoding='utf-8')) for p in jobs.files(self.base)]

    def test_preview_names_cost_and_enqueues_nothing(self):
        self.write_plan()
        code, out = self.run_cli('produce')
        self.assertEqual(code, 0, out)
        self.assertIn('2 Einstellung(en)', out)
        self.assertIn('0.40 USD', out)
        self.assertIn('Nichts eingereiht', out)
        self.assertEqual(jobs.files(self.base), [])

    def test_confirm_enqueues_one_media_job_per_shot_with_resolved_names(self):
        self.write_plan()
        code, out = self.run_cli('produce', '--confirm')
        self.assertEqual(code, 0, out)
        data = self.jobs_data()
        self.assertEqual(len(data), 2)
        by_shot = {d['media']['shot']: d for d in data}
        first = by_shot['shot-001']['media']
        self.assertEqual((first['cutplan'], first['confirm'], first['model']), (cutplan.PATH, True, MODEL))
        self.assertEqual(first['params']['duration'], 5)
        self.assertIn('@opi (character)', first['prompt'])
        self.assertIn('Ort: Wald', first['prompt'])
        self.assertEqual(first['output'], 'media/trailer-1/shot-001')
        self.assertTrue(by_shot['shot-001']['confirm_low_budget'])
        self.assertEqual(by_shot['shot-002']['media']['output'], 'media/trailer-1/shot-002')

    def test_produce_skips_existing_jobs_and_finished_results(self):
        self.write_plan()
        self.run_cli('produce', '--confirm')
        self.run_cli('produce', '--confirm')
        self.assertEqual(len(jobs.files(self.base)), 2)
        (self.base / 'media/trailer-1/shot-001').mkdir(parents=True)
        (self.base / 'media/trailer-1/shot-001/media.yml').write_text('model: x\n', encoding='utf-8')
        for p in jobs.files(self.base):
            if yaml.safe_load(p.read_text(encoding='utf-8'))['media']['shot'] == 'shot-001':
                p.unlink()
        code, out = self.run_cli('produce', '--confirm')
        self.assertEqual(code, 0, out)
        self.assertIn('Ergebnis liegt schon vor', out)
        self.assertEqual(len(jobs.files(self.base)), 1)

    def test_shot_selection_and_force(self):
        self.write_plan()
        code, out = self.run_cli('produce', '--shots', '2', '--confirm')
        self.assertEqual(code, 0, out)
        data = self.jobs_data()
        self.assertEqual([d['media']['shot'] for d in data], ['shot-002'])
        self.run_cli('produce', '--shots', 'shot-002', '--confirm', '--force')
        self.assertEqual(len(jobs.files(self.base)), 2)

    def test_status_shows_waiting_and_finished_with_request_id(self):
        self.write_plan()
        self.run_cli('produce', '--confirm')
        code, out = self.run_cli('status')
        self.assertEqual(code, 0, out)
        self.assertIn('shot-001  wartet', out)
        folder = self.base / 'media/trailer-1/shot-001'
        folder.mkdir(parents=True)
        (folder / 'media.yml').write_text(yaml.safe_dump({'model': MODEL, 'seed': 7, 'request_id': 'req-9',
                                                          'files': ['media/trailer-1/shot-001/video-1.mp4']}), encoding='utf-8')
        for p in jobs.files(self.base):
            if yaml.safe_load(p.read_text(encoding='utf-8'))['media']['shot'] == 'shot-001':
                p.unlink()
        code, out = self.run_cli('status')
        self.assertIn('shot-001  fertig', out)
        self.assertIn('req-9', out)
        self.assertIn('video-1.mp4', out)

    def test_run_media_records_request_id_for_cutplan(self):
        self.write_plan()
        self.run_cli('produce', '--confirm')
        fake = FakeFal()
        with mock.patch.dict('os.environ', {'FAL_KEY': 'K'}), mock.patch.object(fal_media, 'call', fake.call), \
                mock.patch.object(fal_media, 'download', fake.download), mock.patch.object(fal_media.time, 'sleep', lambda s: None), \
                mock.patch.object(jobs, 'budget_low', return_value=False), mock.patch('pricing.rates_for', return_value=None):
            results, _ = jobs.process(self.base, commit=False, types=['media'])
        self.assertTrue(all(r['ok'] for r in results), results)
        meta = yaml.safe_load((self.base / 'media/trailer-1/shot-001/media.yml').read_text(encoding='utf-8'))
        self.assertEqual((meta['request_id'], meta['cutplan'], meta['shot']), ('req-123', cutplan.PATH, 'shot-001'))
        self.assertNotIn('Die request_id steht nicht hier', meta['note'])


class CutplanValidationTest(BookBase):
    def write_plan(self, characters):
        plan = {'id': 'trailer-1', 'shots': [
            {'id': 'shot-001', 'description': 'Eine Einstellung', 'characters': characters}]}
        path = self.base / 'story' / 'schnittplan.yml'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(yaml.safe_dump(plan, allow_unicode=True, sort_keys=False), encoding='utf-8')

    def test_validation_catches_unknown_character_and_stage(self):
        self.write_plan(['char-gibtsnicht'])
        errors = validate_project.check_project(self.base)
        self.assertTrue(any('char-gibtsnicht' in e for e in errors), errors)
        self.write_plan([{'id': 'char-opi', 'stage': 'age-gibtsnicht'}])
        errors = validate_project.check_project(self.base)
        self.assertTrue(any('age-gibtsnicht' in e for e in errors), errors)


if __name__ == '__main__':
    unittest.main()
