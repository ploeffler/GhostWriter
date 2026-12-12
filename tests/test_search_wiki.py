"""#709 K2 (Q43): Adapter MediaWiki/Wikipedia und Wikidata – Trefferformat, Lizenz, Sprache, User-Agent, Fehlerklassen, Reihenfolge
mit anderen Werkzeugen, keine Manuskripttexte in der Anfrage (nur Attrappen, kein echter Netzaufruf)."""
import io
import json
import os
import sys
import unittest
import urllib.error
import urllib.parse
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import research  # noqa: E402
import search_http  # noqa: E402
import search_tools as st  # noqa: E402
import search_wiki as sw  # noqa: E402
import test_research_suche as base_tests  # noqa: E402

WIKI_PAGES = {'query': {'pages': [
    {'pageid': 2, 'title': 'Grand Harbour', 'index': 2, 'fullurl': 'https://de.wikipedia.org/wiki/Grand_Harbour',
     'extract': 'Der Grand Harbour ist ein Naturhafen.', 'pageprops': {'wikibase_item': 'Q1'},
     'revisions': [{'revid': 77, 'timestamp': '2026-11-02T10:00:00Z'}]},
    {'pageid': 1, 'title': 'Valletta', 'index': 1, 'fullurl': 'https://de.wikipedia.org/wiki/Valletta',
     'extract': 'Valletta ist die Hauptstadt von Malta.', 'pageprops': {'wikibase_item': 'Q23800'},
     'revisions': [{'revid': 99, 'timestamp': '2026-11-01T12:00:00Z'}]},
    {'pageid': 3, 'title': 'Ohne Adresse', 'index': 3}]}}
WIKIDATA = {'search': [{'id': 'Q23800', 'label': 'Valletta', 'description': 'Hauptstadt von Malta'},
                       {'id': 'kaputt', 'label': 'x'}, {'id': 'Q1', 'description': ''}]}


def calls_of(response):
    calls = []

    def fake(url, params, headers=None):
        calls.append((url, dict(params)))
        return response
    fake.calls = calls
    return fake


class WikipediaTest(unittest.TestCase):
    def test_hits_in_the_common_format_in_ranking_order(self):
        fake = calls_of(WIKI_PAGES)
        with mock.patch.object(sw, 'get_json', fake):
            res = st.run_adapter(st.get('wikipedia'), '', 'Valletta Hafen', 8, {})
        self.assertEqual(res['status'], 'ok')
        self.assertEqual(res['searches'], 1)
        first, second = res['hits'][:2]
        self.assertEqual([h['title'] for h in res['hits']], ['Valletta', 'Grand Harbour', 'Ohne Adresse'])   # Reihenfolge der Suche
        self.assertEqual((first['url'], first['kind'], first['license'], first['version_date'], first['origin']),
                         ('https://de.wikipedia.org/wiki/Valletta', 'encyclopedia', 'CC BY-SA 4.0', '2026-11-01', 'wikipedia'))
        self.assertEqual(first['ids'], {'wikidata': 'Q23800', 'revision': '99'})
        self.assertIn('Wikipedia-Autoren', first['attribution'])
        self.assertIn('„Valletta“', first['attribution'])
        self.assertEqual(second['snippet'], 'Der Grand Harbour ist ein Naturhafen.')
        # Treffer ohne Adresse aus dem Rohdatensatz: Adresse aus dem Titel gebaut, nie leer
        self.assertEqual(res['hits'][2]['url'], 'https://de.wikipedia.org/wiki/Ohne_Adresse')

    def test_request_goes_to_the_book_language_and_sends_only_the_query(self):
        fake = calls_of(WIKI_PAGES)
        with mock.patch.object(sw, 'get_json', fake):
            sw.search_wikipedia('', 'Valletta', 5, {'lang': 'EN'})
            sw.search_wikipedia('', 'Valletta', 5, {})
            sw.search_wikipedia('', 'Valletta', 5, {'lang': 'x/../evil'})   # ungültige Sprache → Vorgabe, kein fremder Host
        urls = [c[0] for c in fake.calls]
        self.assertEqual(urls, ['https://en.wikipedia.org/w/api.php', 'https://de.wikipedia.org/w/api.php',
                                'https://de.wikipedia.org/w/api.php'])
        params = fake.calls[0][1]
        self.assertEqual((params['gsrsearch'], params['gsrlimit'], params['action']), ('Valletta', 5, 'query'))
        self.assertNotIn('Manuskript', json.dumps(params))

    def test_long_query_is_cut_and_empty_query_refused(self):
        fake = calls_of(WIKI_PAGES)
        with mock.patch.object(sw, 'get_json', fake):
            sw.search_wikipedia('', 'Wort ' * 200, 8, {})
            with self.assertRaises(research.ResearchError):
                sw.search_wikipedia('', '   ', 8, {})
        self.assertLessEqual(len(fake.calls[0][1]['gsrsearch']), sw.MAX_QUERY)

    def test_no_results(self):
        with mock.patch.object(sw, 'get_json', calls_of({'batchcomplete': True})):
            res = st.run_adapter(st.get('wikipedia'), '', 'Nichts', 8, {})
        self.assertEqual((res['status'], res['hits'], res['searches']), ('ok', [], 1))


