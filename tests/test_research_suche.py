"""#836 Stufe 1: Recherche nur mit Suchdienst (Tavily) – Fundliste, Übergabe an die Sitzung, Schlüssel, Quellenformat (nur Attrappe, D08)."""
import datetime
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import jobs  # noqa: E402
import queue_view  # noqa: E402
import research  # noqa: E402
import validate_project  # noqa: E402

NOW = datetime.datetime(2026, 11, 29, 20, 0, tzinfo=datetime.timezone.utc)
MANUSCRIPT = 'GEHEIMER-MANUSKRIPTSATZ Der Kapitän sprach nicht.'
SECTION = f"""---
id: sec-01-01-start
number: "1.1"
title: Start
status: planned
approvals:
  writing: false
  section: false
---

# 1.1 Start

## Ziel des Abschnitts

Die Ankunft in Valletta 1957.

## Kurzbeschreibung

Schiff, Hafen, erste Eindrücke.

## Manuskript

{MANUSCRIPT}
"""
TAVILY = {'query': 'x', 'request_id': 'req-1', 'results': [
    {'title': 'Hafen von Valletta', 'url': 'https://a.example/hafen', 'content': 'Der Grand Harbour ist ...\n  ein Naturhafen.',
     'score': 0.9, 'published_date': '1957-05-01'},
    {'title': 'doppelt', 'url': 'https://a.example/hafen', 'content': 'gleiche Adresse'},
    {'title': 'Schiffe', 'url': 'https://b.example/schiffe', 'content': 'Liste der Schiffe.'},
    {'title': 'ohne Adresse', 'url': '', 'content': 'entfällt'}]}
SEARCH_AI = {'available': ['tavily'], 'research': {'provider': '', 'model': '', 'search_tools': ['tavily']}}


def book(ai=None):
    tmp = tempfile.TemporaryDirectory()
    base = Path(tmp.name)
    ch = base / 'chapters' / 'ch-01-anfang'
    (ch / 'sections').mkdir(parents=True)
    (ch / 'sections' / 'sec-01-01-start.md').write_text(SECTION, encoding='utf-8')
    config = {'project': {'title': 'Malta', 'language': 'de'}, 'ai_providers': ai if ai is not None else SEARCH_AI,
              'structure': {'chapters': [{'id': 'ch-01-anfang', 'title': 'Anfang', 'path': 'chapters/ch-01-anfang',
                                          'sections': [{'id': 'sec-01-01-start', 'title': 'Start',
                                                        'path': 'chapters/ch-01-anfang/sections/sec-01-01-start.md'}]}]}}
    (base / 'ghostwriter.yml').write_text(yaml.safe_dump(config, allow_unicode=True), encoding='utf-8')
    return tmp, base


def with_ai(**extra):
    ai = json.loads(json.dumps(SEARCH_AI))
    ai['research'].update(extra.pop('research', {}))
    ai.update(extra)
    return ai


