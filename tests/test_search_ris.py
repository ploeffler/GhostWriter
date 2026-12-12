"""#709 K3 (Q44): Adapter RIS OGD (Österreich) – Trefferformat, CC BY 4.0 mit Namensnennung, Abbildung auf CSL `legislation`,
Fehlerklassen, Reihenfolge mit anderen Werkzeugen, keine Manuskripttexte in der Anfrage (nur Attrappen, kein echter Netzaufruf)."""
import io
import json
import os
import sys
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import yaml
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import research  # noqa: E402
import search_http  # noqa: E402
import search_ris as sr  # noqa: E402
import search_tools as st  # noqa: E402
import test_research_suche as base_tests  # noqa: E402


def doc(number='NOR40012345', short='ABGB', title='Allgemeines bürgerliches Gesetzbuch', part='§ 1295', url=True, eli='https://www.ris.bka.gv.at/eli/justiz/jgs/1811/946/P1295/NOR40012345'):
    meta = {'Technisch': {'ID': number, 'Applikation': 'BrKons'},
            'Bundesrecht': {'Kurztitel': short, 'Titel': title, 'Eli': eli,
                            'BrKons': {'Typ': 'Bundesgesetz', 'Kundmachungsorgan': 'JGS 946/1811', 'ArtikelParagraphAnlage': part,
                                       'Inkrafttretensdatum': '1812-01-01'}}}
    out = {'Data': {'Metadaten': meta}}
    if url:
        out['Data']['Dokumentliste'] = {'ContentReference': {'Urls': {'ContentUrl': [
            {'DataType': 'Pdf', 'Url': f'https://www.ris.bka.gv.at/{number}.pdf'},
            {'DataType': 'Html', 'Url': f'https://www.ris.bka.gv.at/Dokumente/Bundesnormen/{number}/{number}.html'}]}}}
    return out


def answer(*docs):
    refs = list(docs) if len(docs) != 1 else docs[0]   # genau ein Treffer: Objekt statt Liste (so liefert es die Schnittstelle)
    return {'OgdSearchResult': {'OgdDocumentResults': {'Hits': {'@pageNumber': '1', '@pageSize': '10', '#text': str(len(docs))},
                                                       'OgdDocumentReference': refs}}}


def calls_of(response):
    calls = []

    def fake(url, params, headers=None):
        calls.append((url, dict(params)))
        return response
    fake.calls = calls
    return fake


