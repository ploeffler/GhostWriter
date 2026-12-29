"""Plugins per Update-Lauf einspielen (ghostwriter-plugins#2, #811): Tag je Plugin, Kanal, Stand, Hüllen."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import plugin_sync  # noqa: E402
import plugins  # noqa: E402
import update_from_upstream as up  # noqa: E402
from tests.test_plugins import HELLO, make_plugin  # noqa: E402


def git(cwd, *args):
    return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *args], cwd=cwd, check=True,
                          capture_output=True, text=True).stdout.strip()


class PickTagTest(unittest.TestCase):
    def test_per_plugin_and_channel(self):
        tags = ['film-v0.1.0', 'film-v0.10.0', 'film-v0.9.0', 'film-v1.0.0-rc.1', 'hello-v0.1.0', 'x-film-v9.0.0', 'v1.0']
        self.assertEqual(plugin_sync.pick_tag(tags, 'film', 'release'), 'film-v0.10.0')   # nach Version, nicht als Text
        self.assertEqual(plugin_sync.pick_tag(tags, 'film', 'rc'), 'film-v1.0.0-rc.1')
        self.assertEqual(plugin_sync.pick_tag(tags + ['film-v1.0.0'], 'film', 'rc'), 'film-v1.0.0')
        self.assertEqual(plugin_sync.pick_tag(tags, 'hello', 'release'), 'hello-v0.1.0')
        self.assertIsNone(plugin_sync.pick_tag(tags, 'guide', 'release'))


class SyncTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.src = self.tmp / 'plugins-repo'
        self.src.mkdir()
        git(self.src, 'init', '-q', '-b', 'main')
        make_plugin(self.src / 'plugins')
        (self.src / 'plugins/hello/tests').mkdir()
        (self.src / 'plugins/hello/tests/test_x.py').write_text('x = 1\n', encoding='utf-8')
        git(self.src, 'add', '-A')
        git(self.src, 'commit', '-qm', 'hello 0.1.0')
        git(self.src, 'tag', 'hello-v0.1.0')
        self.book = self.make_book({'hello': {}})

    def make_book(self, cfg, name='book'):
        book = self.tmp / name
        book.mkdir()
        (book / 'ghostwriter.yml').write_text(yaml.safe_dump({'plugins': cfg}), encoding='utf-8')
        (book / 'ghostwriter-manifest.yml').write_text('version: 1.7.0\n', encoding='utf-8')
        (book / 'AGENTS.md').write_text('# Hinweise\n', encoding='utf-8')
        return book

    def bump(self, version, ghostwriter=None, tag=True):
        data = dict(HELLO, version=version)
        if ghostwriter:
            data['ghostwriter'] = ghostwriter
        make_plugin(self.src / 'plugins', data)
        git(self.src, 'add', '-A')
        git(self.src, 'commit', '-qm', f'hello {version}')
        if tag:
            git(self.src, 'tag', f'hello-v{version}')

    def sync(self, book=None, channel='release', **kw):
        return plugin_sync.sync(book or self.book, channel, url=str(self.src), **kw)

    def test_library_installs_plugin_from_assistant_yml(self):
        """#1579: bibliotheksweite Plugins (assistant.yml) landen mit --library im Standard-Branch."""
        make_plugin(self.src / 'plugins', dict(HELLO, name='sam', level='library', data_levels=['library']), name='sam')
        git(self.src, 'add', '-A')
        git(self.src, 'commit', '-qm', 'sam')
        git(self.src, 'tag', 'sam-v0.1.0')
        lib = self.tmp / 'library'
        lib.mkdir()
        (lib / 'ghostwriter-manifest.yml').write_text('version: 1.7.0\n', encoding='utf-8')
        (lib / 'assistant.yml').write_text(
            yaml.safe_dump({'format': 1, 'plugins': {'sam': {'enabled': True}}}), encoding='utf-8')
        results, errors = self.sync(lib, library=True)
        self.assertEqual([r['status'] for r in results], ['updated'], (results, errors))
        self.assertTrue((lib / '.ghostwriter/plugins/sam/plugin.yml').is_file())
        lib2 = self.tmp / 'library2'
        lib2.mkdir()
        (lib2 / 'ghostwriter-manifest.yml').write_text('version: 1.7.0\n', encoding='utf-8')
        (lib2 / 'assistant.yml').write_text(
            yaml.safe_dump({'format': 1, 'plugins': {'sam': {'enabled': True}}}), encoding='utf-8')
        results, _ = self.sync(lib2, library=False)
        self.assertEqual(results, [], 'ohne --library bleibt die Bibliothek unberührt')
        self.assertFalse((lib2 / '.ghostwriter/plugins/sam').exists())

    def test_installs_enabled_plugin_with_state_and_wrappers(self):
        results, errors = self.sync()
        self.assertEqual([r['status'] for r in results], ['updated'])
        self.assertEqual(errors, [])
        folder = self.book / '.ghostwriter/plugins/hello'
        self.assertTrue((folder / 'plugin.yml').is_file())
        self.assertFalse((folder / 'tests').exists())   # Tests bleiben im Plugin-Repository
        state = yaml.safe_load((self.book / 'ghostwriter-plugins.yml').read_text(encoding='utf-8'))
        entry = state['plugins']['hello']
        self.assertEqual((entry['version'], entry['tag']), ('0.1.0', 'hello-v0.1.0'))
        self.assertEqual(entry['commit'], git(self.src, 'rev-parse', 'hello-v0.1.0^{commit}'))
        self.assertEqual(entry['sha256'], plugin_sync.tree_digest(folder))
        self.assertTrue((self.book / '.claude/skills/plugin-hello/SKILL.md').is_file())   # Claude-Hülle
        self.assertIn('Eingeschaltete Plugins', (self.book / 'AGENTS.md').read_text(encoding='utf-8'))   # ChatGPT/Codex
        self.assertEqual(plugins.status(self.book)[0]['state'], 'ok')

    def test_second_run_is_current_and_dry_run_writes_nothing(self):
        dry = self.tmp / 'dry'
        dry.mkdir()
        book = self.make_book({'hello': {}}, 'dry-book')
        results, _ = self.sync(book, dry_run=True)
        self.assertEqual(results[0]['status'], 'updated')
        self.assertFalse((book / '.ghostwriter').exists() or (book / 'ghostwriter-plugins.yml').exists())
        self.sync()
        results, _ = self.sync()
        self.assertEqual(results[0]['status'], 'current')

    def test_new_tag_updates_and_untagged_commit_is_ignored(self):
        self.sync()
        self.bump('0.2.0', tag=False)   # neuer Stand ohne Tag: Kanal release nimmt ihn nicht
        self.assertEqual(self.sync()[0][0]['status'], 'current')
        git(self.src, 'tag', 'hello-v0.2.0')
        results, _ = self.sync()
        self.assertEqual((results[0]['status'], results[0]['old'], results[0]['version']), ('updated', '0.1.0', '0.2.0'))

    def test_main_channel_takes_the_running_state(self):
        self.bump('0.3.0', tag=False)
        results, _ = self.sync(channel='main')
        self.assertEqual(results[0]['version'], '0.3.0')
        state = yaml.safe_load((self.book / 'ghostwriter-plugins.yml').read_text(encoding='utf-8'))
        self.assertEqual(state['plugins']['hello']['tag'], 'main')

    def test_core_too_old_waits_and_keeps_installed_version(self):
        self.sync()
        self.bump('0.2.0', ghostwriter='>=2.0')
        results, errors = self.sync()
        self.assertEqual(results[0]['status'], 'waiting')
        self.assertIn('Kernversion zu alt', results[0]['text'])
        self.assertEqual(errors, [])
        self.assertEqual(plugins.status(self.book)[0]['version'], '0.1.0')   # nichts kaputt

    def test_plugin_without_tag_is_reported_not_installed(self):
        book = self.make_book({'guide': {}}, 'guide-book')
        results, _ = self.sync(book)
        self.assertEqual(results[0]['status'], 'missing')
        self.assertFalse((book / '.ghostwriter/plugins/guide').exists())

    def test_disabled_plugin_loses_program_but_keeps_data(self):
        self.sync()
        (self.book / 'plugins/hello').mkdir(parents=True)
        (self.book / 'plugins/hello/daten.yml').write_text('a: 1\n', encoding='utf-8')
        (self.book / 'ghostwriter.yml').write_text(yaml.safe_dump({'plugins': {}}), encoding='utf-8')
        results, _ = self.sync()
        self.assertEqual(results[0]['status'], 'updated')
        self.assertFalse((self.book / '.ghostwriter/plugins/hello').exists())
        self.assertFalse((self.book / '.claude/skills/plugin-hello').exists())   # Hülle entfernt
        self.assertTrue((self.book / 'plugins/hello/daten.yml').is_file())
        state = yaml.safe_load((self.book / 'ghostwriter-plugins.yml').read_text(encoding='utf-8'))
        self.assertEqual(state['plugins'], {})

    def test_book_without_plugins_is_untouched(self):
        book = self.make_book({}, 'plain')
        results, _ = self.sync(book)
        self.assertEqual(results, [])
        self.assertFalse((book / 'ghostwriter-plugins.yml').exists())

    def test_unreachable_source_fails_without_damage(self):
        self.sync()
        results, _ = plugin_sync.sync(self.book, 'release', url=str(self.tmp / 'gibt-es-nicht'))
        self.assertEqual(results[0]['status'], 'failed')
        self.assertTrue((self.book / '.ghostwriter/plugins/hello/plugin.yml').is_file())


