"""Q29 (#815): Plugin-Exporte (Art exports) und Plugin-Ansichten (Art views). Plugins entstehen im Test (lokal, kein Netz)."""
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
sys.path.insert(0, str(ROOT / 'tests'))
import plugins  # noqa: E402
import render_view  # noqa: E402
import test_plugin_pruefungen_auftraege as P  # noqa: E402

READ = "import json,sys\nd=json.load(sys.stdin)\n"
EXPORT_OK = READ + "print(json.dumps({'note': 'GPX fertig', 'files': [{'path': 'route.gpx', 'content': '<gpx/>'}, {'path': 'tage/tag1.geojson', 'content': '{}'}]}))\n"
EXPORT_EVIL = READ + "print(json.dumps({'files': [{'path': 'ok.txt', 'content': 'x'}, {'path': '../chapters/x.md', 'content': 'böse'}]}))\n"
EXPORT_ABS = READ + "print(json.dumps({'files': [{'path': '/tmp/x', 'content': 'x'}]}))\n"
EXPORT_BAD = "print('kein json')\n"
VIEW_OK = READ + ("print(json.dumps({'title': 'Revier ' + d['section'], 'items': [{'title': 'Ansteuerung', 'text': 'Von Süden.'}, "
                  "{'title': 'Liegeplatz', 'text': 'Am Steg.'}]}))\n")
VIEW_BAD = "import sys\nsys.exit(4)\n"


def make(base, view_script=VIEW_OK, layout=None):
    folder = P.make_plugin(base, kinds=['exports', 'views'], capabilities={'scripts': ['export', 'view']}, checks={}, jobs={},
                           exports={'gpx': {'script': 'exports/gpx.py', 'title': {'de': 'GPX', 'en': 'GPX'}},
                                    'evil': {'script': 'exports/evil.py'}, 'abs': {'script': 'exports/abs.py'}, 'bad': {'script': 'exports/bad.py'}},
                           views={'revier': {'script': 'views/revier.py', 'data': 'abschnitte/{section}.yml', **({'layout': layout} if layout else {})}})
    for rel, content in {'exports/gpx.py': EXPORT_OK, 'exports/evil.py': EXPORT_EVIL, 'exports/abs.py': EXPORT_ABS,
                         'exports/bad.py': EXPORT_BAD, 'views/revier.py': view_script}.items():
        (folder / rel).parent.mkdir(parents=True, exist_ok=True)
        (folder / rel).write_text(content, encoding='utf-8')
    return folder


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)


class FormatTest(Base):
    def test_valid_plugin_passes_check(self):
        self.assertEqual(plugins.check(make(self.base)), [])

    def test_capability_and_kind_required(self):
        folder = make(self.base)
        data = yaml.safe_load((folder / 'plugin.yml').read_text(encoding='utf-8'))
        data['capabilities'] = {'scripts': []}
        data['kinds'] = []
        (folder / 'plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')
        errors = plugins.check(folder)
        self.assertTrue(any('exports nur mit Art' in e for e in errors))
        self.assertTrue(any('views braucht capabilities.scripts' in e for e in errors))

    def test_missing_script_is_reported(self):
        folder = make(self.base)
        (folder / 'views/revier.py').unlink()
        self.assertTrue(any('views.revier.script' in e for e in plugins.check(folder)))


class ExportTest(Base):
    def test_files_land_in_export_dir_only(self):
        make(self.base)
        done = plugins.run_export(self.base, 'pruef/gpx')
        self.assertEqual(sorted(done['written']), ['exports/pruef/route.gpx', 'exports/pruef/tage/tag1.geojson'])
        self.assertEqual(done['note'], 'GPX fertig')
        self.assertEqual((self.base / 'exports/pruef/route.gpx').read_text(), '<gpx/>')

    def test_traversal_and_absolute_paths_write_nothing(self):
        make(self.base)
        for ref in ('pruef/evil', 'pruef/abs'):
            with self.assertRaises(ValueError):
                plugins.run_export(self.base, ref)
        self.assertFalse((self.base / 'exports').exists())
        self.assertFalse((self.base / 'chapters/x.md').exists())

    def test_unknown_disabled_and_broken(self):
        make(self.base)
        with self.assertRaises(ValueError):
            plugins.run_export(self.base, 'pruef/gibtsnicht')
        with self.assertRaises(ValueError):
            plugins.run_export(self.base, 'pruef/bad')

    def test_disabled_plugin_has_no_exports(self):
        make(self.base)
        cfg = self.base / 'ghostwriter.yml'
        config = yaml.safe_load(cfg.read_text(encoding='utf-8'))
        config['plugins'] = {}
        cfg.write_text(yaml.safe_dump(config, allow_unicode=True), encoding='utf-8')
        self.assertEqual(plugins.export_types(self.base), {})

    def test_cli(self):
        make(self.base)
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/plugins.py'), 'export', 'pruef/gpx', str(self.base)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('exports/pruef/route.gpx', r.stdout)


class ViewTest(Base):
    def section(self):
        return yaml.safe_load((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'))['structure']['chapters'][0]['sections'][0]['id']

    def carry(self, sid=None):
        path = self.base / 'plugins/pruef/abschnitte' / f'{sid or self.section()}.yml'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('stationen: []\n', encoding='utf-8')

    def test_only_with_data_of_the_plugin(self):
        make(self.base)
        self.assertIsNone(plugins.section_view(self.base, self.section()))
        self.carry()
        view = plugins.section_view(self.base, self.section())
        self.assertEqual((view['plugin'], view['layout'], [i['title'] for i in view['items']]), ('pruef', 'tabs', ['Ansteuerung', 'Liegeplatz']))
        self.assertIsNone(plugins.section_view(self.base, 'sec-99-99'))

    def test_failing_script_falls_back(self):
        make(self.base, view_script=VIEW_BAD)
        self.carry()
        self.assertIsNone(plugins.section_view(self.base, self.section()))

    def test_render_view_text_shows_plugin_view_else_normal(self):
        make(self.base, layout='tiles')
        argv = [str(self.base), 'section', '1.1', '--text', '--repo', 'o/r']
        normal = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), *argv], capture_output=True, text=True)
        self.assertEqual(normal.returncode, 0, normal.stderr)
        self.assertNotIn('Ansteuerung', normal.stdout)
        self.carry()
        shown = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), *argv], capture_output=True, text=True)
        self.assertEqual(shown.returncode, 0, shown.stderr)
        self.assertIn('**Ansteuerung**: Von Süden.', shown.stdout)
        self.assertIn('Plugin pruef', shown.stdout)
        self.assertIn('Schreiben erlaubt', shown.stdout)   # die normale Ansicht bleibt, Freigaben bleiben Kern-Aktionen


if __name__ == '__main__':
    unittest.main()
