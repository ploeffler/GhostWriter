"""#812 / P8 (A14, M0): Vorbereitung des Umzugs von Figuren, Anekdoten, Material und Colorieren in Plugins – Fixtures, Erkennung der Nutzung,
Update lässt die Daten unangetastet. Nur lesend am Programm: keine Änderung an Kern-Skripten; alles mit lokalen Attrappen, kein Netz."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import jsonschema  # noqa: E402
import migration_fixtures as M  # noqa: E402
import validate_project  # noqa: E402

REAL = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
# Datenordner, die ein Update nie anfassen darf, und die Dateien, an denen die Erkennung die Nutzung abliest
DATA = {'figuren': ['images/stil.yml', 'characters/char-opi/bilder.yml'], 'anekdoten': ['anekdoten/'], 'material': ['quellen/'],
        'colorieren': ['quellen/']}
BOOK_DIRS = {'figuren': ('images/', 'characters/'), 'material': ('quellen/',), 'colorieren': ('quellen/',)}


def git(cwd, *args):
    return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *args], cwd=cwd, check=True,
                          capture_output=True, text=True).stdout.strip()


class FixtureTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def book(self, name, *features):
        return M.feature_book(self.tmp / name, features)

    def test_fixtures_are_real_data_in_the_current_format(self):
        book = self.book('alle', *M.FEATURES)
        self.assertFalse(validate_project.check_project(book))                       # das Kern-Skript prüft sie ohne Befund
        style = yaml.safe_load((book / 'images/stil.yml').read_text(encoding='utf-8'))
        jsonschema.validate(style, json.loads((ROOT / 'schemas/image-style.schema.json').read_text(encoding='utf-8')))
        images = yaml.safe_load((book / 'characters/char-opi/bilder.yml').read_text(encoding='utf-8'))
        jsonschema.validate(images, json.loads((ROOT / 'schemas/figure-images.schema.json').read_text(encoding='utf-8')))
        anek = yaml.safe_load(next((book / 'anekdoten').glob('*.yml')).read_text(encoding='utf-8'))
        jsonschema.validate(anek, json.loads((ROOT / 'schemas/anecdote.schema.json').read_text(encoding='utf-8')))
        meta = yaml.safe_load(next((book / 'quellen').glob('*/material.yml')).read_text(encoding='utf-8'))
        jsonschema.validate(meta, json.loads((ROOT / 'schemas/material.schema.json').read_text(encoding='utf-8')))
        self.assertTrue((book / 'quellen/2026-11-24-familie-am-see/original.jpg').is_file())
        self.assertTrue((book / 'quellen/2026-11-24-familie-am-see/coloriert.jpg').is_file())
        self.assertTrue(list((book / 'characters/char-opi/bilder').glob('*.png')))

    def test_each_fixture_contains_only_its_own_data(self):
        plain = M.snapshot(self.book('einfach'))
        for feature in ('figuren', 'anekdoten', 'material'):
            with self.subTest(feature=feature):
                added = set(M.snapshot(self.book(f'nur-{feature}', feature))) - set(plain)
                self.assertTrue(added)
                prefixes = {'figuren': ('images/', 'characters/'), 'anekdoten': ('anekdoten/',), 'material': ('quellen/',)}[feature]
                self.assertTrue(all(p.startswith(prefixes) for p in added), sorted(added))

    def test_unknown_feature_is_refused(self):
        with self.assertRaises(ValueError):
            M.feature_book(self.tmp / 'x', ('film',))
        with self.assertRaises(ValueError):
            M.uses_feature(self.tmp, 'film')


class DetectionTest(unittest.TestCase):
    """Spezifikation der Erkennung: das Plugin wird nur in Büchern eingeschaltet, die die Funktion nutzen."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def used(self, book):
        return {f for f in M.FEATURES if M.uses_feature(book, f)}

    def test_book_without_the_features_uses_none(self):
        self.assertEqual(self.used(M.feature_book(self.tmp / 'a')), set())
        self.assertEqual(self.used(ROOT / 'tests/fixtures/leeres-projekt'), set())

    def test_each_feature_is_detected_alone(self):
        expected = {'figuren': {'figuren'}, 'anekdoten': {'anekdoten'}, 'material': {'material'}, 'colorieren': {'material', 'colorieren'}}
        for feature, uses in expected.items():
            with self.subTest(feature=feature):
                self.assertEqual(self.used(M.feature_book(self.tmp / feature, (feature,))), uses)

    def test_all_features_together(self):
        self.assertEqual(self.used(M.feature_book(self.tmp / 'alle', M.FEATURES)), set(M.FEATURES))

    def test_empty_folders_and_unrelated_files_do_not_count(self):
        book = M.feature_book(self.tmp / 'leer')
        for folder in ('images', 'anekdoten', 'quellen/leer', 'characters/char-x'):
            (book / folder).mkdir(parents=True, exist_ok=True)
        (book / 'quellen/leer/notiz.txt').write_text('keine Materialdatei', encoding='utf-8')
        (book / 'anekdoten/README.md').write_text('keine Anekdote', encoding='utf-8')
        self.assertEqual(self.used(book), set())

    def test_text_alone_never_switches_a_plugin_on(self):
        book = M.feature_book(self.tmp / 'text')
        section = next(book.glob('chapters/*/sections/*.md'))
        section.write_text(section.read_text(encoding='utf-8') + '\nFigurenbild, Material, Anekdote und colorieren als Wörter.\n', encoding='utf-8')
        self.assertEqual(self.used(book), set())

    def test_detection_does_not_change_the_book(self):
        book = M.feature_book(self.tmp / 'alle', M.FEATURES)
        before = M.snapshot(book)
        for f in M.FEATURES:
            M.uses_feature(book, f)
        self.assertEqual(M.snapshot(book), before)


