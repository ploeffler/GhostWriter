"""Tests für die Ausgabeoptionen (#68, Teil 1): Vorgaben wie bisher, Satzoptionen, Impressum, Formate."""
from tests.authority_helpers import fake_github

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import build_edition  # noqa: E402
import validate_project  # noqa: E402
from render_view import TYPESETTING_DEFAULT  # noqa: E402
from test_matter import approve_chapter_1  # noqa: E402
from tests.widget_helpers import widget_json  # noqa: E402

OPTIONS = """typesetting:
  font: termes
  heading_font: sans
  margins: classic
  line_spacing: 1.3
  paragraph: spacing
  hyphenation: false
  chapter_start: right
  running_heads: book
  page_numbers: footer_outer
  initials: true
  formats: [pdf, epub]
publication:
  publisher: Selbstverlag
  isbn_print: 978-3-16-148410-0
  isbn_ebook: 978-3-16-148411-7
  rights: Alle Rechte vorbehalten.
"""


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)

    def set_options(self, text=OPTIONS):
        path = self.base / 'ghostwriter.yml'
        path.write_text(path.read_text(encoding='utf-8') + text, encoding='utf-8')

    def view(self, *args):
        return subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), *args, '--text'],
                              capture_output=True, text=True, check=True).stdout


class OutputOptionsTest(Base):
    def test_defaults_look_like_before(self):
        ts = dict(TYPESETTING_DEFAULT)
        self.assertEqual(build_edition.layout_tex(ts, {'title': 'T'}), '')
        self.assertEqual(build_edition.epub_css(ts), '')
        for v in ('serif', 'pagella'):
            self.assertEqual(build_edition.FONTS[v][0], 'TeX Gyre Pagella')

    def test_layout_tex_for_options(self):
        ts = dict(TYPESETTING_DEFAULT, font='heros', running_heads='book', page_numbers='footer_center',
                  hyphenation=False, initials=True)
        tex = build_edition.layout_tex(ts, {'title': 'A & B'})
        self.assertIn('\\sffamily', tex)
        self.assertIn('\\lehead{A \\& B}\\rohead{\\leftmark}', tex)
        self.assertIn('\\cfoot*{\\pagemark}', tex)
        self.assertIn('\\hyphenpenalty=10000', tex)
        self.assertIn('\\usepackage{lettrine}', tex)
        css = build_edition.epub_css(dict(TYPESETTING_DEFAULT, font='heros', paragraph='spacing', line_spacing=1.5))
        self.assertIn('font-family: sans-serif', css)
        self.assertIn('text-indent: 0', css)
        self.assertIn('line-height: 1.98', css)

    def test_section_font_size_998(self):
        """#998: eigene Schriftgröße (und fett) für den Abschnittstext in PDF und EPUB; ohne Einstellung unverändert."""
        ts = dict(TYPESETTING_DEFAULT, section_font_size=24, section_bold=True)
        tex = build_edition.layout_tex(ts, {'title': 'T'})
        self.assertIn('\\fontsize{24pt}{30.0pt}', tex)
        self.assertIn('\\seriesdefault{\\bfdefault}', tex)
        css = build_edition.epub_css(ts)
        self.assertIn('p { font-size: 24pt; }', css)
        self.assertIn('p { font-weight: bold; }', css)
        self.assertEqual(build_edition.layout_tex(dict(TYPESETTING_DEFAULT), {'title': 'T'}), '')
        self.assertEqual(build_edition.epub_css(dict(TYPESETTING_DEFAULT, section_font_size=18.5)), 'p { font-size: 18.5pt; }')

    def test_section_font_size_docx_998(self):
        import tempfile
        from docx import Document
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / 'ref.docx'
            build_edition.make_reference_docx(out, dict(TYPESETTING_DEFAULT, section_font_size=22, section_bold=True))
            st = Document(str(out)).styles
        self.assertEqual(st['Body Text'].font.size.pt, 22)
        self.assertTrue(st['Body Text'].font.bold)

    def test_latex_plain_text_special_characters(self):
        self.assertEqual(build_edition.latex_escape('OpenAI image_gen'), r'OpenAI image\_gen')
        self.assertEqual(build_edition.latex_escape('A & 50% #1 $2 {x} ~ ^ ' + chr(92)),
                         r'A \& 50\% \#1 \$2 \{x\} \textasciitilde{} \textasciicircum{} \textbackslash{}')
        ts = dict(TYPESETTING_DEFAULT, running_heads='book')
        self.assertIn(r'\lehead{Titel\_1}', build_edition.layout_tex(ts, {'title': 'Titel_1'}))

    def test_schema_and_isbn(self):
        self.set_options()
        self.assertEqual(validate_project.check_project(self.base), [])
        self.assertTrue(validate_project.isbn_ok('3-16-148410-X'))   # ISBN-10 mit X als Prüfziffer
        self.assertFalse(validate_project.isbn_ok('3-16-148410-0'))
        self.assertFalse(validate_project.isbn_ok('978-3-16'))
        self.set_options('  # Tippfehler in der Prüfziffer\n')
        path = self.base / 'ghostwriter.yml'
        path.write_text(path.read_text(encoding='utf-8').replace('148410-0', '148410-1'), encoding='utf-8')
        errors = validate_project.check_project(self.base)
        self.assertEqual(len(errors), 1)
        self.assertIn('publication.isbn_print', errors[0])

    def test_imprint_lines(self):
        meta = {'title': 'T', 'date': '2026-11-03', 'edition_text': '1. Auflage', 'author': 'A'}
        lines = build_edition.imprint_markdown(meta, 'T – Auflage 1', '', {
            'publisher': 'Selbstverlag', 'isbn_print': '978-3-16-148410-0', 'rights': 'Alle Rechte vorbehalten.'})
        self.assertEqual(lines[3:], ['Alle Rechte vorbehalten.', 'Selbstverlag', 'ISBN 978-3-16-148410-0 (Druckausgabe)'])
        self.assertEqual(build_edition.imprint_markdown(meta, 'x', '', {'publisher': 'Muster Verlag'})[3], 'Verlag: Muster Verlag')
        self.assertEqual(len(build_edition.imprint_markdown(meta, 'x', '')), 3)   # ohne Angaben wie bisher

    def test_views(self):
        default = self.view('output')
        self.assertIn('| Ränder | Standard |', default)
        self.assertIn('| Formate einer Auflage | PDF (Bildschirm), DOCX, EPUB |', default)
        self.set_options()
        form = self.view('output')
        self.assertIn('| Kolumnentitel | Buch- und Kapiteltitel |', form)
        self.assertIn('| ISBN E-Book | 978-3-16-148411-7 |', form)
        self.assertIn('| Formate | PDF, EPUB |', self.view('edition-create'))
        self.assertIn('Formular `Ausgabe`', self.view('project-settings'))


