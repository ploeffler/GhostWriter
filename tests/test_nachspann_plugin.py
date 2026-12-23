"""Plugin-Teile im Nachspann (#1825): structure.back_matter mit kind: plugin, mehrere Teile je Plugin, Prüfung ohne die
Artregeln für Kern-Teile, Plugin und Hook back_matter.

Das Buch ist die Testfixture adhs mit einem angelegten Glossar; das Plugin entsteht im Test (lokal, kein Netz).
"""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import assemble  # noqa: E402
import blocks  # noqa: E402
import matter  # noqa: E402
import render_view  # noqa: E402
import validate_project  # noqa: E402

HOOK = "import json,sys\njson.load(sys.stdin)\nprint('# Verzeichnis')\n"
PART = {'id': 'mat-psm', 'kind': 'plugin', 'plugin': 'index', 'part': 'psm', 'title': 'PSM-Index'}


def book(case):
    tmp = tempfile.TemporaryDirectory()
    case.addCleanup(tmp.cleanup)
    base = Path(tmp.name) / 'buch'
    shutil.copytree(ROOT / 'tests/fixtures/adhs', base)
    matter.add(base, 'glossary')
    return base


def configure(base, *parts, plugins=None):
    """Nachspann-Teile und plugins.<name> in ghostwriter.yml eintragen (Test vereinfacht die Formatierung)."""
    path = base / 'ghostwriter.yml'
    cfg = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    back = cfg['structure'].setdefault('back_matter', [])
    for part in parts:
        back.append(dict(part))
    for name, settings in (plugins or {}).items():
        cfg.setdefault('plugins', {})[name] = settings
    path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')


def install(base, name='index', kinds=('blocks',), hook=True, enable=True):
    """Plugin unter .ghostwriter/plugins/<name>/ einspielen; `hook` meldet den Satz-Hook back_matter an."""
    folder = base / '.ghostwriter' / 'plugins' / name
    data = {'name': name, 'title': {'de': 'Index', 'en': 'Index'}, 'description': {'de': 'Testplugin', 'en': 'Test plugin'},
            'version': '0.1.0', 'ghostwriter': '>=1.9', 'kinds': list(kinds)}
    if hook:
        data['hooks'] = {'back_matter': {'script': 'hooks/nachspann.py'}}
        (folder / 'hooks').mkdir(parents=True, exist_ok=True)
        (folder / 'hooks' / 'nachspann.py').write_text(HOOK, encoding='utf-8')
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
    for name_doc in ('ANLEITUNG.md', 'README.md', 'README.en.md'):
        (folder / name_doc).write_text('# Testplugin\n', encoding='utf-8')
    if enable:
        configure(base, plugins={name: {}})


