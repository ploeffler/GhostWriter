"""Q31 (#812, #645 M1): Umzug von Kernfunktionen in Plugins – Erkennung der Nutzung, Einschalten nur bei genutzten Funktionen,
Daten unverändert, Plugin vor Kern mit Rückfall. Alles lokal, kein Netz."""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import migrate_project  # noqa: E402
import migration_fixtures as M  # noqa: E402
import plugin_fixtures as F  # noqa: E402
import plugins  # noqa: E402

CHANGEABLE = {'ghostwriter.yml', 'ghostwriter-plugins.yml'}


def config(book):
    return yaml.safe_load((Path(book) / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def book(self, name, features=()):
        return M.feature_book(self.tmp / name, features)


class RulesTest(Base):
    def test_manifest_rules_cover_all_features(self):
        self.assertEqual(set(plugins.migration_rules()), set(M.FEATURES))

    def test_detection_matches_the_specification(self):
        for feature in M.FEATURES:
            book = self.book(feature, (feature,))
            for f in M.FEATURES:
                with self.subTest(book=feature, function=f):
                    self.assertEqual(plugins.uses_function(book, f), M.uses_feature(book, f))

    def test_plugins_by_use(self):
        self.assertEqual(plugins.used_plugins(self.book('a')), {})
        self.assertEqual(plugins.used_plugins(self.book('b', ('figuren',))), {'figuren': ['figuren']})
        self.assertEqual(plugins.used_plugins(self.book('c', ('anekdoten', 'material'))), {'erinnerung': ['anekdoten', 'material']})
        self.assertEqual(sorted(plugins.used_plugins(self.book('d', M.FEATURES))), ['erinnerung', 'figuren'])

    def test_bad_rules_are_ignored(self):
        manifest = self.tmp / 'm.yml'
        manifest.write_text("plugins:\n  migrate:\n    x: {plugin: Bad Name, uses: ['a']}\n    y: {plugin: ok, uses: ['../x', '/etc/*', 'a/*.yml']}\n    z: 5\n", encoding='utf-8')
        self.assertEqual(plugins.migration_rules(manifest), {'y': {'plugin': 'ok', 'uses': ['a/*.yml']}})
        self.assertEqual(plugins.migration_rules(self.tmp / 'fehlt.yml'), {})


class EnableTest(Base):
    def changed(self, before, book):
        after = M.snapshot(book)
        return {p for p in set(before) | set(after) if before.get(p) != after.get(p)}

    def test_book_without_the_functions_gets_no_plugin(self):
        book = self.book('einfach')
        before = M.snapshot(book)
        self.assertEqual(plugins.enable_used(book), [])
        self.assertEqual(M.snapshot(book), before)

    def test_only_used_plugins_are_enabled_and_data_stays(self):
        book = self.book('figuren', ('figuren',))
        before = M.snapshot(book)
        self.assertEqual(plugins.enable_used(book), [{'plugin': 'figuren', 'functions': ['figuren']}])
        self.assertEqual(self.changed(before, book), CHANGEABLE)
        self.assertIn('figuren', config(book)['plugins'])
        self.assertNotIn('erinnerung', config(book)['plugins'])

    def test_all_features_and_idempotent(self):
        book = self.book('alle', M.FEATURES)
        plugins.enable_used(book)
        self.assertEqual(set(config(book)['plugins']), {'figuren', 'erinnerung'})
        after = M.snapshot(book)
        self.assertEqual(plugins.enable_used(book), [])
        self.assertEqual(M.snapshot(book), after)

    def test_existing_plugins_section_is_extended_without_reformatting(self):
        book = self.book('mit')
        path = book / 'ghostwriter.yml'
        path.write_text(path.read_text(encoding='utf-8') + '\nplugins:\n  leserunde: {}   # bleibt\n', encoding='utf-8')
        (book / 'anekdoten').mkdir(exist_ok=True)
        (book / 'anekdoten/a.yml').write_text('id: a\n', encoding='utf-8')
        plugins.enable_used(book)
        text = path.read_text(encoding='utf-8')
        self.assertIn('leserunde: {}   # bleibt', text)
        self.assertEqual(set(config(book)['plugins']), {'leserunde', 'erinnerung'})

    def test_switched_off_plugin_stays_off(self):
        book = self.book('aus', ('figuren',))
        plugins.enable_used(book)
        path = book / 'ghostwriter.yml'
        cfg = config(book)
        del cfg['plugins']['figuren']
        if not cfg['plugins']:
            del cfg['plugins']
        path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        self.assertEqual(plugins.enable_used(book), [])
        self.assertNotIn('figuren', config(book).get('plugins') or {})

    def test_dry_run_changes_nothing(self):
        book = self.book('probe', ('figuren',))
        before = M.snapshot(book)
        self.assertEqual(len(plugins.enable_used(book, dry_run=True)), 1)
        self.assertEqual(M.snapshot(book), before)

    def test_library_default_branch_is_left_alone(self):
        book = self.book('bib', ('figuren',))
        (book / 'library.json').write_text('{}', encoding='utf-8')
        self.assertEqual(plugins.enable_used(book), [])

    def test_migration_does_it_with_the_update(self):
        book = self.book('migration', ('anekdoten',))
        frm, to, done = migrate_project.migrate(book)
        self.assertTrue(any('erinnerung' in d for d in done), done)
        self.assertIn('erinnerung', config(book)['plugins'])
        self.assertEqual(migrate_project.migrate(book)[2], [])

    def test_enabled_but_missing_plugin_is_only_a_note(self):
        book = self.book('offline', ('figuren',))
        plugins.enable_used(book)
        self.assertEqual(plugins.registry(book), [])
        errors, warnings = plugins.book_problems(book, config(book))
        self.assertEqual(errors, [])
        self.assertTrue(any('noch nicht eingespielt' in w for w in warnings))


class ProviderTest(Base):
    def install(self, extra):
        book = F.demo_book(self.tmp / 'demo')
        path = book / F.INSTALL / 'demo/plugin.yml'
        data = yaml.safe_load(path.read_text(encoding='utf-8'))
        data.update(extra)
        path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
        return book

    def test_plugin_before_core_with_fallback(self):
        book = self.install({'replaces': ['figuren'], 'data_roots': ['characters', 'images/stil.yml']})
        self.assertEqual(plugins.provider(book, 'figuren'), 'demo')
        self.assertIsNone(plugins.provider(book, 'anekdoten'))
        self.assertEqual(plugins.data_roots(book, 'demo'), ['characters', 'images/stil.yml'])
        shutil.rmtree(book / F.INSTALL / 'demo')          # Plugin fehlt: Rückfall auf den Kern
        self.assertIsNone(plugins.provider(book, 'figuren'))
        self.assertEqual(plugins.data_roots(book, 'demo'), [])

    def test_plugin_without_replaces_takes_nothing(self):
        book = self.install({})
        self.assertIsNone(plugins.provider(book, 'figuren'))

    def test_bad_declarations_are_refused(self):
        for extra in ({'data_roots': ['chapters']}, {'data_roots': ['../x']}, {'data_roots': ['ghostwriter.yml']}, {'replaces': ['Figuren']}):
            with self.subTest(extra=extra):
                book = self.install(extra)
                self.assertTrue(plugins.check(book / F.INSTALL / 'demo'))
                shutil.rmtree(book)


if __name__ == '__main__':
    unittest.main()