class SearchTest(unittest.TestCase):
    def run_ris(self, response, query='Schadenersatz', n=8):
        fake = calls_of(response)
        with mock.patch.object(sr, 'get_json', fake), mock.patch.object(sr, 'today', return_value='2026-12-01'):
            res = st.run_adapter(st.get('ris'), '', query, n, {})
        return res, fake

    def test_hits_in_the_common_format(self):
        res, fake = self.run_ris(answer(doc(), doc('NOR40099999', 'ABGB', part='§ 1311', url=False, eli='')))
        self.assertEqual((res['status'], res['searches'], len(res['hits'])), ('ok', 1, 2))
        first, second = res['hits']
        self.assertEqual((first['title'], first['kind'], first['license'], first['version_date'], first['origin']),
                         ('ABGB § 1295', 'norm', 'CC BY 4.0', '2026-12-01', 'ris'))
        self.assertEqual(first['url'], 'https://www.ris.bka.gv.at/Dokumente/Bundesnormen/NOR40012345/NOR40012345.html')   # HTML, nicht PDF
        self.assertEqual(first['ids'], {'ris': 'NOR40012345', 'eli': 'https://www.ris.bka.gv.at/eli/justiz/jgs/1811/946/P1295/NOR40012345'})
        self.assertIn('Rechtsinformationssystem des Bundes', first['attribution'])
        self.assertIn('Allgemeines bürgerliches Gesetzbuch', first['snippet'])
        self.assertIn('JGS 946/1811', first['snippet'])
        # ohne Inhalts-Adresse: Dokument-Adresse des RIS; ohne ELI keine Kennung
        self.assertEqual(second['url'], 'https://www.ris.bka.gv.at/Dokument.wxe?Abfrage=Bundesnormen&Dokumentnummer=NOR40099999')
        self.assertEqual(second['ids'], {'ris': 'NOR40099999'})
        url, params = fake.calls[0]
        self.assertEqual(url, 'https://data.bka.gv.at/ris/api/v2.6/Bundesrecht')
        self.assertEqual((params['Applikation'], params['Suchworte'], params['DokumenteProSeite']), ('BrKons', 'Schadenersatz', 'Ten'))

    def test_html_line_breaks_and_tags_are_removed_from_the_snippet(self):
        title = 'Allgemeines bürgerliches Gesetzbuch<br/>StF: JGS Nr. 946/1811,<BR>BG <b>neu</b>'
        res, _ = self.run_ris(answer(doc(title=title)))
        snippet = res['hits'][0]['snippet']
        self.assertNotIn('<', snippet)
        self.assertIn('Gesetzbuch StF: JGS Nr. 946/1811, BG neu', snippet)

    def test_page_size_follows_the_requested_hits(self):
        for n, name in ((1, 'Ten'), (10, 'Ten'), (11, 'Twenty'), (50, 'Fifty'), (60, 'OneHundred'), (500, 'OneHundred')):
            _, fake = self.run_ris(answer(doc()), n=n)
            self.assertEqual(fake.calls[0][1]['DokumenteProSeite'], name, n)

    def test_single_hit_object_empty_result_and_bad_documents(self):
        res, _ = self.run_ris(answer(doc()))
        self.assertEqual(len(res['hits']), 1)
        res, _ = self.run_ris({'OgdSearchResult': {'OgdDocumentResults': {'Hits': {'#text': '0'}}}})
        self.assertEqual((res['status'], res['hits']), ('ok', []))
        res, _ = self.run_ris(answer(doc('kaputt!'), {'Data': {}}, doc()))
        self.assertEqual(len(res['hits']), 1)   # ohne gültige Dokumentnummer entfällt der Treffer

    def test_api_error_is_a_failure_with_message(self):
        res, _ = self.run_ris({'OgdSearchResult': {'Error': {'Applikation': 'BrKons', 'Message': 'Ungültiger Parameter'}}})
        self.assertEqual(res['status'], 'failed')
        self.assertIn('Ungültiger Parameter', res['message'])

    def test_empty_and_long_query(self):
        with mock.patch.object(sr, 'get_json', calls_of(answer(doc()))) as fake:
            with self.assertRaises(research.ResearchError):
                sr.search_ris('', '  ', 8, {})
            sr.search_ris('', 'Wort ' * 200, 8, {})
        self.assertLessEqual(len(fake.calls[0][1]['Suchworte']), sr.MAX_QUERY)


class CslTest(unittest.TestCase):
    def test_to_csl_maps_to_legislation_with_gw_fields(self):
        hit = st.normalize_hit(sr.hit_from(doc(), '2026-12-01'), st.get('ris'))
        ref = sr.to_csl(hit)
        self.assertEqual((ref['type'], ref['title'], ref['authority'], ref['number']), ('legislation', 'ABGB § 1295', 'Republik Österreich', 'NOR40012345'))
        self.assertEqual(ref['gw'], {'kind': 'norm', 'license': 'CC BY 4.0', 'attribution': hit['attribution'], 'version_date': '2026-12-01',
                                     'eli': 'https://www.ris.bka.gv.at/eli/justiz/jgs/1811/946/P1295/NOR40012345'})

    def test_whole_law_without_paragraph_gets_the_short_title_only(self):
        # #916: RIS nennt die Kundmachung des ganzen Gesetzes „§ 0“ (Paragraphnummer 0); der Titel bleibt dann beim Kurztitel
        hit = st.normalize_hit(sr.hit_from(doc(short='Bauträgervertragsgesetz', part='§ 0'), '2026-12-12'), st.get('ris'))
        self.assertEqual(hit['title'], 'Bauträgervertragsgesetz')
        self.assertEqual(sr.to_csl(hit)['title'], 'Bauträgervertragsgesetz')

    def test_csl_entry_passes_the_sources_schema(self):
        hit = st.normalize_hit(sr.hit_from(doc(), '2026-12-01'), st.get('ris'))
        schema = json.loads((ROOT / 'schemas' / 'sources.schema.json').read_text(encoding='utf-8'))
        data = {'references': [dict(sr.to_csl(hit), id='src-norm-abgb-2026')]}
        self.assertEqual([e.message for e in Draft202012Validator(schema).iter_errors(data)], [])


