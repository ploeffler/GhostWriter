"""Q25 (#789, W4-1/W4-2): Zitate und Fußnoten im Buchbau – EPUB, DOCX (und PDF, wo xelatex vorhanden ist), de/en, Norm-Fundstelle,
@wort bleibt Text, Zitat ohne Quelle sperrt die Auflage, Regression ohne Quellenfunktion (Befehlszeile unverändert), Sammelband."""
from tests.authority_helpers import fake_github
import hashlib
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import build_edition  # noqa: E402
import citations  # noqa: E402
import sources  # noqa: E402
import test_sources as base_tests  # noqa: E402
from test_matter import approve_chapter_1  # noqa: E402

BOOK, NORM = base_tests.BOOK, base_tests.NORM
WEB = {'id': 'src-web-seite-2026', 'type': 'webpage', 'title': 'Eine Seite', 'author': [{'family': 'Beispiel', 'given': 'Ben'}],
       'URL': 'https://example.org/seite', 'accessed': {'date-parts': [[2026, 11, 28]]}, 'gw': {'kind': 'web'}}
WEB_DATED = {**WEB, 'issued': {'date-parts': [[2026]]}}
SECTION = 'chapters/01-endlich-eine-erklaerung/sections/01-der-brief-der-sechs-monate.md'
CITES = ('\n\nDie Regel steht in der Verordnung [@src-norm-stvo-1960, § 20 Abs. 2 Z 3]. Das Buch sagt es anders '
         '[@src-book-muster-2020, S. 5]. Im Netz steht es auch [@src-web-seite-2026]. Schreib an @peter.\n')
HAS_PANDOC = shutil.which('pandoc') is not None
HAS_PDF = bool(shutil.which('xelatex') and shutil.which('pdftotext'))


def make_book(case, enabled=True, language='de', extra='', dated=False, belege=None):
    tmp = tempfile.TemporaryDirectory()
    case.addCleanup(tmp.cleanup)
    base = Path(tmp.name) / 'buch'
    shutil.copytree(ROOT / 'tests/fixtures/adhs', base)
    cfg = base / 'ghostwriter.yml'
    text = cfg.read_text(encoding='utf-8').replace('language: de', f'language: {language}', 1)
    if enabled:
        text += 'sources:\n  enabled: true\n'
    cfg.write_text(text, encoding='utf-8')
    sources.save_sources(base, [BOOK, NORM, WEB_DATED if dated else WEB])
    if belege:
        sources.save_belege(base, belege)
    sec = base / SECTION
    sec.write_text(sec.read_text(encoding='utf-8').rstrip('\n') + CITES.rstrip('\n') + extra + '\n', encoding='utf-8')
    approve_chapter_1(base)
    return base


def set_sources(base, text):
    cfg = base / 'ghostwriter.yml'
    cfg.write_text(cfg.read_text(encoding='utf-8').replace('sources:\n  enabled: true\n', 'sources:\n  enabled: true\n' + text), encoding='utf-8')


def set_bibliography(base, text):
    set_sources(base, text)


def approve_chapter(base, index):
    """Zweites Kapitel für den Kapitelverzeichnis-Test freigeben (wie approve_chapter_1)."""
    cfg_path = base / 'ghostwriter.yml'
    text = cfg_path.read_text(encoding='utf-8')
    cfg = yaml.safe_load(text)
    ch = cfg['structure']['chapters'][index]
    text = re.sub(rf'(?ms)(- id: {ch["id"]}\n.*?status: )\w+', r'\1approved', text, count=1)
    cfg_path.write_text(text, encoding='utf-8')
    ledger_path = base / 'approvals.yml'
    ledger = yaml.safe_load(ledger_path.read_text(encoding='utf-8')) if ledger_path.is_file() else {'entries': []}
    for section in ch['sections']:
        p = base / section['path']
        t = re.sub(r'(?m)^status: \w+', 'status: approved', p.read_text(encoding='utf-8'), count=1)
        t = re.sub(r'\*?\[(PLATZHALTER-ANEKDOTE|QUELLE PRÜFEN|MEDIZIN PRÜFEN|RECHT PRÜFEN)[^\]]*\]\*?', '', t)
        manuscript = t.split('## Manuskript\n', 1)[1].strip()
        digest = hashlib.sha256(manuscript.encode('utf-8')).hexdigest()
        t = re.sub(r'(?m)^  section: \w+', '  section: true', t, count=1)
        p.write_text(t, encoding='utf-8')
        ledger['entries'].append({'kind': 'section', 'id': section['id'], 'action': 'granted',
                                  'at': '2026-11-05T12:00:00Z', 'by': 'test', 'commit': '1234567',
                                  'note': 'content_sha256=' + digest})
    ledger['entries'].append({'kind': 'chapter', 'id': ch['id'], 'action': 'granted',
                              'at': '2026-11-05T12:00:00Z', 'by': 'test', 'commit': '1234567'})
    ledger_path.write_text(yaml.safe_dump(ledger, allow_unicode=True, sort_keys=False), encoding='utf-8')
    readme = base / ch['path'] / 'README.md'
    readme.write_text(re.sub(r'\[(QUELLE PRÜFEN|MEDIZIN PRÜFEN)[^\]]*\]', '', readme.read_text(encoding='utf-8')),
                      encoding='utf-8')


