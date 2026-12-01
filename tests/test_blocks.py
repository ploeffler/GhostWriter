"""Q27 (#791, Art 6b): Plugin-Bausteine im Text und Satz-Hooks – Schreibweise, Prüfung, Darstellung je Ausgabe mit Rückfall, Platzhalter ohne
Plugin, Pflicht-Bausteine, Hook-Reihenfolge, Abweisung von Hooks, Reihenfolge mit Zitaten. Plugins entstehen im Test (lokal, kein Netz)."""
from tests.authority_helpers import fake_github
import json
import shutil
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import blocks  # noqa: E402
import plugins  # noqa: E402
import test_citations_build as CB  # noqa: E402

PRINT_JSON = "import json,sys\nd=json.load(sys.stdin)\n"
LATEX = PRINT_JSON + "print('\\\\begin{quote}Steckbrief LATEX %s\\\\end{quote}' % d['attributes']['ort'])\n"
HTML = PRINT_JSON + "print('<div class=\"steckbrief\">Steckbrief HTML %s</div>' % d['attributes']['ort'])\n"
TEXT = PRINT_JSON + "print('**Steckbrief TEXT** %s' % d['attributes']['ort'])\n"
INLINE = PRINT_JSON + "print('%s (45.6, 13.7)' % (d['content'] or d['attributes']['ort']))\n"
PFLICHT = PRINT_JSON + "print('Pflichtbaustein %s' % d['output'])\n"
ZITAT = PRINT_JSON + "print('Der Baustein zitiert [@src-book-muster-2020, S. 7].')\n"
ENV = "import json,os,sys\njson.load(sys.stdin)\nprint('KEY' if 'DEMO_KEY' in os.environ else 'OHNE-KEY')\n"
BOOM = "import sys\nsys.exit(3)\n"
BACK = PRINT_JSON + "print('# Anhang {.unnumbered}\\n\\nAnhang des Plugins (%s).' % d['output'])\n"
FRONT = PRINT_JSON + "print('Vorspann des Plugins.')\n"

BLOCKS = {
    'steckbrief': {'kind': 'block', 'title': {'de': 'Hafen-Steckbrief', 'en': 'Harbour profile'},
                   'attributes': {'type': 'object', 'required': ['ort'], 'properties': {'ort': {'type': 'string', 'pattern': '^pl-'}},
                                  'additionalProperties': False},
                   'render': {'latex': 'blocks/steckbrief.tex.py', 'html': 'blocks/steckbrief.html.py', 'text': 'blocks/steckbrief.txt.py'}},
    'koordinate': {'kind': 'inline', 'title': {'de': 'Koordinate', 'en': 'Coordinate'},
                   'render': {'text': 'blocks/koordinate.txt.py'}},
    'pflicht': {'kind': 'block', 'title': {'de': 'Pflicht', 'en': 'Required'}, 'required_for_edition': True,
                'render': {'text': 'blocks/pflicht.txt.py'}},
    'zitat': {'kind': 'block', 'title': {'de': 'Zitat', 'en': 'Quote'}, 'render': {'text': 'blocks/zitat.txt.py'}},
    'kaputt': {'kind': 'block', 'render': {'latex': 'blocks/kaputt.tex.py', 'text': 'blocks/kaputt.txt.py'}},
    'umwelt': {'kind': 'inline', 'render': {'text': 'blocks/umwelt.txt.py'}},
}
FILES = {'blocks/steckbrief.tex.py': LATEX, 'blocks/steckbrief.html.py': HTML, 'blocks/steckbrief.txt.py': TEXT,
         'blocks/koordinate.txt.py': INLINE, 'blocks/pflicht.txt.py': PFLICHT, 'blocks/zitat.txt.py': ZITAT,
         'blocks/kaputt.tex.py': BOOM, 'blocks/kaputt.txt.py': BOOM, 'blocks/umwelt.txt.py': ENV,
         'hooks/anhang.py': BACK, 'hooks/vorn.py': FRONT}