class UpdateRunTest(unittest.TestCase):
    """update_plugins im Update-Lauf: eigener Commit im Buch-Branch, nur bei eingeschalteten Plugins."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.src = self.tmp / 'plugins-repo'
        self.src.mkdir()
        git(self.src, 'init', '-q', '-b', 'main')
        make_plugin(self.src / 'plugins')
        git(self.src, 'add', '-A')
        git(self.src, 'commit', '-qm', 'hello')
        git(self.src, 'tag', 'hello-v0.1.0')
        self.origin = self.tmp / 'book.git'
        git(self.tmp, 'init', '-q', '--bare', '-b', 'main', str(self.origin))
        self.book = self.tmp / 'book'
        git(self.tmp, 'clone', '-q', str(self.origin), str(self.book))
        git(self.book, 'checkout', '-q', '-b', 'main')

    def commit_book(self, plugins_cfg, with_scripts=True):
        (self.book / 'ghostwriter.yml').write_text(yaml.safe_dump({'plugins': plugins_cfg}), encoding='utf-8')
        (self.book / 'ghostwriter-manifest.yml').write_text('version: 1.7.0\n', encoding='utf-8')
        if with_scripts:
            (self.book / 'scripts').mkdir(exist_ok=True)
            (self.book / 'schemas').mkdir(exist_ok=True)
            for name in ('plugin_sync.py', 'plugins.py'):
                shutil.copy(ROOT / 'scripts' / name, self.book / 'scripts' / name)
            shutil.copy(ROOT / 'schemas/plugin.schema.json', self.book / 'schemas/plugin.schema.json')
        git(self.book, 'add', '-A')
        git(self.book, 'commit', '-qm', 'Buch')
        git(self.book, 'push', '-q', 'origin', 'main')
        git(self.book, 'fetch', '-q', 'origin')

    def run_plugins(self, dry_run=False):
        class Args:
            pass
        args = Args()
        args.dry_run = dry_run
        old = os.getcwd()
        os.environ['GHOSTWRITER_PLUGINS_URL'] = str(self.src)
        os.chdir(self.book)
        try:
            return up.update_plugins('main', 'release', args)
        finally:
            os.chdir(old)
            os.environ.pop('GHOSTWRITER_PLUGINS_URL', None)

    def test_commit_with_plugin_pushed_to_branch(self):
        self.commit_book({'hello': {}})
        res = self.run_plugins()
        self.assertEqual(res['status'], 'updated', res)
        git(self.book, 'fetch', '-q', 'origin')
        files = git(self.book, 'ls-tree', '-r', '--name-only', 'origin/main').splitlines()
        self.assertIn('.ghostwriter/plugins/hello/plugin.yml', files)
        self.assertIn('ghostwriter-plugins.yml', files)
        self.assertIn('.claude/skills/plugin-hello/SKILL.md', files)
        self.assertFalse([f for f in files if '__pycache__' in f])
        self.assertIn('GhostWriter-Aktion: update', git(self.book, 'log', '-1', '--format=%B', 'origin/main'))
        git(self.book, 'reset', '-q', '--hard', 'origin/main')
        self.assertEqual(self.run_plugins()['status'], 'current')   # zweiter Lauf: nichts mehr zu tun

    def test_dry_run_pushes_nothing(self):
        self.commit_book({'hello': {}})
        before = git(self.book, 'rev-parse', 'origin/main')
        self.assertEqual(self.run_plugins(dry_run=True)['status'], 'updated')
        git(self.book, 'fetch', '-q', 'origin')
        self.assertEqual(git(self.book, 'rev-parse', 'origin/main'), before)

    def test_book_without_plugins_or_old_core_scripts_is_skipped(self):
        self.commit_book({})
        self.assertIsNone(self.run_plugins())
        (self.book / 'ghostwriter.yml').write_text(yaml.safe_dump({'plugins': {'hello': {}}}), encoding='utf-8')
        git(self.book, 'rm', '-q', '-r', 'scripts')
        git(self.book, 'commit', '-qam', 'ohne Skript')
        git(self.book, 'push', '-q', 'origin', 'main')
        git(self.book, 'fetch', '-q', 'origin')
        self.assertIsNone(self.run_plugins())   # Kern noch ohne Plugin-Einspielen


class PluginHintTest(unittest.TestCase):
    """Hinweise der Plugin-Prüfung beim Einspielen (#1944)."""

    def test_hints_from_validation_output(self):
        out = ('✓ . (Strukturprüfung; Freigabeperson nicht geprüft)\n'
               '  ⚠ Plugin guide: Keine plugins/guide/einheiten.yml gefunden\n'
               '  ⚠ Manuskript: anderer Hinweis\n'
               '  ⚠ Plugin guide: Keine plugins/guide/einheiten.yml gefunden\n')
        self.assertEqual(up.plugin_hints(out), ['Plugin guide: Keine plugins/guide/einheiten.yml gefunden'])

    def test_empty_output(self):
        self.assertEqual(up.plugin_hints(''), [])

    def test_hint_list_is_capped(self):
        out = '\n'.join(f'  ⚠ Plugin guide: Hinweis {i}' for i in range(25))
        hints = up.plugin_hints(out)
        self.assertEqual(len(hints), up.MAX_PLUGIN_HINTS + 1)
        self.assertEqual(hints[-1], '… und 5 weitere Hinweise (laufende Prüfung im Buch)')


class PluginHintUpdateTest(unittest.TestCase):
    """Ein Bestandsbuch mit Plugin-Hinweisen spielt ein; der Hinweis steht im Bericht (#1944)."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.src = self.tmp / 'plugins-repo'
        self.src.mkdir()
        git(self.src, 'init', '-q', '-b', 'main')
        data = dict(HELLO, name='hint', version='0.1.0', kinds=['instructions', 'data', 'checks'],
                    capabilities={'chat': [], 'scripts': ['check'], 'network': []},
                    checks={'hinweis': {'title': {'de': 'Hinweis', 'en': 'Hint'},
                                        'script': 'checks/hinweis.py', 'scopes': ['project', 'edition']}})
        folder = make_plugin(self.src / 'plugins', data, name='hint')
        (folder / 'checks').mkdir()
        (folder / 'checks/hinweis.py').write_text(
            'import json, sys\njson.dump({"errors": [], "hints": ["Bestandsbuch ohne Einheiten"]}, sys.stdout)\n',
            encoding='utf-8')
        git(self.src, 'add', '-A')
        git(self.src, 'commit', '-qm', 'hint')
        git(self.src, 'tag', 'hint-v0.1.0')
        self.origin = self.tmp / 'book.git'
        git(self.tmp, 'init', '-q', '--bare', '-b', 'main', str(self.origin))
        self.book = self.tmp / 'book'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.book)
        for name in ('scripts', 'schemas', 'templates'):
            shutil.copytree(ROOT / name, self.book / name, ignore=shutil.ignore_patterns('__pycache__'))
        shutil.copy(ROOT / 'providers.yml', self.book / 'providers.yml')
        shutil.copy(ROOT / 'workflow.yml', self.book / 'workflow.yml')
        config = yaml.safe_load((self.book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        config['plugins'] = {'hint': {}}
        (self.book / 'ghostwriter.yml').write_text(yaml.safe_dump(config, allow_unicode=True), encoding='utf-8')
        (self.book / 'ghostwriter-manifest.yml').write_text('version: 1.7.0\n', encoding='utf-8')
        git(self.book, 'init', '-q', '-b', 'main')
        git(self.book, 'remote', 'add', 'origin', str(self.origin))
        git(self.book, 'add', '-A')
        git(self.book, 'commit', '-qm', 'Buch')
        git(self.book, 'push', '-q', 'origin', 'main')
        git(self.book, 'fetch', '-q', 'origin')

    def test_hint_is_reported_and_update_kept(self):
        args = type('Args', (), {'dry_run': False})()
        old = os.getcwd()
        os.environ['GHOSTWRITER_PLUGINS_URL'] = str(self.src)
        os.chdir(self.book)
        try:
            res = up.update_plugins('main', 'release', args)
        finally:
            os.chdir(old)
            os.environ.pop('GHOSTWRITER_PLUGINS_URL', None)
        self.assertEqual(res['status'], 'updated', res)
        self.assertIn('Bestandsbuch ohne Einheiten', res['text'])
        git(self.book, 'fetch', '-q', 'origin')
        self.assertIn('Bestandsbuch ohne Einheiten', git(self.book, 'log', '-1', '--format=%B', 'origin/main'))


if __name__ == '__main__':
    unittest.main()