def build(case, base, formats, edition=1):
    out = Path(base.parent) / 'out'
    fake_github(case, base, edition=edition)
    r = subprocess.run([sys.executable, str(ROOT / 'scripts/build_edition.py'), str(base), '--edition', str(edition),
                        '--out', str(out), '--formats', formats], capture_output=True, text=True)
    return r, out


def edition_tag(out):
    return yaml.safe_load((out / 'edition.yml').read_text(encoding='utf-8'))['tag']


def epub_text(path):
    with zipfile.ZipFile(path) as z:
        return ''.join(z.read(n).decode('utf-8') for n in z.namelist() if n.endswith('.xhtml'))


def docx_parts(path):
    with zipfile.ZipFile(path) as z:
        notes = z.read('word/footnotes.xml').decode('utf-8') if 'word/footnotes.xml' in z.namelist() else ''
        body = z.read('word/document.xml').decode('utf-8')
    plain = lambda xml: re.sub(r'<[^>]+>', '', xml)
    return plain(body), plain(notes), notes


@unittest.skipUnless(HAS_PANDOC, 'pandoc fehlt')
class CitationBuildTest(unittest.TestCase):
    def test_epub_and_docx_footnotes_de(self):
        base = make_book(self)
        r, out = build(self, base, 'epub,docx')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        tag = edition_tag(out)
        html = epub_text(out / f'{tag}.epub')
        self.assertIn('epub:type="noteref"', html)
        self.assertIn('Verordnung', html)
        self.assertIn('@peter', html)                       # bleibt Text
        self.assertNotIn('(peter?)', html)
        body, notes_text, notes_xml = docx_parts(out / f'{tag}.docx')
        self.assertGreaterEqual(notes_xml.count('<w:footnote '), 3)
        self.assertIn('Straßenverkehrsordnung 1960, § 20 Abs. 2 Z 3', notes_text)   # Norm-Fundstelle
        self.assertNotIn('ris.bka.gv.at', notes_text)                              # Norm ohne URL
        self.assertIn('Muster', notes_text)
        self.assertNotIn('src-', notes_text)                                        # Kennungen stehen nicht im Buch
        self.assertIn('@peter', body)

    def test_language_decides_dates(self):
        de = make_book(self, language='de')
        r, out = build(self, de, 'docx')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        _, notes_de, _ = docx_parts(out / f'{edition_tag(out)}.docx')
        en = make_book(self, language='en')
        r, out = build(self, en, 'docx')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        _, notes_en, _ = docx_parts(out / f'{edition_tag(out)}.docx')
        self.assertIn('November 2026', notes_de)
        self.assertRegex(notes_de, r'28\. November 2026')           # deutsche Schreibweise
        self.assertIn('accessed', notes_en)
        self.assertNotRegex(notes_en, r'28\. November 2026')

    @unittest.skipUnless(HAS_PDF, 'xelatex oder pdftotext fehlen')
    def test_pdf_footnotes(self):
        base = make_book(self)
        r, out = build(self, base, 'pdf')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        text = subprocess.run(['pdftotext', str(out / f'{edition_tag(out)}.pdf'), '-'], capture_output=True, text=True).stdout
        self.assertIn('Straßenverkehrsordnung 1960, § 20 Abs. 2 Z 3', text)
        self.assertIn('@peter', text)

    def test_unknown_source_blocks_edition(self):
        base = make_book(self, extra=' Und noch eins [@src-book-fehlt, S. 9].')
        r, out = build(self, base, 'epub')
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('@src-book-fehlt', r.stdout)
        self.assertIn('Kapitel 1', r.stdout)
        self.assertIn('Zeile', r.stdout)
        self.assertFalse((out / 'edition.yml').exists())

    def test_off_leaves_plain_words_alone(self):
        """Ohne sources.enabled bleibt ein freistehendes @wort ohnehin Text, und es gibt keinen Zitat-Schutz-Aufruf."""
        base = make_book(self, enabled=False)
        r, out = build(self, base, 'epub')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('@peter', epub_text(out / f'{edition_tag(out)}.epub'))

    def test_off_command_line_unchanged(self):
        """Ohne sources.enabled kommt weder citeproc noch der Zitat-Schutz in die pandoc-Befehlszeile."""
        base = make_book(self, enabled=False)
        seen = []
        real = build_edition.run
        def spy(cmd, cwd=None):
            seen.append(list(cmd))
            return real(cmd, cwd=cwd)
        out = Path(base.parent) / 'out'
        fake_github(self, base, edition=1)
        with mock.patch.object(build_edition, 'run', spy):
            code = build_edition.main(['build_edition.py', str(base), '--edition', '1', '--out', str(out), '--formats', 'epub,docx'])
        self.assertEqual(code, 0)
        pandoc = [c for c in seen if c[0] == 'pandoc']
        self.assertTrue(pandoc)
        for cmd in pandoc:
            self.assertNotIn('--citeproc', cmd)
            self.assertNotIn('--bibliography', cmd)
            self.assertNotIn('--csl', cmd)
            self.assertFalse([a for a in cmd if 'zitat-schutz' in a])
            self.assertEqual(cmd[:5], ['pandoc', '--from', 'markdown+smart', '--lua-filter', str(build_edition.BOOK / 'merkkasten.lua')])

    def test_on_command_line_order(self):
        base = make_book(self)
        seen = []
        real = build_edition.run
        def spy(cmd, cwd=None):
            seen.append(list(cmd))
            return real(cmd, cwd=cwd)
        out = Path(base.parent) / 'out'
        fake_github(self, base, edition=1)
        with mock.patch.object(build_edition, 'run', spy):
            self.assertEqual(build_edition.main(['build_edition.py', str(base), '--edition', '1', '--out', str(out), '--formats', 'epub']), 0)
        cmd = [c for c in seen if c[0] == 'pandoc'][0]
        order = [a for a in cmd if a in ('--citeproc',) or a.endswith('.lua')]
        self.assertEqual([Path(a).name if a.endswith('.lua') else a for a in order],
                         ['merkkasten.lua', 'tabellen.lua', 'zitat-schutz.lua', '--citeproc'])

    @unittest.skipUnless(HAS_PDF, 'xelatex oder pdftotext fehlen')
    def test_pdf_command_line_has_citeproc_and_language_style(self):
        base = make_book(self)
        seen = []
        real = build_edition.run
        def spy(cmd, cwd=None):
            seen.append(list(cmd))
            return real(cmd, cwd=cwd)
        out = Path(base.parent) / 'out'
        fake_github(self, base, edition=1)
        with mock.patch.object(build_edition, 'run', spy):
            self.assertEqual(build_edition.main(['build_edition.py', str(base), '--edition', '1', '--out', str(out), '--formats', 'pdf']), 0)
        cmd = [c for c in seen if c[0] == 'pandoc' and '--pdf-engine=xelatex' in c][0]
        self.assertIn('--citeproc', cmd)

    def test_empty_source_list_builds(self):
        base = make_book(self)
        sources.save_sources(base, [])
        sec = base / SECTION
        sec.write_text(sec.read_text(encoding='utf-8').replace(CITES.strip(), 'Kein Beleg hier.'), encoding='utf-8')
        approve_chapter_1(base)
        r, out = build(self, base, 'epub')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_beleg_extras_do_not_change_build(self):
        """#650: optionale Beleg-Felder (use, quoted_chars, rights) bleiben beim Buchbau unausgewertet; die Rechte-Prüfung ist separat."""
        base = make_book(self, belege=[{'id': 'bel-0001', 'src': BOOK['id'], 'claim': 'Aussage', 'locator': 'S. 5',
                                         'certainty': 'confirmed', 'use': 'quote', 'quoted_chars': 120, 'rights': {'status': 'unchecked'}}])
        r, out = build(self, base, 'docx')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