class ResolveTest(unittest.TestCase):
    def test_search_only_without_ai_provider(self):
        for research_role in ({'provider': ''}, {'provider': 'chat'}):
            tmp, base = book(with_ai(research=research_role))
            with tmp, self.subTest(role=research_role):
                c = research.resolve(base)
                self.assertEqual((c['mode'], c['provider'], c['secret'], c['name'], c['keyless']),
                                 ('search_only', 'tavily', 'TAVILY_API_KEY', 'Tavily', False))

    def test_keyless_only_when_switched_on(self):
        tmp, base = book(with_ai(research={'search_options': {'tavily': {'keyless': True}}}))
        with tmp:
            self.assertTrue(research.resolve(base)['keyless'])

    def test_secret_name_from_service(self):
        tmp, base = book(with_ai(services={'tavily': {'access': 'api', 'api_key_secret': 'MEIN_TAVILY_API_KEY'}}))
        with tmp:
            self.assertEqual(research.resolve(base)['secret'], 'MEIN_TAVILY_API_KEY')
        tmp, base = book(with_ai(services={'tavily': {'api_key_secret': 'GHOSTWRITER_UPDATE_TOKEN'}}))
        with tmp, self.assertRaisesRegex(research.ResearchError, 'Ungültiger Secret-Name'):
            research.resolve(base)

    def test_ai_provider_wins_and_old_message_stays(self):
        tmp, base = book(with_ai(available=['google', 'tavily'], research={'provider': 'google'}))
        with tmp:
            c = research.resolve(base)
            self.assertEqual((c['mode'], c['provider']), ('ai', 'google'))
        for ai in ({'available': [], 'default': {'provider': 'chat'}}, {'research': {'provider': 'chat', 'search_tools': ['exa']}}):
            tmp, base = book(ai)
            with tmp, self.subTest(ai=ai), self.assertRaisesRegex(research.ResearchError, 'kein Anbieter'):
                research.resolve(base)   # ohne Tavily-Eintrag verhält sich die Recherche wie bisher

    def test_library_defaults_supply_the_tool(self):
        tmp, base = book({'available': [], 'research': {'provider': ''}})
        with tmp:
            d = base / 'defaults.yml'
            d.write_text(yaml.safe_dump({'ai_providers': SEARCH_AI}))
            c = research.resolve(base, d)
            self.assertEqual((c['mode'], c['from']), ('search_only', 'bibliothek'))


class SearchTest(unittest.TestCase):
    def call(self, key, response=TAVILY):
        sent = {}

        def fake(url, body, headers, provider='', model=''):
            sent.update(url=url, body=body, headers=headers, provider=provider)
            return response
        with mock.patch.object(research, 'post_json', fake):
            return research.search_tavily(key, 'Frage'), sent

    def test_sources_in_the_common_format(self):
        res, sent = self.call('KEY')
        self.assertEqual(sent['url'], 'https://api.tavily.com/search')
        self.assertEqual((sent['body']['query'], sent['body']['max_results']), ('Frage', research.MAX_HITS))
        self.assertEqual(sent['body']['search_depth'], 'basic')
        self.assertIs(sent['body']['include_published_date'], True)   # sonst liefert Tavily kein published_date
        self.assertLessEqual(sent['body']['max_results'], 20)   # Höchstwert laut Tavily-Doku
        self.assertEqual(sent['headers'], {'authorization': 'Bearer KEY'})
        self.assertEqual(res['searches'], 1)
        self.assertEqual(res['results'], [
            {'title': 'Hafen von Valletta', 'url': 'https://a.example/hafen', 'snippet': 'Der Grand Harbour ist ... ein Naturhafen.',
             'date': '1957-05-01'},
            {'title': 'Schiffe', 'url': 'https://b.example/schiffe', 'snippet': 'Liste der Schiffe.', 'date': ''}])   # Dublette und Treffer ohne Adresse entfallen

    def test_keyless_sends_access_mode_header_and_no_authorization(self):
        _, sent = self.call('')
        self.assertEqual(sent['headers'], {'x-tavily-access-mode': 'keyless'})   # Kopf laut docs.tavily.com/documentation/keyless

    def test_published_date_is_written_as_iso_date(self):
        data = {'results': [
            {'title': 'A', 'url': 'https://a.example/', 'content': 'x', 'published_date': 'Tue, 11 Mar 2025 17:00:00 GMT'},
            {'title': 'B', 'url': 'https://b.example/', 'content': 'x', 'published_date': None},
            {'title': 'C', 'url': 'https://c.example/', 'content': 'x', 'published_date': 'irgendwann\n## Quellen'}]}
        res, _ = self.call('KEY', data)
        self.assertEqual([h['date'] for h in res['results']], ['2025-03-11', '', 'irgendwann ## Quellen'])   # keine Zeilenumbrüche in der Fundliste

    def test_http_error_names_the_service(self):
        import urllib.error
        err = urllib.error.HTTPError('u', 401, 'x', {}, None)
        err.read = lambda: b'unauthorized'
        with mock.patch.object(research.urllib.request, 'urlopen', side_effect=err):
            with self.assertRaisesRegex(research.ResearchError, 'HTTP 401'):
                research.post_json('https://api.tavily.com/search', {}, {}, 'tavily')

    def test_query_is_short_and_has_no_manuscript(self):
        self.assertEqual(research.search_query({'title': 'Start'}, 'Ziel hier', None), 'Start – Ziel hier')
        self.assertEqual(research.search_query({'title': 'Start'}, 'Ziel', 'Wie hieß das Schiff?'), 'Wie hieß das Schiff?')
        self.assertLessEqual(len(research.search_query({'title': 'T'}, 'x' * 5000, None)), research.MAX_QUERY + 2)


