"""Q25 (#789, W4-0): scripts/citations.py – Anzeigeregeln, Stilkopie mit Buchsprache, Zitat-Schutz-Filter, Prüfungen. Lokale Attrappen, kein Netz."""
import copy
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import citations  # noqa: E402
import test_sources as base_tests  # noqa: E402

BOOK, NORM = base_tests.BOOK, base_tests.NORM
WEB = {'id': 'src-web-seite-2026', 'type': 'webpage', 'title': 'Eine Seite', 'URL': 'https://example.org/seite',
       'accessed': {'date-parts': [[2026, 11, 28]]}, 'gw': {'kind': 'web'}}


class DisplayTest(unittest.TestCase):
    def test_norm_without_url_and_date(self):
        shown = {r['id']: r for r in citations.display_refs([BOOK, NORM, WEB])}
        self.assertNotIn('URL', shown[NORM['id']])
        self.assertNotIn('accessed', shown[NORM['id']])
        self.assertEqual(shown[NORM['id']]['title'], NORM['title'])

    def test_web_keeps_url_and_date(self):
        shown = citations.display_refs([WEB])[0]
        self.assertEqual(shown['URL'], WEB['URL'])
        self.assertIn('accessed', shown)

    def test_show_url_per_entry(self):
        norm = copy.deepcopy(NORM)
        norm['gw']['show_url'] = True
        shown = citations.display_refs([norm])[0]
        self.assertEqual(shown['URL'], NORM['URL'])
        self.assertIn('accessed', shown)

    def test_gw_extras_removed_and_original_untouched(self):
        refs = [copy.deepcopy(NORM)]
        before = copy.deepcopy(refs)
        shown = citations.display_refs(refs)
        self.assertNotIn('gw', shown[0])
        self.assertEqual(refs, before)

    def test_norm_by_csl_type_without_gw(self):
        ref = {k: v for k, v in NORM.items() if k != 'gw'}
        self.assertNotIn('URL', citations.display_refs([ref])[0])


class StyleTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def test_official_style_present_and_licensed(self):
        text = citations.STYLE.read_text(encoding='utf-8')
        self.assertIn('creativecommons.org/licenses/by-sa/3.0', text)
        self.assertNotIn('default-locale', text)   # Datei bleibt unverändert (D6-1)
        readme = (citations.STYLE.parent / 'README.md').read_text(encoding='utf-8')
        self.assertIn('Attribution-ShareAlike 3.0', readme)
        self.assertIn('Andrew Dunning', readme)

    def test_copy_gets_book_language(self):
        out = citations.styled_copy(self.tmp / 'stil.csl', 'de')
        self.assertRegex(out.read_text(encoding='utf-8'), r'<style\b[^>]*default-locale="de-DE"')
        out = citations.styled_copy(self.tmp / 'stil-en.csl', 'en')
        self.assertRegex(out.read_text(encoding='utf-8'), r'<style\b[^>]*default-locale="en-US"')

    def test_copy_keeps_original_file(self):
        before = citations.STYLE.read_bytes()
        citations.styled_copy(self.tmp / 'stil.csl', 'de')
        self.assertEqual(citations.STYLE.read_bytes(), before)

    def test_existing_default_locale_replaced(self):
        fake = self.tmp / 'x.csl'
        fake.write_text('<style xmlns="http://purl.org/net/xbiblio/csl" default-locale="fr-FR" version="1.0"><info/></style>', encoding='utf-8')
        with mock.patch.object(citations, 'STYLE', fake):
            text = citations.styled_copy(self.tmp / 'y.csl', 'en-GB').read_text(encoding='utf-8')
        self.assertEqual(text.count('default-locale'), 1)
        self.assertIn('default-locale="en-GB"', text)

    def test_unknown_language_leaves_style(self):
        out = citations.styled_copy(self.tmp / 'stil.csl', 'fr')
        self.assertEqual(out.read_bytes(), citations.STYLE.read_bytes())

    def test_pandoc_args_order_and_files(self):
        args = citations.pandoc_args([BOOK, NORM], 'de', self.tmp)
        self.assertEqual(args[0:2], ['--lua-filter', str(citations.FILTER)])
        self.assertLess(args.index('--lua-filter'), args.index('--citeproc'))
        data = yaml.safe_load((self.tmp / 'quellen.yml').read_text(encoding='utf-8'))
        self.assertEqual([r['id'] for r in data['references']], [BOOK['id'], NORM['id']])
        self.assertTrue((self.tmp / 'stil.csl').is_file())

    def test_empty_source_list(self):
        citations.pandoc_args([], 'de', self.tmp)
        self.assertEqual(yaml.safe_load((self.tmp / 'quellen.yml').read_text(encoding='utf-8')), {'references': []})