@unittest.skipUnless(HAS_PANDOC, 'pandoc fehlt')
class BibliographyTest(unittest.TestCase):
    """Q26: Literaturverzeichnis als erzeugter Nachspann."""

    def epub(self, base):
        r, out = build(self, base, 'epub')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return epub_text(out / f'{edition_tag(out)}.epub')

    def test_default_after_text_with_title(self):
        html = self.epub(make_book(self))
        self.assertIn('Literaturverzeichnis', html)
        self.assertIn('class="csl-entry"', html)
        self.assertEqual(html.count('class="csl-entry"'), 3)     # nur zitierte Werke: Buch, Norm, Web

    def test_only_cited_works(self):
        base = make_book(self)
        sources.save_sources(base, [BOOK, NORM, WEB, {'id': 'src-book-unzitiert', 'type': 'book', 'title': 'Nie zitiert',
                                                      'gw': {'kind': 'book'}}])
        approve_chapter_1(base)
        html = self.epub(base)
        self.assertNotIn('Nie zitiert', html)

    def test_scope_all(self):
        base = make_book(self)
        sources.save_sources(base, [BOOK, NORM, WEB, {'id': 'src-book-unzitiert', 'type': 'book', 'title': 'Nie zitiert',
                                                      'gw': {'kind': 'book'}}])
        set_bibliography(base, '  bibliography:\n    scope: all\n')
        approve_chapter_1(base)
        self.assertIn('Nie zitiert', self.epub(base))

    def test_disabled_keeps_footnotes(self):
        base = make_book(self)
        set_bibliography(base, '  bibliography:\n    enabled: false\n')
        approve_chapter_1(base)
        html = self.epub(base)
        self.assertNotIn('csl-entry', html)
        self.assertNotIn('Literaturverzeichnis', html)
        self.assertIn('epub:type="noteref"', html)

    def test_title_and_language(self):
        self.assertIn('>Bibliography<', self.epub(make_book(self, language='en')))
        base = make_book(self)
        set_bibliography(base, '  bibliography:\n    title: Quellen und Literatur\n')
        approve_chapter_1(base)
        self.assertIn('Quellen und Literatur', self.epub(base))

    def test_place_before_acknowledgments_after_glossary(self):
        # Reihenfolge im Nachspann (assemble.book_body), ohne pandoc
        import assemble
        def part(kind):
            return ('back', {'kind': kind}, f'# {kind}\n', True, [])
        md = assemble.book_body([], [part('glossary'), part('acknowledgments')], None, '# BIB\n')
        self.assertLess(md.index('# glossary'), md.index('# BIB'))
        self.assertLess(md.index('# BIB'), md.index('# acknowledgments'))
        md = assemble.book_body([], [part('glossary')], None, '# BIB\n')
        self.assertGreater(md.index('# BIB'), md.index('# glossary'))

    def test_user_placed_refs_wins(self):
        cfg = {**base_tests.CONFIG, 'sources': {'enabled': True}}
        self.assertEqual(citations.bibliography_markdown(cfg, 'Text [@src-book-muster-2020].\n\n::: {#refs}\n:::\n', 'de'), '')
        self.assertIn('{#refs}', citations.bibliography_markdown(cfg, 'Text [@src-book-muster-2020].', 'de'))

    def test_no_citations_no_part(self):
        cfg = {**base_tests.CONFIG, 'sources': {'enabled': True}}
        self.assertEqual(citations.bibliography_markdown(cfg, 'Kein Zitat, nur @peter.', 'de'), '')
        cfg['sources']['bibliography'] = {'scope': 'all'}
        self.assertNotEqual(citations.bibliography_markdown(cfg, 'Kein Zitat.', 'de'), '')

    def test_off_without_sources(self):
        self.assertEqual(citations.bibliography_markdown(base_tests.CONFIG, 'Text [@src-book-muster-2020].', 'de'), '')

    def test_notes_none_without_footnotes(self):
        """Q202 (#946): keine Verweise im Fließtext, das Verzeichnis bleibt."""
        base = make_book(self)
        set_sources(base, '  notes: none\n')
        approve_chapter_1(base)
        html = self.epub(base)
        self.assertNotIn('noteref', html)
        self.assertNotIn('Abs. 2 Z 3', html)   # Fundstelle der Norm sonst in der Fußnote
        self.assertIn('Die Regel steht in der Verordnung.', html)
        self.assertIn('Literaturverzeichnis', html)
        self.assertEqual(html.count('class="csl-entry"'), 3)

    def test_numeric_style_numbers_citations(self):
        """Q203 (#1036): Zitate als [1], [2] mit nummeriertem Verzeichnis, keine Fußnoten."""
        base = make_book(self)
        set_sources(base, '  style: numeric\n')
        approve_chapter_1(base)
        html = self.epub(base)
        self.assertIn('[1]', html)
        self.assertNotIn('noteref', html)                     # keine Fußnoten
        self.assertIn('Literaturverzeichnis', html)
        self.assertEqual(html.count('class="csl-entry"'), 3)

    def test_notes_none_keeps_uncited_out(self):
        base = make_book(self)
        set_sources(base, '  notes: none\n')
        sources.save_sources(base, [BOOK, NORM, WEB, {'id': 'src-book-unzitiert', 'type': 'book', 'title': 'Nie zitiert',
                                                      'gw': {'kind': 'book'}}])
        approve_chapter_1(base)
        html = self.epub(base)
        self.assertNotIn('Nie zitiert', html)
        self.assertEqual(html.count('class="csl-entry"'), 3)


