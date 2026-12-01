"""Q50 (#797): Modellrecherche ohne KI – Abgleich von providers.yml mit öffentlichen Katalogen (scripts/model_watch.py). Kein Netz."""
import datetime
import re
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import model_watch as mw  # noqa: E402

TODAY = datetime.date(2026, 12, 1)
PROVIDERS = '''# Kopf
model_defaults:
  anthropic:
    research: {model: claude-sonnet-5-5, checked_at: "2026-11-25"}
  openai:
    research: {model: gpt-6.1-sol, checked_at: "2026-11-26", retire_at: "2027-06-01"}
prices:
  anthropic:
    claude-sonnet-5-5: {currency: USD, input_per_mtok: 2, output_per_mtok: 10, search_per_1k: 10, source: "https://example.org/a", checked_at: "2026-11-26"}   # Kommentar bleibt
    claude-opus-5-5: {currency: USD, input_per_mtok: 4, output_per_mtok: 20, checked_at: "2026-11-26"}
  openai:
    gpt-6.1-sol: {currency: USD, input_per_mtok: 2, output_per_mtok: 10, checked_at: "2026-11-26"}
  fal:
    fal-ai/x: {currency: USD, unit: Video, per_output: 0.1}

special:
  - id: chat
'''


def catalogs(sonnet_in=2.0, sonnet_out=10.0, litellm_in=None, openai_retire=None, dev_in=None):
    """Drei Kataloge mit demselben Modell; Preise je Token bzw. je 1 Mio. Tokens wie in den Quellen."""
    lit_in = sonnet_in if litellm_in is None else litellm_in
    return {
        'openrouter': {'data': [{'id': 'anthropic/claude-sonnet-5-5', 'pricing': {'prompt': str(sonnet_in / 1e6), 'completion': str(sonnet_out / 1e6)}},
                                {'id': 'anthropic/claude-opus-5-5', 'pricing': {'prompt': '0.000004', 'completion': '0.00002'}}]},
        'litellm': {'claude-sonnet-5-5': {'input_cost_per_token': lit_in / 1e6, 'output_cost_per_token': sonnet_out / 1e6},
                    'claude-opus-5-5': {'input_cost_per_token': 4e-6, 'output_cost_per_token': 20e-6},
                    'gpt-6.1-sol': {'input_cost_per_token': 2e-6, 'output_cost_per_token': 10e-6, 'deprecation_date': openai_retire}},
        'models.dev': {'anthropic': {'models': {'claude-sonnet-5-5': {'cost': {'input': sonnet_in if dev_in is None else dev_in, 'output': sonnet_out}},
                                                'claude-opus-5-5': {'cost': {'input': 4, 'output': 20}}}},
                       'openai': {'models': {'gpt-6.1-sol': {'cost': {'input': 2, 'output': 10}}}}},
    }


class WatchCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / 'providers.yml').write_text(PROVIDERS, encoding='utf-8')

    def run_watch(self, cats, apply=False):
        by_url = {mw.SOURCES[k]: v for k, v in cats.items()}

        def fetch(url):
            if by_url.get(url) is None:
                raise OSError('nicht erreichbar')
            return by_url[url]
        return mw.run(self.root, apply, TODAY, fetch)

    def text(self):
        return (self.root / 'providers.yml').read_text(encoding='utf-8')