class TermsTest(unittest.TestCase):
    def test_checked_at_is_a_date_after_the_live_acceptance(self):
        # #916/Q214: geprüft am 12.12.2026 mit Netz
        self.assertRegex(sr.TERMS['checked_at'], r'^\d{4}-\d{2}-\d{2}$')
        self.assertGreaterEqual(sr.TERMS['checked_at'], '2026-12-12')


class HttpTest(unittest.TestCase):
    def test_429_waits_and_errors_name_the_service(self):
        err = urllib.error.HTTPError(sr.API, 429, 'x', {'Retry-After': '30'}, io.BytesIO(b''))
        with mock.patch.object(search_http.urllib.request, 'urlopen', side_effect=err), self.assertRaises(research.QuotaError) as cm:
            sr.get_json(sr.API, {})
        self.assertEqual(cm.exception.retry_after, 30)
        self.assertIn('RIS', str(cm.exception))
        err = urllib.error.HTTPError(sr.API, 500, 'x', {}, io.BytesIO(b''))
        with mock.patch.object(search_http.urllib.request, 'urlopen', side_effect=err), self.assertRaisesRegex(research.ResearchError, 'RIS: HTTP 500'):
            sr.get_json(sr.API, {})

    def test_registered_without_key_free_with_license(self):
        a = st.get('ris')
        self.assertEqual((a.requires_key, a.secret, a.license), (False, '', 'CC BY 4.0'))
        self.assertTrue(a.attribution)
        catalog = yaml.safe_load((ROOT / 'providers.yml').read_text(encoding='utf-8'))
        self.assertIn('ris', {s['id'] for s in catalog['search_tools']})


class RunTest(unittest.TestCase):
    def run_research(self, tools, ris_fake):
        ai = base_tests.with_ai(research={'search_tools': tools}, available=['tavily', 'ris'])
        tmp, base = base_tests.book(ai)
        self.addCleanup(tmp.cleanup)
        clean = {k: v for k, v in os.environ.items() if not k.startswith(research.KEY_ENV)}
        with mock.patch.dict(os.environ, clean, clear=True), mock.patch.object(sr, 'get_json', ris_fake), \
                mock.patch.object(sr, 'today', return_value='2026-12-01'):
            head = research.run(base, 'sec-01-01-start', now=base_tests.NOW)
        return base, head

    def test_ris_alone_needs_no_key_costs_nothing_and_lists_license(self):
        fake = calls_of(answer(doc()))
        base, head = self.run_research(['ris'], fake)
        text = (base / head['path']).read_text(encoding='utf-8')
        meta = yaml.safe_load(text.split('---')[1])
        self.assertEqual((meta['provider'], meta['cost'], meta['sources']), ('ris', 0.0, 1))
        self.assertIn('Lizenz: CC BY 4.0', text)
        self.assertIn('Namensnennung: Rechtsinformationssystem des Bundes', text)
        self.assertIn('Stand: 2026-12-01', text)

    def test_query_never_contains_manuscript_text(self):
        fake = calls_of(answer(doc()))
        base, _ = self.run_research(['ris'], fake)
        manuscript = (base / 'chapters/ch-01-anfang/sections/sec-01-01-start.md').read_text(encoding='utf-8')
        sent = fake.calls[0][1]['Suchworte']
        self.assertTrue(sent)
        self.assertEqual(st.copied_phrase(sent, manuscript, 8), '')
        self.assertLessEqual(len(sent), research.MAX_QUERY)


if __name__ == '__main__':
    unittest.main()
