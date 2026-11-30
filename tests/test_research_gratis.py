"""#836 Stufe 2: Gratiskonto (tier: free), Kosten 0, Warten bei erreichtem Kontingent (429, 432), Hinweis zur Datennutzung (nur Attrappe, D08)."""
import argparse
import datetime
import email.utils
import json
import os
import sys
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import costs  # noqa: E402
import jobs  # noqa: E402
import limits  # noqa: E402
import render_view  # noqa: E402
import research  # noqa: E402
import test_research_suche as S  # noqa: E402  (Hilfen: book, with_ai, TAVILY, NOW; Modul, keine Testklassen übernehmen)

NOW = S.NOW
FREE_GOOGLE = {'available': ['google'], 'research': {'provider': 'google', 'model': ''},
               'services': {'google': {'access': 'api', 'tier': 'free', 'price_input_per_mtok': 1, 'price_output_per_mtok': 2}}}
AI_RESULT = {'text': '## Rechercheergebnisse\n\nDer Hafen hat drei Becken.', 'sources': [], 'input_tokens': 1000,
             'output_tokens': 500, 'searches': 2}
COST_FILE = 'chapters/ch-01-anfang/costs/sec-01-01-start.yml'


def http_error(code, body=b'', headers=None):
    err = urllib.error.HTTPError('https://api.tavily.com/search', code, 'x', headers or {}, None)
    err.read = lambda: body
    return err


def post(code, body=b'', headers=None):
    with mock.patch.object(research.urllib.request, 'urlopen', side_effect=http_error(code, body, headers)):
        research.post_json('https://api.tavily.com/search', {}, {}, 'tavily')


class SchemaTest(unittest.TestCase):
    def test_tier_is_accepted_and_unknown_values_rejected(self):
        from jsonschema import Draft202012Validator
        schema = json.loads((ROOT / 'schemas/ghostwriter.schema.json').read_text())
        v = Draft202012Validator(schema['properties']['ai_providers'])
        ok = {'default': {'provider': 'chat', 'model': ''}, 'services': {'google': {'access': 'api', 'tier': 'free'},
                                                                          'tavily': {'tier': 'paid'}}}
        self.assertEqual(list(v.iter_errors(ok)), [])
        bad = json.loads(json.dumps(ok))
        bad['services']['google']['tier'] = 'gratis'
        self.assertTrue(list(v.iter_errors(bad)))

    def test_cost_status_free_is_valid_in_the_cost_schema_and_the_workflow(self):
        import jsonschema
        entry = {'activity_id': 'a', 'occurred_at': NOW.isoformat(), 'source': 'action_api', 'provider': 'google', 'model': 'm',
                 'activity_type': 'research', 'currency': 'EUR', 'cost_amount': 0, 'cost_status': 'free'}
        schema = json.loads((ROOT / 'schemas/costs.schema.json').read_text())
        jsonschema.validate({'section_id': 'sec-01-01-start', 'entries': [entry]}, schema)
        wf = yaml.safe_load((ROOT / 'workflow.yml').read_text())
        self.assertIn('free', wf['cost_tracking']['activity_record']['cost_status_values'])


