"""Plugin-Daten auf drei Ebenen (#812-b): Buch > Serie > Bibliothek, Symlink-Schutz, Sperre, Abzweigen."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import library  # noqa: E402
import plugins  # noqa: E402
import sources  # noqa: E402
import team  # noqa: E402
import validate_project  # noqa: E402

MANIFEST = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
STARTER = (ROOT / 'templates/ghostwriter-starter.yml').read_text(encoding='utf-8')


LIB_SOURCE = {'id': 'src-web-bibliothek', 'type': 'webpage', 'title': 'Seite der Bibliothek', 'URL': 'https://example.org', 'gw': {'kind': 'web'}}
SERIES_SOURCE = {'id': 'src-book-serie-2018', 'type': 'book', 'title': 'Gemeinsames Werk', 'issued': {'date-parts': [[2018]]}, 'gw': {'kind': 'book'}}
OWN_SOURCE = {'id': 'src-book-eigen-2020', 'type': 'book', 'title': 'Eigenes Werk', 'issued': {'date-parts': [[2020]]}, 'gw': {'kind': 'book'}}


def demo_plugin(levels=('book', 'series', 'library'), kinds=('instructions', 'data')):
    data = {'name': 'demo', 'title': {'de': 'Demo', 'en': 'Demo'}, 'description': {'de': 'x', 'en': 'x'}, 'version': '0.1.0',
            'ghostwriter': '>=1.7', 'kinds': list(kinds), 'commands': [{'de': 'Demo', 'en': 'Demo'}]}
    if 'data' in kinds:
        data['data_levels'] = list(levels)
    return data


class Repo:
    """Bibliothek: Standard-Branch main mit Serie und Bibliotheksdaten, Buch-Branch buch/a (Mitglied der Serie)."""

    def __init__(self, tmp):
        self.d = Path(tmp) / 'bibliothek'
        self.d.mkdir()
        self.g('init', '-q', '-b', 'main')
        self.write('ghostwriter.yml', STARTER)
        self.write('series/ser-1/series.yml', yaml.safe_dump({'id': 'ser-1', 'title': 'Reihe', 'kind': 'continuous', 'volumes': ['buch/a']}))
        self.write('series/ser-1/plugins/demo/orte.yml', 'ebene: serie\n')
        self.write('series/ser-1/plugins/demo/nur-serie.yml', 'ebene: serie\n')
        self.write('series/ser-1/plugins/demo/chapters/kapitel.md', 'Manuskript, darf hier nie liegen\n')
        self.write('plugins/demo/orte.yml', 'ebene: bibliothek\n')
        self.write('plugins/demo/nur-bibliothek.yml', 'ebene: bibliothek\n')
        (self.d / 'plugins/demo/verweis.yml').symlink_to('../../ghostwriter.yml')
        self.write('sources/sources.yml', yaml.safe_dump({'references': [LIB_SOURCE]}, allow_unicode=True))
        self.write('series/ser-1/sources/sources.yml', yaml.safe_dump({'references': [SERIES_SOURCE]}, allow_unicode=True))
        self.g('add', '.')
        self.g('commit', '-qm', 'Bibliothek')
        self.g('switch', '-q', '-c', 'buch/a')
        self.g('rm', '-rq', 'series', 'plugins')
        cfg = yaml.safe_load(STARTER) or {}
        cfg['plugins'] = {'demo': {'use_library': True}}
        self.write('ghostwriter.yml', yaml.safe_dump(cfg, allow_unicode=True))
        self.install(demo_plugin())
        self.write('plugins/demo/orte.yml', 'ebene: buch\n')
        self.g('add', '.')
        self.g('commit', '-qm', 'Buch')

    def g(self, *a):
        return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=self.d, check=True, capture_output=True, text=True).stdout

    def write(self, rel, text):
        path = self.d / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')

    def install(self, data):
        folder = self.d / '.ghostwriter/plugins/demo'
        folder.mkdir(parents=True, exist_ok=True)
        (folder / 'plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')
        for name in ('ANLEITUNG.md', 'README.md', 'README.en.md'):
            (folder / name).write_text('# x\n', encoding='utf-8')

    def config(self, change):
        path = self.d / 'ghostwriter.yml'
        cfg = yaml.safe_load(path.read_text(encoding='utf-8'))
        change(cfg)
        path.write_text(yaml.safe_dump(cfg, allow_unicode=True), encoding='utf-8')


class LayersTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = patch.dict(os.environ, {'GHOSTWRITER_DEFAULT_BRANCH': 'main'})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.repo = Repo(self.tmp.name)
        self.book = self.repo.d

    def levels(self, name='demo'):
        return [layer['level'] for layer in plugins.data_layers(self.book, name)]

    def test_all_three_levels_in_order(self):
        self.assertEqual(self.levels(), ['book', 'series', 'library'])
        where = {layer['level']: layer['where'] for layer in plugins.data_layers(self.book, 'demo')}
        self.assertEqual(where['series'], 'series/ser-1/plugins/demo/')

    def test_book_beats_series_beats_library_file_by_file(self):
        files, ignored = plugins.data_files(self.book, 'demo')
        self.assertEqual(files, {'orte.yml': 'book', 'nur-serie.yml': 'series', 'nur-bibliothek.yml': 'library'})
        self.assertEqual(plugins.read_data(self.book, 'demo', 'orte.yml'), ('ebene: buch\n', 'book'))
        self.assertEqual(plugins.read_data(self.book, 'demo', 'nur-serie.yml'), ('ebene: serie\n', 'series'))
        self.assertEqual(plugins.read_data(self.book, 'demo', 'nur-bibliothek.yml'), ('ebene: bibliothek\n', 'library'))
        self.assertIsNone(plugins.read_data(self.book, 'demo', 'gibt-es-nicht.yml'))
        (self.book / 'plugins/demo/orte.yml').unlink()                     # Buchdatei fehlt: die Serie gilt, dann die Bibliothek
        self.assertEqual(plugins.read_data(self.book, 'demo', 'orte.yml'), ('ebene: serie\n', 'series'))

    def test_library_only_with_explicit_use_library(self):
        self.repo.config(lambda c: c['plugins']['demo'].update(use_library=False))
        self.assertEqual(self.levels(), ['book', 'series'])
        self.repo.config(lambda c: c['plugins']['demo'].pop('use_library'))
        self.assertEqual(self.levels(), ['book', 'series'])
        self.assertIsNone(plugins.read_data(self.book, 'demo', 'nur-bibliothek.yml'))

    def test_series_only_for_member_books(self):
        self.repo.g('switch', '-q', '-c', 'buch/b', 'main')
        self.repo.g('rm', '-rq', 'series', 'plugins')
        self.repo.write('ghostwriter.yml', (self.book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        self.repo.config(lambda c: c.update(plugins={'demo': {'use_library': True}}))
        self.repo.install(demo_plugin())
        self.assertEqual(self.levels(), ['book', 'library'])               # buch/b gehört zu keiner Serie

    def test_plugin_decides_which_levels_exist(self):
        self.repo.install(demo_plugin(levels=('book',)))
        self.assertEqual(self.levels(), ['book'])
        self.repo.install(demo_plugin(levels=('book', 'series')))
        self.assertEqual(self.levels(), ['book', 'series'])
        self.repo.install(demo_plugin(kinds=('instructions',)))
        self.assertEqual(self.levels(), [])                                # ohne Art data keine Daten
        self.repo.config(lambda c: c.update(plugins={}))
        self.repo.install(demo_plugin())
        self.assertEqual(self.levels(), [])                                # nicht eingeschaltet
        self.assertEqual(plugins.data_files(self.book, 'unbekannt'), ({}, []))

    def test_standard_branch_has_no_higher_level(self):
        """Ein Einzelbuch auf dem Standard-Branch (oder der Standard-Branch selbst) hat keine Bibliotheksebene."""
        self.repo.g('switch', '-q', 'main')
        self.repo.config(lambda c: c.update(plugins={'demo': {'use_library': True}}))
        self.repo.install(demo_plugin())
        self.assertNotIn('library', self.levels())

    def test_manuscript_and_approvals_never_come_from_shared_levels(self):
        files, ignored = plugins.data_files(self.book, 'demo')
        self.assertNotIn('chapters/kapitel.md', files)
        self.assertEqual(ignored, [('series', 'chapters/kapitel.md')])
        self.assertIsNone(plugins.read_data(self.book, 'demo', 'chapters/kapitel.md'))
        notes = plugins.layer_problems(self.book)
        self.assertEqual(len(notes), 1)
        self.assertIn('chapters/kapitel.md', notes[0])

    def test_symlinks_are_never_read_or_listed(self):
        self.assertNotIn('verweis.yml', plugins.data_files(self.book, 'demo')[0])      # Bibliothek (Git, Modus 120000)
        self.assertIsNone(plugins.read_data(self.book, 'demo', 'verweis.yml'))
        outside = Path(self.tmp.name) / 'geheim.txt'
        outside.write_text('geheim\n', encoding='utf-8')
        (self.book / 'plugins/demo/geheim.yml').symlink_to(outside)                     # Buch (Dateisystem)
        (self.book / 'plugins/demo/ordner').symlink_to(self.tmp.name, target_is_directory=True)
        files = plugins.data_files(self.book, 'demo')[0]
        self.assertNotIn('geheim.yml', files)
        self.assertFalse([f for f in files if f.startswith('ordner/')])
        self.assertIsNone(plugins.read_data(self.book, 'demo', 'geheim.yml'))
        self.assertIsNone(plugins.read_data(self.book, 'demo', 'ordner/geheim.txt'))

    def test_invalid_paths_are_refused(self):
        for rel in ('../ghostwriter.yml', '/etc/passwd', 'a/../../b', 'a\\b.yml', ''):
            with self.assertRaises(ValueError, msg=rel):
                plugins.read_data(self.book, 'demo', rel)

    def test_plugin_names_and_series_ids_never_build_paths_outside(self):
        for bad in ('../demo', '..', 'a/b', 'Demo', ''):
            self.repo.config(lambda c, n=bad: c.update(plugins={n: {}}))
            status = plugins.status(self.book)
            self.assertEqual([s['state'] for s in status], ['fehlerhaft'], bad)
            self.assertEqual(plugins.data_layers(self.book, bad), [])
            errors, _ = plugins.book_problems(self.book, yaml.safe_load((self.book / 'ghostwriter.yml').read_text(encoding='utf-8')))
            self.assertTrue(any('ungültiger Plugin-Name' in e for e in errors), bad)
        self.repo.config(lambda c: c.update(plugins={'demo': {'use_library': True}}))
        self.repo.g('commit', '-qam', 'Profil', '--allow-empty')
        self.repo.g('switch', '-q', 'main')                                  # Serie mit ungültiger ID auf dem Standard-Branch
        self.repo.write('series/ser-1/series.yml', yaml.safe_dump({'id': '../ser-1', 'title': 'x', 'kind': 'continuous', 'volumes': ['buch/a']}))
        self.repo.g('commit', '-qam', 'ID kaputt')
        self.repo.g('switch', '-q', 'buch/a')
        self.assertEqual(self.levels(), ['book', 'library'])                  # die Serienebene entfällt

    def test_cli_data(self):
        out = subprocess.run([sys.executable, str(ROOT / 'scripts/plugins.py'), 'data', 'demo', str(self.book), '--json'],
                             capture_output=True, text=True, env=dict(os.environ))
        self.assertEqual(out.returncode, 0, out.stderr)
        data = json.loads(out.stdout)
        self.assertEqual([x['level'] for x in data['layers']], ['book', 'series', 'library'])
        self.assertEqual(data['files']['nur-serie.yml'], 'series')
        self.assertEqual(data['ignored'], [{'level': 'series', 'path': 'chapters/kapitel.md'}])

    def test_actions_without_the_default_branch_use_the_plugins_dir(self):
        """GHOSTWRITER_PLUGINS_DIR: Ordner plugins/ der Bibliothek (Actions, die nur den Buch-Branch auschecken)."""
        lib = Path(self.tmp.name) / 'lib' / 'plugins' / 'demo'
        lib.mkdir(parents=True)
        (lib / 'aus-ordner.yml').write_text('ebene: ordner\n', encoding='utf-8')
        with patch.dict(os.environ, {'GHOSTWRITER_PLUGINS_DIR': str(lib.parent)}):
            self.assertEqual(plugins.read_data(self.book, 'demo', 'aus-ordner.yml'), ('ebene: ordner\n', 'library'))


class SyntheticLibraryTest(unittest.TestCase):
    """Synthetische Bibliothek mit einem gültigen Buch (Fixture adhs): Quellen der Serie gelten automatisch, die der Bibliothek nur
    ausdrücklich, Zitate werden gegen alle sichtbaren Ebenen geprüft (#789, Integration in validate_project)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = patch.dict(os.environ, {'GHOSTWRITER_DEFAULT_BRANCH': 'main'})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.repo = Repo(self.tmp.name)
        self.book = self.repo.d
        self.repo.g('rm', '-rq', '.')                                           # Branch buch/a wird zum gültigen Buch
        shutil.rmtree(self.book / '.ghostwriter', ignore_errors=True)
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.book, dirs_exist_ok=True)
        self.repo.write('sources/sources.yml', yaml.safe_dump({'references': [OWN_SOURCE]}, allow_unicode=True))
        self.section = next((self.book / 'chapters').rglob('sections/*.md'))
        self.repo.g('add', '-A')
        self.repo.g('commit', '-qm', 'Buch')

    def cite(self, *ids):
        text = self.section.read_text(encoding='utf-8').rstrip('\n')
        self.section.write_text(text + '\n\n' + ' '.join(f'Belegt [@{i}, S. 4].' for i in ids) + '\n', encoding='utf-8')

    def errors(self):
        return validate_project.check_project(self.book)

    def test_book_without_citations_is_valid(self):
        self.assertEqual(self.errors(), [])

    def test_own_and_series_sources_resolve_without_any_setting(self):
        self.cite('src-book-eigen-2020', 'src-book-serie-2018')
        self.assertEqual(self.errors(), [])
        self.assertEqual(validate_project.sources_warnings(self.book), [])

    def test_library_sources_need_use_library(self):
        self.cite('src-web-bibliothek')
        errors = self.errors()
        self.assertEqual(len(errors), 1)
        self.assertIn('Zitat @src-web-bibliothek', errors[0])
        self.repo.config(lambda c: c.update(sources={'use_library': True}))
        self.assertEqual(self.errors(), [])
        self.repo.config(lambda c: c.update(sources={'use_library': False}))
        self.assertEqual(len(self.errors()), 1)

    def test_unknown_citation_is_an_error_and_plain_words_only_a_hint(self):
        self.cite('src-gibt-es-nicht-1999')
        self.assertTrue(any('src-gibt-es-nicht-1999' in e for e in self.errors()))
        self.section.write_text(self.section.read_text(encoding='utf-8').replace('src-gibt-es-nicht-1999', 'wort'), encoding='utf-8')
        self.assertEqual(self.errors(), [])
        self.assertTrue(any('@wort' in w for w in validate_project.sources_warnings(self.book)))

    def test_same_id_with_different_content_on_two_levels_is_an_error(self):
        self.repo.write('sources/sources.yml', yaml.safe_dump({'references': [OWN_SOURCE, dict(SERIES_SOURCE, title='Anders')]}, allow_unicode=True))
        self.assertTrue(any('src-book-serie-2018' in e for e in self.errors()))

    def test_schema_knows_sources_use_library_and_nothing_else(self):
        self.repo.config(lambda c: c.update(sources={'use_library': True, 'unbekannt': 1}))
        self.assertTrue(any('sources' in e and 'unbekannt' in e for e in self.errors()), self.errors())
        self.repo.config(lambda c: c.update(sources={'use_library': 'ja'}))
        self.assertTrue(self.errors())

    def test_plugin_and_source_levels_work_side_by_side(self):
        self.repo.install(demo_plugin())
        self.repo.config(lambda c: c.update(plugins={'demo': {'use_library': True}}, sources={'use_library': True}))
        self.cite('src-web-bibliothek', 'src-book-serie-2018')
        self.assertEqual(self.errors(), [])
        self.assertEqual([layer['level'] for layer in plugins.data_layers(self.book, 'demo')], ['book', 'series', 'library'])


