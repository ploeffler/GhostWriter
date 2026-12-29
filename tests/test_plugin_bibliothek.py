"""Bibliotheksweite Plugins (#1579, Stufe 1): Einschaltstelle in assistant.yml, Leser mit Mindestversionsprüfung, Befehl `plugins.py library`."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import assistant  # noqa: E402
import plugins  # noqa: E402

CORE = '1.9.29'
SCHEMA = json.loads((ROOT / 'schemas' / 'assistant.schema.json').read_text(encoding='utf-8'))


def plugin_yml(name='sammelband', level='library', ghostwriter='>=1.9.29', version='0.1.1'):
    data = {'name': name, 'title': {'de': 'Sammelband', 'en': 'Collection'},
            'description': {'de': 'Sammelbände aus Kapiteln mehrerer Bücher', 'en': 'Collections from chapters of several books'},
            'version': version, 'ghostwriter': ghostwriter, 'kinds': ['instructions', 'data']}
    if level:
        data['level'] = level
        data['data_levels'] = ['library']
    return data


class Bibliothek:
    """Wegwerf-Bibliothek: Standard-Branch ohne Kapitel, Profil `assistant.yml`, eingespieltes Plugin unter .ghostwriter/plugins/."""

    def __init__(self, tmp):
        self.d = Path(tmp) / 'bibliothek'
        self.d.mkdir()
        self.manifest('1.9.29')
        self.write('ghostwriter.yml', 'title: Bibliothek\n')

    def write(self, rel, text):
        path = self.d / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')
        return path

    def manifest(self, version):
        self.write('ghostwriter-manifest.yml', f'name: GhostWriter\nversion: {version}\n')

    def profil(self, plugins_section):
        data = {'format': 1, 'repo': 'ploeffler/bibliothek', 'skill': 'peter-auf-bibliothek', 'plugins': plugins_section}
        return self.write('assistant.yml', yaml.safe_dump(data, allow_unicode=True, sort_keys=False))

    def install(self, name='sammelband', **kwargs):
        base = Path('.ghostwriter') / 'plugins' / name
        self.write(str(base / 'plugin.yml'), yaml.safe_dump(plugin_yml(name, **kwargs), allow_unicode=True, sort_keys=False))
        for rel in ('ANLEITUNG.md', 'README.md', 'README.en.md'):
            self.write(str(base / rel), f'# {name}\n')


class LeserTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.lib = Bibliothek(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_ohne_profil_keine_eintraege(self):
        self.assertEqual(plugins.library_entries(self.lib.d), {})
        self.assertEqual(plugins.library_status(self.lib.d, CORE), [])
        self.assertEqual(plugins.library_enabled(self.lib.d, CORE), [])

    def test_eingeschaltetes_bibliotheksweites_plugin(self):
        self.lib.profil({'sammelband': {'enabled': True}})
        self.lib.install()
        self.assertEqual(plugins.library_entries(self.lib.d), {'sammelband': {'enabled': True}})
        states = plugins.library_status(self.lib.d, CORE)
        self.assertEqual([(s['name'], s['state'], s['version'], s['errors']) for s in states],
                         [('sammelband', 'ok', '0.1.1', [])])
        self.assertEqual(plugins.library_enabled(self.lib.d, CORE), [{'name': 'sammelband', 'version': '0.1.1'}])

    def test_aus_ist_ein_vorbereiteter_eintrag(self):
        self.lib.profil({'sammelband': {'enabled': False}, 'sammelband-zwei': {}})
        self.lib.install()
        self.lib.install('sammelband-zwei')
        self.assertEqual([(s['name'], s['state']) for s in plugins.library_status(self.lib.d, CORE)],
                         [('sammelband', 'aus'), ('sammelband-zwei', 'aus')])
        self.assertEqual(plugins.library_enabled(self.lib.d, CORE), [])

    def test_nicht_eingespielt_ist_ein_fehler_mit_hinweis(self):
        self.lib.profil({'sammelband': {'enabled': True}})
        (state,) = plugins.library_status(self.lib.d, CORE)
        self.assertEqual(state['state'], 'fehlt')
        self.assertIn('.ghostwriter/plugins/sammelband', state['errors'][0])

    def test_plugin_je_buch_ist_im_profil_nicht_erlaubt(self):
        self.lib.profil({'figuren': {'enabled': True}})
        self.lib.install('figuren', level=None)
        (state,) = plugins.library_status(self.lib.d, CORE)
        self.assertEqual(state['state'], 'fehlerhaft')
        self.assertIn('level „book“', state['errors'][0])
        self.assertEqual(plugins.library_enabled(self.lib.d, CORE), [])

    def test_kernversion_zu_alt_wird_gemeldet(self):
        self.lib.profil({'sammelband': {'enabled': True}})
        self.lib.install(ghostwriter='>=9.9')
        (state,) = plugins.library_status(self.lib.d, CORE)
        self.assertEqual(state['state'], 'fehlerhaft')
        self.assertTrue(any('Kernversion zu alt' in e for e in state['errors']), state['errors'])

    def test_ungueltiger_name_baut_keinen_pfad(self):
        self.lib.profil({'../fremd': {'enabled': True}, 'Gross': {'enabled': True}})
        states = plugins.library_status(self.lib.d, CORE)
        self.assertEqual([s['state'] for s in states], ['fehlerhaft', 'fehlerhaft'])
        self.assertTrue(all('ungültiger Plugin-Name' in s['errors'][0] for s in states))

    def test_kaputte_plugin_yml_bleibt_fehlerhaft(self):
        self.lib.profil({'sammelband': {'enabled': True}})
        base = Path('.ghostwriter') / 'plugins' / 'sammelband'
        self.lib.write(str(base / 'plugin.yml'), 'name: [unclosed\n')
        (state,) = plugins.library_status(self.lib.d, CORE)
        self.assertEqual(state['state'], 'fehlerhaft')
        self.assertTrue(state['errors'])

    def test_kernversion_aus_dem_ordner(self):
        self.lib.manifest('1.9.28')            # ohne --core-version gilt das Manifest des Ordners
        self.lib.profil({'sammelband': {'enabled': True}})
        self.lib.install()
        (state,) = plugins.library_status(self.lib.d)
        self.assertEqual(state['state'], 'fehlerhaft')
        self.assertTrue(any('Kernversion zu alt' in e for e in state['errors']), state['errors'])


class SchemaTest(unittest.TestCase):
    """assistant.yml nimmt den Abschnitt an; ein Tippfehler im Eintrag fällt auf, statt still zu wirken."""

    def profil(self, plugins_section):
        return {'format': 1, 'repo': 'ploeffler/bibliothek', 'skill': 'peter-auf-bibliothek', 'plugins': plugins_section}

    def test_abschnitt_ist_erlaubt(self):
        self.assertEqual(assistant.errors(self.profil({'sammelband': {'enabled': True}})), [])
        self.assertEqual(assistant.errors(self.profil({})), [])

    def test_unbekanntes_feld_im_eintrag_ist_ein_fehler(self):
        errors = assistant.errors(self.profil({'sammelband': {'enabled': True, 'ansicht': 'regal'}}))
        self.assertTrue(any('ansicht' in e for e in errors), errors)

    def test_enabled_muss_wahr_oder_falsch_sein(self):
        errors = assistant.errors(self.profil({'sammelband': {'enabled': 'ja'}}))
        self.assertTrue(any(e.startswith('plugins/sammelband/enabled') for e in errors), errors)

    def test_schema_kennt_nur_diesen_neuen_abschnitt(self):
        self.assertEqual(sorted(SCHEMA['properties']['plugins']['additionalProperties']['properties']), ['config', 'enabled'])


class BefehlTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.lib = Bibliothek(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def run_cli(self, *extra):
        return subprocess.run([sys.executable, str(ROOT / 'scripts/plugins.py'), 'library', str(self.lib.d), *extra],
                              capture_output=True, text=True, timeout=120)

    def test_gruener_lauf_mit_json(self):
        self.lib.profil({'sammelband': {'enabled': True}})
        self.lib.install()
        out = self.run_cli('--json')
        self.assertEqual(out.returncode, 0, out.stderr)
        data = json.loads(out.stdout)
        self.assertEqual(data['errors'], [])
        self.assertEqual([(p['name'], p['state']) for p in data['plugins']], [('sammelband', 'ok')])

    def test_textausgabe_nennt_den_zustand(self):
        self.lib.profil({'sammelband': {'enabled': True}, 'figuren': {'enabled': False}})
        self.lib.install()
        out = self.run_cli()
        self.assertIn('sammelband 0.1.1: eingeschaltet', out.stdout)
        self.assertIn('figuren: aus', out.stdout)
        self.assertEqual(out.returncode, 0, out.stderr)

    def test_fehler_ergeben_rueckgabewert_eins(self):
        self.lib.profil({'sammelband': {'enabled': True}})
        out = self.run_cli()
        self.assertEqual(out.returncode, 1)
        self.assertIn('nicht eingespielt', out.stdout)
        self.assertIn('sammelband: nicht eingespielt', out.stderr)

    def test_leere_bibliothek_meldet_es(self):
        out = self.run_cli()
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn('Keine bibliotheksweiten Plugins eingetragen', out.stdout)


if __name__ == '__main__':
    unittest.main()