class ManifestTest(unittest.TestCase):
    def test_data_folders_of_the_features_are_book_files(self):
        """Sie gehören dem Buch: ein Update bringt sie nie aus dem Hauptrepository mit, das Programm-Repository darf sie nicht führen."""
        for feature, dirs in BOOK_DIRS.items():
            for d in dirs:
                with self.subTest(feature=feature, dir=d):
                    self.assertIn(d, REAL['book'])
                    self.assertNotIn(d, REAL['managed'])

    def test_plugin_data_and_registry_files_are_book_files(self):
        for entry in ('plugins/', 'ghostwriter-plugins.yml', '.ghostwriter/'):
            self.assertIn(entry, REAL['book'])


class UpdateKeepsDataTest(unittest.TestCase):
    """Ein Programmupdate lässt die Daten der Funktionen Byte für Byte unverändert (Grundlage der Aussage „kein Datenverlust“ beim Umzug)."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.up = self.tmp / 'upstream'
        self.up.mkdir()
        git(self.up, 'init', '-q', '-b', 'main')
        self.program('1.0.0', 'alt')
        self.origin = self.tmp / 'lib.git'
        git(self.tmp, 'init', '-q', '--bare', '-b', 'main', str(self.origin))
        git(self.up, 'push', '-q', str(self.origin), 'main:refs/heads/main')
        self.lib = self.tmp / 'lib'
        git(self.tmp, 'clone', '-q', str(self.origin), str(self.lib))
        git(self.lib, 'remote', 'set-head', 'origin', 'main')

    def program(self, version, tool):
        manifest = {'name': 'GhostWriter', 'version': version, 'upstream': {'repo': 'ploeffler/GhostWriter', 'ref': 'main'},
                    'managed': ['scripts/', '.github/workflows/'], 'book': REAL['book'], 'update': {'skip_branches': ['main', 'gh-pages']}}
        for name, text in (('ghostwriter-manifest.yml', yaml.safe_dump(manifest, allow_unicode=True)), ('scripts/tool.txt', tool),
                           ('.github/workflows/validate.yml', tool), ('ghostwriter.yml', 'format: 1\n')):
            path = self.up / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding='utf-8')
        git(self.up, 'add', '-A')
        git(self.up, 'commit', '-qm', f'Programm {version}')

    def put_book(self):
        book = M.feature_book(self.tmp / 'quelle', M.FEATURES)
        for rel, data in M.snapshot(book).items():
            if rel == 'ghostwriter.yml':
                continue
            path = self.lib / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        git(self.lib, 'add', '-A')
        git(self.lib, 'commit', '-qm', 'Buchdaten')
        git(self.lib, 'push', '-q', 'origin', 'main')
        return {rel: data for rel, data in M.snapshot(self.lib).items() if rel not in ('ghostwriter.yml', 'ghostwriter-manifest.yml') and not rel.startswith(('scripts/', '.github/'))}

    def update(self):
        env = {k: v for k, v in os.environ.items() if not k.startswith(('GITHUB_', 'GHOSTWRITER_'))}
        env.update(GITHUB_REPOSITORY='me/lib', GHOSTWRITER_UPSTREAM_URL=str(self.up), GHOSTWRITER_UPDATE_TOKEN='lokal')
        status = self.tmp / 'status.json'
        status.unlink(missing_ok=True)
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/update_from_upstream.py'), '--channel', 'main', '--status', str(status)],
                           cwd=self.lib, env=env, capture_output=True, text=True)
        return r, (json.loads(status.read_text(encoding='utf-8')) if status.exists() else [])

    def remote(self, path):
        done = subprocess.run(['git', '--git-dir', str(self.origin), 'show', f'main:{path}'], capture_output=True)
        return done.stdout if done.returncode == 0 else None

    def test_feature_data_survives_a_program_update_byte_for_byte(self):
        data = self.put_book()
        self.assertTrue(any(p.startswith('anekdoten/') for p in data) and any(p.startswith('quellen/') for p in data))
        self.assertTrue(any(p.startswith('characters/') for p in data) and any(p.startswith('images/') for p in data))
        self.program('1.1.0', 'neu')
        r, res = self.update()
        self.assertEqual((r.returncode, res[0]['status']), (0, 'updated'), r.stdout + r.stderr)
        self.assertEqual(self.remote('scripts/tool.txt'), b'neu')                    # das Programm kam neu
        for rel, content in data.items():
            with self.subTest(path=rel):
                self.assertEqual(self.remote(rel), content)

    def test_second_update_changes_nothing(self):
        self.put_book()
        self.program('1.1.0', 'neu')
        self.update()
        head = git(self.lib, 'ls-remote', str(self.origin), 'refs/heads/main').split()[0]
        r, res = self.update()
        self.assertEqual((r.returncode, [x['status'] for x in res]), (0, ['current']), r.stdout + r.stderr)
        self.assertEqual(git(self.lib, 'ls-remote', str(self.origin), 'refs/heads/main').split()[0], head)


if __name__ == '__main__':
    unittest.main()