class TitlePageAndProofMarkTest(Base):
    """#309, #310: wählbare Titelseite und Kennzeichnung im Probedruck, ohne LaTeX geprüft."""

    def test_classic_and_no_title_page_change_nothing(self):
        ts = dict(TYPESETTING_DEFAULT)
        self.assertEqual(ts['title_style'], 'classic')
        self.assertEqual(build_edition.title_tex(ts), [])
        self.assertEqual(build_edition.title_tex(dict(ts, title_style='band', title_page=False)), [])
        files = build_edition.title_tex(dict(ts, title_style='rules'))
        self.assertEqual([f.name for f in files], ['title-common.tex', 'title-rules.tex'])
        for style in build_edition.TITLE_STYLES[1:]:
            self.assertTrue((build_edition.BOOK / f'title-{style}.tex').is_file(), style)

    def test_epub_and_docx_title_styles(self):   # #310 Teil 2
        ts = dict(TYPESETTING_DEFAULT, title_page=True)
        self.assertEqual(build_edition.epub_css(ts), '')
        self.assertEqual(build_edition.epub_css(dict(ts, title_style='band', title_page=False)), '')
        for style in build_edition.TITLE_STYLES[1:]:
            css = build_edition.epub_css(dict(ts, title_style=style))
            self.assertIn('section.titlepage', css, style)
        self.assertIn('background: #2b2f3a', build_edition.epub_css(dict(ts, title_style='band')))
        self.assertIn('text-align: left', build_edition.epub_css(dict(ts, title_style='modern')))
        self.assertIn('letter-spacing: 0.25em', build_edition.epub_css(dict(ts, title_style='spaced')))
        from docx import Document
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp)

        def styles(**kw):
            p = tmp / f'{kw.get("title_style", "x")}-{kw.get("title_page", "")}.docx'
            build_edition.make_reference_docx(p, dict(ts, **kw))
            return Document(str(p)).styles

        def xml(st):
            return st.element.xml
        base = styles(title_style='classic')
        self.assertEqual(xml(base['Title']), xml(styles(title_style='band', title_page=False)['Title']))
        band = styles(title_style='band')
        self.assertIn('w:fill="2B2F3A"', xml(band['Title']))
        self.assertEqual(str(band['Title'].font.color.rgb), 'FFFFFF')
        rules = styles(title_style='rules')
        self.assertIn('w:pBdr', xml(rules['Title']))
        self.assertTrue(rules['Author'].font.small_caps)
        modern = styles(title_style='modern')
        self.assertEqual(modern['Title'].paragraph_format.alignment, 0)
        self.assertEqual(modern['Title'].font.name, build_edition.FONTS['sans'][1])
        spaced = styles(title_style='spaced')
        self.assertTrue(spaced['Title'].font.all_caps)
        self.assertIn('w:spacing w:val="80"', xml(spaced['Title']))

    def test_proof_marks(self):
        ts = dict(TYPESETTING_DEFAULT)
        line = build_edition.proof_tex(ts, 'Probedruck', '2026-11-14')
        self.assertIn('{gwproof}', line)                      # eigene Zeile unter der Fußzeile (#309)
        self.assertNotIn('\\ifoot', line)
        self.assertIn('Probedruck · 14.11.2026', line)
        box = build_edition.proof_tex(dict(ts, proof_mark='box'), 'Manuskript', '2026-11-14', 'abc1234def')
        self.assertIn('MANUSKRIPT · 14.11.2026', box)
        self.assertIn('Stand abc1234', box)
        self.assertNotIn('AddToShipoutPictureBG', box)
        self.assertIn('AddToShipoutPictureBG*', build_edition.proof_tex(dict(ts, proof_mark='watermark'), 'Probedruck', '2026-11-14'))
        every = build_edition.proof_tex(dict(ts, proof_mark='watermark_all', title_page=False), 'Probedruck', '2026-11-14')
        self.assertIn('AddToShipoutPictureBG{', every)
        self.assertNotIn('maketitle', every)                  # ohne Titelseite nur Fußzeile und Wasserzeichen
        with self.assertRaises(SystemExit):
            build_edition.proof_tex(dict(ts, proof_mark='blink'), 'Probedruck', '2026-11-14')

    def test_schema_and_text_form(self):
        self.set_options('typesetting:\n  title_style: band\n  proof_mark: watermark\n')
        self.assertEqual(validate_project.check_project(self.base), [])
        form = self.view('output')
        self.assertIn('| Gestaltung der Titelseite | mit Querband |', form)
        self.assertIn('| Kennzeichnung im Probedruck | Rahmen und Wasserzeichen auf der Titelseite |', form)
        self.set_options('  title_style: bunt\n')
        self.assertTrue(validate_project.check_project(self.base))


