"""Plugin-Format im Kern (ghostwriter-plugins#2): plugin.yml, Hüllen, Buchprüfung."""
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import library  # noqa: E402
import plugins  # noqa: E402
import validate_project  # noqa: E402

HELLO = {
    'name': 'hello',
    'title': {'de': 'Hallo', 'en': 'Hello'},
    'description': {'de': 'Beispiel-Plugin', 'en': 'Example plugin'},
    'version': '0.1.0',
    'ghostwriter': '>=1.6',
    'kinds': ['instructions', 'data'],
    'commands': [{'de': 'Hallo', 'en': 'Hello', 'short': 'HA'}],
    'data_levels': ['book'],
    'settings': {'type': 'object', 'additionalProperties': False,
                 'properties': {'greeting': {'type': 'string'}}},
}


def make_plugin(base, data=None, name='hello'):
    folder = Path(base) / name
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'plugin.yml').write_text(yaml.safe_dump(data or HELLO, allow_unicode=True), encoding='utf-8')
    (folder / 'ANLEITUNG.md').write_text('## Ablauf\n\nBegrüßen.\n', encoding='utf-8')
    (folder / 'README.md').write_text('# Hallo\n', encoding='utf-8')
    (folder / 'README.en.md').write_text('# Hello\n', encoding='utf-8')
    return folder


def make_book(base, plugin_cfg=None, install=True):
    book = Path(base) / 'book'
    book.mkdir()
    cfg = yaml.safe_load((ROOT / 'ghostwriter.yml').read_text(encoding='utf-8'))
    if plugin_cfg is not None:
        cfg['plugins'] = plugin_cfg
    (book / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True), encoding='utf-8')
    (book / 'AGENTS.md').write_text('# Hinweise\n\nText.\n', encoding='utf-8')
    if install:
        make_plugin(book / '.ghostwriter' / 'plugins')
    return book


# Plugin mit allen acht Arten (Schnittstellenvertrag der Andockstellen, #812); die Testdateien legt make_full_plugin an
FULL = {
    'name': 'demo',
    'title': {'de': 'Demo', 'en': 'Demo'},
    'description': {'de': 'Alle Arten', 'en': 'All kinds'},
    'version': '0.2.0',
    'ghostwriter': '>=1.7',
    'kinds': list(plugins.KINDS),
    'commands': [{'de': 'Demo', 'en': 'Demo', 'short': 'DE'}],
    'capabilities': {'chat': ['scaffold'], 'scripts': ['check']},
    'secrets': ['DEMO_KEY'],
    'data_levels': ['book', 'series', 'library'],
    'settings': {'type': 'object', 'properties': {'region': {'type': 'string'}}},
    'blocks': {'steckbrief': {'kind': 'block', 'title': {'de': 'Steckbrief', 'en': 'Profile'},
                              'attributes': {'type': 'object', 'required': ['ort'], 'properties': {'ort': {'type': 'string', 'pattern': '^pl-'}}},
                              'render': {'latex': 'blocks/steckbrief.tex.py', 'text': 'blocks/steckbrief.txt.py'}}},
    'hooks': {'back_matter': {'script': 'hooks/anhang.py', 'priority': 50}},
}


def make_full_plugin(base, data=None, name='demo', files=('blocks/steckbrief.tex.py', 'blocks/steckbrief.txt.py', 'hooks/anhang.py')):
    folder = make_plugin(base, dict(data or FULL, name=name), name=name)
    for rel in files:
        (folder / rel).parent.mkdir(parents=True, exist_ok=True)
        (folder / rel).write_text('# Platzhalter, wird im Kern nie ausgeführt\n', encoding='utf-8')
    return folder