class WikidataTest(unittest.TestCase):
    def test_entities(self):
        fake = calls_of(WIKIDATA)
        with mock.patch.object(sw, 'get_json', fake):
            res = st.run_adapter(st.get('wikidata'), '', 'Valletta', 8, {'lang': 'de'})
        self.assertEqual([h['title'] for h in res['hits']], ['Valletta (Q23800)', 'Q1 (Q1)'])   # ungültige Kennung entfällt
        hit = res['hits'][0]
        self.assertEqual((hit['url'], hit['license'], hit['snippet'], hit['ids'], hit['kind']),
                         ('https://www.wikidata.org/wiki/Q23800', 'CC0 1.0', 'Hauptstadt von Malta', {'wikidata': 'Q23800'}, 'entity'))
        url, params = fake.calls[0]
        self.assertEqual((url, params['action'], params['language'], params['search']),
                         (sw.WIKIDATA_API, 'wbsearchentities', 'de', 'Valletta'))


class RegistryTest(unittest.TestCase):
    def test_registered_without_key_and_free(self):
        for aid, label in (('wikipedia', 'Wikipedia'), ('wikidata', 'Wikidata')):
            a = st.get(aid)
            self.assertEqual((a.label, a.requires_key, a.secret, a.keyless), (label, False, '', False))
            self.assertTrue(a.license)
        self.assertEqual(st.get('wikipedia').license, 'CC BY-SA 4.0')

    def test_known_in_the_service_catalog(self):
        catalog = yaml.safe_load((ROOT / 'providers.yml').read_text(encoding='utf-8'))
        ids = {s['id'] for s in catalog['search_tools']}
        self.assertTrue({'wikipedia', 'wikidata'} <= ids)

    def test_user_agent_names_program_version_and_address(self):
        ua = sw.user_agent()
        self.assertRegex(ua, r'^GhostWriter/\d+\.\d+\.\d+ \(https://github\.com/ploeffler/GhostWriter; ')


class HttpTest(unittest.TestCase):
    def fail(self, code, headers=None):
        err = urllib.error.HTTPError('https://de.wikipedia.org/w/api.php', code, 'x', headers or {}, io.BytesIO(b''))
        return mock.patch.object(search_http.urllib.request, 'urlopen', side_effect=err)

    def test_user_agent_header_is_sent(self):
        class Resp(io.BytesIO):
            def __enter__(self): return self
            def __exit__(self, *a): return False
        seen = {}

        def fake(req, timeout=None):
            seen['ua'] = req.get_header('User-agent')
            seen['url'] = req.full_url
            return Resp(json.dumps({'query': {}}).encode())
        with mock.patch.object(search_http.urllib.request, 'urlopen', fake):
            sw.get_json('https://de.wikipedia.org/w/api.php', {'action': 'query', 'gsrsearch': 'Äpfel & Birnen'})
        self.assertEqual(seen['ua'], sw.user_agent())
        self.assertIn('gsrsearch=%C3%84pfel+%26+Birnen', seen['url'])

    def test_429_waits_with_retry_after(self):
        with self.fail(429, {'Retry-After': '120'}), self.assertRaises(research.QuotaError) as cm:
            sw.get_json('https://de.wikipedia.org/w/api.php', {})
        self.assertEqual((cm.exception.retry_after, cm.exception.monthly), (120, False))

    def test_server_error_timeout_and_api_error_are_failures(self):
        with self.fail(503), self.assertRaisesRegex(research.ResearchError, 'HTTP 503'):
            sw.get_json('https://de.wikipedia.org/w/api.php', {})
        with mock.patch.object(search_http.urllib.request, 'urlopen', side_effect=TimeoutError('zu langsam')), \
                self.assertRaisesRegex(research.ResearchError, 'nicht erreichbar'):
            sw.get_json('https://de.wikipedia.org/w/api.php', {})

        class Resp(io.BytesIO):
            def __enter__(self): return self
            def __exit__(self, *a): return False
        body = json.dumps({'error': {'code': 'maxlag', 'info': 'Waiting for a database server'}}).encode()
        with mock.patch.object(search_http.urllib.request, 'urlopen', return_value=Resp(body)), \
                self.assertRaisesRegex(research.ResearchError, 'maxlag'):
            sw.get_json('https://de.wikipedia.org/w/api.php', {})

    def test_failure_does_not_stop_other_tools(self):
        with mock.patch.object(sw, 'get_json', side_effect=research.ResearchError('kaputt')):
            out = st.search_all([{'adapter': st.get('wikipedia')}, {'adapter': st.get('wikidata')}], 'F', 8, waiting=(research.QuotaError,))
        self.assertEqual(st.statuses(out['runs']), {'wikipedia': 'failed', 'wikidata': 'failed'})