@unittest.skipUnless(shutil.which('pandoc') and shutil.which('xelatex') and shutil.which('pdffonts'),
                     'pandoc, xelatex oder pdffonts fehlen')
class OutputTypesettingTest(Base):
    def build(self, *extra):
        out = Path(self.base.parent) / ('out' + '-'.join(extra))
        fake_github(self, self.base, edition=1)
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/build_edition.py'), str(self.base), '--edition', '1',
                            '--out', str(out), *extra], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return out, yaml.safe_load((out / 'edition.yml').read_text(encoding='utf-8'))

    def test_pdf_imprint_with_provider_underscore(self):
        approve_chapter_1(self.base)
        self.set_options('ai_disclosure:\n  mode: custom\n  placement: imprint\n'
                         '  text: "Bildnachweis: OpenAI image_gen"\n')
        out, ed = self.build('--formats', 'pdf')
        text = subprocess.run(['pdftotext', str(out / f'{ed["tag"]}.pdf'), '-'],
                              capture_output=True, text=True, check=True).stdout
        self.assertIn('OpenAI image_gen', text)

    def test_options_in_pdf_and_epub(self):
        approve_chapter_1(self.base)
        _, plain = self.build('--formats', 'pdf')
        pages_before = int(subprocess.run(['pdfinfo', str(Path(self.base.parent) / 'out--formats-pdf' / f'{plain["tag"]}.pdf')],
                                          capture_output=True, text=True).stdout.split('Pages:')[1].split()[0])
        self.set_options()
        out, ed = self.build()
        self.assertEqual(ed['files'], [f'{ed["tag"]}.pdf', f'{ed["tag"]}.epub'])   # Formate aus typesetting
        pdf = out / f'{ed["tag"]}.pdf'
        fonts = subprocess.run(['pdffonts', str(pdf)], capture_output=True, text=True).stdout
        self.assertIn('TeXGyreTermes', fonts)
        self.assertIn('TeXGyreHeros-Bold', fonts)       # Überschriften serifenlos
        self.assertNotIn('Pagella', fonts)
        text = subprocess.run(['pdftotext', str(pdf), '-'], capture_output=True, text=True).stdout
        self.assertIn('ISBN 978-3-16-148410-0 (Druckausgabe)', text)
        self.assertIn('Selbstverlag', text)
        pages = int(subprocess.run(['pdfinfo', str(pdf)], capture_output=True, text=True).stdout.split('Pages:')[1].split()[0])
        self.assertGreater(pages, pages_before)          # breitere Ränder, größerer Zeilenabstand, rechte Seiten
        import zipfile
        with zipfile.ZipFile(out / f'{ed["tag"]}.epub') as z:
            names = z.namelist()
            css = ''.join(z.read(n).decode('utf-8') for n in names if n.endswith('.css'))
            opf = z.read('EPUB/content.opf').decode('utf-8')
            xhtml = ''.join(z.read(n).decode('utf-8') for n in names if n.endswith('.xhtml'))
        self.assertIn('p { text-indent: 0; margin-bottom: 0.7em; }', css)   # Absätze mit Abstand
        self.assertIn('urn:isbn:9783161484117', opf)
        self.assertIn('class="initial"', xhtml)

    def pdf_text(self, pdf, page, layout=False):
        return subprocess.run(['pdftotext', '-f', str(page), '-l', str(page)] + (['-layout'] if layout else []) + [str(pdf), '-'],
                              capture_output=True, text=True, check=True).stdout

    def test_title_styles_and_proof_marks(self):
        """#309, #310: jede Titelseite und jede Kennzeichnung setzt ohne Fehler, die Titelseite bleibt eine Seite,
        der Vermerk steht nie in derselben Zeile wie die Seitenzahl."""
        pages = {}
        cases = [('classic', 'line', 'footer_center'), ('rules', 'box', 'footer_outer'), ('modern', 'watermark', 'header'),
                 ('spaced', 'watermark_all', 'footer_center'), ('band', 'line', 'footer_center')]
        for style, mark, numbers in cases:
            base = self.base.parent / f'buch-{style}'
            shutil.copytree(self.base, base)
            path = base / 'ghostwriter.yml'
            path.write_text(path.read_text(encoding='utf-8') + f'typesetting:\n  page_size: 12x19\n  title_style: {style}\n'
                            f'  proof_mark: {mark}\n  page_numbers: {numbers}\n', encoding='utf-8')
            out = self.base.parent / f'out-{style}'
            r = subprocess.run([sys.executable, str(ROOT / 'scripts/build_edition.py'), str(base), '--proof', '--formats', 'pdf',
                                '--out', str(out), '--date', '2026-11-14', '--commit', 'abc1234def'], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, style + r.stdout + r.stderr)
            pdf = next(out.glob('*.pdf'))
            pages[style] = int(subprocess.run(['pdfinfo', str(pdf)], capture_output=True, text=True).stdout.split('Pages:')[1].split()[0])
            title = self.pdf_text(pdf, 1)
            self.assertIn('ERWACHSENENLEBEN', title.replace(' ', '').upper(), style)   # gesperrt: Buchstaben einzeln
            self.assertIn('PROBEDRUCK · 14.11.2026' if mark != 'line' else 'Probedruck · 14.11.2026', title, style)
            toc = self.pdf_text(pdf, 3, layout=True)
            note = [line.strip() for line in toc.splitlines() if 'Veröffentlichung' in line]
            self.assertEqual(note, ['Probedruck 14.11.2026 – nicht zur Veröffentlichung'], style)   # eigene Zeile (#309)
        self.assertEqual(len(set(pages.values())), 1, pages)   # Titelseite bleibt genau eine Seite