class FreeAccountTest(unittest.TestCase):
    def run_ai(self, ai):
        tmp, base = S.book(ai)
        self.addCleanup(tmp.cleanup)
        seen = {}

        def fake(key, model, system, user):
            seen['user'] = user
            return dict(AI_RESULT)
        env = {k: v for k, v in os.environ.items() if not k.startswith(research.KEY_ENV)}
        with mock.patch.dict(research.CALLS, {'google': fake}), \
                mock.patch.dict(os.environ, dict(env, **{research.KEY_ENV + '_GOOGLE': 'g-geheim'}), clear=True):
            head = research.run(base, 'sec-01-01-start', now=NOW)
        return base, head, seen['user']

    def test_free_account_costs_zero_and_sends_no_manuscript(self):
        base, head, user = self.run_ai(FREE_GOOGLE)
        self.assertNotIn(S.MANUSCRIPT, user)
        self.assertNotIn('Bisheriges Manuskript', user)
        self.assertIn('Die Ankunft in Valletta 1957.', user)         # Ziel und Kurzbeschreibung gehen wie bisher mit
        e = yaml.safe_load((base / COST_FILE).read_text())['entries'][0]
        self.assertEqual((e['cost_status'], e['cost_amount'], e['input_tokens'], e['output_tokens'], e['other_usage_quantity']),
                         ('free', 0.0, 1000, 500, 2))                 # Nutzung bleibt erfasst, der Preis aus den Einstellungen zählt nicht
        self.assertIn('Gratiskonto', e['note'])
        self.assertEqual(head['cost'], 0.0)

    def test_paid_account_behaves_as_before(self):
        paid = json.loads(json.dumps(FREE_GOOGLE))
        del paid['services']['google']['tier']
        base, head, user = self.run_ai(paid)
        self.assertIn(S.MANUSCRIPT, user)                              # bezahlte Konten: Manuskript-Auszug wie heute
        e = yaml.safe_load((base / COST_FILE).read_text())['entries'][0]
        self.assertEqual(e['cost_status'], 'estimated')
        self.assertGreater(e['cost_amount'], 0)
        paid['services']['google']['tier'] = 'paid'
        _, _, user = self.run_ai(paid)
        self.assertIn(S.MANUSCRIPT, user)

    def test_budget_and_cost_views_count_free_as_zero(self):
        base, _, _ = self.run_ai(FREE_GOOGLE)
        self.assertEqual(limits.month_costs(base, '2026-11'), 0.0)
        info = costs.summary(base, '2026-11')
        self.assertEqual((info['by_status']['free']['count'], info['calls'], info['complete'], dict(info['known_total'])),
                         (1, 1, True, {}))
        text = costs.text(info)
        self.assertIn('kostenlos: 1', text)
        for by in costs.BY:
            with self.subTest(by=by):
                rows = costs.breakdown(base, by, '2026-11')
                self.assertIn('1 kostenlos', costs.breakdown_text(rows, by))
        import jsonschema
        jsonschema.validate(yaml.safe_load((base / COST_FILE).read_text()), json.loads((ROOT / 'schemas/costs.schema.json').read_text()))

    def test_search_only_free_tier_and_keyless_cost_zero(self):
        for ai, env in ((S.with_ai(services={'tavily': {'access': 'api', 'tier': 'free', 'price_per_1k_searches': 8}}),
                         {research.KEY_ENV + '_TAVILY': 'tvly-geheim'}),
                        (S.with_ai(research={'search_options': {'tavily': {'keyless': True}}}, services={'tavily': {'price_per_1k_searches': 8}}), {})):
            tmp, base = S.book(ai)
            with tmp, self.subTest(ai=ai):
                clean = {k: v for k, v in os.environ.items() if not k.startswith(research.KEY_ENV)}
                with mock.patch.object(research, 'post_json', return_value=S.TAVILY), mock.patch.dict(os.environ, dict(clean, **env), clear=True):
                    research.run(base, 'sec-01-01-start', now=NOW)
                e = yaml.safe_load((base / COST_FILE).read_text())['entries'][0]
                self.assertEqual((e['cost_status'], e['cost_amount']), ('free', 0.0))
                self.assertIn('Gratiskonto', e['note'])


class QuotaErrorTest(unittest.TestCase):
    def test_429_with_and_without_retry_after(self):
        with self.assertRaises(research.QuotaError) as ctx:
            post(429, b'{"detail": "rate limit"}', {'Retry-After': '120'})
        self.assertEqual((ctx.exception.retry_after, ctx.exception.monthly, ctx.exception.service), (120, False, 'Tavily'))
        self.assertIn('HTTP 429', str(ctx.exception))
        with self.assertRaises(research.QuotaError) as ctx:
            post(429, b'too many')
        self.assertIsNone(ctx.exception.retry_after)

    def test_retry_after_as_http_date(self):
        when = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=600)
        secs = research.retry_after_seconds(email.utils.format_datetime(when, usegmt=True))
        self.assertTrue(540 <= secs <= 600, secs)
        self.assertIsNone(research.retry_after_seconds('bald'))
        self.assertIsNone(research.retry_after_seconds(''))

    def test_432_is_monthly_and_433_stays_an_error(self):
        with self.assertRaises(research.QuotaError) as ctx:
            post(432, b'plan limit')
        self.assertTrue(ctx.exception.monthly)
        with self.assertRaises(research.ResearchError) as ctx:
            post(433, b'paygo limit')
        self.assertNotIsInstance(ctx.exception, research.QuotaError)

    def test_other_http_errors_and_billing_problems_still_fail(self):
        for code, body in ((401, b'unauthorized'), (500, b'oops'), (429, b'{"error": {"code": "insufficient_quota"}}')):
            with self.subTest(code=code, body=body), self.assertRaises(research.ResearchError) as ctx:
                post(code, body)
            self.assertNotIsInstance(ctx.exception, research.QuotaError)

    def test_waiting_times(self):
        e = research.QuotaError('x', 'Tavily', retry_after=300)
        f = research.quota_fields(e, NOW)
        self.assertEqual(f['not_before'], (NOW + datetime.timedelta(seconds=300)).isoformat())
        self.assertEqual((f['quota_wait']['service'], f['quota_wait']['monthly'], f['quota_wait']['tries']), ('Tavily', False, 1))
        self.assertEqual(research.quota_fields(research.QuotaError('x', 'T'), NOW)['not_before'],
                         (NOW + datetime.timedelta(hours=1)).isoformat())      # ohne Retry-After eine Stunde
        self.assertEqual(research.quota_fields(research.QuotaError('x', 'T', retry_after=0), NOW)['not_before'],
                         (NOW + datetime.timedelta(seconds=60)).isoformat())   # nie sofort wiederholen
        self.assertEqual(research.quota_fields(research.QuotaError('x', 'T', retry_after=10 ** 9), NOW)['not_before'],
                         (NOW + datetime.timedelta(days=7)).isoformat())
        december = datetime.datetime(2026, 12, 31, 23, 59, 59, tzinfo=datetime.timezone.utc)
        self.assertEqual(research.quota_fields(research.QuotaError('x', 'T', monthly=True), december)['not_before'],
                         '2027-01-01T00:00:00+00:00')                           # Monatskontingent: bis zum nächsten Monat
        self.assertEqual(research.quota_fields(research.QuotaError('x', 'T', monthly=True), NOW)['not_before'], '2026-12-01T00:00:00+00:00')

    def test_waiting_stops_after_the_maximum_number_of_tries(self):
        e = research.QuotaError('x', 'T', retry_after=60)
        previous = {'quota_wait': {'tries': research.QUOTA_MAX_TRIES - 1}}
        self.assertEqual(research.quota_fields(e, NOW, previous)['quota_wait']['tries'], research.QUOTA_MAX_TRIES)
        self.assertIsNone(research.quota_fields(e, NOW, {'quota_wait': {'tries': research.QUOTA_MAX_TRIES}}))


