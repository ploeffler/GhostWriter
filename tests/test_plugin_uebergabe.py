"""Q32 (#645 M2): Übergabe von Kernskills und Kernbefehlen an Plugins – Kernkürzel, Rückfall, Prüfbarkeit der Skills. Lokal, kein Netz."""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import plugin_fixtures as F  # noqa: E402
import plugins  # noqa: E402
import sync_skills  # noqa: E402


class HandoverTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def book(self, extra):
        self.count = getattr(self, 'count', 0) + 1
        book = F.demo_book(self.tmp / f'b{self.count}')
        path = book / F.INSTALL / 'demo/plugin.yml'
        data = yaml.safe_load(path.read_text(encoding='utf-8'))
        data.update(extra)
        path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
        return book

    def command(self, short):
        return {'de': 'Figurenbild', 'en': 'Character image', 'short': short}

    def test_core_skills_and_shorts_exist(self):
        for function, (skill, short) in plugins.HANDOVER.items():
            with self.subTest(function=function):
                self.assertIn(skill, sync_skills.NAMES)
                self.assertTrue((ROOT / '.claude/skills' / skill / 'SKILL.md').is_file())
                self.assertIn(short, plugins.core_shorts())

    def test_colorieren_stays_in_core(self):
        self.assertNotIn('colorieren', plugins.HANDOVER)

    def test_handover_with_the_core_short_is_clean(self):
        book = self.book({'replaces': ['figuren'], 'commands': [self.command('FB')]})
        self.assertEqual(plugins.handovers(book), [{'function': 'figuren', 'plugin': 'demo', 'skill': 'ghostwriter-figurenbild', 'short': 'FB', 'covered': True}])
        self.assertEqual(plugins.handover_problems(book), [])
        self.assertFalse([n for n in plugins.command_problems(book) if 'FB' in n])

    def test_foreign_plugin_does_not_get_a_core_short(self):
        book = self.book({'commands': [self.command('FB')]})
        self.assertTrue([n for n in plugins.command_problems(book) if 'FB' in n])

    def test_handover_without_the_short_is_a_note_and_the_core_stays_valid(self):
        book = self.book({'replaces': ['anekdoten'], 'commands': [self.command('XY')]})
        self.assertTrue(any('AN' in n for n in plugins.handover_problems(book)))
        errors, warnings = plugins.book_problems(book, yaml.safe_load((book / 'ghostwriter.yml').read_text(encoding='utf-8')))
        self.assertEqual(errors, [])
        self.assertTrue(any('AN' in w for w in warnings))

    def test_without_plugin_the_core_applies(self):
        book = self.book({'replaces': ['material'], 'commands': [self.command('ME')]})
        self.assertEqual(len(plugins.handovers(book)), 1)
        shutil.rmtree(book / F.INSTALL / 'demo')
        self.assertEqual(plugins.handovers(book), [])
        self.assertEqual(plugins.handover_problems(book), [])

    def test_unknown_function_is_no_handover(self):
        book = self.book({'replaces': ['figurenkarte']})
        self.assertEqual(plugins.handovers(book), [])

    def test_two_plugins_for_one_function(self):
        book = self.book({'replaces': ['figuren'], 'commands': [self.command('FB')]})
        other = book / F.INSTALL / 'zweit'
        shutil.copytree(book / F.INSTALL / 'demo', other)
        data = yaml.safe_load((other / 'plugin.yml').read_text(encoding='utf-8'))
        data['name'] = 'zweit'
        (other / 'plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
        cfg = yaml.safe_load((book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        cfg['plugins']['zweit'] = {}
        (book / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        self.assertTrue(any('übernehmen die Plugins' in n for n in plugins.handover_problems(book)))


    # Q76: Kernhinweis „Plugin aktiv“ ohne und mit Plugin; die Kernskripte zeigen ihn auf stderr, nie auf stdout.

    def test_hint_with_plugin(self):
        book = self.book({'replaces': ['figuren'], 'commands': [self.command('FB')]})
        hint = plugins.handover_hint(book, 'figuren')
        self.assertIn('„demo“', hint)
        self.assertIn('.ghostwriter/plugins/demo/ANLEITUNG.md', hint)
        self.assertIn('plugin-demo', hint)
        self.assertIn('is active', plugins.handover_hint(book, 'figuren', 'en'))

    def test_hint_other_function_is_empty(self):
        book = self.book({'replaces': ['figuren'], 'commands': [self.command('FB')]})
        self.assertEqual(plugins.handover_hint(book, 'anekdoten'), '')
        self.assertEqual(plugins.handover_hint(book, 'material'), '')

    def test_hint_without_plugin_or_short_is_empty(self):
        book = self.book({'replaces': ['material'], 'commands': [self.command('XY')]})
        self.assertEqual(plugins.handover_hint(book, 'material'), '')
        book = self.book({'replaces': ['figuren'], 'commands': [self.command('FB')]})
        shutil.rmtree(book / F.INSTALL / 'demo')
        self.assertEqual(plugins.handover_hint(book, 'figuren'), '')

    def test_hint_without_any_plugins(self):
        book = self.tmp / 'plain'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', book)
        for function in plugins.HANDOVER:
            self.assertEqual(plugins.handover_hint(book, function), '')

    def test_cli_hint(self):
        import contextlib
        import io
        book = self.book({'replaces': ['anekdoten'], 'commands': [self.command('AN')]})
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(plugins.main(['hint', 'anekdoten', str(book)]), 0)
        self.assertIn('aktiv', out.getvalue())
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            plugins.main(['hint', 'figuren', str(book)])
        self.assertEqual(out.getvalue(), '')

    def run_script(self, module, argv, book):
        import contextlib
        import importlib
        import io
        mod = importlib.import_module(module)
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            mod.main(argv)
        return out.getvalue(), err.getvalue()

    def test_core_scripts_show_hint_on_stderr_only(self):
        cases = [('figurenbild', 'figuren', 'FB', ['liste']), ('anekdoten', 'anekdoten', 'AN', ['list']), ('material', 'material', 'ME', ['list'])]
        for module, function, short, rest in cases:
            with self.subTest(module=module):
                book = self.book({'replaces': [function], 'commands': [self.command(short)]})
                argv = [str(book)] + rest
                out, err = self.run_script(module, argv, book)
                self.assertIn('Hinweis: Plugin „demo“', err)
                self.assertNotIn('Plugin „demo“', out)
                shutil.rmtree(book / F.INSTALL / 'demo')
                out, err = self.run_script(module, argv, book)
                self.assertNotIn('Plugin', err)

    def test_colorize_has_no_hint(self):
        book = self.book({'replaces': ['material'], 'commands': [self.command('ME')]})
        import contextlib
        import io
        import material
        err = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(err):
            try:
                material.main([str(book), 'colorize', 'quellen/x', '--check'])
            except (SystemExit, OSError):
                pass
        self.assertNotIn('Plugin „demo“', err.getvalue())


if __name__ == '__main__':
    unittest.main()
