"""#709 K4 (Q45): Treffer eines Recherchelaufs als Kandidaten (`sources.py propose --from-run`), Übernahme je Quelle nur mit Bestätigung,
Lizenz und Namensnennung aus dem Adapter (nur Attrappen, kein Netz)."""
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import research  # noqa: E402
import search_ris  # noqa: E402
import search_tools as st  # noqa: E402
import search_wiki  # noqa: E402
import sources  # noqa: E402
import test_research_suche as base_tests  # noqa: E402
from test_sources import make_book, run, tree  # noqa: E402

WIKI = {'title': 'Valletta', 'url': 'https://de.wikipedia.org/wiki/Valletta', 'snippet': 'Hauptstadt', 'date': '', 'kind': 'encyclopedia',
        'license': 'CC BY-SA 4.0', 'attribution': 'Wikipedia-Autoren, Artikel „Valletta“ (de.wikipedia.org)', 'version_date': '2026-11-01',
        'ids': {'wikidata': 'Q23800', 'revision': '99'}, 'origin': 'wikipedia'}
RIS = {'title': 'ABGB § 1295', 'url': 'https://www.ris.bka.gv.at/x.html', 'snippet': 'Gesetz', 'date': '', 'kind': 'norm', 'license': 'CC BY 4.0',
       'attribution': 'Rechtsinformationssystem des Bundes (RIS), Bundeskanzleramt Österreich', 'version_date': '2026-12-01',
       'ids': {'ris': 'NOR40012345', 'eli': 'https://www.ris.bka.gv.at/eli/x'}, 'origin': 'ris'}
WEB = {'title': 'Hafen von Valletta', 'url': 'https://a.example/hafen', 'snippet': 'x', 'date': '1957-05-01', 'kind': 'web', 'origin': 'tavily'}
NOLIC = {'title': 'Norm ohne Lizenz', 'url': 'https://b.example/n', 'kind': 'norm', 'origin': 'other'}


def write_run(base, hits, name='treffer-001.yml'):
    folder = base / 'chapters/ch-01-anfang/research/sec-01-01-start'
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_text(yaml.safe_dump({'run': 'run-001', 'date': '2026-12-01', 'query': 'Valletta', 'hits': hits}, allow_unicode=True),
                               encoding='utf-8')
    (folder / 'run-001.md').write_text('---\nid: run-001\n---\n', encoding='utf-8')
    return 'chapters/ch-01-anfang/research/sec-01-01-start/run-001.md'


class ProposeTest(unittest.TestCase):
    def test_candidates_proposed_nothing_becomes_a_source(self):
        tmp, base = make_book()
        with tmp:
            rel = write_run(base, [WIKI, RIS, WEB])
            code, out = run(base, 'propose', '--from-run', rel)
            self.assertEqual(code, 0, out)
            cands = yaml.safe_load((base / 'sources/eingang.yml').read_text(encoding='utf-8'))['candidates']
            self.assertEqual([(c['id'], c['status']) for c in cands], [('cand-0001', 'proposed'), ('cand-0002', 'proposed'), ('cand-0003', 'proposed')])
            self.assertEqual(cands[0]['hit']['license'], 'CC BY-SA 4.0')
            self.assertEqual(cands[0]['run'], 'chapters/ch-01-anfang/research/sec-01-01-start/treffer-001.yml')
            self.assertFalse((base / 'sources/sources.yml').exists())          # nie automatisch Quelle
            self.assertEqual(run(base, 'check')[0], 0)

    def test_again_adds_no_duplicates(self):
        tmp, base = make_book()
        with tmp:
            rel = write_run(base, [WIKI, WEB])
            run(base, 'propose', '--from-run', rel)
            code, out = run(base, 'propose', '--from-run', rel)
            self.assertEqual(code, 0)
            self.assertIn('Keine neuen Kandidaten', out)
            self.assertEqual(len(yaml.safe_load((base / 'sources/eingang.yml').read_text(encoding='utf-8'))['candidates']), 2)

    def test_existing_source_url_is_skipped(self):
        tmp, base = make_book([{'id': 'src-web-valletta', 'type': 'webpage', 'title': 'Valletta', 'URL': 'https://de.wikipedia.org/wiki/Valletta/',
                                'gw': {'kind': 'web'}}])
        with tmp:
            code, out = run(base, 'propose', '--from-run', write_run(base, [WIKI, WEB]))
            self.assertIn('schon vorhanden: Valletta', out)
            self.assertEqual(len(yaml.safe_load((base / 'sources/eingang.yml').read_text(encoding='utf-8'))['candidates']), 1)

    def test_run_without_hits_file_or_outside_the_book(self):
        tmp, base = make_book()
        with tmp:
            for arg in ('chapters/x/run-001.md', 'run-001.md', 'irgendwas.yml', '../run-001.md'):
                code, out = run(base, 'propose', '--from-run', arg)
                self.assertEqual(code, 1, arg)
            self.assertFalse((base / 'sources/eingang.yml').exists())


