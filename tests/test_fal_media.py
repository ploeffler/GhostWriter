"""#701: Medien-Aufträge bei fal.ai in der Hintergrund-Warteschlange (ohne echten Aufruf)."""
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import fal_media  # noqa: E402
from image_validation import validate_image  # noqa: E402
import jobs  # noqa: E402
import research  # noqa: E402
import validate_project  # noqa: E402
from tests.test_jobs import Base, git  # noqa: E402

def urllib_host(url):
    import urllib.parse
    return urllib.parse.urlparse(url).hostname


MODEL = 'minimax/h3-max-turbo/image-to-video'
PNG = b'\x89PNG\r\n\x1a\n' + b'0' * 20


class FakeFal:
    """Ersetzt fal_media.call und download; zählt die Aufrufe."""
    def __init__(self, submit_status=200, states=('IN_PROGRESS', 'COMPLETED'), result_status=200, result_data=None, submit_extra=None, done_extra=None):
        self.calls, self.downloads, self.states, self.submit_status = [], [], list(states), submit_status
        self.result_status, self.result_data, self.bodies = result_status, result_data, []
        self.submit_extra, self.done_extra = submit_extra or {}, done_extra or {}

    def call(self, url, data=None, key=None):
        self.calls.append((url, data is not None, key))
        if data is not None:
            self.bodies.append(data)
            return (self.submit_status, {'request_id': 'req-123', **self.submit_extra} if self.submit_status < 300 else {'error': 'content_policy_violation'})
        if url.endswith('/status'):
            state = self.states.pop(0) if self.states else 'COMPLETED'
            return 200, {'status': state, **(self.done_extra if state == 'COMPLETED' else {})}
        return self.result_status, self.result_data if self.result_data is not None else {'video': {'url': 'https://v3.fal.media/files/x/out.mp4'}}

    def download(self, url, dest):
        self.downloads.append(url)
        Path(dest).parent.mkdir(parents=True, exist_ok=True)
        Path(dest).write_bytes(b'video')
        return dest


