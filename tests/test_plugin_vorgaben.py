"""Q30 (#816): Plugin-Vorgaben je Buchtyp, Vorschläge beim Anlegen und beim Buchtyp-Wechsel, Einstellungen-Ansicht."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import plugins  # noqa: E402
import settings_overview as so  # noqa: E402


def names(items):
    return [i['name'] for i in items]


class SuggestTest(unittest.TestCase):
    def test_manifest_has_the_agreed_defaults(self):
        base, types = plugins.default_rules()
        self.assertEqual(base, ['leserunde', 'veroeffentlichen'])
        self.assertEqual(sorted(types), ['erinnerung', 'figuren', 'guide'])
        self.assertNotIn('film', base + list(types))

    def test_base_for_every_type(self):
        self.assertEqual(names(plugins.suggest('')), ['leserunde', 'veroeffentlichen'])
        self.assertEqual(names(plugins.suggest('Sachbuch')), ['leserunde', 'veroeffentlichen'])

    def test_type_adds_plugins(self):
        self.assertEqual(names(plugins.suggest('Roman')), ['leserunde', 'veroeffentlichen', 'figuren'])
        self.assertEqual(names(plugins.suggest('Historischer ROMAN')), ['leserunde', 'veroeffentlichen', 'figuren'])
        self.assertEqual(names(plugins.suggest('Erfahrungsbericht')), ['leserunde', 'veroeffentlichen', 'erinnerung'])
        self.assertEqual(names(plugins.suggest('Revierführer Adria')), ['leserunde', 'veroeffentlichen', 'guide'])
        s = plugins.suggest('Kinderbuch')[-1]
        self.assertEqual((s['name'], s['reason'], s['book_type']), ('figuren', 'book_type', 'Kinderbuch'))

    def test_missing_manifest_gives_no_defaults(self):
        self.assertEqual(plugins.suggest('Roman', ROOT / 'gibt-es-nicht.yml'), [])

    def test_cli_suggests_and_changes_nothing(self):
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/plugins.py'), 'suggest', '--book-type', 'Roman', '--json'],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(names(json.loads(r.stdout)['suggested']), ['leserunde', 'veroeffentlichen', 'figuren'])


class BookTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        self.config = yaml.safe_load((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'))

    def test_type_change_only_suggests(self):
        self.config['project']['book_type'] = 'Roman'
        self.config['plugins'] = {'figuren': {}, 'leserunde': {}}
        hints = plugins.type_change_hints(self.base, self.config, 'Revierführer')
        self.assertEqual(hints, {'enable': ['guide', 'veroeffentlichen'], 'disable': ['figuren']})

    def test_plugin_with_own_data_is_never_suggested_for_disabling(self):
        self.config['project']['book_type'] = 'Roman'
        self.config['plugins'] = {'figuren': {}}
        (self.base / 'plugins/figuren').mkdir(parents=True)
        (self.base / 'plugins/figuren/daten.yml').write_text('a: 1\n', encoding='utf-8')
        self.assertEqual(plugins.type_change_hints(self.base, self.config, 'Sachbuch')['disable'], [])
        self.assertEqual((self.base / 'plugins/figuren/daten.yml').read_text(), 'a: 1\n')   # Daten bleiben

    def test_existing_book_gets_nothing_enabled(self):
        self.config['project']['book_type'] = 'Roman'
        self.config.pop('plugins', None)
        rows = {r['name']: r for r in plugins.plugin_rows(self.base, self.config)}
        self.assertTrue(rows and not any(r['enabled'] for r in rows.values()))
        self.assertEqual((rows['figuren']['origin'], rows['figuren']['reason']), ('default', 'book_type'))

    def test_settings_view_shows_value_and_origin(self):
        self.config['project']['book_type'] = 'Roman'
        self.config['plugins'] = {'film': {}}
        rows = {r['key']: r for r in so.plugin_setting_rows(self.base, self.config)}
        self.assertEqual((rows['plugins.film']['value'], rows['plugins.film']['origin']), (True, 'book'))
        self.assertEqual((rows['plugins.figuren']['value'], rows['plugins.figuren']['origin']), (False, 'default'))
        self.assertEqual(rows['plugins.figuren']['description'], 'Vorgabe für Buchtyp Roman')
        self.assertEqual(rows['plugins.leserunde']['description'], 'Vorgabe für jedes neue Buch')
        text = so.markdown(self.base, self.config, {}, 'plugins')
        self.assertIn('`plugins.figuren` Vorgabe für Buchtyp Roman', text)
        self.assertIn('#### Plugins', text)
        english = so.markdown(self.base, self.config, {}, 'plugins', 'en')
        self.assertIn('Default for book type Roman', english)


if __name__ == '__main__':
    unittest.main()