class StyleTest(unittest.TestCase):
    """Q203 (#1036): Zitierstil `numeric` mit [1], [2] und nummeriertem Verzeichnis."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def test_default_is_notes(self):
        self.assertEqual(citations.style_setting({}), 'notes')
        self.assertEqual(citations.style_setting({'sources': {'enabled': True}}), 'notes')
        self.assertEqual(citations.style_setting({'sources': {'style': 'notes'}}), 'notes')

    def test_numeric_setting_and_style_file(self):
        cfg = {'sources': {'enabled': True, 'style': 'numeric'}}
        self.assertEqual(citations.style_setting(cfg), 'numeric')
        self.assertEqual(citations.style_path(cfg), citations.NUMERIC_STYLE)
        self.assertEqual(citations.style_path({}), citations.STYLE)
        self.assertTrue(citations.NUMERIC_STYLE.is_file(), 'templates/csl/ieee.csl fehlt')

    def test_pandoc_args_use_numeric_style(self):
        args = citations.pandoc_args([BOOK], 'de', self.tmp, style='numeric')
        csl = Path(args[args.index('--csl') + 1])
        text = csl.read_text(encoding='utf-8')
        self.assertEqual(csl.name, 'stil.csl')
        self.assertIn('default-locale="de-DE"', text)          # Stilkopie mit Buchsprache
        self.assertIn('ieee', text.lower())
        self.assertNotIn('chicago', text.lower())

    def test_notes_none_keeps_markers_in_numeric(self):
        """Im numerischen Stil bleiben die Marken stehen: sie werden zu [1], [2]."""
        cfg = {'sources': {'enabled': True, 'style': 'numeric', 'notes': 'none'}}
        text = 'Text [@src-book-muster-2020].'
        self.assertEqual(citations.text_without_notes(cfg, text), text)


class NotesTest(unittest.TestCase):
    """Q202 (#946): Verweise im Fließtext abschalten, Verzeichnis bleibt."""

    CFG = {'sources': {'enabled': True, 'notes': 'none'}}

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def test_default_is_footnotes(self):
        self.assertEqual(citations.notes_setting({}), 'footnotes')
        self.assertEqual(citations.notes_setting({'sources': {'enabled': True}}), 'footnotes')

    def test_none_setting(self):
        self.assertEqual(citations.notes_setting(self.CFG), 'none')

    def test_marker_removed_with_punctuation(self):
        out = citations.text_without_notes(self.CFG, 'Die Regel steht in der Verordnung [@src-norm-stvo-1960, § 20]. Danach.')
        self.assertEqual(out, 'Die Regel steht in der Verordnung. Danach.')

    def test_marker_at_line_start(self):
        self.assertEqual(citations.text_without_notes(self.CFG, '[@src-book-muster-2020]\nText.'), 'Text.')

    def test_several_markers(self):
        out = citations.text_without_notes(self.CFG, 'Text [@src-a, S. 5] und mehr [@src-b].')
        self.assertEqual(out, 'Text und mehr.')

    def test_footnotes_setting_keeps_markers(self):
        text = 'Text [@src-book-muster-2020].'
        self.assertEqual(citations.text_without_notes({'sources': {'enabled': True}}, text), text)

    def test_code_and_plain_words_untouched(self):
        text = 'Beispiel `[@src-a]` und @peter und [@wort] bleiben.'
        self.assertEqual(citations.text_without_notes(self.CFG, text), text)

    def test_cited_keys_in_order(self):
        self.assertEqual(citations.cited_keys('A [@src-b]. B [@src-a, S. 2]. C [@src-b].'),
                         ['src-b', 'src-a'])

    def test_nocite_lists_cited_works(self):
        args = citations.pandoc_args([BOOK, NORM], 'de', self.tmp, {'enabled': True, 'scope': 'cited'},
                                     text='A [@src-book-muster-2020]. B [@src-unbekannt].', notes='none')
        self.assertIn('--metadata-file', args)
        meta = yaml.safe_load((self.tmp / 'zitate-meta.yml').read_text(encoding='utf-8'))
        self.assertEqual(meta['nocite'], ['@src-book-muster-2020'])

    def test_footnotes_writes_no_nocite(self):
        citations.pandoc_args([BOOK, NORM], 'de', self.tmp, {'enabled': True, 'scope': 'cited'},
                              text='A [@src-book-muster-2020].')
        self.assertFalse((self.tmp / 'zitate-meta.yml').exists())

    def test_scope_all_wins(self):
        citations.pandoc_args([BOOK, NORM], 'de', self.tmp, {'enabled': True, 'scope': 'all'},
                              text='A [@src-book-muster-2020].', notes='none')
        meta = yaml.safe_load((self.tmp / 'zitate-meta.yml').read_text(encoding='utf-8'))
        self.assertEqual(meta['nocite'], '@*')


class ChapterBibliographyTest(unittest.TestCase):
    """#1113: Verzeichnis je Kapitel (`sources.bibliography.group: chapter`)."""

    CFG = {'sources': {'enabled': True, 'bibliography': {'group': 'chapter'}}}

    def test_group_default_and_switch(self):
        self.assertEqual(citations.bibliography_group({}), 'book')
        self.assertEqual(citations.bibliography_group({'sources': {'bibliography': {'group': 'book'}}}), 'book')
        self.assertEqual(citations.bibliography_group(self.CFG), 'chapter')
        self.assertEqual(citations.bibliography_settings(self.CFG)['group'], 'chapter')

    def test_chapter_appends_refs_with_cited_keys(self):
        text = 'Text [@src-b]. Noch [@src-a].'
        out = citations.chapter_bibliography(self.CFG, text, 'de')
        self.assertIn('## Literaturverzeichnis', out)
        self.assertIn('{.unnumbered .unlisted .bibliography', out)
        self.assertIn('::: {#refs .chapter-refs data-cites="src-b,src-a"}', out)

    def test_chapter_without_citation_unchanged(self):
        self.assertEqual(citations.chapter_bibliography(self.CFG, 'Nur @peter.', 'de'), 'Nur @peter.')

    def test_chapter_disabled_unchanged(self):
        cfg = {'sources': {'enabled': True, 'bibliography': {'group': 'chapter', 'enabled': False}}}
        self.assertEqual(citations.chapter_bibliography(cfg, 'Text [@src-a].', 'de'), 'Text [@src-a].')

    def test_chapter_marks_existing_refs(self):
        text = 'Text [@src-a].\n\n::: {#refs}\n:::\n'
        out = citations.chapter_bibliography(self.CFG, text, 'de')
        self.assertIn('::: {#refs .chapter-refs data-cites="src-a"}', out)
        self.assertEqual(out.count('## Literaturverzeichnis'), 0)

    def test_sentinel_only_for_chapter(self):
        self.assertEqual(citations.chapter_bibliography_sentinel({}), '')
        self.assertIn('data-cites=""', citations.chapter_bibliography_sentinel(self.CFG))

    def test_pandoc_args_adds_filter_after_citeproc(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        args = citations.pandoc_args([BOOK], 'de', tmp.name, citations.bibliography_settings(self.CFG), text='A [@src-book-muster-2020].')
        self.assertLess(args.index('--citeproc'), args.index(str(citations.CHAPTER_FILTER)))
        self.assertFalse((Path(tmp.name) / 'zitate-meta.yml').exists())
        self.assertTrue(citations.CHAPTER_FILTER.is_file())


class SwitchTest(unittest.TestCase):
    def test_enabled(self):
        self.assertFalse(citations.enabled({}))
        self.assertFalse(citations.enabled({'sources': {}}))
        self.assertFalse(citations.enabled({'sources': {'use_library': True}}))
        self.assertTrue(citations.enabled({'sources': {'enabled': True}}))

    def test_refs_for_book_off_is_none(self):
        tmp, base = base_tests.make_book(refs=[BOOK])
        self.addCleanup(tmp.cleanup)
        self.assertIsNone(citations.refs_for_book(base, base_tests.CONFIG))

    def test_refs_for_book_on(self):
        tmp, base = base_tests.make_book(refs=[BOOK, NORM])
        self.addCleanup(tmp.cleanup)
        cfg = {**base_tests.CONFIG, 'sources': {'enabled': True}}
        self.assertEqual([r['id'] for r in citations.refs_for_book(base, cfg)], [BOOK['id'], NORM['id']])

    def test_merge_refs(self):
        refs, errors = citations.merge_refs([('Band 1', [BOOK]), ('Band 2', [BOOK, NORM])])
        self.assertEqual([r['id'] for r in refs], [BOOK['id'], NORM['id']])
        self.assertEqual(errors, [])
        other = {**BOOK, 'title': 'Anderer Titel'}
        refs, errors = citations.merge_refs([('Band 1', [BOOK]), ('Band 2', [other])])
        self.assertEqual(len(errors), 1)
        self.assertIn('Band 1', errors[0])
        self.assertIn('Band 2', errors[0])


class ProblemsTest(unittest.TestCase):
    CFG = {**base_tests.CONFIG, 'sources': {'enabled': True}}

    def make(self):
        tmp, base = base_tests.make_book(refs=[BOOK])
        self.addCleanup(tmp.cleanup)
        return base

    def test_off_no_findings(self):
        self.assertEqual(citations.problems(self.make(), base_tests.CONFIG, [('Kapitel 1', '[@src-nix]')]), ([], []))

    def test_unknown_source_blocks_with_location(self):
        errors, hints = citations.problems(self.make(), self.CFG, [('Kapitel 2', 'Text\n\nSatz [@src-book-fehlt, S. 3].\n')])
        self.assertEqual(len(errors), 1)
        self.assertIn('@src-book-fehlt', errors[0])
        self.assertIn('Kapitel 2', errors[0])
        self.assertIn('Zeile 3', errors[0])

    def test_known_source_and_plain_word(self):
        errors, hints = citations.problems(self.make(), self.CFG, [('Kapitel 1', f'[@{BOOK["id"]}, S. 5] und @peter und a@b.de')])
        self.assertEqual(errors, [])
        self.assertEqual(len(hints), 1)
        self.assertIn('@peter', hints[0])

    def test_missing_style_is_error(self):
        with mock.patch.object(citations, 'STYLE', Path('/nonexistent/x.csl')):
            errors, _ = citations.problems(self.make(), self.CFG)
        self.assertTrue(any('Zitierstil fehlt' in e for e in errors))

    def test_missing_language_is_hint(self):
        cfg = {'project': {'title': 'x'}, 'sources': {'enabled': True}}
        _, hints = citations.problems(self.make(), cfg)
        self.assertTrue(any('project.language' in h for h in hints))

    def test_conflicting_levels_blocks(self):
        # Quellen mit gleicher Kennung und verschiedenem Inhalt auf zwei Ebenen
        base = self.make()
        res = {'levels': [], 'refs': [BOOK], 'ids': {BOOK['id']}, 'origin': {},
               'conflicts': [{'id': BOOK['id'], 'winner': 'book', 'other': 'series', 'same': False},
                             {'id': 'src-x', 'winner': 'book', 'other': 'library', 'same': True}]}
        with mock.patch('sources.resolve', return_value=res):
            errors, _ = citations.problems(base, self.CFG)
        self.assertEqual(len(errors), 1)
        self.assertIn(BOOK['id'], errors[0])


@unittest.skipUnless(shutil.which('pandoc'), 'pandoc fehlt')
class FilterTest(unittest.TestCase):
    def convert(self, text, refs=(BOOK, NORM), lang='de'):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        tmp = Path(tmp.name)
        src = tmp / 'in.md'
        src.write_text(f'---\nlang: {lang}\n---\n\n{text}\n', encoding='utf-8')
        cmd = ['pandoc', '--from', 'markdown+smart', '--to', 'plain', '--wrap=none'] + \
            citations.pandoc_args(list(refs), lang, tmp) + [str(src)]
        r = subprocess.run(cmd, capture_output=True, text=True, cwd=tmp)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout, r.stderr

    def test_bare_word_stays_text(self):
        out, err = self.convert('Schreib an @peter oder an mail@example.org.')
        self.assertIn('@peter', out)
        self.assertIn('mail@example.org', out)
        self.assertNotIn('?', out)
        self.assertIn('@peter', err)

    def test_unknown_plain_citation_stays_text(self):
        out, err = self.convert('Siehe [@unbekannt, S. 1].')
        self.assertIn('[@unbekannt, S. 1]', out)
        self.assertNotIn('(unbekannt?)', out)

    def test_mixed_citation_stays_text(self):
        out, _ = self.convert(f'Siehe [@{BOOK["id"]}; @peter].')
        self.assertIn('@peter', out)
        self.assertNotIn('Muster', out.split('Siehe')[1].split('\n')[0])

    def test_source_is_resolved(self):
        out, err = self.convert(f'Ein Satz [@{BOOK["id"]}, S. 5].')
        self.assertIn('Muster', out)
        self.assertNotIn('src-book', out.split('Literatur')[0] if 'Literatur' in out else out.split('\n\n')[0])

    def test_norm_locator_in_note(self):
        out, _ = self.convert(f'Es gilt [@{NORM["id"]}, § 20 Abs. 2 Z 3].')
        self.assertIn('§ 20 Abs. 2 Z 3', out)
        self.assertNotIn('ris.bka.gv.at', out)
        self.assertNotIn('zugegriffen', out)

    def test_empty_references_with_plain_text(self):
        out, _ = self.convert('Nur Text, kein Zitat.', refs=())
        self.assertIn('Nur Text, kein Zitat.', out)


if __name__ == '__main__':
    unittest.main()