class MediaJobTest(Base):
    @staticmethod
    def image_bytes(fmt='PNG'):
        from PIL import Image
        out = io.BytesIO()
        Image.new('RGB', (8, 8), 'white').save(out, format=fmt)
        return out.getvalue()

    def enqueue(self, **extra):
        fields = {'model': MODEL, 'prompt': 'Locked wide shot', 'seed': '7', 'confirm': True, 'price_usd': '0.10'}
        fields.update(extra)
        return jobs.enqueue(self.base, 'media', fields=fields)

    def run_jobs(self, fake, key='K', **kw):
        env = {'FAL_KEY': key} if key else {}
        with mock.patch.dict('os.environ', env, clear=False), mock.patch.object(fal_media, 'call', fake.call), \
                mock.patch.object(fal_media, 'download', fake.download), mock.patch.object(fal_media.time, 'sleep', lambda s: None), \
                mock.patch.object(jobs, 'budget_low', return_value=False), mock.patch('pricing.rates_for', return_value=None):
            if not key:
                import os
                os.environ.pop('FAL_KEY', None)
            return jobs.process(self.base, commit=kw.get('commit', False), push_to=kw.get('push_to'), types=['media'])

    def test_enqueue_goes_to_work_branch_with_schema(self):
        path = self.enqueue(params='{"resolution":"720p"}')
        data = yaml.safe_load(path.read_text())
        self.assertEqual(data['type'], 'media')
        self.assertTrue(data['media']['confirm'])
        import json, jsonschema
        jsonschema.validate(data, json.loads((ROOT / 'schemas/job.schema.json').read_text()))
        self.assertEqual(jobs.TARGET['media'], 'work')
        self.assertEqual(jobs.WORKFLOW['media'], 'media.yml')

    def test_request_number_and_cost_id_are_not_reused_after_a_job_is_done(self):   # #719
        first = self.enqueue()
        self.assertEqual(first.name, 'request-001.yml')
        results, _ = self.run_jobs(FakeFal())
        self.assertTrue(results[0]['ok'], results)
        self.assertFalse(first.exists())                                              # erledigte Aufträge werden gelöscht
        second = self.enqueue()
        self.assertEqual(second.name, 'request-002.yml')                              # nicht wieder 001
        results, _ = self.run_jobs(FakeFal())
        self.assertTrue(results[0]['ok'], results)
        ids = [e['activity_id'] for e in yaml.safe_load((self.base / 'costs' / 'project.yml').read_text())['entries']]
        self.assertEqual(ids, ['act-media-request-001', 'act-media-request-002'])    # zwei verschiedene Kosten-IDs

    def test_cost_id_stays_unique_even_if_an_old_entry_collides(self):   # #719, Sicherung in run_media
        costs = self.base / 'costs' / 'project.yml'
        costs.parent.mkdir(exist_ok=True)
        costs.write_text(yaml.safe_dump({'scope': 'project', 'entries': [{'activity_id': 'act-media-request-001'}]}), encoding='utf-8')
        self.assertEqual(jobs.unique_activity_id(self.base, 'act-media-request-001'), 'act-media-request-001-2')
        self.assertEqual(jobs.unique_activity_id(self.base, 'act-media-request-009'), 'act-media-request-009')

    # --- #755: Kosten dem Abschnitt bzw. Kapitel zuordnen ---
    def _run_ok(self):
        results, _ = self.run_jobs(FakeFal())
        self.assertTrue(results[0]['ok'], results)

    def _cost_files(self):
        return sorted(p.relative_to(self.base).as_posix() for p in list(self.base.glob('chapters/*/costs/*.yml')) + list(self.base.glob('costs/*.yml')))

    def test_one_section_books_to_the_section_file_and_sums_agree(self):
        import render_view
        cfg = yaml.safe_load((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        ch = cfg['structure']['chapters'][0]
        sec = ch['sections'][0]['id']
        self.enqueue(chapter=ch['id'], section=sec)
        self._run_ok()
        self.assertEqual(self._cost_files(), [f"{ch['path']}/costs/{sec}.yml"])
        entry = yaml.safe_load((self.base / ch['path'] / 'costs' / f'{sec}.yml').read_text())['entries'][0]
        self.assertEqual(entry['section_id'], sec)
        self.assertIsNotNone(entry['cost_amount'])
        self.assertEqual(render_view.total(render_view.section_costs(self.base, ch, ch['sections'][0]))[0],
                         render_view.total(render_view.cost_entries(self.base, self.base / ch['path'] / 'costs' / f'{sec}.yml'))[0])
        self.assertIsNotNone(render_view.total(render_view.section_costs(self.base, ch, ch['sections'][0]))[0])

    def test_several_sections_of_one_chapter_book_to_chapter_costs(self):
        import costs
        import render_view
        cfg = yaml.safe_load((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        ch = cfg['structure']['chapters'][0]
        ids = [s['id'] for s in ch['sections'][:2]]
        self.enqueue(sections=','.join(ids))
        self._run_ok()
        self.assertEqual(self._cost_files(), [f"{ch['path']}/costs/chapter.yml"])
        data = yaml.safe_load((self.base / ch['path'] / 'costs' / 'chapter.yml').read_text())
        self.assertEqual(data['chapter_id'], ch['id'])
        import json, jsonschema
        jsonschema.validate(data, json.loads((ROOT / 'schemas/costs.schema.json').read_text()))
        amount = render_view.total(render_view.chapter_costs(self.base, ch))[0]
        self.assertIsNotNone(amount)
        self.assertEqual(sum(1 for _ in costs.entries(self.base)), 1)   # kein Aufteilen, keine Doppelzählung
        # Kapitelsumme (Projektansicht) zählt die Kapitelkosten mit, Abschnitte bleiben „–“
        self.assertIsNone(render_view.total(render_view.section_costs(self.base, ch, ch['sections'][0]))[0])

    def test_chapter_only_and_cross_chapter_and_unassigned(self):
        cfg = yaml.safe_load((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        c1, c2 = cfg['structure']['chapters'][:2]
        self.enqueue(chapter=c1['id'])
        self._run_ok()
        self.enqueue(sections=f"{c1['sections'][0]['id']},{c2['sections'][0]['id']}")
        self._run_ok()
        self.enqueue()
        self._run_ok()
        self.assertEqual(self._cost_files(), [f"{c1['path']}/costs/chapter.yml", 'costs/project.yml'])
        self.assertEqual(len(yaml.safe_load((self.base / 'costs/project.yml').read_text())['entries']), 2)

    def test_unknown_section_or_chapter_is_rejected_without_entry(self):
        with self.assertRaisesRegex(research.ResearchError, 'Abschnitt sec-gibts-nicht nicht gefunden'):
            self.enqueue(section='sec-gibts-nicht')
        with self.assertRaisesRegex(research.ResearchError, 'Kapitel ch-gibts-nicht nicht gefunden'):
            self.enqueue(chapter='ch-gibts-nicht')
        cfg = yaml.safe_load((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        c1, c2 = cfg['structure']['chapters'][:2]
        with self.assertRaisesRegex(research.ResearchError, 'gehört nicht zum Kapitel'):
            self.enqueue(chapter=c1['id'], section=c2['sections'][0]['id'])
        self.assertEqual(jobs.files(self.base), [])
        path = self.enqueue()   # älterer Auftrag mit nachträglich ungültiger Zuordnung: nichts senden, nichts buchen
        data = yaml.safe_load(path.read_text())
        data['media']['section'] = 'sec-gibts-nicht'
        path.write_text(yaml.safe_dump(data))
        fake = FakeFal()
        results, _ = self.run_jobs(fake)
        self.assertFalse(results[0]['ok'])
        self.assertEqual(fake.calls, [])
        self.assertEqual(self._cost_files(), [])

    def test_truncated_input_is_rejected_before_enqueue_or_submit(self):
        image = self.base / 'broken.png'
        valid = self.image_bytes()
        image.write_bytes(valid[:len(valid) // 3])
        with self.assertRaisesRegex(research.ResearchError, 'beschädigt oder unvollständig'):
            jobs.enqueue(self.base, 'media', fields={'model': MODEL, 'prompt': 'test', 'confirm': True, 'input': 'broken.png'})
        self.assertEqual(jobs.files(self.base), [])
        path = self.enqueue()
        data = yaml.safe_load(path.read_text())
        data['media']['input'] = 'broken.png'   # bereits vorhandener Auftrag aus einer älteren Programmversion
        path.write_text(yaml.safe_dump(data))
        fake = FakeFal()
        results, _ = self.run_jobs(fake)
        self.assertFalse(results[0]['ok'])
        self.assertIn('beschädigt oder unvollständig', results[0]['error'])
        self.assertEqual(fake.calls, [])
        saved = yaml.safe_load(path.read_text())
        self.assertNotIn('submitted', saved)
        self.assertFalse((self.base / 'costs/project.yml').exists())

    def test_valid_png_jpeg_and_webp_inputs_are_submitted(self):
        for fmt, ext, mime in [('PNG', '.png', 'image/png'), ('JPEG', '.jpg', 'image/jpeg'), ('WEBP', '.webp', 'image/webp')]:
            with self.subTest(format=fmt):
                (self.base / f'input{ext}').write_bytes(self.image_bytes(fmt))
                self.enqueue(input=f'input{ext}')
                fake = FakeFal()
                results, _ = self.run_jobs(fake)
                self.assertTrue(results[0]['ok'], results)
                self.assertEqual(len(fake.bodies), 1)
                self.assertTrue(fake.bodies[0]['image_url'].startswith(f'data:{mime};base64,'))

    def test_image_validation_fallback_without_pillow(self):
        valid = self.image_bytes()
        with mock.patch.dict(sys.modules, {'PIL': None}):
            validate_image(valid, 'valid.png', 'image/png')
            with self.assertRaisesRegex(ValueError, 'beschädigt oder unvollständig'):
                validate_image(valid[:len(valid) // 3], 'broken.png', 'image/png')
            with self.assertRaisesRegex(ValueError, 'beschädigt oder unvollständig'):
                validate_image(b'not-a-png' + bytes.fromhex('0000000049454e44ae426082'), 'fake.png', 'image/png')

    def test_fal_error_text_extracts_message_and_type(self):
        raw = json.dumps({'detail': [{'msg': 'Failed to load the image. Please ensure the image file is not corrupted.',
                                      'type': 'image_load_error', 'loc': ['body', 'input.image_url']}]})
        self.assertEqual(fal_media._error_text(raw),
                         'Failed to load the image. Please ensure the image file is not corrupted. [image_load_error]')
        self.assertEqual(fal_media._error_text('plain provider error'), 'plain provider error')

    def test_final_4xx_result_allows_retry_with_new_submission(self):
        (self.base / 'input.png').write_bytes(self.image_bytes())
        path = self.enqueue(input='input.png')
        failed = FakeFal(result_status=422, result_data={'error': 'Failed to load the image. [image_load_error]'})
        results, _ = self.run_jobs(failed)
        self.assertFalse(results[0]['ok'])
        self.assertIn('image_load_error', results[0]['error'])
        data = yaml.safe_load(path.read_text())
        self.assertNotIn('submitted', data)
        self.assertEqual(data['previous_request']['request_id'], 'req-123')
        self.assertEqual(data['previous_request']['http_status'], 422)
        jobs.retry(self.base, path.name)
        retry_fake = FakeFal()
        results, _ = self.run_jobs(retry_fake)
        self.assertTrue(results[0]['ok'], results)
        self.assertEqual(len([call for call in retry_fake.calls if call[1]]), 1)

    def test_final_5xx_keeps_request_id(self):
        path = self.enqueue()
        failed = FakeFal(result_status=503, result_data={'error': 'provider unavailable'})
        results, _ = self.run_jobs(failed)
        self.assertFalse(results[0]['ok'])
        data = yaml.safe_load(path.read_text())
        self.assertEqual(data['submitted']['request_id'], 'req-123')
        self.assertNotIn('previous_request', data)

    def test_runs_submits_once_saves_result_and_cost(self):
        self.enqueue()
        fake = FakeFal()
        results, remaining = self.run_jobs(fake)
        self.assertTrue(results[0]['ok'], results)
        posts = [c for c in fake.calls if c[1]]
        self.assertEqual(len(posts), 1)                                              # genau ein bezahlter Aufruf
        self.assertEqual(posts[0][0], f'https://queue.fal.run/{MODEL}')
        self.assertTrue(all(c[2] == 'K' for c in fake.calls))                         # Schlüssel nur im Aufruf
        self.assertTrue(any(c[0].endswith('minimax/h3-max-turbo/requests/req-123/status') for c in fake.calls))
        self.assertEqual(fake.downloads, ['https://v3.fal.media/files/x/out.mp4'])
        self.assertTrue((self.base / 'media/request-001/video-1.mp4').is_file())
        meta = yaml.safe_load((self.base / 'media/request-001/media.yml').read_text())
        self.assertNotIn('req-123', str(meta))                                       # request_id steht nicht im Ergebnis
        cost = yaml.safe_load((self.base / 'costs/project.yml').read_text())['entries'][-1]
        self.assertEqual((cost['provider'], cost['cost_amount'], cost['cost_status'], cost['currency']), ('fal', 0.1, 'estimated', 'USD'))   # ohne Kurs bleibt die Originalwährung
        self.assertEqual(cost['exchange_rate_status'], 'unavailable')
        self.assertEqual(jobs.files(self.base), [])                                  # Auftrag erledigt
        self.assertEqual(validate_project.schema_errors(validate_project.COSTS, yaml.safe_load((self.base / 'costs/project.yml').read_text()), 'costs'), [])

    def test_no_payment_without_confirm_or_key(self):
        self.enqueue(confirm='')
        fake = FakeFal()
        results, _ = self.run_jobs(fake)
        self.assertFalse(results[0]['ok'])
        self.assertIn('bestätigung', results[0]['error'].lower())
        self.assertEqual(fake.calls, [])
        self.base_job = jobs.files(self.base)[0]
        data = yaml.safe_load(self.base_job.read_text())
        data.pop('error'); data.pop('failed_at', None); data['media']['confirm'] = True
        self.base_job.write_text(yaml.safe_dump(data))
        results, _ = self.run_jobs(fake, key='')
        self.assertIn('FAL_KEY', results[0]['error'])
        self.assertEqual(fake.calls, [])

    def test_rejection_is_not_retried_and_nothing_saved(self):
        self.enqueue()
        fake = FakeFal(submit_status=422)
        results, _ = self.run_jobs(fake)
        self.assertFalse(results[0]['ok'])
        self.assertIn('nicht angenommen', results[0]['error'])
        self.assertEqual(len([c for c in fake.calls if c[1]]), 1)
        data = yaml.safe_load(jobs.files(self.base)[0].read_text())
        self.assertNotIn('submitted', data)                                          # nichts gesendet worden

    def test_resume_never_submits_twice(self):
        path = self.enqueue()
        data = yaml.safe_load(path.read_text())
        data['submitted'] = {'request_id': 'req-123', 'at': '2026-11-26T10:00:00+00:00'}   # früherer Lauf: gesendet, dann Abbruch
        path.write_text(yaml.safe_dump(data))
        fake = FakeFal()
        results, _ = self.run_jobs(fake)
        self.assertTrue(results[0]['ok'], results)
        self.assertEqual([c for c in fake.calls if c[1]], [])                         # kein zweiter bezahlter Aufruf

    def test_timeout_keeps_request_id_for_next_run(self):
        self.enqueue()
        fake = FakeFal(states=['IN_PROGRESS'] * 500)
        with mock.patch.dict('os.environ', {'FAL_WAIT_SECONDS': '0'}):
            results, _ = self.run_jobs(fake)
        self.assertFalse(results[0]['ok'])
        self.assertIn('Zeit abgelaufen', results[0]['error'])
        data = yaml.safe_load(jobs.files(self.base)[0].read_text())
        self.assertEqual(data['submitted']['request_id'], 'req-123')                  # bleibt erhalten
        jobs.retry(self.base, jobs.files(self.base)[0].name)
        fake2 = FakeFal()
        results, _ = self.run_jobs(fake2)
        self.assertTrue(results[0]['ok'])
        self.assertEqual([c for c in fake2.calls if c[1]], [])

    def test_submitted_is_committed_before_waiting(self):
        self.enqueue()
        fake = FakeFal(states=['IN_PROGRESS'] * 500)
        with mock.patch.dict('os.environ', {'FAL_WAIT_SECONDS': '0'}):
            self.run_jobs(fake, commit=True, push_to='ghostwriter/buch/b')
        git(self.base, 'fetch', '-q', 'origin')
        log = git(self.base, 'log', '--format=%s', 'origin/ghostwriter/buch/b')
        self.assertIn('Medien-Auftrag request-001 gesendet', log)                    # gesichert, bevor gewartet wurde

    def test_input_must_be_inside_book_and_download_host_checked(self):
        (self.base / 'bild.png').write_bytes(PNG)
        with self.assertRaisesRegex(research.ResearchError, 'innerhalb des Buchs'):
            self.enqueue(input='../draussen.png')
        self.assertEqual(jobs.files(self.base), [])
        self.assertTrue(fal_media.host_ok('https://v3b.fal.media/a.mp4'))
        self.assertFalse(fal_media.host_ok('https://evil.example/a.mp4'))
        self.assertFalse(fal_media.host_ok('http://v3.fal.media/a.mp4'))
        self.assertEqual(fal_media.app_of(MODEL), 'minimax/h3-max-turbo')
        with self.assertRaises(fal_media.FalError):
            fal_media.app_of('nur-eins')

    def test_owner_budget_pauses_media_until_confirmed(self):
        """Das Monatsbudget legt der Eigentümer fest (limits); ist es knapp, wartet der Auftrag, ohne dass etwas gesendet wird."""
        self.enqueue()
        fake = FakeFal()
        with mock.patch.dict('os.environ', {'FAL_KEY': 'K'}), mock.patch.object(fal_media, 'call', fake.call), \
                mock.patch.object(jobs, 'budget_low', return_value=True):
            results, _ = jobs.process(self.base, commit=False, types=['media'])
        self.assertTrue(results[0].get('waiting'))
        self.assertEqual(fake.calls, [])
        self.assertEqual(jobs.files(self.base)[0].exists(), True)

    def test_images_and_audio_are_saved_too(self):
        self.assertEqual(fal_media.media_urls({'images': [{'url': 'https://v3.fal.media/a.png'}, {'url': 'https://v3.fal.media/b.png'}]}),
                         [('image', 'https://v3.fal.media/a.png'), ('image', 'https://v3.fal.media/b.png')])
        self.assertEqual(fal_media.media_urls({'audio': {'url': 'https://v3.fal.media/a.mp3'}}), [('audio', 'https://v3.fal.media/a.mp3')])
        with self.assertRaises(fal_media.FalError):
            fal_media.media_urls({'other': 1})

    def test_urls_from_submit_response_are_used_and_stored(self):   # fal-Doku: „Use the URLs from the submit response“
        path = self.enqueue()
        urls = {'status_url': 'https://queue.fal.run/minimax/h3-max-turbo/requests/req-123/status',
                'response_url': 'https://queue.fal.run/minimax/h3-max-turbo/requests/req-123'}
        fake = FakeFal(states=('IN_QUEUE',), submit_extra=urls)
        with mock.patch.dict('os.environ', {'FAL_WAIT_SECONDS': '0'}):
            results, _ = self.run_jobs(fake)
        self.assertFalse(results[0]['ok'])                                           # Frist abgelaufen, Auftrag bleibt
        data = yaml.safe_load(path.read_text())
        self.assertEqual(data['submitted']['status_url'], urls['status_url'])
        self.assertEqual(data['submitted']['response_url'], urls['response_url'])
        jobs.retry(self.base, path.name)
        later = FakeFal(states=('COMPLETED',))
        results, _ = self.run_jobs(later)
        self.assertTrue(results[0]['ok'], results)
        self.assertEqual([c for c in later.calls if c[1]], [])                        # nur abgeholt
        self.assertEqual([c[0] for c in later.calls], [urls['status_url'], urls['response_url']])

    def test_foreign_urls_in_submit_response_never_get_the_key(self):
        self.enqueue()
        fake = FakeFal(submit_extra={'status_url': 'https://evil.example/requests/req-123/status',
                                     'response_url': 'http://queue.fal.run/minimax/h3-max-turbo/requests/req-123'})
        results, _ = self.run_jobs(fake)
        self.assertTrue(results[0]['ok'], results)
        self.assertTrue(all(urllib_host(c[0]) == 'queue.fal.run' and c[0].startswith('https://') for c in fake.calls))
        self.assertFalse(fal_media.queue_url_ok('https://queue.fal.run.evil.example/requests/x'))

    def test_completed_with_error_is_final_and_not_resent(self):
        path = self.enqueue()
        fake = FakeFal(done_extra={'error': 'Unsafe content detected', 'error_type': 'content_policy_violation'})
        results, _ = self.run_jobs(fake)
        self.assertFalse(results[0]['ok'])
        self.assertIn('content_policy_violation', results[0]['error'])
        self.assertEqual(len([c for c in fake.calls if c[1]]), 1)
        self.assertFalse(any(not c[0].endswith('/status') and not c[1] for c in fake.calls))   # kein Ergebnisabruf
        data = yaml.safe_load(path.read_text())
        self.assertEqual(data['previous_request']['http_status'], 422)              # neues Senden nur über „Erneut versuchen“
        self.assertEqual(fake.downloads, [])

    def test_price_from_table_per_second_by_resolution(self):
        self.enqueue(price_usd='', params='{"resolution":"480p","duration":5}')
        self.run_jobs(FakeFal())
        cost = yaml.safe_load((self.base / 'costs/project.yml').read_text())['entries'][-1]
        self.assertEqual((cost['cost_amount'], cost['cost_status']), (0.125, 'estimated'))        # 0,025 $/s × 5 s
        self.assertIn('fal.ai/models', cost['pricing_source'])
        import pricing
        self.assertEqual(str(pricing.media_price('fal', MODEL, {'duration': 5})['amount']), '0.20')   # Vorgabe 768p
        self.assertEqual(str(pricing.media_price('fal', MODEL, {'resolution': '1080p', 'duration': '10'})['amount']), '0.80')
        self.assertIsNone(pricing.media_price('fal', MODEL, {}))                                  # ohne Dauer unbekannt, nie 0
        self.assertIsNone(pricing.media_price('fal', MODEL, {'resolution': '4k', 'duration': 5}))
        self.assertIsNone(pricing.media_price('fal', 'fal-ai/unbekannt/x', {'duration': 5}))

    def test_default_model_without_retirement_warning(self):
        jobs.enqueue(self.base, 'media', fields={'prompt': 'Locked wide shot', 'confirm': True})
        fake = FakeFal()
        results, _ = self.run_jobs(fake)
        self.assertTrue(results[0]['ok'], results)
        self.assertEqual([c for c in fake.calls if c[1]][0][0], f'https://queue.fal.run/{MODEL}')
        import datetime
        import model_defaults
        lines = model_defaults.retirement_lines(datetime.date(2027, 1, 10))
        self.assertFalse(any('Medien' in line for line in lines), lines)

    def test_download_from_fal_bucket_only(self):
        self.assertTrue(fal_media.host_ok('https://storage.googleapis.com/falserverless/gallery/wan-i2v-turbo.mp4'))
        self.assertFalse(fal_media.host_ok('https://storage.googleapis.com/other-bucket/a.mp4'))

    def test_providers_entry_for_fal(self):
        catalog = yaml.safe_load((ROOT / 'providers.yml').read_text())
        svc = {s['id']: s for s in catalog['media_services']}['fal']
        self.assertEqual(svc['api_key_secret'], 'FAL_KEY')
        self.assertNotIn('fal', {p['id'] for p in catalog['providers']})            # keine Rolle im Formular „KI-Dienste“
        entry = catalog['prices']['fal'][MODEL]
        self.assertTrue(entry['source'].startswith('https://fal.ai/') and entry['checked_at'])

    def test_workflow_and_remote_start(self):
        wf = yaml.safe_load((ROOT / '.github/workflows/media.yml').read_text())
        proc = wf['jobs']['process']
        self.assertEqual(proc['concurrency']['group'], 'jobs-${{ needs.prep.outputs.book }}')
        text = (ROOT / '.github/workflows/media.yml').read_text()
        self.assertIn('--types media', text)
        self.assertIn('secrets.FAL_KEY', text)
        self.assertNotIn('GEMINI', text)
        self.assertRegex(text, r'pip install [^\n]*pillow')


class FigureRefsTest(unittest.TestCase):
    character = {
        'id': 'char-opi', 'name': 'Opi',
        'age_stages': [
            {'id': 'age-kind', 'label': 'Kind', 'age': 10, 'reference': 'ref-img-opi-kind'},
            {'id': 'age-erwachsen', 'label': 'Erwachsener', 'age': 70, 'reference': 'ref-img-opi-70'}],
        'provider_names': {
            'fal': [{'name': '@opi-kind', 'kind': 'character', 'stage': 'age-kind'},
                    {'name': '@opi-70', 'kind': 'character', 'stage': 'age-erwachsen'}],
            'elevenlabs': [{'name': 'voice-opi', 'kind': 'voice'}]}}

    def test_payload_and_prompt(self):
        hit = fal_media.figure_payload(self.character, 'fal', 'age-kind')
        self.assertEqual((hit['name'], hit['kind'], hit['reference']), ('@opi-kind', 'character', 'ref-img-opi-kind'))
        text = fal_media.figure_prompt('Szene', [self.character], 'fal', {'char-opi': 'age-kind'})
        self.assertIn('Opi: @opi-kind (character, Stufe age-kind, Referenz ref-img-opi-kind)', text)
        self.assertEqual(fal_media.figure_payload(self.character, 'elevenlabs')['name'], 'voice-opi')
        with self.assertRaises(fal_media.FalError):
            fal_media.figure_payload(self.character, 'fal')             # ohne Stufe mehrdeutig
        with self.assertRaises(fal_media.FalError):
            fal_media.figure_payload(self.character, 'gibtsnicht')


if __name__ == '__main__':
    unittest.main()