def make_plugin(book, name='bausteine', block_defs=None, files=None, hooks=None, enable=True, secrets=('DEMO_KEY',)):
    """Legt ein Plugin mit Bausteinen unter .ghostwriter/plugins/<name>/ an und schaltet es ein."""
    folder = Path(book) / plugins.INSTALL_DIR / name
    data = {'name': name, 'title': {'de': 'Bausteine', 'en': 'Blocks'}, 'description': {'de': 'Testplugin', 'en': 'Test plugin'},
            'version': '0.1.0', 'ghostwriter': '>=1.7', 'kinds': ['blocks'], 'secrets': list(secrets),
            'blocks': block_defs if block_defs is not None else BLOCKS}
    if hooks:
        data['hooks'] = hooks
    for rel, content in {**FILES, **(files or {})}.items():
        path = folder / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding='utf-8')
    (folder / 'plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
    for f in ('ANLEITUNG.md', 'README.md', 'README.en.md'):
        (folder / f).write_text('# Testplugin\n', encoding='utf-8')
    if enable:
        cfg = Path(book) / 'ghostwriter.yml'
        config = yaml.safe_load(cfg.read_text(encoding='utf-8')) or {}
        config.setdefault('plugins', {})[name] = {}
        cfg.write_text(yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8')
    return folder


def plain_book(case):
    tmp = tempfile.TemporaryDirectory()
    case.addCleanup(tmp.cleanup)
    base = Path(tmp.name) / 'buch'
    shutil.copytree(ROOT / 'tests/fixtures/adhs', base)
    return base


BLOCK = '::: {.baustein name="bausteine/steckbrief" ort="pl-triest"}\n:::\n'


class ParseTest(unittest.TestCase):
    def test_block_inline_and_attributes(self):
        text = f'Vorher.\n\n{BLOCK}\nLiegeplatz an der [Mole]{{.baustein name="bausteine/koordinate" ort=pl-molo}} heute.\n'
        uses = blocks.find_uses(text)
        self.assertEqual([(u.kind, u.name) for u in uses], [('block', 'bausteine/steckbrief'), ('inline', 'bausteine/koordinate')])
        self.assertEqual(uses[0].attrs, {'ort': 'pl-triest'})
        self.assertEqual(uses[1].attrs, {'ort': 'pl-molo'})
        self.assertEqual(uses[1].content, 'Mole')
        self.assertEqual((uses[0].line, uses[1].line), (3, 6))
        self.assertEqual(text[uses[0].start:uses[0].end], BLOCK.rstrip('\n'))

    def test_block_with_content_and_nested_div(self):
        text = '::: {.baustein name="a/b"}\nInhalt\n\n::: merkkasten\ninnen\n:::\n\nnoch\n:::\n\nDanach.\n'
        (use,) = blocks.find_uses(text)
        self.assertIn('innen', use.content)
        self.assertIn('noch', use.content)
        self.assertEqual(text[use.end:].strip(), 'Danach.')

    def test_code_and_other_divs_are_ignored(self):
        text = '```\n::: {.baustein name="a/b"}\n:::\n```\n\n`[x]{.baustein name="a/b"}`\n\n::: {.other}\n:::\n'
        self.assertEqual(blocks.find_uses(text), [])

    def test_unclosed_block_runs_to_end(self):
        (use,) = blocks.find_uses('::: {.baustein name="a/b"}\nOffen\n')
        self.assertEqual(use.content, 'Offen')


class PluginCase(unittest.TestCase):
    def setUp(self):
        self.base = plain_book(self)
        self.plugin = make_plugin(self.base)

    def ctx(self, lang='de'):
        return blocks.context(self.base, {}, lang)

    def expand(self, text, fmt='pdf', **kw):
        return blocks.expand(text, fmt, self.ctx(**kw))


class ExpandTest(PluginCase):
    def test_output_per_format_with_fallback(self):
        pdf, notes = self.expand(BLOCK, 'pdf')
        self.assertIn('```{=latex}', pdf)
        self.assertIn('Steckbrief LATEX pl-triest', pdf)
        epub, _ = self.expand(BLOCK, 'epub')
        self.assertIn('```{=html}', epub)
        self.assertIn('Steckbrief HTML pl-triest', epub)
        docx, _ = self.expand(BLOCK, 'docx')                     # kein docx-Skript: Rückfall auf text
        self.assertEqual(docx.strip(), '**Steckbrief TEXT** pl-triest')
        self.assertEqual(notes, [])

    def test_inline_text_and_raw(self):
        out, _ = self.expand('Die [Mole]{.baustein name="bausteine/koordinate"} dort.', 'docx')
        self.assertEqual(out, 'Die Mole (45.6, 13.7) dort.')

    def test_text_untouched_without_blocks_or_hooks(self):
        text = 'Nur Text mit @peter und [x]{.andere}.\n'
        self.assertEqual(self.expand(text), (text, []))

    def test_no_context_no_change(self):
        self.assertEqual(blocks.expand(BLOCK, 'pdf', None), (BLOCK, []))

    def test_script_failure_falls_back_to_text_then_placeholder(self):
        text = '::: {.baustein name="bausteine/kaputt"}\nInhalt\n:::\n'
        out, notes = self.expand(text)
        self.assertIn('Baustein „kaputt“ nicht verfügbar', out)
        self.assertIn('Inhalt', out)
        self.assertEqual(len(notes), 1)
        self.assertIn('Zeile 1', notes[0])

    def test_scripts_do_not_see_secrets(self):
        import os
        os.environ['DEMO_KEY'] = 'geheim'
        try:
            out, _ = self.expand('[x]{.baustein name="bausteine/umwelt"}', 'docx')
        finally:
            del os.environ['DEMO_KEY']
        self.assertEqual(out, 'OHNE-KEY')

    def test_placeholder_without_plugin_block_and_content(self):
        out, notes = self.expand('::: {.baustein name="bausteine/gibtsnicht"}\nInhalt\n:::\n')
        self.assertIn('nicht verfügbar', out)
        self.assertIn('Inhalt', out)
        self.assertIn('unbekannt', notes[0])
        out, _ = self.expand('Das [Wort]{.baustein name="x/y"} bleibt.')
        self.assertEqual(out, 'Das Wort bleibt.')

    def test_plugin_off_gives_placeholder(self):
        cfg = self.base / 'ghostwriter.yml'
        config = yaml.safe_load(cfg.read_text(encoding='utf-8'))
        config['plugins'] = {}
        cfg.write_text(yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8')
        out, notes = self.expand(BLOCK)
        self.assertIn('Hafen-Steckbrief', out)
        self.assertIn('ausgeschaltet', notes[0])

    def test_placeholder_title_follows_language(self):
        self.assertIn('Harbour profile', blocks._placeholder(blocks.find_uses(BLOCK)[0], blocks.definitions(self.base)['bausteine/steckbrief'], 'en'))

    def test_invalid_attributes_get_placeholder(self):
        out, notes = self.expand('::: {.baustein name="bausteine/steckbrief" ort="triest"}\n:::\n')
        self.assertIn('nicht verfügbar', out)
        self.assertIn('ungültige Attribute', notes[0])


class ProblemsTest(PluginCase):
    def test_valid_is_clean(self):
        self.assertEqual(blocks.problems(self.base, None, [('Kapitel 1', BLOCK)]), ([], []))

    def test_invalid_attributes_and_shape_are_errors_with_location(self):
        texts = [('Kapitel 2', 'x\n\n::: {.baustein name="bausteine/steckbrief" ort="triest"}\n:::\n\n'
                              '::: {.baustein name="bausteine/koordinate"}\n:::\n\n::: {.baustein name="ohne"}\n:::\n')]
        errors, _ = blocks.problems(self.base, None, texts)
        self.assertEqual(len(errors), 3)
        self.assertTrue(all(e.startswith('Kapitel 2, Zeile ') for e in errors), errors)
        self.assertIn('ungültige Attribute', errors[0])
        self.assertIn('Fließtext', errors[1])
        self.assertIn('ohne gültigen Namen', errors[2])

    def test_unknown_is_only_a_hint(self):
        errors, hints = blocks.problems(self.base, None, [('Kapitel 1', '::: {.baustein name="gibt/es-nicht"}\n:::\n')], edition=True)
        self.assertEqual(errors, [])
        self.assertIn('Kapitel 1, Zeile 1', hints[0])

    def test_required_block_blocks_edition_only(self):
        text = '::: {.baustein name="bausteine/pflicht"}\n:::\n'
        self.assertEqual(blocks.problems(self.base, None, [('Kapitel 1', text)], edition=True), ([], []))   # Plugin an: in Ordnung
        cfg = self.base / 'ghostwriter.yml'
        config = yaml.safe_load(cfg.read_text(encoding='utf-8'))
        config['plugins'] = {}
        cfg.write_text(yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8')
        errors, hints = blocks.problems(self.base, None, [('Kapitel 1', text)], edition=True)
        self.assertEqual(len(errors), 1)
        self.assertIn('Pflicht für die Auflage', errors[0])
        errors, hints = blocks.problems(self.base, None, [('Kapitel 1', text)])      # Prüfung außerhalb der Auflage: nur Hinweis
        self.assertEqual(errors, [])
        self.assertEqual(len(hints), 1)

    def test_manuscript_scan_and_validate_project(self):
        import validate_project
        sec = self.base / CB.SECTION
        sec.write_text(sec.read_text(encoding='utf-8').rstrip('\n') + '\n\n::: {.baustein name="bausteine/steckbrief" ort="x"}\n:::\n', encoding='utf-8')
        errors = validate_project.check_project(self.base)
        self.assertTrue(any('ungültige Attribute' in e and 'Zeile' in e for e in errors), errors)

    def test_unknown_hook_is_hinted(self):
        data = yaml.safe_load((self.plugin / 'plugin.yml').read_text(encoding='utf-8'))
        data['hooks'] = {'nach_dem_ende': {'script': 'hooks/anhang.py'}}
        (self.plugin / 'plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
        self.assertTrue(any('Hook „nach_dem_ende“' in h for h in blocks.problems(self.base, None, [])[1]))

    def test_plugin_files_pass_core_check(self):
        self.assertEqual(plugins.check(self.plugin), [])


class HookTest(unittest.TestCase):
    def setUp(self):
        self.base = plain_book(self)

    def run_hooks(self, text='# Kapitel\n\nText.\n', fmt='pdf'):
        return blocks.expand(text, fmt, blocks.context(self.base, {}, 'de'))

    def test_front_and_back_matter_added(self):
        make_plugin(self.base, hooks={'back_matter': {'script': 'hooks/anhang.py', 'priority': 50},
                                      'front_matter': {'script': 'hooks/vorn.py'}})
        out, notes = self.run_hooks()
        self.assertTrue(out.startswith('Vorspann des Plugins.'))
        self.assertIn('Anhang des Plugins (latex).', out.rstrip().rsplit('\n', 1)[-1])
        self.assertIn('# Kapitel', out)
        self.assertEqual(notes, [])

    def test_order_by_priority_then_name(self):
        for name, prio in (('plugin-a', 500), ('plugin-b', 10), ('plugin-c', 500)):
            hook = f"{PRINT_JSON}print('{name}')\n"
            make_plugin(self.base, name, files={'hooks/vorn.py': hook}, hooks={'front_matter': {'script': 'hooks/vorn.py', 'priority': prio}},
                        block_defs={})
        out, _ = self.run_hooks()
        self.assertEqual([l for l in out.split('\n') if l.startswith('plugin-')], ['plugin-b', 'plugin-a', 'plugin-c'])

    def test_before_typesetting_may_change_text(self):
        hook = PRINT_JSON + "print(d['markdown'].replace('Text', 'Neuer Text'))\n"
        make_plugin(self.base, files={'hooks/vorher.py': hook}, hooks={'before_typesetting': {'script': 'hooks/vorher.py'}})
        out, notes = self.run_hooks()
        self.assertIn('Neuer Text', out)
        self.assertEqual(notes, [])

    def test_hook_removing_required_statement_is_rejected(self):
        hook = PRINT_JSON + "print(d['markdown'].replace('Wichtige KI-Angabe.', ''))\n"
        make_plugin(self.base, files={'hooks/vorher.py': hook}, hooks={'before_typesetting': {'script': 'hooks/vorher.py'}})
        text = '# Kapitel\n\nText.\n\n::: ki-angabe\nWichtige KI-Angabe.\n:::\n'
        out, notes = self.run_hooks(text)
        self.assertEqual(out, text)
        self.assertEqual(len(notes), 1)
        self.assertIn('Pflichtangabe', notes[0])
        self.assertIn('abgewiesen', notes[0])

    def test_failing_hook_is_skipped(self):
        make_plugin(self.base, files={'hooks/vorher.py': BOOM}, hooks={'before_typesetting': {'script': 'hooks/vorher.py'}})
        out, notes = self.run_hooks()
        self.assertEqual(out, '# Kapitel\n\nText.\n')
        self.assertIn('übersprungen', notes[0])

    def test_hooks_of_disabled_plugin_do_not_run(self):
        make_plugin(self.base, hooks={'front_matter': {'script': 'hooks/vorn.py'}}, enable=False)
        self.assertEqual(self.run_hooks(), ('# Kapitel\n\nText.\n', []))


@unittest.skipUnless(shutil.which('pandoc'), 'pandoc fehlt')
class BuildTest(unittest.TestCase):
    def build(self, extra, formats='epub,docx', plugin=True, enabled=True, mutate=None):
        base = CB.make_book(self, enabled=enabled, extra='')
        if plugin:
            make_plugin(base, hooks={'back_matter': {'script': 'hooks/anhang.py', 'priority': 50}})
        sec = base / CB.SECTION
        sec.write_text(sec.read_text(encoding='utf-8').rstrip('\n') + '\n\n' + extra + '\n', encoding='utf-8')
        CB.approve_chapter_1(base)
        r, out = CB.build(self, base, formats)
        return r, out

    def test_epub_and_docx_use_their_outputs(self):
        r, out = self.build(BLOCK + '\nLiegeplatz an der [Mole]{.baustein name="bausteine/koordinate"}.\n')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        tag = CB.edition_tag(out)
        html = CB.epub_text(out / f'{tag}.epub')
        self.assertIn('Steckbrief HTML pl-triest', html)
        self.assertIn('Mole (45.6, 13.7)', html)
        self.assertIn('Anhang des Plugins (html).', html)
        body, _, _ = CB.docx_parts(out / f'{tag}.docx')
        self.assertIn('Steckbrief TEXT', body)           # Rückfall auf text
        self.assertIn('Anhang des Plugins (docx).', body)

    def test_block_citation_resolved_by_citeproc(self):
        """Reihenfolge: Bausteine, Zitat-Schutz, citeproc – ein Baustein darf ein Zitat erzeugen."""
        r, out = self.build('::: {.baustein name="bausteine/zitat"}\n:::\n')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        _, notes, _ = CB.docx_parts(out / f'{CB.edition_tag(out)}.docx')
        self.assertIn('Muster, Ein Buch, 7.', notes)   # Folgezitat des Bausteins, vom Stil gekürzt

    def test_without_plugin_placeholder_and_build_runs(self):
        r, out = self.build(BLOCK, plugin=False)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('Baustein „bausteine/steckbrief“ (Zeile', r.stdout)
        html = CB.epub_text(out / f'{CB.edition_tag(out)}.epub')
        self.assertIn('nicht verfügbar', html)

    def test_required_block_without_plugin_blocks_edition(self):
        base = CB.make_book(self, enabled=False)
        make_plugin(base)
        cfg = base / 'ghostwriter.yml'
        config = yaml.safe_load(cfg.read_text(encoding='utf-8'))
        config['plugins'] = {}                              # Plugin eingespielt, aber ausgeschaltet
        cfg.write_text(yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8')
        sec = base / CB.SECTION
        sec.write_text(sec.read_text(encoding='utf-8').rstrip('\n') + '\n\n::: {.baustein name="bausteine/pflicht"}\n:::\n', encoding='utf-8')
        CB.approve_chapter_1(base)
        r, out = CB.build(self, base, 'epub')
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('Pflicht für die Auflage', r.stdout)
        self.assertIn('Kapitel 1, Zeile', r.stdout)

    def test_book_without_blocks_unchanged(self):
        """Ohne Bausteine im Text und ohne Hooks bleibt der Text für pandoc genau wie bisher."""
        base = CB.make_book(self, enabled=False)
        make_plugin(base)
        r, out = CB.build(self, base, 'epub')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn('Anhang des Plugins', CB.epub_text(out / f'{CB.edition_tag(out)}.epub'))


class OmnibusWiringTest(unittest.TestCase):
    def test_omnibus_passes_blocks_context(self):
        self.assertIn('blocks_ctx=', (ROOT / 'scripts/build_omnibus.py').read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