class QueueQuotaTest(unittest.TestCase):
    def setUp(self):
        tmp, self.base = S.book()
        self.addCleanup(tmp.cleanup)
        env = mock.patch.dict(os.environ, {research.KEY_ENV + '_TAVILY': 'tvly-geheim'})
        env.start()
        self.addCleanup(env.stop)
        self.path = jobs.enqueue(self.base, section='sec-01-01-start', now=NOW)

    def process(self, response=None, error=None, now=NOW):
        kwargs = {'side_effect': error} if error else {'return_value': response if response is not None else S.TAVILY}
        with mock.patch.object(research, 'post_json', **kwargs) as p:
            results, remaining = jobs.process(self.base, commit=False, now=now, low=lambda b: False)
        return results, remaining, p

    def limited(self, seconds=None, monthly=False):
        return research.QuotaError('Tavily: Kontingent erreicht (HTTP 429).', service='Tavily', retry_after=seconds, monthly=monthly)

    def test_limit_makes_the_job_wait_not_fail(self):
        results, remaining, p = self.process(error=self.limited(300))
        self.assertEqual([(r['ok'], r.get('waiting'), r.get('quota')) for r in results], [(False, True, True)])
        self.assertEqual(remaining, 0)
        data = yaml.safe_load(self.path.read_text())
        self.assertNotIn('error', data)
        self.assertNotIn('failed_at', data)
        self.assertEqual(data['not_before'], (NOW + datetime.timedelta(seconds=300)).isoformat())
        self.assertEqual(data['quota_wait']['service'], 'Tavily')
        job = jobs.jobs(self.base, now=NOW)[0]
        self.assertEqual(job['state'], 'open')
        self.assertIn('wartet auf freies Kontingent bei Tavily', job['start_wait'])
        self.assertIn('Wartet', jobs.summary(results))
        self.assertEqual(p.call_count, 1)

    def test_at_most_one_new_try_per_run(self):
        _, _, p = self.process(error=self.limited(0))                      # Retry-After 0: trotzdem mindestens 60 s
        self.assertEqual(p.call_count, 1)                                  # in diesem Lauf kein zweiter Versuch
        results, _, p = self.process(now=NOW + datetime.timedelta(seconds=30))
        self.assertEqual((results, p.call_count), ([], 0))                 # vor not_before startet nichts

    def test_job_starts_after_the_wait_and_the_wait_fields_disappear(self):
        self.process(error=self.limited(300))
        results, _, p = self.process(now=NOW + datetime.timedelta(seconds=301))
        self.assertEqual([(r['ok'], r['mode']) for r in results], [(True, 'search_only')])
        self.assertEqual(p.call_count, 1)
        data = yaml.safe_load(self.path.read_text())
        self.assertNotIn('quota_wait', data)
        self.assertNotIn('not_before', data)
        self.assertEqual(jobs.jobs(self.base)[0]['state'], 'handover')

    def test_monthly_limit_waits_until_the_next_month(self):
        self.process(error=self.limited(monthly=True))
        data = yaml.safe_load(self.path.read_text())
        self.assertEqual(data['not_before'], '2026-12-01T00:00:00+00:00')
        self.assertTrue(data['quota_wait']['monthly'])

    def test_other_errors_still_fail_and_stay_failed(self):
        results, _, _ = self.process(error=research.ResearchError('Der Anbieter antwortet mit HTTP 500: x'))
        self.assertEqual([(r['ok'], r.get('waiting')) for r in results], [(False, None)])
        data = yaml.safe_load(self.path.read_text())
        self.assertIn('HTTP 500', data['error'])
        self.assertIn('failed_at', data)
        self.assertNotIn('quota_wait', data)

    def test_waiting_ends_as_failure_after_the_maximum_number_of_tries(self):
        data = yaml.safe_load(self.path.read_text())
        data['quota_wait'] = {'service': 'Tavily', 'tries': research.QUOTA_MAX_TRIES}
        jobs.write(self.path, data)
        results, _, _ = self.process(error=self.limited(60))
        self.assertEqual([(r['ok'], r.get('waiting')) for r in results], [(False, None)])
        self.assertIn('error', yaml.safe_load(self.path.read_text()))

    def test_report_and_listing_name_the_wait(self):
        self.process(error=self.limited(300))
        info = {'done': 0, 'failed': 0, 'waiting': 1, 'waiting_budget': 0, 'handover': 0, 'handover_requests': [], 'done_sections': [],
                'failed_reasons': [], 'model_failed': [], 'waiting_quota': [{'service': 'Tavily', 'until': '2026-11-29T20:05:00+00:00'}]}
        text = jobs.report({'buch/b': info})
        self.assertIn('wartet auf freies Kontingent bei Tavily (nicht vor 2026-11-29T20:05:00+00:00); startet von selbst', text)
        self.assertIn('waiting for free quota at Tavily', jobs.report({'buch/b': info}, 'en'))

    def test_legacy_process_waits_too(self):
        d = self.base / 'chapters/ch-01-anfang/research/sec-01-01-start'
        d.mkdir(parents=True, exist_ok=True)
        self.path.rename(d / 'request-001.yml')
        with mock.patch.object(research, 'post_json', side_effect=self.limited(300)):
            results = research.process(self.base, now=NOW)
        self.assertEqual([(r['ok'], r.get('waiting')) for r in results], [(False, True)])
        data = yaml.safe_load((d / 'request-001.yml').read_text())
        self.assertNotIn('error', data)
        self.assertEqual(data['not_before'], (NOW + datetime.timedelta(seconds=300)).isoformat())
        self.assertIn('Wartet auf freies Kontingent', research.summary(results))
        with mock.patch.object(research, 'post_json', return_value=S.TAVILY) as p:
            self.assertEqual(research.process(self.base, now=NOW + datetime.timedelta(seconds=10)), [])   # wartet noch
            self.assertEqual(p.call_count, 0)
            results = research.process(self.base, now=NOW + datetime.timedelta(seconds=301))
        self.assertEqual([r['ok'] for r in results], [True])


