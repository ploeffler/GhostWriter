"""#709/#836 K1 (A16): Adapter-Schnittstelle für Wissensquellen und Suchwerkzeuge – Vertrag, Register, einheitlicher Treffer,
mehrere Werkzeuge je Lauf mit Fehler- und Wartestatus, Kosten je Werkzeug, Schutz vor Manuskripttext (nur Attrappen, kein Netz)."""
import io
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
import research  # noqa: E402
import search_tools as st  # noqa: E402
import test_research_suche as base_tests  # noqa: E402

NOW = base_tests.NOW


def fake(items=None, searches=1, exc=None, request_id=None):
    calls = []

    def fn(key, query, max_results, options):
        calls.append((key, query, max_results, options))
        if exc:
            raise exc
        return {'results': items if items is not None else [], 'searches': searches, 'request_id': request_id}
    fn.calls = calls
    return fn


def adapter(aid='wiki', fn=None, **kw):
    kw.setdefault('requires_key', False)
    kw.setdefault('hosts', ('example.org',))
    return st.Adapter(id=aid, label=kw.pop('label', aid.title()), fn=fn or fake([]), **kw)


class RegistryTest(unittest.TestCase):
    def setUp(self):
        self.addCleanup(lambda: [st.unregister(i) for i in ('wiki', 'bad', 'k')])

    def test_tavily_is_registered_through_the_contract(self):
        a = st.get('tavily')
        self.assertEqual((a.label, a.requires_key, a.secret, a.keyless, a.monthly_codes),
                         ('Tavily', True, 'TAVILY_API_KEY', True, (432,)))
        self.assertEqual(a.terms['checked_at'], '2026-11-29')

    def test_register_validates(self):
        st.register(adapter('wiki'))
        with self.assertRaises(st.AdapterError):
            st.register(adapter('wiki'))                       # doppelt
        st.register(adapter('wiki', label='Neu'), replace=True)
        self.assertEqual(st.get('wiki').label, 'Neu')
        for bad in (adapter('Bad Id'), adapter('bad', requires_key=True, secret='kein-name'),
                    adapter('bad', requires_key=False, secret='X_API_KEY'), adapter('bad', requires_key=False, keyless=True)):
            with self.assertRaises(st.AdapterError, msg=bad):
                st.register(bad)
        with self.assertRaises(st.AdapterError):
            st.register(st.Adapter(id='bad', label='x', fn='nicht aufrufbar', requires_key=False))

    def test_jeder_adapter_nennt_hosts(self):
        """#958: die Hostliste steht am Adapter und ist Pflicht."""
        for aid in st.ids():
            self.assertTrue(st.get(aid).hosts, aid)

    def test_hosts_werden_geprueft(self):
        with self.assertRaises(st.AdapterError):
            st.register(st.Adapter(id='bad', label='x', fn=fake(), requires_key=False))
        with self.assertRaises(st.AdapterError):
            st.register(st.Adapter(id='bad', label='x', fn=fake(), requires_key=False, hosts=('https://x.example',)))

    def test_providers_nennen_die_hosts(self):
        catalog = yaml.safe_load((ROOT / 'providers.yml').read_text(encoding='utf-8'))
        hosts = catalog.get('hosts') or {}
        for aid in st.ids():
            self.assertIn(aid, hosts, aid)
            self.assertTrue(hosts[aid], aid)


class NetzfreigabeTest(unittest.TestCase):
    def test_meldung_nennt_hosts_und_ort(self):
        import search_http
        text = search_http.blocked_message('Wikipedia', ('*.wikipedia.org',))
        self.assertIn('*.wikipedia.org', text)
        self.assertIn('Bucheinstellungen', text)
        self.assertNotIn('Projekteinstellungen', text)
        self.assertIn('Allowed domains', text)
        self.assertIn('Allow package managers', text)

    def test_proxy_denied(self):
        import search_http
        tunnel = urllib.error.HTTPError('https://de.wikipedia.org', 403, 'Forbidden', {},
                                        io.BytesIO(b'Tunnel connection failed: 403'))
        self.assertTrue(search_http.proxy_denied(tunnel))
        self.assertFalse(search_http.proxy_denied(urllib.error.HTTPError('https://x.example', 404, 'Not Found', {},
                                                                        io.BytesIO(b''))))