class AcceptTest(unittest.TestCase):
    def setup_book(self, hits):
        tmp, base = make_book()
        self.addCleanup(tmp.cleanup)
        run(base, 'propose', '--from-run', write_run(base, hits))
        return base

    def test_accept_needs_confirm(self):
        base = self.setup_book([WIKI])
        before = tree(base)
        code, out = run(base, 'accept', 'cand-0001')
        self.assertEqual(code, 1)
        self.assertIn('--confirm', out)
        self.assertEqual(tree(base), before)

    def test_accept_wikipedia_keeps_license_attribution_and_version(self):
        base = self.setup_book([WIKI])
        code, out = run(base, 'accept', 'cand-0001', '--confirm', '--short', 'valletta')
        self.assertEqual(code, 0, out)
        ref = yaml.safe_load((base / 'sources/sources.yml').read_text(encoding='utf-8'))['references'][0]
        self.assertEqual(ref['id'], 'src-web-valletta')
        self.assertEqual((ref['type'], ref['URL'], ref['container-title']), ('entry-encyclopedia', WIKI['url'], 'Wikipedia'))
        self.assertEqual(ref['gw'], {'kind': 'web', 'version_date': '2026-11-01', 'license': 'CC BY-SA 4.0', 'attribution': WIKI['attribution']})
        self.assertEqual(ref['accessed'], {'date-parts': [[2026, 12, 1]]})
        cand = yaml.safe_load((base / 'sources/eingang.yml').read_text(encoding='utf-8'))['candidates'][0]
        self.assertEqual((cand['status'], cand['src']), ('accepted', 'src-web-valletta'))
        self.assertEqual(run(base, 'check')[0], 0)
        self.assertEqual(run(base, 'accept', 'cand-0001', '--confirm')[0], 1)      # nicht zweimal

    def test_accept_norm_maps_to_legislation(self):
        base = self.setup_book([RIS])
        code, out = run(base, 'accept', 'cand-0001', '--confirm')
        self.assertEqual(code, 0, out)
        ref = yaml.safe_load((base / 'sources/sources.yml').read_text(encoding='utf-8'))['references'][0]
        self.assertEqual((ref['type'], ref['authority']), ('legislation', 'Republik Österreich'))
        self.assertEqual((ref['gw']['kind'], ref['gw']['eli'], ref['gw']['license'], ref['gw']['version_date']),
                         ('norm', 'https://www.ris.bka.gv.at/eli/x', 'CC BY 4.0', '2026-12-01'))
        self.assertTrue(ref['id'].startswith('src-norm-'))
        self.assertEqual(run(base, 'check')[0], 0)

    def test_norm_without_license_is_refused(self):
        base = self.setup_book([NOLIC])
        code, out = run(base, 'accept', 'cand-0001', '--confirm')
        self.assertEqual(code, 1)
        self.assertIn('Lizenz und Namensnennung', out)
        self.assertFalse((base / 'sources/sources.yml').exists())

    def test_reject_and_list(self):
        base = self.setup_book([WIKI, WEB])
        self.assertEqual(run(base, 'reject', 'cand-0002')[0], 0)
        code, out = run(base, 'eingang')
        self.assertIn('cand-0001 [proposed]', out)
        self.assertIn('cand-0002 [rejected]', out)
        self.assertEqual(run(base, 'accept', 'cand-0002', '--confirm')[0], 1)
        self.assertEqual(run(base, 'accept', 'cand-9999', '--confirm')[0], 1)


class RunSidecarTest(unittest.TestCase):
    def test_research_run_writes_hits_file_and_propose_reads_it(self):
        fake = mock.Mock(return_value={'query': {'pages': [{'pageid': 1, 'title': 'Valletta', 'index': 1, 'fullurl': 'https://de.wikipedia.org/wiki/Valletta',
                                                           'extract': 'Hauptstadt', 'revisions': [{'revid': 9, 'timestamp': '2026-11-01T00:00:00Z'}]}]}})
        ai = base_tests.with_ai(research={'search_tools': ['wikipedia']}, available=['wikipedia'])
        tmp, base = base_tests.book(ai)
        self.addCleanup(tmp.cleanup)
        clean = {k: v for k, v in os.environ.items() if not k.startswith(research.KEY_ENV)}
        with mock.patch.dict(os.environ, clean, clear=True), mock.patch.object(search_wiki, 'get_json', fake):
            head = research.run(base, 'sec-01-01-start', now=base_tests.NOW)
        self.assertTrue((base / head['path'].replace('run-', 'treffer-').replace('.md', '.yml')).is_file())
        code, out = run(base, 'propose', '--from-run', head['path'])
        self.assertEqual(code, 0, out)
        cand = yaml.safe_load((base / 'sources/eingang.yml').read_text(encoding='utf-8'))['candidates'][0]
        self.assertEqual((cand['hit']['origin'], cand['hit']['license']), ('wikipedia', 'CC BY-SA 4.0'))
        self.assertEqual(run(base, 'accept', cand['id'], '--confirm')[0], 0)


if __name__ == '__main__':
    unittest.main()