class TestCompare(WatchCase):
    def test_keine_abweichung(self):
        r = self.run_watch(catalogs(), apply=True)
        self.assertEqual((r['changed'], r['deviations'], r['urgent']), (0, False, []))
        self.assertIn('Keine Abweichungen', r['text'])
        self.assertEqual(self.text(), PROVIDERS)

    def test_belegter_preis_wird_geschrieben_kommentare_und_datum_bleiben(self):
        r = self.run_watch(catalogs(sonnet_in=3.0), apply=True)
        self.assertEqual(r['changed'], 1)
        text = self.text()
        self.assertIn('claude-sonnet-5-5: {currency: USD, input_per_mtok: 3, output_per_mtok: 10', text)
        self.assertIn('checked_at: "2026-11-26"}   # Kommentar bleibt', text)
        self.assertIn('# Kopf', text)
        self.assertEqual(yaml.safe_load(text)['prices']['anthropic']['claude-opus-5-5']['input_per_mtok'], 4)
        self.assertIn('von mindestens zwei Katalogen belegt', r['text'])
        self.assertIn('**3**', r['text'])
        self.assertIn('https://example.org/a', r['text'])

    def test_ohne_apply_bleibt_die_datei(self):
        r = self.run_watch(catalogs(sonnet_in=3.0))
        self.assertEqual(r['changed'], 0)
        self.assertEqual(self.text(), PROVIDERS)
        self.assertTrue(r['deviations'])

    def test_ein_katalog_allein_aendert_nichts(self):
        r = self.run_watch(catalogs(sonnet_in=2.0, dev_in=5.0), apply=True)   # nur models.dev weicht ab
        self.assertEqual(r['changed'], 0)
        self.assertEqual(self.text(), PROVIDERS)
        self.assertIn('nur ein Katalog oder widersprüchlich', r['text'])
        self.assertEqual(r['urgent'], [])

    def test_widerspruechliche_kataloge_sind_dringlich(self):
        r = self.run_watch(catalogs(sonnet_in=3.0, litellm_in=4.0, dev_in=5.0), apply=True)
        self.assertEqual(r['changed'], 0)
        self.assertTrue(any('widersprechen sich' in x for x in r['urgent']))

    def test_toleranz_ein_prozent(self):
        r = self.run_watch(catalogs(sonnet_in=2.01), apply=True)
        self.assertEqual((r['changed'], r['deviations']), (0, False))

    def test_abschaltung_unter_90_tagen_ist_dringlich_ohne_aenderung(self):
        r = self.run_watch(catalogs(openai_retire='2027-01-15'), apply=True)
        self.assertEqual(r['changed'], 0)
        self.assertEqual(len(r['urgent']), 1)
        self.assertIn('gpt-6.1-sol', r['urgent'][0])
        self.assertIn('2027-01-15', r['text'])
        self.assertIn('retire_at', r['text'])
        self.assertEqual(self.text(), PROVIDERS)   # nie ein Vorgabemodell oder Datum umstellen

    def test_abschaltung_weit_weg_nur_im_bericht(self):
        r = self.run_watch(catalogs(openai_retire='2028-01-01'))
        self.assertEqual(r['urgent'], [])
        self.assertTrue(r['retire'])

    def test_fehlender_katalog_stoppt_nicht(self):
        cats = catalogs(sonnet_in=3.0)
        cats['models.dev'] = None
        r = self.run_watch(cats, apply=True)
        self.assertFalse(r['sources']['models.dev'])
        self.assertEqual(r['changed'], 1)   # die zwei übrigen Kataloge nennen 3: belegt
        self.assertIn('nicht erreichbar', r['text'])
        cats = catalogs(sonnet_in=3.0)
        cats['models.dev'] = cats['litellm'] = None
        r = self.run_watch(cats, apply=True)
        self.assertEqual(r['changed'], 0)   # ein Katalog allein belegt nichts

    def test_modell_in_keinem_katalog(self):
        cats = {k: {} if k != 'openrouter' else {'data': []} for k in mw.SOURCES}
        r = self.run_watch(cats)
        models = {m['model'] for m in r['missing']}
        self.assertIn('claude-sonnet-5-5', models)
        self.assertNotIn('fal-ai/x', models)   # Medienmodelle werden nicht verglichen

    def test_nur_standardpreise_in_usd(self):
        self.assertEqual(self.run_watch(catalogs())['prices'], [])

    def test_lookup_formate(self):
        c = catalogs()
        self.assertAlmostEqual(mw.lookup('openrouter', c['openrouter'], 'anthropic', 'claude-sonnet-5-5')['input'], 2.0)
        self.assertAlmostEqual(mw.lookup('litellm', c['litellm'], 'anthropic', 'claude-sonnet-5-5')['output'], 10.0)
        self.assertEqual(mw.lookup('models.dev', c['models.dev'], 'anthropic', 'claude-sonnet-5-5')['input'], 2)
        self.assertIsNone(mw.lookup('models.dev', c['models.dev'], 'anthropic', 'gibt-es-nicht'))
        # OpenRouter als Anbieter: Modell-ID ohne Anbieter-Präfix zusätzlich
        self.assertIsNotNone(mw.lookup('openrouter', c['openrouter'], 'openrouter', 'anthropic/claude-sonnet-5-5'))


class TestRepo(unittest.TestCase):
    def test_echte_providers_yml_wird_gelesen_ohne_netz(self):
        def fetch(url):
            raise OSError('kein Netz')
        r = mw.run(ROOT, False, TODAY, fetch)
        self.assertFalse(any(r['sources'].values()))
        self.assertEqual(r['changed'], 0)

    def test_workflow_nur_im_hauptrepo_nie_merge(self):
        text = (ROOT / '.github/workflows/model-watch.yml').read_text(encoding='utf-8')
        wf = yaml.safe_load(text)
        job = wf['jobs']['watch']
        self.assertEqual(job['if'], "github.repository == 'ploeffler/GhostWriter'")
        on = wf.get('on') or wf.get(True)
        self.assertIn('workflow_dispatch', on)
        self.assertEqual(on['schedule'][0]['cron'].split()[2], '1,15')
        code = '\n'.join(l for l in text.splitlines() if not l.lstrip().startswith('#'))
        self.assertNotRegex(code, r'(?i)auto-ok|merge_method|/merge|auto_merge')
        self.assertIn('fehler:modell', text)
        self.assertNotIn('--apply-model', text)


if __name__ == '__main__':
    unittest.main()
