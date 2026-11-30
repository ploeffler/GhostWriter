"""Befehle und Vorlagen der Plugins über die Registry (#812-a): plugins.py commands/templates/apply-template, sections.py add --template."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import plugins  # noqa: E402
import sections  # noqa: E402
import validate_project  # noqa: E402

SECTION_TEXT = (ROOT / 'templates/section.md').read_text(encoding='utf-8').replace('## Ziel des Abschnitts', '## Hafen-Steckbrief')


def plugin_data(name='guide', commands=None, templates=None, kinds=('instructions', 'templates')):
    data = {'name': name, 'title': {'de': 'Führer', 'en': 'Guide'}, 'description': {'de': 'Revierführer', 'en': 'Area guide'},
            'version': '0.1.0', 'ghostwriter': '>=1.7', 'kinds': list(kinds),
            'commands': [{'de': 'Führer', 'en': 'Guide', 'short': 'GD'}] if commands is None else commands}
    data['templates'] = templates if templates is not None else {
        'revier': {'for': 'book', 'title': {'de': 'Revier-Gerüst', 'en': 'Area scaffold'}, 'description': {'de': 'Orte und Notizen', 'en': 'Places and notes'},
                   'files': ['orte.yml', 'notizen/leer.md']},
        'hafen': {'for': 'section', 'title': {'de': 'Hafen-Steckbrief', 'en': 'Harbour profile'}, 'file': 'section-hafen.md'}}
    return data


def make_plugin(book, data, files=None):
    folder = Path(book) / '.ghostwriter' / 'plugins' / data['name']
    (folder / 'templates' / 'notizen').mkdir(parents=True, exist_ok=True)
    (folder / 'plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')
    for name, text in {'ANLEITUNG.md': '## Ablauf\n', 'README.md': '# x\n', 'README.en.md': '# x\n'}.items():
        (folder / name).write_text(text, encoding='utf-8')
    for rel, text in (files or {'orte.yml': 'orte: []\n', 'notizen/leer.md': '# Notizen\n', 'section-hafen.md': SECTION_TEXT}).items():
        (folder / 'templates' / rel).parent.mkdir(parents=True, exist_ok=True)
        (folder / 'templates' / rel).write_text(text, encoding='utf-8')
    return folder


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.book = Path(self.tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.book)

    def enable(self, *names):
        path = self.book / 'ghostwriter.yml'
        cfg = yaml.safe_load(path.read_text(encoding='utf-8'))
        cfg['plugins'] = {name: {} for name in names}
        path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')


class CommandsTest(Base):
    def test_commands_of_enabled_plugins_in_both_languages(self):
        make_plugin(self.book, plugin_data())
        make_plugin(self.book, plugin_data('film', commands=[{'de': 'Film', 'en': 'Film', 'short': 'FI'}, {'de': 'Buchteaser', 'en': 'Book teaser', 'short': 'BT'}], templates={}))
        self.enable('guide', 'film')
        de = plugins.commands(self.book)
        self.assertEqual([(c['plugin'], c['command'], c['short']) for c in de], [('film', 'Film', 'FI'), ('film', 'Buchteaser', 'BT'), ('guide', 'Führer', 'GD')])
        self.assertEqual(de[2]['plugin_title'], 'Führer')
        self.assertEqual(de[2]['description'], 'Revierführer')
        en = plugins.commands(self.book, 'en')
        self.assertEqual([c['command'] for c in en], ['Film', 'Book teaser', 'Guide'])
        self.assertEqual(en[2]['description'], 'Area guide')

    def test_disabled_missing_or_non_instruction_plugins_have_no_commands(self):
        make_plugin(self.book, plugin_data())
        self.assertEqual(plugins.commands(self.book), [])                 # eingespielt, nicht eingeschaltet
        self.enable('guide', 'film')                                      # film nicht eingespielt
        self.assertEqual([c['plugin'] for c in plugins.commands(self.book)], ['guide'])
        make_plugin(self.book, plugin_data(kinds=('templates',), commands=[]))
        self.assertEqual(plugins.commands(self.book), [])

    def test_duplicate_and_core_shorts_are_hints_not_errors(self):
        make_plugin(self.book, plugin_data('alpha', commands=[{'de': 'Alpha', 'en': 'Alpha', 'short': 'XY'}], templates={}))
        make_plugin(self.book, plugin_data('beta', commands=[{'de': 'Beta', 'en': 'Beta', 'short': 'XY'}, {'de': 'Material', 'en': 'Material', 'short': 'ME'}], templates={}))
        self.enable('alpha', 'beta')
        notes = plugins.command_problems(self.book)
        self.assertEqual(len(notes), 2)
        self.assertIn('Kürzel XY nennen die Plugins „alpha“ und „beta“; es gilt „alpha“', notes[0] + notes[1])
        self.assertIn('Kürzel ME des Plugins „beta“', ' '.join(notes))
        cfg = yaml.safe_load((self.book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        errors, warnings = plugins.book_problems(self.book, cfg)
        self.assertEqual(errors, [])
        self.assertTrue(any('Kürzel XY' in w for w in warnings))

    def test_shipped_plugins_do_not_clash_with_core_shorts(self):
        for short in ('FI', 'BT', 'HA', 'GD'):
            self.assertNotIn(short, plugins.core_shorts())

    def test_core_shorts_cover_the_shorts_named_in_start_md(self):
        import re
        named = set(re.findall(r'[Kk]ürzel [`*]*([A-Z]{2,3})[`*]*', (ROOT / 'START.md').read_text(encoding='utf-8')))
        self.assertTrue(named, 'START.md nennt keine Kürzel mehr')
        self.assertEqual(named - set(plugins.core_shorts()), set())

    def test_cli_commands_and_templates(self):
        make_plugin(self.book, plugin_data())
        self.enable('guide')
        run = lambda *a: subprocess.run([sys.executable, str(ROOT / 'scripts/plugins.py'), *a], capture_output=True, text=True)
        out = run('commands', str(self.book), '--json')
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertEqual(json.loads(out.stdout)['commands'][0]['short'], 'GD')
        text = run('commands', str(self.book), '--language', 'en').stdout
        self.assertIn('Guide (GD) · Plugin guide: Area guide', text)
        listing = json.loads(run('templates', str(self.book), '--for', 'section', '--json').stdout)['templates']
        self.assertEqual([t['id'] for t in listing], ['guide/hafen'])


class TemplatesTest(Base):
    def setUp(self):
        super().setUp()
        make_plugin(self.book, plugin_data())
        self.enable('guide')

    def test_templates_listed_by_scope_and_language(self):
        every = plugins.templates(self.book)
        self.assertEqual([t['id'] for t in every], ['guide/hafen', 'guide/revier'])
        self.assertEqual([t['id'] for t in plugins.templates(self.book, 'book')], ['guide/revier'])
        self.assertEqual(plugins.templates(self.book, 'section', 'en')[0]['title'], 'Harbour profile')
        self.assertEqual(plugins.templates(self.book, 'book')[0]['files'], ['orte.yml', 'notizen/leer.md'])
        with self.assertRaises(ValueError):
            plugins.templates(self.book, 'chapter')

    def test_not_enabled_plugin_offers_nothing(self):
        self.enable()
        self.assertEqual(plugins.templates(self.book), [])
        with self.assertRaises(ValueError):
            plugins.apply_template(self.book, 'guide/revier')

    def test_apply_book_template_copies_only_under_plugin_data_and_never_overwrites(self):
        done = plugins.apply_template(self.book, 'guide/revier', dry_run=True)
        self.assertEqual(done, {'written': ['plugins/guide/orte.yml', 'plugins/guide/notizen/leer.md'], 'skipped': []})
        self.assertFalse((self.book / 'plugins').exists())              # Probelauf schreibt nichts
        done = plugins.apply_template(self.book, 'guide/revier')
        self.assertEqual(len(done['written']), 2)
        self.assertEqual((self.book / 'plugins/guide/orte.yml').read_text(), 'orte: []\n')
        (self.book / 'plugins/guide/orte.yml').write_text('orte: [Triest]\n', encoding='utf-8')
        again = plugins.apply_template(self.book, 'guide/revier')
        self.assertEqual(again, {'written': [], 'skipped': ['plugins/guide/orte.yml', 'plugins/guide/notizen/leer.md']})
        self.assertEqual((self.book / 'plugins/guide/orte.yml').read_text(), 'orte: [Triest]\n')   # Eigenes bleibt
        self.assertEqual(validate_project.check_project(self.book), [])

    def test_section_template_is_not_a_book_template_and_vice_versa(self):
        with self.assertRaises(ValueError):
            plugins.apply_template(self.book, 'guide/hafen')
        with self.assertRaises(ValueError):
            plugins.section_template(self.book, 'guide/revier')

    def test_cli_apply_template(self):
        run = lambda *a: subprocess.run([sys.executable, str(ROOT / 'scripts/plugins.py'), 'apply-template', *a], capture_output=True, text=True)
        self.assertIn('würde angelegt: plugins/guide/orte.yml', run('guide/revier', str(self.book), '--dry-run').stdout)
        self.assertEqual(run('guide/revier', str(self.book)).returncode, 0)
        self.assertIn('vorhanden, nicht überschrieben', run('guide/revier', str(self.book)).stdout)
        bad = run('guide/gibtsnicht', str(self.book))
        self.assertEqual(bad.returncode, 1)
        self.assertIn('gibt es nicht', bad.stderr)

    def test_symlink_out_of_the_plugin_folder_is_refused(self):
        outside = Path(self.tmp.name) / 'geheim.txt'
        outside.write_text('nicht ins Buch\n', encoding='utf-8')
        link = self.book / '.ghostwriter/plugins/guide/templates/orte.yml'
        link.unlink()
        link.symlink_to(outside)
        errors = plugins.check(self.book / '.ghostwriter/plugins/guide', core='1.8.0')
        self.assertTrue(any('Symlink' in e for e in errors), errors)
        with self.assertRaises(ValueError):
            plugins.apply_template(self.book, 'guide/revier')
        self.assertFalse((self.book / 'plugins/guide/orte.yml').exists())


class SectionTemplateTest(Base):
    def setUp(self):
        super().setUp()
        make_plugin(self.book, plugin_data())
        self.enable('guide')

    def test_add_section_from_plugin_template(self):
        out = sections.cmd_add(self.book, '1', 'Hafen Triest', position=2, template='guide/hafen')
        self.assertIn('1.2', out)
        cfg = yaml.safe_load((self.book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        new = next(s for s in cfg['structure']['chapters'][0]['sections'] if s['id'] == 'sec-01-02-hafen-triest')
        text = (self.book / new['path']).read_text(encoding='utf-8')
        self.assertIn('## Hafen-Steckbrief', text)
        self.assertIn('number: "1.2"', text)
        self.assertIn('# 1.2 Hafen Triest', text)
        self.assertNotIn('<STABILE-ID>', text)
        self.assertEqual(validate_project.check_project(self.book), [])

    def test_default_template_is_unchanged_without_option(self):
        sections.cmd_add(self.book, '1', 'Ohne Vorlage', position=2)
        cfg = yaml.safe_load((self.book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        new = next(s for s in cfg['structure']['chapters'][0]['sections'] if s['id'] == 'sec-01-02-ohne-vorlage')
        self.assertIn('## Ziel des Abschnitts', (self.book / new['path']).read_text(encoding='utf-8'))

    def test_unknown_or_broken_template_stops_without_writing(self):
        before = (self.book / 'ghostwriter.yml').read_text(encoding='utf-8')
        for ref in ('guide/gibtsnicht', 'guide/revier', 'film/hafen'):
            with self.assertRaises(SystemExit, msg=ref):
                sections.cmd_add(self.book, '1', 'Neu', template=ref)
        folder = self.book / '.ghostwriter/plugins/guide'
        (folder / 'templates/section-hafen.md').write_text('# ohne Platzhalter\n', encoding='utf-8')
        with self.assertRaises(SystemExit):
            sections.cmd_add(self.book, '1', 'Neu', template='guide/hafen')
        self.assertEqual((self.book / 'ghostwriter.yml').read_text(encoding='utf-8'), before)


class TemplateFormatTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)

    def check(self, **change):
        data = plugin_data()
        data.update(change)
        shutil.rmtree(self.base / '.ghostwriter', ignore_errors=True)
        return plugins.check(make_plugin(self.base, data), core='1.8.0')

    def test_valid_plugin(self):
        self.assertEqual(self.check(), [])

    def test_templates_need_the_kind_and_valid_fields(self):
        self.assertTrue(any('nur mit Art' in e for e in self.check(kinds=['instructions'])))
        good = plugin_data()['templates']
        broken = [{'revier': dict(good['revier'], file='x.md')},                       # book mit file
                  {'hafen': {k: v for k, v in good['hafen'].items() if k != 'file'}},   # section ohne file
                  {'revier': dict(good['revier'], **{'for': 'chapter'})},
                  {'revier': dict(good['revier'], files=['../x.yml'])},
                  {'Bad Name': good['revier']}]
        for templates in broken:
            self.assertTrue(self.check(templates=templates), templates)

    def test_missing_template_file_and_section_without_placeholders(self):
        data = plugin_data()
        folder = make_plugin(self.base, data)
        (folder / 'templates/orte.yml').unlink()
        errors = plugins.check(folder, core='1.8.0')
        self.assertTrue(any('templates.revier.files' in e and 'fehlt' in e for e in errors), errors)
        (folder / 'templates/orte.yml').write_text('orte: []\n')
        (folder / 'templates/section-hafen.md').write_text('# kein Gerüst\n')
        errors = plugins.check(folder, core='1.8.0')
        self.assertTrue(any('Abschnittsvorlage' in e for e in errors), errors)


if __name__ == '__main__':
    unittest.main()