class RegistryTest(unittest.TestCase):
    """B0 (#812): ein Weg zu den eingeschalteten, eingespielten und gültigen Plugins, nur lesend."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)

    def book(self, cfg, install=('hello', 'demo')):
        book = make_book(self.base, cfg, install=False)
        if 'hello' in install:
            make_plugin(book / '.ghostwriter' / 'plugins')
        if 'demo' in install:
            make_full_plugin(book / '.ghostwriter' / 'plugins')
        return book

    def test_registry_lists_enabled_installed_valid_plugins_sorted_by_name(self):
        book = self.book({'hello': {}, 'demo': {'region': 'Adria'}})
        entries = plugins.registry(book)
        self.assertEqual([e['name'] for e in entries], ['demo', 'hello'])
        demo = entries[0]
        self.assertEqual(demo['version'], '0.2.0')
        self.assertEqual(demo['kinds'], list(plugins.KINDS))
        self.assertEqual(demo['levels'], ['book', 'series', 'library'])
        self.assertEqual(demo['capabilities'], {'chat': ['scaffold'], 'scripts': ['check'], 'network': []})
        self.assertEqual(demo['secrets'], ['DEMO_KEY'])
        self.assertEqual(demo['folder'], book / '.ghostwriter' / 'plugins' / 'demo')
        self.assertEqual(demo['data']['hooks']['back_matter']['priority'], 50)

    def test_registry_skips_disabled_missing_and_broken_plugins(self):
        book = self.book({'hello': {}, 'demo': {}, 'film': {}})          # film ist eingeschaltet, aber nicht eingespielt
        self.assertEqual([e['name'] for e in plugins.registry(book)], ['demo', 'hello'])
        (book / '.ghostwriter/plugins/demo/plugin.yml').write_text('name: [kaputt\n', encoding='utf-8')
        self.assertEqual([e['name'] for e in plugins.registry(book)], ['hello'])
        self.assertEqual({s['name']: s['state'] for s in plugins.status(book)}, {'demo': 'fehlerhaft', 'film': 'fehlt', 'hello': 'ok'})

    def test_book_without_plugins_has_an_empty_registry(self):
        for cfg in (None, {}):
            base = Path(tempfile.mkdtemp(dir=self.base))
            book = make_book(base, cfg, install=True)       # eingespielt, aber nicht eingeschaltet
            self.assertEqual(plugins.registry(book), [])
            self.assertEqual(plugins.for_kind(book, 'checks'), [])

    def test_for_kind_filters_by_declared_kind(self):
        book = self.book({'hello': {}, 'demo': {}})
        self.assertEqual([e['name'] for e in plugins.for_kind(book, 'instructions')], ['demo', 'hello'])
        self.assertEqual([e['name'] for e in plugins.for_kind(book, 'blocks')], ['demo'])
        for kind in plugins.KINDS:
            self.assertIn('demo', [e['name'] for e in plugins.for_kind(book, kind)])
        with self.assertRaises(ValueError):
            plugins.for_kind(book, 'nonsense')

    def test_registry_changes_nothing_in_the_book(self):
        book = self.book({'hello': {}, 'demo': {}})
        before = sorted((str(p.relative_to(book)), p.read_bytes()) for p in book.rglob('*') if p.is_file())
        plugins.registry(book)
        plugins.for_kind(book, 'blocks')
        self.assertEqual(before, sorted((str(p.relative_to(book)), p.read_bytes()) for p in book.rglob('*') if p.is_file()))

    def test_core_version_too_old_keeps_the_plugin_out(self):
        book = self.book({'demo': {}})
        self.assertEqual(plugins.registry(book, core='1.6.3'), [])
        self.assertEqual([e['name'] for e in plugins.registry(book, core='1.8.0')], ['demo'])

    def test_findings_are_only_added_never_removed(self):
        base = ['Kapitel 1: Pflichtangabe fehlt']
        merged = plugins.merge_findings(base, 'demo', ['Ort pl-x unbekannt'])
        self.assertEqual(merged, ['Kapitel 1: Pflichtangabe fehlt', 'Plugin demo: Ort pl-x unbekannt'])
        self.assertEqual(base, ['Kapitel 1: Pflichtangabe fehlt'])      # Eingabe bleibt unverändert
        self.assertEqual(plugins.merge_findings(base, 'demo', []), base)
        for bad in ('Text', None, [1], [''], {'a': 'b'}):
            with self.assertRaises(ValueError, msg=repr(bad)):
                plugins.merge_findings(base, 'demo', bad)

    def test_export_dir_is_next_to_the_book(self):
        book = Path('/buch')
        self.assertEqual(plugins.export_dir(book, 'guide'), Path('/buch/exports/guide'))
        for bad in ('../x', 'Guide', '', 'a/b'):
            with self.assertRaises(ValueError, msg=bad):
                plugins.export_dir(book, bad)


class BlocksAndHooksFormatTest(unittest.TestCase):
    """Schnittstelle der Bausteine und Hooks (#791): Zuordnung nach Namen, Dateien im Plugin-Ordner."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)

    def check(self, change=None, files=None):
        data = yaml.safe_load(yaml.safe_dump(FULL))
        if change:
            change(data)
        kwargs = {} if files is None else {'files': files}
        folder = make_full_plugin(self.base / str(len(list(self.base.iterdir()))), data, **kwargs)
        return plugins.check(folder, core='1.8.0')

    def test_full_plugin_is_valid(self):
        self.assertEqual(self.check(), [])

    def test_old_list_form_is_rejected(self):
        errors = self.check(lambda d: d.update(blocks=[{'name': 'steckbrief'}], hooks=[{'at': 'back_matter'}]))
        self.assertTrue(any('blocks' in e for e in errors) and any('hooks' in e for e in errors), errors)

    def test_block_needs_kind_and_text_fallback(self):
        for change in (lambda d: d['blocks']['steckbrief'].pop('kind'),
                       lambda d: d['blocks']['steckbrief'].update(kind='gross'),
                       lambda d: d['blocks']['steckbrief']['render'].pop('text'),
                       lambda d: d['blocks']['steckbrief']['render'].update(pdf='x.py'),
                       lambda d: d['blocks'].update({'Bad Name': d['blocks']['steckbrief']})):
            self.assertTrue(self.check(change), change)

    def test_hook_priority_and_fields(self):
        for change in (lambda d: d['hooks']['back_matter'].update(priority=-1),
                       lambda d: d['hooks']['back_matter'].update(priority='früh'),
                       lambda d: d['hooks']['back_matter'].update(extra=1),
                       lambda d: d['hooks']['back_matter'].pop('script')):
            self.assertTrue(self.check(change), change)

    def test_referenced_files_must_exist_inside_the_plugin_folder(self):
        errors = self.check(files=('blocks/steckbrief.txt.py', 'hooks/anhang.py'))
        self.assertEqual(len(errors), 1)
        self.assertIn('blocks.steckbrief.render.latex', errors[0])
        self.assertIn('fehlt', errors[0])
        for escape in ('../x.py', '/etc/passwd', 'a/../../x.py', 'a\\b.py'):
            errors = self.check(lambda d, e=escape: d['hooks']['back_matter'].update(script=e))
            self.assertTrue(errors, escape)

    def test_block_attributes_must_be_a_json_schema(self):
        errors = self.check(lambda d: d['blocks']['steckbrief'].update(attributes={'type': 'kein-typ'}))
        self.assertTrue(any('attributes' in e for e in errors), errors)

    def test_blocks_need_the_kind_blocks(self):
        errors = self.check(lambda d: d.update(kinds=['instructions', 'data']))
        self.assertTrue(any('nur mit Art „blocks“' in e for e in errors), errors)


class VersionTest(unittest.TestCase):
    def test_satisfies(self):
        self.assertTrue(plugins.satisfies('1.7.0', '>=1.7'))
        self.assertTrue(plugins.satisfies('1.7.2', '>=1.7, <2'))
        self.assertFalse(plugins.satisfies('1.6.3', '>=1.7'))
        self.assertFalse(plugins.satisfies('2.0.0', '>=1.7, <2'))
        self.assertTrue(plugins.satisfies('1.7.0-rc.1', '==1.7'))
        with self.assertRaises(ValueError):
            plugins.satisfies('1.7', '~1.7')


class CheckTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_valid_plugin(self):
        self.assertEqual(plugins.check(make_plugin(self.base), '1.7.0'), [])

    def test_missing_fields_and_files(self):
        data = {k: v for k, v in HELLO.items() if k not in ('version', 'kinds')}
        folder = make_plugin(self.base, data)
        (folder / 'README.en.md').unlink()
        errors = plugins.check(folder, '1.7.0')
        self.assertIn('README.en.md fehlt', errors)
        self.assertTrue(any("'version' is a required property" in e for e in errors), errors)
        self.assertTrue(any("'kinds' is a required property" in e for e in errors), errors)

    def test_invalid_version_and_name(self):
        folder = make_plugin(self.base, dict(HELLO, version='1.0', name='other'))
        errors = plugins.check(folder, '1.7.0')
        self.assertTrue(any(e.startswith('plugin.yml: version') for e in errors), errors)
        self.assertTrue(any('passt nicht zum Ordner' in e for e in errors), errors)

    def test_core_too_old(self):
        folder = make_plugin(self.base, dict(HELLO, ghostwriter='>=1.8'))
        self.assertEqual(plugins.check(folder, '1.7.0'),
                         ['Kernversion zu alt: Plugin verlangt GhostWriter >=1.8, vorhanden 1.7.0'])

    def test_kinds_must_be_declared(self):
        data = dict(HELLO, kinds=['data'], blocks=[{'name': 'steckbrief'}])
        errors = plugins.check(make_plugin(self.base, data), '1.7.0')
        self.assertIn('plugin.yml: blocks/hooks nur mit Art „blocks“ in kinds', errors)
        self.assertIn('plugin.yml: commands nur mit Art „instructions“ in kinds', errors)
        data = dict(HELLO, kinds=['instructions'])
        self.assertIn('plugin.yml: data_levels nur mit Art „data“ in kinds',
                      plugins.check(make_plugin(self.base, data), '1.7.0'))

    def test_unknown_kind_and_bad_settings(self):
        data = dict(HELLO, kinds=['instructions', 'data', 'magic'], settings={'type': 'nonsense'})
        errors = plugins.check(make_plugin(self.base, data), '1.7.0')
        self.assertTrue(any(e.startswith('plugin.yml: kinds.2') for e in errors), errors)
        self.assertTrue(any('settings ist kein gültiges JSON-Schema' in e for e in errors), errors)

    def test_core_owns_use_library(self):
        data = dict(HELLO, settings={'type': 'object', 'properties': {'use_library': {'type': 'string'}}})
        self.assertIn('plugin.yml: settings.use_library gehört dem Kern',
                      plugins.check(make_plugin(self.base, data), '1.7.0'))

    def test_library_level_is_allowed(self):
        data = dict(HELLO, level='library', data_levels=['library'])
        self.assertEqual(plugins.check(make_plugin(self.base, data), '1.7.0'), [])

    def test_library_level_needs_library_data_level(self):
        data = dict(HELLO, level='library')
        self.assertIn('plugin.yml: level „library“ verlangt „library“ in data_levels (#1579)',
                      plugins.check(make_plugin(self.base, data), '1.7.0'))

    def test_unknown_level_is_rejected(self):
        errors = plugins.check(make_plugin(self.base, dict(HELLO, level='world')), '1.7.0')
        self.assertTrue(any(e.startswith('plugin.yml: level') for e in errors), errors)

    def test_cli(self):
        folder = make_plugin(self.base)
        self.assertEqual(plugins.main(['check', str(folder), '--core-version', '1.7.0']), 0)
        self.assertEqual(plugins.main(['check', str(folder), '--core-version', '1.5.0']), 1)


class WrapperTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_skill_text_has_checksum_and_limits(self):
        text = plugins.skill_text(make_plugin(self.base))
        self.assertTrue(text.startswith('---\nname: plugin-hello\n'))
        self.assertIn('Startet bei Befehl Hallo (HA).', text)
        self.assertIn(plugins.LIMITS, text)
        self.assertIn('Begrüßen.', text)
        self.assertEqual(plugins.skill_is_current(text), (True, True))
        self.assertEqual(plugins.skill_is_current(text.replace('Begrüßen.', 'Anders.')), (True, False))
        self.assertEqual(plugins.skill_is_current('# von Hand\n'), (False, False))

    def test_wrappers_write_check_and_remove(self):
        book = make_book(self.base, {'hello': {'greeting': 'Servus'}})
        changed, errors = plugins.wrappers(book)
        self.assertEqual(errors, [])
        self.assertEqual(changed, ['.claude/skills/plugin-hello/SKILL.md', 'AGENTS.md'])
        agents = (book / 'AGENTS.md').read_text(encoding='utf-8')
        self.assertIn(plugins.AGENTS_START, agents)
        self.assertIn('`.claude/skills/plugin-hello/SKILL.md`; Befehle: Hallo (HA)', agents)
        self.assertEqual(plugins.wrappers(book, write=False), ([], []))
        self.assertEqual(plugins.main(['wrappers', str(book), '--check']), 0)
        # Zweiter Lauf ändert nichts, der Block steht genau einmal da
        plugins.wrappers(book)
        self.assertEqual((book / 'AGENTS.md').read_text(encoding='utf-8').count(plugins.AGENTS_START), 1)
        # Ausschalten: Hülle und Block verschwinden
        cfg = yaml.safe_load((book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        del cfg['plugins']
        (book / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True), encoding='utf-8')
        changed, _ = plugins.wrappers(book)
        self.assertIn('.claude/skills/plugin-hello/SKILL.md', changed)
        self.assertFalse((book / '.claude' / 'skills' / 'plugin-hello').exists())
        self.assertEqual((book / 'AGENTS.md').read_text(encoding='utf-8'), '# Hinweise\n\nText.\n')

    def test_hand_edited_wrapper_is_kept(self):
        book = make_book(self.base, {'hello': {}})
        plugins.wrappers(book)
        skill = book / '.claude' / 'skills' / 'plugin-hello' / 'SKILL.md'
        skill.write_text(skill.read_text(encoding='utf-8') + 'Eigenes\n', encoding='utf-8')
        (book / '.ghostwriter' / 'plugins' / 'hello' / 'ANLEITUNG.md').write_text('Neu\n', encoding='utf-8')
        changed, errors = plugins.wrappers(book)
        self.assertEqual(errors, ['.claude/skills/plugin-hello/SKILL.md ist von Hand geändert und wird nicht überschrieben'])
        self.assertIn('Eigenes', skill.read_text(encoding='utf-8'))
        self.assertEqual(plugins.main(['wrappers', str(book), '--check']), 1)


class BookTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_schema_accepts_plugins(self):
        cfg = yaml.safe_load((ROOT / 'ghostwriter.yml').read_text(encoding='utf-8'))
        cfg['plugins'] = {'guide': {'use_library': True}, 'film': {}}
        self.assertEqual(list(validate_project.GHOSTWRITER.iter_errors(cfg)), [])
        cfg['plugins'] = {'Guide': {}}
        self.assertNotEqual(list(validate_project.GHOSTWRITER.iter_errors(cfg)), [])
        cfg['plugins'] = {'guide': {'use_library': 'ja'}}
        self.assertNotEqual(list(validate_project.GHOSTWRITER.iter_errors(cfg)), [])

    def test_settings_checked_against_plugin_schema(self):
        book = make_book(self.base, {'hello': {'greeting': 3, 'use_library': True}})
        config = yaml.safe_load((book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        errors, warnings = plugins.book_problems(book, config)
        self.assertEqual(errors, ["ghostwriter.yml: plugins.hello.greeting: 3 is not of type 'string'"])
        self.assertEqual(warnings, [])

    def test_missing_install_and_orphan_data_are_hints(self):
        book = make_book(self.base, {'hello': {}}, install=False)
        (book / 'plugins' / 'film').mkdir(parents=True)
        (book / 'plugins' / 'film' / 'szenen.yml').write_text('a: 1\n', encoding='utf-8')
        config = yaml.safe_load((book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        errors, warnings = plugins.book_problems(book, config)
        self.assertEqual(errors, [])
        self.assertEqual(warnings, [
            'Plugin „hello“ ist eingeschaltet, aber noch nicht eingespielt (.ghostwriter/plugins/hello/ fehlt)',
            'Daten eines ausgeschalteten Plugins: plugins/film/ (bleiben erhalten)'])
        self.assertEqual(validate_project.plugin_warnings(book), warnings)
        self.assertEqual(plugins.status(book), [{'name': 'hello', 'state': 'fehlt', 'version': '', 'errors': []}])
        (book / 'library.json').write_text('{}', encoding='utf-8')   # Standard-Branch: bibliotheksweite Daten
        self.assertEqual(plugins.book_problems(book, config)[1], warnings[:1])

    def test_broken_install_is_error(self):
        book = make_book(self.base, {'hello': {}})
        (book / '.ghostwriter' / 'plugins' / 'hello' / 'README.md').unlink()
        config = yaml.safe_load((book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        self.assertEqual(plugins.book_problems(book, config)[0], ['.ghostwriter/plugins/hello: README.md fehlt'])

    def test_program_repo_has_no_plugins(self):
        repo = self.base / 'repo'
        (repo / 'plugins' / 'guide').mkdir(parents=True)
        (repo / 'plugins' / 'guide' / 'haefen.yml').write_text('a: 1\n', encoding='utf-8')
        errors = [e for e in library.program_problems(repo, manifest={'version': '1.7.0'})[0] if 'plugins/' in e]
        self.assertEqual(len(errors), 1)
        self.assertTrue(errors[0].startswith('plugins/ im Programm-Repository (1 Dateien)'))


if __name__ == '__main__':
    unittest.main()