class NoticeTest(unittest.TestCase):
    def view(self, ai, language='de'):
        tmp, base = S.book(ai)
        self.addCleanup(tmp.cleanup)
        config = yaml.safe_load((base / 'ghostwriter.yml').read_text())
        args = argparse.Namespace(text=True, repo='o/r', branch='main')
        with mock.patch.dict(render_view.UI, {'language': language}):
            return render_view.providers_edit_view(base, config, args)

    def test_notice_appears_with_free_account_or_keyless(self):
        free = self.view(FREE_GOOGLE)
        self.assertIn('Gratiskonto (Kosten 0, kein Manuskript-Auszug an den Anbieter)', free)
        self.assertIn('In Gratistarifen dürfen Anbieter Eingaben unter Umständen für eigene Zwecke nutzen', free)
        keyless = self.view(S.with_ai(research={'search_options': {'tavily': {'keyless': True}}}))
        self.assertIn('In Gratistarifen dürfen Anbieter Eingaben', keyless)
        self.assertIn('on free plans, providers may use your input', self.view(FREE_GOOGLE, 'en'))

    def test_no_notice_without_free_account_and_keyless(self):
        for ai in (S.SEARCH_AI, {'available': ['google'], 'research': {'provider': 'google', 'model': ''},
                                 'services': {'google': {'access': 'api', 'tier': 'paid'}}}):
            with self.subTest(ai=ai):
                self.assertNotIn('Gratistarifen', self.view(ai))
                self.assertNotIn('Gratiskonto', self.view(ai))


if __name__ == '__main__':
    unittest.main()