if __name__ == '__main__':
    unittest.main()


class OutputWidgetTest(Base):
    def test_widget_json(self):
        import json
        import re
        self.set_options(OPTIONS + 'print:\n  profile: kdp\n')
        out = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'output'],
                             capture_output=True, text=True, check=True).stdout
        m = re.search(r'GW\.render\("([^"]+)",(.*)\)</script>', out)
        self.assertEqual(m.group(1), 'ausgabeoptionen')
        data = json.loads(widget_json(m.group(2).replace('<\\/', '</'))['OUTPUT_JSON'])
        self.assertEqual(data['typesetting']['margins'], 'classic')
        self.assertEqual(data['typesetting']['toc_depth'], 1)          # Vorgaben ergänzt
        self.assertEqual(data['publication']['publisher'], 'Selbstverlag')
        self.assertEqual(data['print'], {'profile': 'kdp'})
        self.assertEqual((data['cover'], data['blurb'], data['author_bio']), ({}, '', ''))


class PdfEmojiTest(unittest.TestCase):
    """#926: Emoji in Überschriften, Inhaltsverzeichnis und Arbeitsstand-Tabelle erscheinen im PDF nicht als Kästchen."""

    def test_emoji_in_ueberschrift_und_tabelle_entfallen_fliesstext_bleibt(self):
        text = '# 🌑 Ankommen in der Dunkelheit\n\nDer Mond 🌑 steht.\n\n| 🌑 Kapitel | Stand |\n|--|--|\n| 🌒️ Zwei | offen |\n'
        out, dropped = build_edition.strip_pdf_emoji(text)
        self.assertIn('# Ankommen in der Dunkelheit', out)
        self.assertIn('| Kapitel | Stand |', out)
        self.assertIn('| Zwei | offen |', out)
        self.assertIn('Der Mond 🌑 steht.', out)
        self.assertEqual(len(dropped), 3)

    def test_text_ohne_emoji_bleibt_gleich(self):
        text = '# Titel\n\n| a | b |\n'
        self.assertEqual(build_edition.strip_pdf_emoji(text), (text, []))