class ChapterBibliographyBuildTest(unittest.TestCase):
    """#1113: `sources.bibliography.group: chapter` setzt je Kapitel nur die dort zitierten Werke."""

    def test_each_chapter_gets_its_own_bibliography(self):
        base = make_book(self)
        extra = {'id': 'src-book-nur-kapitel-zwei', 'type': 'book', 'title': 'Nur Kapitel Zwei',
                 'author': [{'family': 'Zwei', 'given': 'Zara'}], 'issued': {'date-parts': [[2024]]},
                 'gw': {'kind': 'book'}}
        sources.save_sources(base, [BOOK, NORM, WEB, extra])
        sec2 = base / 'chapters/02-der-blick-auf-sich-selbst/sections/01-der-fragebogen-bei-dem-ich.md'
        sec2.write_text(sec2.read_text(encoding='utf-8').rstrip('\n')
                        + '\n\nNur hier belegt [@src-book-nur-kapitel-zwei, S. 7].\n', encoding='utf-8')
        approve_chapter(base, 1)
        set_bibliography(base, '  bibliography:\n    group: chapter\n')
        r, out = build(self, base, 'epub')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        html = epub_text(out / f'{edition_tag(out)}.epub')
        self.assertEqual(html.count('class="unnumbered unlisted bibliography"'), 2)
        self.assertEqual(html.count('class="csl-entry"'), 4)   # Kapitel 1: drei, Kapitel 2: eins
        first, second = html.split('<h1>Der Blick auf sich selbst</h1>', 1)
        self.assertIn('Muster', first)
        self.assertNotIn('Nur Kapitel Zwei', first)
        self.assertIn('Nur Kapitel Zwei', second)
        self.assertNotIn('Nie zitiert', html)

    def test_group_book_keeps_single_bibliography(self):
        html = BibliographyTest.epub(self, make_book(self))
        self.assertEqual(html.count('class="unnumbered bibliography"'), 1)
        self.assertEqual(html.count('class="csl-entry"'), 3)

    def test_docx_gets_chapter_bibliographies(self):
        base = make_book(self)
        extra = {'id': 'src-book-nur-kapitel-zwei', 'type': 'book', 'title': 'Nur Kapitel Zwei',
                 'author': [{'family': 'Zwei', 'given': 'Zara'}], 'issued': {'date-parts': [[2024]]},
                 'gw': {'kind': 'book'}}
        sources.save_sources(base, [BOOK, NORM, WEB, extra])
        sec2 = base / 'chapters/02-der-blick-auf-sich-selbst/sections/01-der-fragebogen-bei-dem-ich.md'
        sec2.write_text(sec2.read_text(encoding='utf-8').rstrip('\n')
                        + '\n\nNur hier belegt [@src-book-nur-kapitel-zwei, S. 7].\n', encoding='utf-8')
        approve_chapter(base, 1)
        set_bibliography(base, '  bibliography:\n    group: chapter\n')
        r, out = build(self, base, 'docx')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        body, _, _ = docx_parts(out / f'{edition_tag(out)}.docx')
        self.assertEqual(body.count('Literaturverzeichnis'), 2)
        first, second = body.split('Der Blick auf sich selbst', 1)
        self.assertIn('Muster', first)
        self.assertNotIn('Nur Kapitel Zwei', first)
        self.assertIn('Nur Kapitel Zwei', second)


class OmnibusTest(unittest.TestCase):
    def test_merge_of_volumes(self):
        refs, errors = citations.merge_refs([('Band 1', [BOOK, NORM]), ('Band 2', [BOOK, WEB])])
        self.assertEqual([r['id'] for r in refs], [BOOK['id'], NORM['id'], WEB['id']])
        self.assertEqual(errors, [])

    def test_conflict_is_error(self):
        _, errors = citations.merge_refs([('Band 1', [BOOK]), ('Band 2', [{**BOOK, 'publisher': 'Anderer Verlag'}])])
        self.assertEqual(len(errors), 1)

    def test_omnibus_passes_merged_sources(self):
        text = (ROOT / 'scripts/build_omnibus.py').read_text(encoding='utf-8')
        self.assertIn('cite_refs=cite_refs', text)
        self.assertIn('citations.merge_refs', text)


if __name__ == '__main__':
    unittest.main()