class WriteRightsTest(unittest.TestCase):
    """Schreiben in Serie und Bibliothek nur durch Freigabeberechtigte (#455), im Buch ist plugins/ die eigene Ebene."""

    TEAM = [{'github': 'anna', 'role': 'owner'}, {'github': 'ben', 'role': 'editor'}, {'github': 'cleo', 'role': 'editor', 'approve': True}]

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = patch.dict(os.environ, {'GHOSTWRITER_DEFAULT_BRANCH': 'main'})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.repo = Repo(self.tmp.name)
        for branch in ('main', 'buch/a'):
            self.repo.g('switch', '-q', branch)
            self.repo.config(lambda c: c.update(team=self.TEAM))
            self.repo.g('commit', '-qam', 'Team')
        self.ref = {b: self.repo.g('rev-parse', b).strip() for b in ('main', 'buch/a')}

    def change(self, branch, rel):
        self.repo.g('switch', '-q', branch)
        self.repo.write(rel, 'neu\n')
        self.repo.g('add', '.')
        self.repo.g('commit', '-qm', 'Änderung')

    def gate(self, branch, actor):
        return team.gate(self.repo.d, self.ref[branch], actor)

    def test_series_plugin_data_needs_approval_rights(self):
        self.change('main', 'series/ser-1/plugins/demo/neu.yml')
        self.assertTrue(self.gate('main', 'ben'))
        self.assertIn('Serie oder Bibliothek', self.gate('main', 'ben')[0])
        self.assertEqual(self.gate('main', 'anna'), [])
        self.assertEqual(self.gate('main', 'cleo'), [])

    def test_library_plugin_data_on_the_standard_branch_needs_approval_rights(self):
        self.change('main', 'plugins/demo/neu.yml')
        self.assertTrue(self.gate('main', 'ben'))
        self.assertEqual(self.gate('main', 'cleo'), [])

    def test_shared_sources_follow_the_same_rule(self):
        for rel in ('series/ser-1/sources/neu.yml', 'sources/neu.yml'):
            self.change('main', rel)
            self.assertTrue(self.gate('main', 'ben'), rel)
            self.assertEqual(self.gate('main', 'cleo'), [], rel)
            self.ref['main'] = self.repo.g('rev-parse', 'main').strip()

    def test_books_own_sources_stay_open_for_editors(self):
        self.change('buch/a', 'sources/neu.yml')
        self.assertEqual(self.gate('buch/a', 'ben'), [])

    def test_books_own_plugin_data_stays_open_for_editors(self):
        self.change('buch/a', 'plugins/demo/neu.yml')
        self.assertEqual(self.gate('buch/a', 'ben'), [])

    def test_other_series_files_are_not_gated_by_this_rule(self):
        self.change('main', 'series/ser-1/glossar.yml')
        self.assertEqual(self.gate('main', 'ben'), [])

    def test_without_team_everything_stays_as_before(self):
        self.repo.g('switch', '-q', 'main')
        self.repo.config(lambda c: c.pop('team'))
        self.repo.g('commit', '-qam', 'ohne Team')
        before = self.repo.g('rev-parse', 'main').strip()
        self.change('main', 'plugins/demo/neu.yml')
        self.assertEqual(team.gate(self.repo.d, before, 'ben'), [])


class BranchOffTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_new_book_does_not_carry_the_library_plugin_data(self):
        repo = Repo(self.tmp.name)
        repo.g('switch', '-q', 'main')
        result = library.create_book('Mein Gartenjahr', 'Gartenjahr', 'Max', repo.d, 'refs/heads', MANIFEST, base='main')
        self.assertEqual(result['taken'], [])
        names = repo.g('ls-tree', '-r', '--name-only', result['branch']).split()
        self.assertFalse([n for n in names if n.startswith(('plugins/', 'series/', 'sources/'))], names)
        on_main = repo.g('ls-tree', '-r', '--name-only', 'main').split()
        self.assertIn('plugins/demo/orte.yml', on_main)                 # die Bibliothek behält ihre Ebenen
        self.assertIn('series/ser-1/plugins/demo/orte.yml', on_main)
        self.assertIn('sources/sources.yml', on_main)
        self.assertIn('series/ser-1/sources/sources.yml', on_main)


class UpdateProtectionTest(unittest.TestCase):
    def test_update_never_touches_plugin_data_levels(self):
        book = MANIFEST['book']
        for path in ('plugins/', 'series/', 'ghostwriter-plugins.yml', '.ghostwriter/'):
            self.assertIn(path, book)


if __name__ == '__main__':
    unittest.main()