class RunTest(unittest.TestCase):
    def run_search(self, ai=None, env=None, response=TAVILY, **kw):
        tmp, base = book(ai)
        self.addCleanup(tmp.cleanup)
        env = {research.KEY_ENV + '_TAVILY': 'tvly-geheim'} if env is None else env
        clean = {k: v for k, v in os.environ.items() if not k.startswith(research.KEY_ENV)}
        with mock.patch.object(research, 'post_json', return_value=response) as post, \
                mock.patch.dict(os.environ, dict(clean, **env), clear=True):
            head = research.run(base, 'sec-01-01-start', now=NOW, **kw)
        return base, head, post

    def test_fundliste_without_ai(self):
        base, head, post = self.run_search()
        self.assertEqual(head['mode'], 'search_only')
        run = (base / head['path']).read_text(encoding='utf-8')
        meta = yaml.safe_load(run.split('---')[1])
        self.assertEqual((meta['mode'], meta['status'], meta['provider'], meta['searches'], meta['sources'], meta['web_research']),
                         ('search_only', 'handover', 'tavily', 1, 2, True))
        self.assertEqual((meta['input_tokens'], meta['output_tokens']), (0, 0))
        self.assertIn('- [Hafen von Valletta](https://a.example/hafen) – abgerufen am 2026-11-29 (veröffentlicht 1957-05-01)', run)
        self.assertIn('> Auszug: Der Grand Harbour ist ... ein Naturhafen.', run)
        self.assertEqual(run.count('## Quellen'), 1)
        self.assertIn('Noch nicht zusammengefasst.', run)
        self.assertIn('Suchanfrage: Start – Die Ankunft in Valletta 1957.', run)
        for heading in research.HEADINGS:
            self.assertIn('## ' + heading, run)
        self.assertEqual(post.call_count, 1)                 # eine Suche, kein KI-Aufruf

    def test_status_goes_to_research_with_the_list(self):
        base, _, _ = self.run_search()
        self.assertIn('status: research', (base / 'chapters/ch-01-anfang/sections/sec-01-01-start.md').read_text(encoding='utf-8'))

    def test_no_manuscript_leaves_the_machine(self):
        _, _, post = self.run_search(question='Wie hieß das Schiff?')
        sent = json.dumps(post.call_args[0][1], ensure_ascii=False)
        self.assertIn('Wie hieß das Schiff?', sent)
        _, _, post = self.run_search()
        sent = json.dumps(post.call_args[0][1], ensure_ascii=False)
        for secret in ('GEHEIMER', 'Kapitän', 'Schiff, Hafen', 'Malta'):
            self.assertNotIn(secret, sent)

    def test_key_is_sent_and_never_written(self):
        base, head, post = self.run_search()
        self.assertEqual(post.call_args[0][2], {'authorization': 'Bearer tvly-geheim'})
        text = ''.join(p.read_text(encoding='utf-8') for p in base.rglob('*') if p.is_file())
        self.assertNotIn('tvly-geheim', text)

    def test_other_providers_key_is_never_used(self):
        with self.assertRaisesRegex(research.ResearchError, 'TAVILY_API_KEY'):
            self.run_search(env={research.KEY_ENV: 'anderer-schluessel'})

    def test_no_key_and_no_switch_is_a_clear_message(self):
        with self.assertRaises(research.ResearchError) as ctx:
            self.run_search(env={})
        msg = str(ctx.exception)
        self.assertIn('TAVILY_API_KEY', msg)
        self.assertIn('search_options.tavily.keyless', msg)
        self.assertIn('Bedingungen', msg)

    def test_keyless_after_explicit_switch(self):
        base, head, post = self.run_search(with_ai(research={'search_options': {'tavily': {'keyless': True}}}), env={})
        self.assertEqual(post.call_args[0][2], {'x-tavily-access-mode': 'keyless'})
        meta = yaml.safe_load((base / head['path']).read_text(encoding='utf-8').split('---')[1])
        self.assertIs(meta['keyless'], True)

    def test_cost_entry_and_schema(self):
        import jsonschema
        base, head, _ = self.run_search()
        data = yaml.safe_load((base / 'chapters/ch-01-anfang/costs/sec-01-01-start.yml').read_text())
        jsonschema.validate(data, json.loads((ROOT / 'schemas' / 'costs.schema.json').read_text()))
        e = data['entries'][0]
        self.assertEqual((e['source'], e['activity_type'], e['provider'], e['other_usage_quantity'], e['cost_status'],
                          e['cost_amount']), ('action_api', 'research', 'tavily', 1, 'unavailable', None))
        self.assertEqual(e['request_id'], 'req-1')
        priced = with_ai(services={'tavily': {'access': 'api', 'price_per_1k_searches': 8}})
        base, _, _ = self.run_search(priced)
        e = yaml.safe_load((base / 'chapters/ch-01-anfang/costs/sec-01-01-start.yml').read_text())['entries'][0]
        self.assertEqual((e['cost_status'], e['cost_amount']), ('estimated', 0.008))

    def test_closed_section_still_refused(self):
        tmp, base = book()
        with tmp:
            path = base / 'chapters/ch-01-anfang/sections/sec-01-01-start.md'
            path.write_text(SECTION.replace('section: false', 'section: true'), encoding='utf-8')
            with mock.patch.dict(os.environ, {research.KEY_ENV + '_TAVILY': 'k'}), self.assertRaisesRegex(research.ResearchError, 'abgeschlossen'):
                research.run(base, 'sec-01-01-start')

    def test_unsummarized_list_is_no_prior_knowledge(self):
        base, head, _ = self.run_search()
        config = research.load_config(base)
        ch, sec = config['structure']['chapters'][0], config['structure']['chapters'][0]['sections'][0]
        self.assertEqual(research.prior_knowledge(base, ch, sec), '')
        path = base / head['path']
        text = path.read_text(encoding='utf-8').replace('status: handover', 'status: completed').replace(
            'Noch nicht zusammengefasst.', 'Der Hafen hat drei Becken.')
        path.write_text(text, encoding='utf-8')
        self.assertIn('Der Hafen hat drei Becken.', research.prior_knowledge(base, ch, sec))