class HitTest(unittest.TestCase):
    def test_normalize_hit(self):
        a = adapter('wiki', license='CC BY-SA 4.0', attribution='Wikipedia-Autoren')
        hit = st.normalize_hit({'title': ' Valletta\n Hafen ', 'url': 'https://de.example/Valletta', 'snippet': 'x' * 900,
                                'ids': {'wikidata': 'Q23800'}, 'kind': 'encyclopedia', 'version_date': '2026-11-01'}, a)
        self.assertEqual((hit['title'], hit['kind'], hit['license'], hit['attribution'], hit['origin'], hit['ids']),
                         ('Valletta Hafen', 'encyclopedia', 'CC BY-SA 4.0', 'Wikipedia-Autoren', 'wiki', {'wikidata': 'Q23800'}))
        self.assertLessEqual(len(hit['snippet']), st.MAX_SNIPPET + 2)
        own = st.normalize_hit({'url': 'http://x.example', 'license': 'CC0'}, a)
        self.assertEqual((own['license'], own['title'], own['kind']), ('CC0', 'http://x.example', 'web'))

    def test_only_http_urls(self):
        a = adapter('wiki')
        for url in ('', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://x.example/a', 'https://', None):
            self.assertIsNone(st.normalize_hit({'url': url, 'title': 'x'}, a), url)
        self.assertIsNone(st.normalize_hit('kein Dict', a))

    def test_dedup_and_status(self):
        first = adapter('wiki', fn=fake([{'url': 'https://A.example/x/', 'title': 'eins'}, {'url': 'https://a.example/x', 'title': 'zwei'}]))
        second = adapter('k', fn=fake([{'url': 'https://a.example/x#teil'}, {'url': 'https://b.example/y', 'title': 'drei'}]))
        out = st.search_all([{'adapter': first}, {'adapter': second}], 'Frage', 8)
        self.assertEqual([(h['origin'], h['title']) for h in out['hits']], [('wiki', 'eins'), ('k', 'drei')])
        self.assertEqual((out['searches'], st.statuses(out['runs'])), (2, {'wiki': 'ok', 'k': 'ok'}))

    def test_waiting_and_failed_do_not_stop_the_others(self):
        q = research.QuotaError('Limit', service='A', retry_after=120, monthly=True)
        out = st.search_all([{'adapter': adapter('wiki', fn=fake(exc=q))}, {'adapter': adapter('bad', fn=fake(exc=ValueError('kaputt')))},
                             {'adapter': adapter('k', fn=fake([{'url': 'https://b.example'}]))}], 'F', 8, waiting=(research.QuotaError,))
        self.assertEqual(st.statuses(out['runs']), {'wiki': 'waiting', 'bad': 'failed', 'k': 'ok'})
        self.assertEqual((out['runs']['wiki']['retry_after'], out['runs']['wiki']['monthly']), (120, True))
        self.assertEqual(out['runs']['bad']['message'], 'kaputt')
        self.assertEqual(len(out['hits']), 1)

    def test_copied_phrase(self):
        text = 'Der Kapitän sprach nicht, als das Schiff im Morgengrauen in den Hafen einlief und die Anker fielen.'
        self.assertEqual(st.copied_phrase('Wie sprach der Kapitän nicht, als das Schiff im Morgengrauen in den Hafen einlief', text, 8),
                         'nicht als das schiff im morgengrauen in den')
        self.assertEqual(st.copied_phrase('Hafen von Valletta 1957', text, 8), '')
        self.assertEqual(st.copied_phrase('', text), '')


class RunTest(base_tests.RunTest):
    """Mehrere Werkzeuge in `run_search`; `run_search` der Basisklasse (Tavily) wird hier nicht noch einmal geprüft."""
    for _name in [n for n in dir(base_tests.RunTest) if n.startswith('test_')]:
        locals()[_name] = None
    del _name

    def setUp(self):
        self.addCleanup(lambda: [st.unregister(i) for i in ('wiki', 'bad', 'k')])

    def multi(self, adapters, tools, env=None, options=None, services=None, **kw):
        for a in adapters:
            st.register(a, replace=True)
        ai = base_tests.with_ai(research={'search_tools': tools, 'search_options': options or {}}, available=['tavily'])
        if services:
            ai['services'] = services
        tmp, base = base_tests.book(ai)
        self.addCleanup(tmp.cleanup)
        clean = {k: v for k, v in os.environ.items() if not k.startswith(research.KEY_ENV)}
        env = {research.KEY_ENV + '_TAVILY': 'tvly-geheim'} if env is None else env
        with mock.patch.dict(os.environ, dict(clean, **env), clear=True):
            head = research.run(base, 'sec-01-01-start', now=NOW, **kw)
        return base, head

    def run_file(self, base, head):
        text = (base / head['path']).read_text(encoding='utf-8')
        return yaml.safe_load(text.split('---')[1]), text

    def costs(self, base):
        return yaml.safe_load((base / 'chapters/ch-01-anfang/costs/sec-01-01-start.yml').read_text(encoding='utf-8'))['entries']

    def test_two_tools_one_list_with_license_and_cost_per_tool(self):
        wiki = adapter('wiki', label='Wikipedia', license='CC BY-SA 4.0', attribution='Wikipedia-Autoren',
                       fn=fake([{'title': 'Valletta', 'url': 'https://de.example/Valletta', 'snippet': 'Hauptstadt', 'kind': 'encyclopedia'}],
                               request_id='w-1'))
        with mock.patch.object(research, 'post_json', return_value=base_tests.TAVILY):
            base, head = self.multi([wiki], ['wiki', 'tavily'])
        meta, text = self.run_file(base, head)
        self.assertEqual((meta['provider'], meta['adapters'], meta['searches'], meta['sources']),
                         ('wiki', {'wiki': 'ok', 'tavily': 'ok'}, 2, 3))
        self.assertIn('- [Valletta](https://de.example/Valletta) – abgerufen am 2026-11-29 – über Wikipedia, '
                      'Lizenz: CC BY-SA 4.0, Namensnennung: Wikipedia-Autoren', text)
        self.assertIn('über Tavily', text)
        entries = self.costs(base)
        self.assertEqual([(e['provider'], e['cost_status'], e['cost_amount'], e['other_usage_quantity']) for e in entries],
                         [('wiki', 'free', 0.0, 1), ('tavily', 'unavailable', None, 1)])
        self.assertEqual(len({e['activity_id'] for e in entries}), 2)

    def test_one_tool_waiting_still_gives_a_list_with_notice(self):
        wiki = adapter('wiki', label='Wikipedia', fn=fake([{'title': 'T', 'url': 'https://de.example/t'}]))
        quota = research.QuotaError('Limit', service='Tavily', retry_after=300)
        with mock.patch.object(research, 'post_json', side_effect=quota):
            base, head = self.multi([wiki], ['wiki', 'tavily'])
        meta, text = self.run_file(base, head)
        self.assertEqual(meta['adapters'], {'wiki': 'ok', 'tavily': 'waiting'})
        self.assertIn('Nicht alle Suchwerkzeuge haben geliefert: Tavily wartet auf Kontingent', text)
        self.assertEqual([e['provider'] for e in self.costs(base)], ['wiki'])        # nur wo gesucht wurde

    def test_missing_key_for_one_tool_is_reported_not_fatal(self):
        wiki = adapter('wiki', fn=fake([{'title': 'T', 'url': 'https://de.example/t'}]))
        with mock.patch.object(research, 'post_json') as post:
            base, head = self.multi([wiki], ['wiki', 'tavily'], env={})
        meta, text = self.run_file(base, head)
        post.assert_not_called()
        self.assertEqual(meta['adapters'], {'wiki': 'ok', 'tavily': 'failed'})
        self.assertIn('Schlüssel fehlt: Secret TAVILY_API_KEY', text)

    def test_all_waiting_waits_all_failed_fails(self):
        quota = research.QuotaError('Limit', service='Wikipedia', retry_after=300)
        waiting = adapter('wiki', fn=fake(exc=quota))
        with mock.patch.object(research, 'post_json', side_effect=research.ResearchError('Tavily kaputt')):
            with self.assertRaises(research.QuotaError):
                self.multi([waiting], ['wiki', 'tavily'])
        broken = adapter('bad', fn=fake(exc=RuntimeError('nein')))
        with mock.patch.object(research, 'post_json', side_effect=research.ResearchError('Tavily kaputt')):
            with self.assertRaisesRegex(research.ResearchError, 'Keines der Suchwerkzeuge.*Tavily kaputt'):
                self.multi([broken], ['bad', 'tavily'])

    def test_single_registered_tool_without_key(self):
        wiki = adapter('wiki', label='Wikipedia', fn=fake([{'title': 'T', 'url': 'https://de.example/t'}]))
        base, head = self.multi([wiki], ['wiki'], env={})
        meta, text = self.run_file(base, head)
        self.assertEqual((meta['provider'], meta['cost'], 'keyless' in meta, 'adapters' in meta), ('wiki', 0.0, False, False))
        self.assertEqual(self.costs(base)[0]['cost_status'], 'free')

    def test_restricted_adapter_marks_the_hits(self):
        books = adapter('k', label='Andere Bücher', restricted=True, fn=fake([{'title': 'Band 2', 'url': 'https://example.org/b2', 'snippet': 'Text'}]))
        base, head = self.multi([books], ['k'], env={})
        _, text = self.run_file(base, head)
        self.assertIn('> nur als Wissen; wörtliche Übernahme nur als gekennzeichnetes Zitat mit Quelle', text)

    def test_options_reach_the_adapter_and_queries_stay_short(self):
        fn = fake([{'title': 'T', 'url': 'https://de.example/t'}])
        self.multi([adapter('wiki', fn=fn)], ['wiki'], env={}, options={'wiki': {'lang': 'de'}})
        key, query, max_results, options = fn.calls[0]
        self.assertEqual((key, options, max_results), ('', {'lang': 'de'}, research.MAX_HITS))
        self.assertNotIn(base_tests.MANUSCRIPT, query)

    def test_query_with_manuscript_text_is_refused(self):
        fn = fake([])
        long_ms = base_tests.SECTION.replace(base_tests.MANUSCRIPT, 'Der Kapitän sprach im Morgengrauen kein einziges Wort mehr zu den Männern.')
        with mock.patch.object(base_tests, 'SECTION', long_ms), \
                self.assertRaisesRegex(research.ResearchError, 'Manuskript geht nie ins Netz'):
            self.multi([adapter('wiki', fn=fn)], ['wiki'], env={},
                       question='Warum sprach der Kapitän im Morgengrauen kein einziges Wort mehr zu den Männern?')
        self.assertEqual(fn.calls, [])

    def test_unknown_tool_is_skipped_known_tool_used(self):
        wiki = adapter('wiki', fn=fake([{'title': 'T', 'url': 'https://de.example/t'}]))
        _, head = self.multi([wiki], ['exa', 'wiki'], env={})
        self.assertEqual(head['provider'], 'wiki')


if __name__ == '__main__':
    unittest.main()
