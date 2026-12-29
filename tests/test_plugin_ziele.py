"""Ziele bibliotheksweiter Plugins (#1329, Q586): Anmeldung in der plugin.yml, Einstellungen je Ziel, Ausführung mit
Probelauf und Veröffentlichen, eigener Stand je Ziel und ein Ziel, das die anderen nie blockiert."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import plugins  # noqa: E402

CORE = '2.2.0'
ZIEL_SKRIPT = '''import json, os, pathlib, sys
payload = json.load(sys.stdin)
log = pathlib.Path(payload['library']) / 'lauf.json'
log.write_text(json.dumps(payload, ensure_ascii=False), encoding='utf-8')
secrets = sorted(n for n in ('SITE_TOKEN', 'SITE_DEPLOY_KEY', 'FREMD') if os.environ.get(n))
state = payload['config'].get('state') or 'ok'
print(json.dumps({'state': state, 'message': 'Ziel %s %s' % (payload['target'], 'veröffentlicht' if payload['apply'] else 'geprüft'),
                  'steps': [{'name': 'Prüfung', 'state': 'ok', 'message': ';'.join(secrets)}]}))
'''


class Bibliothek:
    def __init__(self, tmp):
        self.d = Path(tmp) / 'bibliothek'
        self.d.mkdir()
        self.write('ghostwriter-manifest.yml', f'name: GhostWriter\nversion: {CORE}\n')
        self.write('ghostwriter.yml', 'title: Bibliothek\n')

    def write(self, rel, text):
        path = self.d / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')
        return path

    def profil(self, entry):
        data = {'format': 1, 'repo': 'ploeffler/bibliothek', 'skill': 'peter-auf-bibliothek',
                'plugins': {'publish': entry}}
        return self.write('assistant.yml', yaml.safe_dump(data, allow_unicode=True, sort_keys=False))

    def install(self, name='publish'):
        base = Path('.ghostwriter') / 'plugins' / name
        data = {
            'name': name, 'title': {'de': 'Veröffentlichen', 'en': 'Publish'}, 'description': {'de': 'x', 'en': 'x'},
            'version': '0.1.0', 'ghostwriter': '>=2.2.0', 'level': 'library', 'kinds': ['instructions', 'data'],
            'data_levels': ['library'], 'secrets': ['SITE_TOKEN', 'SITE_DEPLOY_KEY'],
            'capabilities': {'scripts': ['target']},
            'targets': {
                'eins': {'title': {'de': 'Ziel eins', 'en': 'Target one'}, 'script': 'targets/eins.py',
                         'secrets': ['SITE_TOKEN'],
                         'fields': {'type': 'object', 'additionalProperties': False,
                                    'properties': {'adresse': {'type': 'string'}, 'state': {'enum': ['ok', 'warnung']}}}},
                'zwei': {'title': {'de': 'Ziel zwei', 'en': 'Target two'}, 'script': 'targets/zwei.py'},
            },
        }
        self.write(str(base / 'plugin.yml'), yaml.safe_dump(data, allow_unicode=True, sort_keys=False))
        for rel in ('ANLEITUNG.md', 'README.md', 'README.en.md'):
            self.write(str(base / rel), '# publish\n')
        self.write(str(base / 'targets' / 'eins.py'), ZIEL_SKRIPT)
        self.write(str(base / 'targets' / 'zwei.py'), ZIEL_SKRIPT)
        return base


class ZieleTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.lib = Bibliothek(self.tmp.name)
        self.profil = {'enabled': True, 'config': {'targets': {
            'eins': {'enabled': True, 'adresse': 'o/pages'},
            'zwei': {'enabled': True}}}}
        self.lib.profil(self.profil)
        self.base = self.lib.install()
        self.lauf = self.lib.d / 'lauf.json'

    def tearDown(self):
        self.tmp.cleanup()

    def test_ziele_werden_gelistet_und_ohne_lauf_grau(self):
        items = plugins.library_targets(self.lib.d, CORE)
        self.assertEqual([(t['plugin'], t['name'], t['enabled'], t['state']) for t in items],
                         [('publish', 'eins', True, 'unbekannt'), ('publish', 'zwei', True, 'unbekannt')])
        self.assertEqual(items[0]['config'], {'adresse': 'o/pages'})
        self.assertEqual(items[0]['secrets'], ['SITE_TOKEN'])

    def test_abgeschaltetes_ziel_bleibt_aus(self):
        self.profil['config']['targets']['zwei'] = {'enabled': False}
        self.lib.profil(self.profil)
        self.assertEqual([(t['name'], t['enabled'], t['state']) for t in plugins.library_targets(self.lib.d, CORE)],
                         [('eins', True, 'unbekannt'), ('zwei', False, 'aus')])

    def test_falsche_einstellung_wird_gemeldet(self):
        self.profil['config']['targets']['eins'] = {'enabled': True, 'adresse': 7}
        self.lib.profil(self.profil)
        (state,) = plugins.library_status(self.lib.d, CORE)
        self.assertEqual(state['state'], 'fehlerhaft')
        self.assertTrue(any('targets.eins.adresse' in e for e in state['errors']), state['errors'])

    def test_unbekanntes_ziel_in_den_einstellungen_wird_gemeldet(self):
        self.profil['config']['targets'] = {'drei': {'enabled': True}}
        self.lib.profil(self.profil)
        (state,) = plugins.library_status(self.lib.d, CORE)
        self.assertTrue(any('targets.drei' in e and 'nicht an' in e for e in state['errors']), state['errors'])

    def test_probelauf_ohne_apply_und_mit_stand_je_ziel(self):
        result = plugins.library_run(self.lib.d, 'publish', core=CORE)
        self.assertEqual([(r['target'], r['state'], r['dry_run']) for r in result['targets']],
                         [('eins', 'ok', True), ('zwei', 'ok', True)])
        payload = json.loads(self.lauf.read_text(encoding='utf-8'))
        self.assertEqual((payload['target'], payload['apply'], payload['plugin']), ('zwei', False, 'publish'))
        saved = yaml.safe_load((self.lib.d / 'plugins' / 'publish' / 'status.yml').read_text(encoding='utf-8'))
        self.assertEqual(sorted(saved['targets']), ['eins', 'zwei'])
        self.assertTrue(saved['targets']['eins']['dry_run'])
        self.assertEqual([(t['name'], t['state'], t['dry_run']) for t in plugins.library_targets(self.lib.d, CORE)],
                         [('eins', 'ok', True), ('zwei', 'ok', True)])

    def test_veroeffentlichen_gibt_apply_weiter(self):
        plugins.library_run(self.lib.d, 'publish', target='eins', apply=True, core=CORE)
        payload = json.loads(self.lauf.read_text(encoding='utf-8'))
        self.assertTrue(payload['apply'])
        self.assertEqual(payload['config'], {'adresse': 'o/pages'})

    def test_nur_das_gemeldete_secret_geht_mit(self):
        import os
        alt = {name: os.environ.get(name) for name in ('SITE_TOKEN', 'SITE_DEPLOY_KEY', 'FREMD')}
        os.environ.update({'SITE_TOKEN': 'x', 'SITE_DEPLOY_KEY': 'y', 'FREMD': 'z'})
        try:
            result = plugins.library_run(self.lib.d, 'publish', target='eins', core=CORE)
            self.assertEqual(result['targets'][0]['steps'][0]['message'], 'SITE_TOKEN')
            result = plugins.library_run(self.lib.d, 'publish', target='zwei', core=CORE)
            self.assertEqual(result['targets'][0]['steps'][0]['message'], 'SITE_DEPLOY_KEY;SITE_TOKEN')
        finally:
            for name, value in alt.items():
                if value is None:
                    os.environ.pop(name, None)
                else:
                    os.environ[name] = value

    def test_ein_ziel_blockiert_die_anderen_nicht(self):
        self.lib.write('.ghostwriter/plugins/publish/targets/zwei.py', 'import sys\nsys.exit(1)\n')
        result = plugins.library_run(self.lib.d, 'publish', core=CORE)
        self.assertEqual([(r['target'], r['state']) for r in result['targets']], [('eins', 'ok'), ('zwei', 'fehler')])
        saved = yaml.safe_load((self.lib.d / 'plugins' / 'publish' / 'status.yml').read_text(encoding='utf-8'))
        self.assertEqual(saved['targets']['zwei']['state'], 'fehler')

    def test_gelbes_ziel_bleibt_gelb(self):
        self.profil['config']['targets']['eins']['state'] = 'warnung'
        self.lib.profil(self.profil)
        result = plugins.library_run(self.lib.d, 'publish', target='eins', core=CORE)
        self.assertEqual(result['targets'][0]['state'], 'warnung')

    def test_ziel_ohne_brauchbare_ausgabe_ist_rot(self):
        self.lib.write('.ghostwriter/plugins/publish/targets/eins.py', 'print("kein JSON")\n')
        result = plugins.library_run(self.lib.d, 'publish', target='eins', core=CORE)
        self.assertEqual(result['targets'][0]['state'], 'fehler')
        self.assertEqual(result['targets'][0]['message'].count('SITE_TOKEN'), 0)

    def test_unbekanntes_ziel_ist_ein_fehler(self):
        with self.assertRaises(ValueError) as error:
            plugins.library_run(self.lib.d, 'publish', target='drei', core=CORE)
        self.assertIn('drei', str(error.exception))

    def test_abgeschaltetes_plugin_ist_ein_fehler(self):
        self.lib.profil({'enabled': False})
        with self.assertRaises(ValueError):
            plugins.library_run(self.lib.d, 'publish', core=CORE)

    def test_ohne_eingeschaltetes_ziel_laeuft_nichts(self):
        self.profil['config']['targets'] = {'eins': {'enabled': False}, 'zwei': {'enabled': False}}
        self.lib.profil(self.profil)
        self.assertEqual(plugins.library_run(self.lib.d, 'publish', core=CORE)['targets'], [])


class BefehlTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.lib = Bibliothek(self.tmp.name)
        self.lib.profil({'enabled': True, 'config': {'targets': {'eins': {'enabled': True, 'adresse': 'o/pages'}}}})
        self.lib.install()

    def tearDown(self):
        self.tmp.cleanup()

    def run_cli(self, *args):
        return subprocess.run([sys.executable, str(ROOT / 'scripts/plugins.py'), *args], capture_output=True, text=True,
                              timeout=120)

    def test_library_json_nennt_die_ziele(self):
        out = self.run_cli('library', str(self.lib.d), '--json')
        self.assertEqual(out.returncode, 0, out.stderr)
        data = json.loads(out.stdout)
        self.assertEqual([(t['name'], t['state'], t['enabled']) for t in data['targets']],
                         [('eins', 'unbekannt', True), ('zwei', 'aus', False)])

    def test_library_text_nennt_das_ziel(self):
        out = self.run_cli('library', str(self.lib.d))
        self.assertIn('Ziel eins', out.stdout)
        self.assertIn('noch kein Lauf', out.stdout)

    def test_library_run_json_und_probelauf(self):
        out = self.run_cli('library-run', 'publish', str(self.lib.d), '--json')
        self.assertEqual(out.returncode, 0, out.stderr)
        data = json.loads(out.stdout)
        self.assertEqual([(t['target'], t['state'], t['dry_run']) for t in data['targets']], [('eins', 'ok', True)])

    def test_library_run_text_meldet_fehler_rot(self):
        self.lib.write('.ghostwriter/plugins/publish/targets/eins.py', 'import sys\nsys.exit(2)\n')
        out = self.run_cli('library-run', 'publish', str(self.lib.d))
        self.assertEqual(out.returncode, 1)
        self.assertIn('Ziel eins: rot', out.stdout)


if __name__ == '__main__':
    unittest.main()