class TermsTest(unittest.TestCase):
    def test_checked_at_is_a_date_after_the_live_acceptance(self):
        # #916/Q214: geprüft am 12.12.2026 mit Netz
        self.assertRegex(sw.TERMS['checked_at'], r'^\d{4}-\d{2}-\d{2}$')
        self.assertGreaterEqual(sw.TERMS['checked_at'], '2026-12-12')

class RunTest(unittest.TestCase):
    """Zusammenspiel mit `research.run`: Reihenfolge, Lizenz in der Fundliste, Kosten 0, Buchsprache, kein Manuskripttext."""

    def run_research(self, tools, wiki_fake, tavily=True, language='de'):
        ai = base_tests.with_ai(research={'search_tools': tools}, available=['tavily', 'wikipedia', 'wikidata'])
        tmp, base = base_tests.book(ai)
        self.addCleanup(tmp.cleanup)
        cfg = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        cfg['project']['language'] = language
        (base / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True), encoding='utf-8')
        clean = {k: v for k, v in os.environ.items() if not k.startswith(research.KEY_ENV)}
        env = {research.KEY_ENV + '_TAVILY': 'tvly-geheim'} if tavily else {}
        with mock.patch.dict(os.environ, dict(clean, **env), clear=True), mock.patch.object(sw, 'get_json', wiki_fake), \
                mock.patch.object(research, 'post_json', return_value=base_tests.TAVILY):
            head = research.run(base, 'sec-01-01-start', now=base_tests.NOW)
        return base, head

    def test_wikipedia_only_needs_no_key_and_costs_nothing(self):
        fake = calls_of(WIKI_PAGES)
        base, head = self.run_research(['wikipedia'], fake, tavily=False)
        text = (base / head['path']).read_text(encoding='utf-8')
        meta = yaml.safe_load(text.split('---')[1])
        self.assertEqual((meta['provider'], meta['mode'], meta['cost'], meta['searches']), ('wikipedia', 'search_only', 0.0, 1))
        self.assertNotIn('keyless', meta)
        self.assertIn('Lizenz: CC BY-SA 4.0', text)
        self.assertIn('Namensnennung: Wikipedia-Autoren, Artikel „Valletta“', text)
        self.assertIn('Stand: 2026-11-01', text)
        entries = yaml.safe_load((base / 'chapters/ch-01-anfang/costs/sec-01-01-start.yml').read_text(encoding='utf-8'))['entries']
        self.assertEqual([(e['provider'], e['cost_status'], e['cost_amount']) for e in entries], [('wikipedia', 'free', 0.0)])

    def test_order_follows_the_setting_and_language_comes_from_the_book(self):
        fake = calls_of(WIKI_PAGES)
        base, head = self.run_research(['wikipedia', 'tavily'], fake, language='en')
        self.assertEqual(fake.calls[0][0], 'https://en.wikipedia.org/w/api.php')
        meta = yaml.safe_load((base / head['path']).read_text(encoding='utf-8').split('---')[1])
        self.assertEqual(list(meta['adapters']), ['wikipedia', 'tavily'])

    def test_query_never_contains_manuscript_text(self):
        fake = calls_of(WIKI_PAGES)
        base, head = self.run_research(['wikipedia', 'wikidata'], fake)
        manuscript = (base / 'chapters/ch-01-anfang/sections/sec-01-01-start.md').read_text(encoding='utf-8')
        for _url, params in fake.calls:
            sent = params.get('gsrsearch') or params.get('search')
            self.assertTrue(sent)
            self.assertEqual(st.copied_phrase(sent, manuscript, 8), '')
            self.assertLessEqual(len(sent), research.MAX_QUERY)
        self.assertEqual({urllib.parse.urlsplit(u).netloc for u, _ in fake.calls}, {'de.wikipedia.org', 'www.wikidata.org'})


if __name__ == '__main__':
    unittest.main()