class QueueTest(unittest.TestCase):
    def setUp(self):
        tmp, self.base = book()
        self.addCleanup(tmp.cleanup)
        self.env = mock.patch.dict(os.environ, {research.KEY_ENV + '_TAVILY': 'tvly-geheim'})
        self.env.start()
        self.addCleanup(self.env.stop)

    def process(self):
        with mock.patch.object(research, 'post_json', return_value=TAVILY):
            return jobs.process(self.base, commit=False, now=NOW, low=lambda b: False)

    def test_job_goes_to_handover_and_is_not_run_again(self):
        path = jobs.enqueue(self.base, section='sec-01-01-start', now=NOW)
        results, remaining = self.process()
        results_first = dict(results[0])
        self.assertEqual([(r['ok'], r['label'], r['mode']) for r in results], [(True, 'Fundliste 1.1', 'search_only')])
        self.assertEqual(remaining, 0)
        self.assertTrue(path.is_file())                       # der Auftrag bleibt bis zur Zusammenfassung
        data = yaml.safe_load(path.read_text())
        self.assertNotIn('error', data)
        self.assertEqual((data['handover']['mode'], data['handover']['run']),
                         ('search_only', 'chapters/ch-01-anfang/research/sec-01-01-start/run-001.md'))
        self.assertIn('jobs.py . complete', data['handover']['note'])
        self.assertEqual([j['state'] for j in jobs.jobs(self.base)], ['handover'])
        results, _ = self.process()
        self.assertEqual(results, [])                          # kein zweiter Lauf, keine zweite Suche
        self.assertIn('Fundliste 1.1 gespeichert', jobs.summary([dict(results_first, request='r')]))
        jobs.complete(self.base, path.name)
        self.assertFalse(path.exists())

    def test_failure_without_key_stays_failed_with_the_message(self):
        jobs.enqueue(self.base, section='sec-01-01-start', now=NOW)
        with mock.patch.dict(os.environ, {research.KEY_ENV + '_TAVILY': ''}):
            results, _ = jobs.process(self.base, commit=False, now=NOW, low=lambda b: False)
        self.assertFalse(results[0]['ok'])
        self.assertIn('TAVILY_API_KEY', results[0]['error'])

    def test_old_process_path_also_hands_over(self):
        folder = self.base / 'chapters/ch-01-anfang/research/sec-01-01-start'
        folder.mkdir(parents=True)
        (folder / 'request-001.yml').write_text(yaml.safe_dump({'section_id': 'sec-01-01-start'}))
        with mock.patch.object(research, 'post_json', return_value=TAVILY):
            res = research.process(self.base, now=NOW)
        self.assertEqual((res[0]['ok'], res[0]['mode']), (True, 'search_only'))
        self.assertIn('Fundliste gespeichert', research.summary(res))
        data = yaml.safe_load((folder / 'request-001.yml').read_text())
        self.assertEqual(data['handover']['mode'], 'search_only')
        self.assertTrue((folder / 'request-001.yml').is_file())     # bleibt liegen, bis die Sitzung abschließt
        self.assertEqual(research.requests(self.base), [])          # und läuft nicht noch einmal

    def test_queue_view_and_report_say_what_to_do(self):
        jobs.enqueue(self.base, section='sec-01-01-start', now=NOW)
        self.process()
        group = queue_view.groups(self.base, yaml.safe_load((self.base / 'ghostwriter.yml').read_text()))
        text = json.dumps(group, ensure_ascii=False)
        self.assertIn('Fundliste liegt vor', text)
        status = {'buch/b': {'done': 0, 'failed': 0, 'waiting': 0, 'waiting_budget': 0, 'handover': 1, 'handover_search': 1,
                             'handover_requests': ['chapters/ch-01/research/sec-01/request-001.yml'], 'done_sections': [],
                             'failed_reasons': [], 'model_failed': [],
                             'handover_search_requests': ['chapters/ch-01/research/sec-01/request-001.yml']}}
        report = jobs.report(status)
        self.assertIn('Fundliste wartet auf die Zusammenfassung im Chat', report)
        self.assertNotIn('Rundumprüfung', report)
        self.assertIn('nur diese Quellen', report)
        self.assertIn('complete --request chapters/ch-01/research/sec-01/request-001.yml', report)
        self.assertIn('list(s) of finds', jobs.report(status, 'en'))

    def test_section_view_offers_the_list(self):
        import render_view
        values = render_view.research_queue_values(self.base)
        self.assertEqual(values['RESEARCH_QUEUE_AVAILABLE'], 'true')
        self.assertIn('Tavily (Fundliste)', values['RESEARCH_QUEUE_TEXT'])