class PluginPartTest(unittest.TestCase):
    def test_two_parts_of_one_plugin_pass(self):
        base = book(self)
        install(base)
        configure(base, PART, dict(PART, id='mat-orte', part='orte', title='Ortsindex'))
        self.assertEqual(validate_project.check_project(base), [])

    def test_plugin_part_has_no_file_and_no_kind_rule(self):
        base = book(self)
        install(base)
        configure(base, PART)
        errors = validate_project.check_project(base)
        self.assertEqual(errors, [])
        self.assertFalse(any('Glossar steht mehrfach' in e for e in errors))
        self.assertFalse(any('ID passt nicht zur Art' in e for e in errors))

    def test_core_part_rules_stay_strict(self):
        base = book(self)
        install(base)
        configure(base, PART, {'id': 'mat-glossar2', 'kind': 'glossary', 'title': 'Glossar 2', 'path': 'matter/glossar2.md'})
        (base / 'matter/glossar2.md').write_text((base / 'matter/glossar.md').read_text(encoding='utf-8'), encoding='utf-8')
        errors = validate_project.check_project(base)
        self.assertTrue(any('Glossar steht mehrfach' in e for e in errors), errors)
        self.assertTrue(any('ID passt nicht zur Art glossary' in e for e in errors), errors)

    def test_disabled_plugin_is_an_error(self):
        base = book(self)
        install(base, enable=False)
        configure(base, PART)
        errors = validate_project.check_project(base)
        self.assertTrue(any('Plugin-Teil mat-psm: Plugin „index“ ist nicht eingeschaltet' in e for e in errors), errors)

    def test_plugin_without_blocks_kind_is_an_error(self):
        base = book(self)
        install(base, kinds=('data',), hook=False)
        configure(base, PART)
        errors = validate_project.check_project(base)
        self.assertTrue(any('Art blocks' in e for e in errors), errors)

    def test_plugin_without_back_matter_hook_is_an_error(self):
        base = book(self)
        install(base, hook=False)
        configure(base, PART)
        errors = validate_project.check_project(base)
        self.assertTrue(any('meldet keinen Hook back_matter an' in e for e in errors), errors)

    def test_duplicate_part_id_is_reported(self):
        base = book(self)
        install(base)
        configure(base, PART, dict(PART, title='PSM-Index doppelt'))
        errors = blocks.problems(base)[0]
        self.assertIn('Plugin-Teil mat-psm steht mehrfach im Nachspann', errors)
        joined = '\n'.join(validate_project.check_project(base))
        self.assertIn('Vor-/Nachspann-ID doppelt: mat-psm', joined)

    def test_schema_rejects_file_on_plugin_part_and_missing_file_on_core_part(self):
        base = book(self)
        install(base)
        configure(base, dict(PART, path='matter/psm.md'))
        self.assertTrue(any('not valid under any of the given schemas' in e for e in validate_project.check_project(base)))
        configure(base)
        cfg = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        cfg['structure']['back_matter'] = [{'id': 'mat-epilog', 'kind': 'epilogue', 'title': 'Epilog'}]
        (base / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        self.assertTrue(any("'path' is a required property" in e or 'not valid under any' in e for e in validate_project.check_project(base)))

    def test_part_script_of_an_enabled_plugin(self):
        base = book(self)
        install(base)
        configure(base, PART)
        (folder, script), why = blocks.part_script(base, 'index')
        self.assertIsNone(why)
        self.assertEqual(folder.name, 'index')
        self.assertEqual(script, 'hooks/nachspann.py')

    def test_book_without_plugin_parts_is_unchanged(self):
        base = book(self)
        self.assertEqual(validate_project.check_project(base), [])
        self.assertEqual(blocks.problems(base), ([], []))


class AssemblyTest(unittest.TestCase):
    """Q529: der Teil steht an seiner Stelle im Nachspann, der Hook läuft nicht doppelt."""

    def config(self, base):
        return yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))

    def test_parts_stand_in_book_order(self):
        base = book(self)
        install(base)
        configure(base, PART, dict(PART, id='mat-orte', part='orte', title='Ortsindex'))
        matter.add(base, 'epilogue')
        parts = assemble.matter_parts(base, self.config(base))
        back = [p for p in parts if p[0] == 'back']
        ids = [p[1]['id'] for p in back]
        self.assertEqual(ids[-2:], ['mat-psm', 'mat-orte'], 'Plugin-Teile in der Reihenfolge von ghostwriter.yml')
        self.assertIn('mat-epilog', ids)
        md = {p[1]['id']: p[2] for p in back}
        self.assertEqual(md['mat-psm'], '# Verzeichnis\n')
        self.assertEqual(md['mat-orte'], '# Verzeichnis\n')
        self.assertTrue(next(p[3] for p in back if p[1]['id'] == 'mat-psm'), 'Plugin-Teile brauchen keinen Abschluss')

    def test_hook_is_not_applied_a_second_time(self):
        base = book(self)
        install(base)
        configure(base, PART)
        ctx = blocks.context(base, self.config(base), 'de')
        text, findings = blocks.expand('Kapiteltext.\n', 'pdf', ctx)
        self.assertEqual(text.count('# Verzeichnis'), 0, text)
        self.assertEqual(findings, [])
        self.assertIn('index', blocks.declared_plugins(self.config(base)))

    def test_hook_still_appends_without_declared_part(self):
        base = book(self)
        install(base)
        ctx = blocks.context(base, self.config(base), 'de')
        text, _ = blocks.expand('Kapiteltext.\n', 'pdf', ctx)
        self.assertIn('# Verzeichnis', text)

    def test_matter_view_and_list_know_the_part(self):
        base = book(self)
        install(base)
        configure(base, PART)
        rows = render_view.matter_rows(base, self.config(base))
        row = next(r for r in rows if r['MATTER_ID'] == 'mat-psm')
        self.assertEqual((row['MATTER_KIND'], row['MATTER_STATUS'], row['MATTER_AREA']), ('plugin', 'plugin', 'back'))
        out = self.view(base, 'matter')
        self.assertIn('PSM-Index', out)
        self.assertIn('Teil des Plugins „index“ (Teil „psm“)', out)
        detail = self.view(base, 'matter', 'mat-psm')
        self.assertIn('Den Text dieses Teils liefert das Plugin', detail)
        self.assertNotIn('Manuskript', detail)

    def test_tools_that_expect_a_file_skip_the_part(self):
        """Werkzeuge mit einer Datei je Teil überspringen Plugin-Teile (#1860)."""
        import analyze, build_index, checks, stale
        base = book(self)
        install(base)
        configure(base, PART)
        config = self.config(base)
        self.assertEqual(stale.warning_lines(base, config), [])
        self.assertIsNone(checks.manuscript(base, config, 'mat-psm'))
        self.assertNotIn('PSM-Index', analyze.section_paths(config))
        self.assertNotIn('mat-psm', [m['id'] for m in build_index.build(base, config)['matter']])

    def view(self, base, *args):
        import subprocess
        return subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(base), *args, '--text'],
                              capture_output=True, text=True, check=True).stdout


class AddPartTest(unittest.TestCase):
    """Q529: den Teil eintragen, ohne dass die Kernteile ihre Felder verlieren."""

    def test_add_writes_plugin_and_part_without_path(self):
        base = book(self)
        install(base)
        item = matter.add_plugin_part(base, 'index', 'psm', title='PSM-Index')
        self.assertEqual(item, {'id': 'mat-index-psm', 'kind': 'plugin', 'plugin': 'index', 'part': 'psm', 'title': 'PSM-Index'})
        cfg = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        entry = cfg['structure']['back_matter'][-1]
        self.assertEqual((entry['kind'], entry['plugin'], entry['part']), ('plugin', 'index', 'psm'))
        self.assertNotIn('path', entry)
        with self.assertRaises(SystemExit):
            matter.add_plugin_part(base, 'index', 'psm')
        out = matter.add(base, 'epilogue')
        cfg = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        self.assertEqual([i['id'] for i in cfg['structure']['back_matter']], ['mat-epilog', 'mat-glossar', 'mat-index-psm'])
        self.assertEqual(cfg['structure']['back_matter'][2]['plugin'], 'index')
        self.assertIn('path', cfg['structure']['back_matter'][0])


if __name__ == '__main__':
    unittest.main()