class SettingsTest(unittest.TestCase):
    def test_schema_accepts_search_options_and_rejects_unknown(self):
        from jsonschema import Draft202012Validator
        schema = json.loads((ROOT / 'schemas/ghostwriter.schema.json').read_text())
        v = Draft202012Validator(schema['properties']['ai_providers'])
        ok = {'default': {'provider': 'chat', 'model': ''}, 'research': {'provider': '', 'model': '', 'search_tools': ['tavily'],
                                                                      'search_options': {'tavily': {'keyless': True}}}}
        self.assertEqual(list(v.iter_errors(ok)), [])
        bad = json.loads(json.dumps(ok))
        bad['research']['search_options']['tavily']['unbekannt'] = 1
        self.assertTrue(list(v.iter_errors(bad)))
        bad = json.loads(json.dumps(ok))
        bad['research']['search_options']['tavily']['keyless'] = 'ja'
        self.assertTrue(list(v.iter_errors(bad)))

    def test_job_schema_allows_handover_on_research(self):
        from jsonschema import Draft202012Validator
        v = Draft202012Validator(json.loads((ROOT / 'schemas/job.schema.json').read_text()))
        self.assertEqual(list(v.iter_errors({'type': 'research', 'section_id': 's', 'handover': {'mode': 'search_only'}})), [])

    def test_validate_project_checks_option_names(self):
        ai = {'available': ['tavily'], 'default': {'provider': 'chat', 'model': ''},
              'research': {'provider': '', 'model': '', 'search_tools': ['tavily'], 'search_options': {'exa': {'keyless': True}}}}
        errors = validate_project.provider_errors({'ai_providers': ai}, 'ghostwriter.yml')
        self.assertTrue(any('search_options: exa steht nicht in search_tools' in e for e in errors), errors)
        ai['research']['search_options'] = {'tavily': {'keyless': True}}
        self.assertEqual(validate_project.provider_errors({'ai_providers': ai}, 'ghostwriter.yml'), [])


    def test_validate_project_accepts_access_providers(self):
        # #1436: openhands ist ein Zugang (ai.accesses), kein Dienst aus providers.yml
        ai = {'available': ['tavily'], 'default': {'provider': 'openhands', 'model': ''}}
        self.assertEqual(validate_project.provider_errors({'ai_providers': ai}, 'ghostwriter.yml'), [])
        ai['default']['provider'] = 'unbekannt'
        errors = validate_project.provider_errors({'ai_providers': ai}, 'ghostwriter.yml')
        self.assertTrue(any('provider unbekannt steht nicht in available' in e for e in errors), errors)
        ai['default']['provider'] = 'eigen'
        cfg = {'ai_providers': ai, 'ai': {'accesses': {'eigen': {}}}}
        self.assertEqual(validate_project.provider_errors(cfg, 'ghostwriter.yml'), [])


class WorkflowTest(unittest.TestCase):
    def test_provider_each_names_only_the_secret(self):
        tmp, base = book()
        with tmp, mock.patch('builtins.print') as out:
            self.assertEqual(research.main([str(base), 'provider', '--each']), 0)
        self.assertIn('secret_tavily=TAVILY_API_KEY', out.call_args[0][0])

    def test_catalog_entry_is_honest_about_the_state(self):
        data = yaml.safe_load((ROOT / 'providers.yml').read_text(encoding='utf-8'))
        tavily = next(s for s in data['search_tools'] if s['id'] == 'tavily')
        self.assertNotIn('noch nicht angebunden', tavily['note'])
        self.assertNotIn('nicht gegen die Anbieterdoku geprüft', tavily['note'])
        self.assertEqual(tavily['checked_at'], '2026-11-29')   # Abgleich mit docs.tavily.com
        self.assertTrue(tavily['source'].startswith('https://docs.tavily.com/'))
        self.assertIn('Datennutzung', tavily['note'])   # offener Punkt bleibt sichtbar
        self.assertNotIn('tavily', (data.get('prices') or {}))   # Preistabelle gilt für Modelle


if __name__ == '__main__':
    unittest.main()
