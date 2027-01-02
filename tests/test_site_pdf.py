"""Q613 (#829): Auswahl als PDF auf der Bibliothekswebsite – ein PDF je Kapitel, Auswahlseite, Zusammenfügen im Browser."""
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zlib
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import build_site  # noqa: E402
import site_pdf  # noqa: E402
from test_build_site import Args, BuildSiteCase, set_config  # noqa: E402

MINIMAL_PDF = b'%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'


def book(slug='eins', select_pdf=True, sections=2, license='MIT', notices=()):
    return {'slug': slug, 'title': f'Buch {slug}', 'author': 'A. Autor', 'license': license, 'language': 'de',
            'numbered': True, 'notices': list(notices), 'public': {'select_pdf': select_pdf},
            'chapters': [{'number': 1, 'title': 'Anfang', 'sections': [
                {'number': f'1.{i}', 'title': f'Abschnitt {i}', 'md': f'### 1.{i} Abschnitt {i}\n\nText {i}'}
                for i in range(1, sections + 1)]},
                {'number': 2, 'title': 'Weiter', 'sections': [
                    {'number': '2.1', 'title': 'Noch einer', 'md': '### 2.1 Noch einer\n\nText'}]}]}


def pdf_text(data):
    """Text aus den Inhaltsströmen einer PDF (FlateDecode), ohne fremde Werkzeuge."""
    parts = []
    for match in re.finditer(rb'stream\r?\n', data):
        start = match.end()
        end = data.find(b'endstream', start)
        if end < 0:
            continue
        chunk = data[start:end]
        try:
            parts.append(zlib.decompress(chunk))
        except zlib.error:
            parts.append(chunk)
    return b'\n'.join(parts).decode('latin-1')


def pdf_chunks(text):
    """Gezeichnete Textstücke: pdf-lib schreibt hexadezimale und literale Strings vor Tj."""
    chunks = []
    for raw in re.findall(r'<([0-9A-Fa-f\s]+)>\s*Tj', text):
        try:
            chunks.append(bytes.fromhex(re.sub(r'\s+', '', raw)).decode('latin-1'))
        except ValueError:
            continue
    chunks += re.findall(r'\(((?:[^()\\]|\\.)*)\)\s*Tj', text)
    return chunks


class AuswahlTest(unittest.TestCase):
    """Was angeboten wird, wie die Dateien heißen und wann neu gesetzt wird."""

    def test_ohne_select_pdf_kein_angebot(self):
        self.assertEqual(site_pdf.offered([book(select_pdf=False)]), [])
        self.assertEqual(site_pdf.offered([{'slug': 'x', 'chapters': []}]), [])

    def test_ein_pdf_je_kapitel(self):
        chs = site_pdf.chapters(book())
        self.assertEqual([c['file'] for c in chs],
                         ['pdf/eins/kapitel-01.pdf', 'pdf/eins/kapitel-02.pdf'])
        self.assertEqual([c['number'] for c in chs], [1, 2])

    def test_kapitel_ohne_sichtbaren_abschnitt_faellt_weg(self):
        b = book()
        b['chapters'][1]['sections'] = []
        self.assertEqual([c['number'] for c in site_pdf.chapters(b)], [1])

    def test_schluessel_bleibt_bei_gleichem_text_gleich(self):
        first, second = book(), book()
        ts = {'font': 'serif'}
        self.assertEqual(site_pdf.chapter_key(first, site_pdf.chapters(first)[0], ts),
                         site_pdf.chapter_key(second, site_pdf.chapters(second)[0], ts))

    def test_schluessel_aendert_sich_mit_dem_text(self):
        ts = {'font': 'serif'}
        before = book()
        after = book()
        after['chapters'][0]['sections'][0]['md'] = '### 1.1 Abschnitt 1\n\nAnderer Text'
        self.assertNotEqual(site_pdf.chapter_key(before, site_pdf.chapters(before)[0], ts),
                            site_pdf.chapter_key(after, site_pdf.chapters(after)[0], ts))

    def test_schluessel_aendert_sich_mit_dem_satz_und_der_lizenz(self):
        b = book()
        ch = site_pdf.chapters(b)[0]
        self.assertNotEqual(site_pdf.chapter_key(b, ch, {'font': 'serif'}),
                            site_pdf.chapter_key(b, ch, {'font': 'sans'}))
        self.assertNotEqual(site_pdf.chapter_key(b, ch, {'font': 'serif'}, 'Lizenz: MIT'),
                            site_pdf.chapter_key(b, ch, {'font': 'serif'}, 'Lizenz: CC BY'))

    def test_schluessel_aendert_sich_mit_den_pdf_stilwerten(self):
        """Ändert der Autor nur den Stil, muss das Kapitel neu gesetzt werden (#829, Durchsicht)."""
        b = book()
        ch = site_pdf.chapters(b)[0]
        ts = {'font': 'serif'}
        self.assertNotEqual(site_pdf.chapter_key(b, ch, ts, 'Lizenz: MIT', '\\setlength{\\parindent}{1em}'),
                            site_pdf.chapter_key(b, ch, ts, 'Lizenz: MIT', '\\setlength{\\parindent}{2em}'))

    def test_entwurf_steht_in_der_abschnittsueberschrift(self):
        """Wie auf der Website: ein nicht abgeschlossener Abschnitt trägt im PDF „Entwurf“ (#829, Durchsicht)."""
        b = book()
        b['chapters'][0]['sections'][0]['draft'] = True
        text = site_pdf.chapter_markdown(b, site_pdf.chapters(b)[0])
        self.assertIn('## 1.1 Abschnitt 1 (Entwurf)', text)
        self.assertIn('## 1.2 Abschnitt 2 {.unnumbered}', text, 'die übrigen Abschnitte bleiben ohne Kennzeichnung')

    def test_entwurf_steht_auf_englisch_als_draft(self):
        b = book()
        b['language'] = 'en'
        b['chapters'][0]['sections'][0]['draft'] = True
        self.assertIn('(Draft)', site_pdf.chapter_markdown(b, site_pdf.chapters(b)[0]))

    def test_schluessel_aendert_sich_mit_der_entwurf_kennzeichnung(self):
        ts = {'font': 'serif'}
        offen, fertig = book(), book()
        offen['chapters'][0]['sections'][0]['draft'] = True
        self.assertNotEqual(site_pdf.chapter_key(offen, site_pdf.chapters(offen)[0], ts),
                            site_pdf.chapter_key(fertig, site_pdf.chapters(fertig)[0], ts))

    def test_kapiteltext_ohne_eigene_ueberschrift(self):
        section = {'number': '1.1', 'title': 'Erster', 'md': '### 1.1 Erster\n\n## Unterwegs\n\nText'}
        text = site_pdf.section_markdown(section)
        self.assertNotIn('1.1 Erster', text)
        self.assertIn('### Unterwegs', text, 'Unterüberschriften bleiben, aber ab h3')

    def test_kapiteltext_hat_kapitel_und_abschnittsueberschrift(self):
        b = book()
        text = site_pdf.chapter_markdown(b, site_pdf.chapters(b)[0])
        self.assertIn('# Kapitel 1: Anfang', text)
        self.assertIn('## 1.1 Abschnitt 1', text)

    def test_zustand_ist_geduldig(self):
        self.assertEqual(site_pdf.load_state('kein json')['chapters'], {})
        self.assertEqual(site_pdf.load_state({'version': 99})['chapters'], {})
        state = site_pdf.load_state({'version': 1, 'base': 'https://x/y', 'chapters': {
            'eins/1': {'key': 'abc', 'file': 'pdf/eins/kapitel-01.pdf'}, 'kaputt': {'key': ''}}})
        self.assertEqual(state['base'], 'https://x/y')
        self.assertEqual(list(state['chapters']), ['eins/1'])


class SeiteTest(unittest.TestCase):
    """Auswahlseite und Verzeichnis: nur Angaben, kein Buchtext."""

    def site(self, **kw):
        args = Args(ROOT, tempfile.mkdtemp(), **kw)
        site = build_site.Site(ROOT, Path(args.output), args, {'public': {}}, [])
        site.base_url = 'https://owner.github.io/repo'
        return site

    def test_verzeichnis_nennt_lizenz_quelle_und_hinweise(self):
        b = book(notices=['Nicht zur Navigation'])
        data = site_pdf.manifest(self.site(), [(b, site_pdf.chapters(b))])
        entry = data['books'][0]
        self.assertEqual(entry['license'], 'Lizenz: MIT')
        self.assertEqual(entry['source'], 'https://owner.github.io/repo/buch/eins/index.html')
        self.assertEqual(entry['notices'], ['Nicht zur Navigation'])
        self.assertEqual(len(entry['chapters']), 2)
        self.assertNotIn('Text 1', json.dumps(data), 'kein Buchtext im Verzeichnis')

    def test_seite_hat_kapitel_zum_ankreuzen_und_das_verzeichnis(self):
        b = book()
        data = site_pdf.manifest(self.site(), [(b, site_pdf.chapters(b))])
        body = site_pdf.page_body(self.site(), data)
        self.assertEqual(body.count('type="checkbox"'), 2)
        self.assertIn('id="gw-pdf-manifest"', body)
        self.assertIn('pdf/pdf-lib.min.js', body)
        self.assertIn('pdf/auswahl.js', body)

    def test_titel_mit_script_ende_bricht_das_verzeichnis_nicht(self):
        """Ein Titel mit </script> darf den JSON-Block nicht beenden (#829, Durchsicht)."""
        b = book()
        b['title'] = '</script><b>Ende'
        data = site_pdf.manifest(self.site(), [(b, site_pdf.chapters(b))])
        body = site_pdf.page_body(self.site(), data)
        block = body.split('id="gw-pdf-manifest">', 1)[1].split('</script>', 1)[0]
        self.assertNotIn('<', block, 'kein rohes < im JSON-Block')
        self.assertIn('\\u003c/script>', block)
        self.assertEqual(json.loads(block)['books'][0]['title'], '</script><b>Ende')

    def test_fehlende_adresse_bleibt_bei_relativer_quelle(self):
        site = self.site()
        site.base_url = ''
        data = site_pdf.manifest(site, [(book(), site_pdf.chapters(book()))])
        self.assertEqual(data['books'][0]['source'], 'buch/eins/index.html')


class AusgabeTest(unittest.TestCase):
    """Die Ausgabeprüfung lässt .pdf nur für die selbst erzeugten Dateien zu (#829)."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name)
        (self.out / 'pdf/eins').mkdir(parents=True)
        (self.out / 'pdf/eins/kapitel-01.pdf').write_bytes(MINIMAL_PDF)
        (self.out / 'index.html').write_text('<html><body>ok</body></html>', encoding='utf-8')

    def test_erzeugte_pdf_ist_erlaubt(self):
        self.assertEqual(build_site.scan_output(self.out, {'pdf/eins/kapitel-01.pdf'}), [])

    def test_fremde_pdf_bleibt_verboten(self):
        problems = build_site.scan_output(self.out)
        self.assertTrue(any('kapitel-01.pdf' in p and 'Dateiart' in p for p in problems), problems)


class BauTest(BuildSiteCase):
    """Bau der Website: Menüpunkt, Kapitel-PDFs, Verzeichnis und Zustand."""

    def library_one(self, **public):
        return self.library({'site': True}, {'eins': dict({'show': True}, **public)})

    def test_ohne_pandoc_keine_auswahl_aber_website(self):
        repo = self.library_one(select_pdf=True)
        with mock.patch.object(site_pdf, 'tools_ready', return_value=False):
            self.assertEqual(self.build(repo), 0)
        self.assertFalse((self.out / 'auswahl.html').exists())
        self.assertFalse((self.out / 'pdf').exists())
        self.assertEqual(self.status()['select_pdf'], [])
        self.assertNotIn('auswahl.html', self.page('index.html'))

    def test_menuepunkt_erst_wenn_die_auswahl_entstanden_ist(self):
        """Lässt sich kein Kapitel setzen, darf keine Seite auf eine fehlende auswahl.html zeigen (#829, Durchsicht)."""
        repo = self.library_one(select_pdf=True)
        with mock.patch.object(site_pdf, 'tools_ready', return_value=True), \
                mock.patch.object(site_pdf, 'typesetting', return_value=({}, '')), \
                mock.patch.object(site_pdf, 'chapter_pdf', side_effect=SystemExit('Satz fehlgeschlagen')):
            self.assertEqual(self.build(repo), 0)
        self.assertFalse((self.out / 'auswahl.html').exists())
        self.assertEqual(self.status()['select_pdf'], [])
        self.assertNotIn('auswahl.html', self.page('index.html'))
        self.assertNotIn('auswahl.html', self.page('buch/eins/index.html'))

    def test_ohne_select_pdf_keine_auswahl(self):
        repo = self.library_one()
        with mock.patch.object(site_pdf, 'tools_ready', return_value=True):
            self.assertEqual(self.build(repo), 0)
        self.assertFalse((self.out / 'auswahl.html').exists())

    def build_with_pdf(self, repo, chapters=(1,)):
        """Baut die Website mit einem Ersatz für Pandoc: je Kapitel entsteht eine kleine PDF."""
        def fake(book, chapter, target, ts, style_header, license_line=''):
            Path(target).write_bytes(MINIMAL_PDF)
            return Path(target)
        with mock.patch.object(site_pdf, 'tools_ready', return_value=True), \
                mock.patch.object(site_pdf, 'typesetting', return_value=({}, '')), \
                mock.patch.object(site_pdf, 'chapter_pdf', side_effect=fake):
            return self.build(repo)

    def test_auswahl_mit_kapitel_pdfs_und_menuepunkt(self):
        repo = self.library_one(select_pdf=True, license='MIT')
        self.assertEqual(self.build_with_pdf(repo), 0)
        self.assertTrue((self.out / 'auswahl.html').is_file())
        self.assertTrue((self.out / 'pdf/eins/kapitel-01.pdf').is_file())
        self.assertTrue((self.out / 'pdf/pdf-lib.min.js').is_file())
        self.assertTrue((self.out / 'pdf/pdf-lib.LICENSE.txt').is_file())
        self.assertIn('auswahl.html', self.page('index.html'), 'Menüpunkt auf jeder Seite')
        self.assertEqual(self.status()['select_pdf'], ['eins'])
        data = json.loads(self.page('pdf/auswahl.json'))
        self.assertEqual(data['books'][0]['license'], 'Lizenz: MIT')
        self.assertEqual([c['file'] for c in data['books'][0]['chapters']], ['pdf/eins/kapitel-01.pdf'])
        state = json.loads(self.page('select-pdf-state.json'))
        self.assertIn('eins/1', state['chapters'])
        self.assertIn('kapitel-01.pdf', self.page('auswahl.html'))

    def test_nur_gezeigte_kapitel_kommen_ins_pdf(self):
        """Kapitel 2 ist nicht abgeschlossen: es steht weder auf der Website noch in der Auswahl."""
        repo = self.library_one(select_pdf=True)
        self.assertEqual(self.build_with_pdf(repo), 0)
        self.assertFalse((self.out / 'pdf/eins/kapitel-02.pdf').exists())
        data = json.loads(self.page('pdf/auswahl.json'))
        self.assertEqual([c['number'] for c in data['books'][0]['chapters']], ['1'])

    def test_verborgenes_buch_taucht_nicht_auf(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'select_pdf': True}, 'zwei': {'select_pdf': True}})
        self.assertEqual(self.build_with_pdf(repo), 0)
        data = json.loads(self.page('pdf/auswahl.json'))
        self.assertEqual([b['slug'] for b in data['books']], ['eins'])

    def test_unveraendertes_kapitel_wird_uebernommen(self):
        repo = self.library_one(select_pdf=True)
        self.assertEqual(self.build_with_pdf(repo), 0)
        state = self.tmp / 'state.json'
        data = json.loads(self.page('select-pdf-state.json'))
        data['base'] = 'https://alt.example/lib'   # fremde Adresse im Zustand: sie wird nicht gefragt
        state.write_text(json.dumps(data), encoding='utf-8')
        calls, fetched = [], []

        def fake(book, chapter, target, ts, style_header, license_line=''):
            calls.append(chapter['number'])
            Path(target).write_bytes(MINIMAL_PDF)
            return Path(target)

        def fetch(base, rel):
            fetched.append(base)
            return MINIMAL_PDF
        with mock.patch.object(site_pdf, 'tools_ready', return_value=True), \
                mock.patch.object(site_pdf, 'typesetting', return_value=({}, '')), \
                mock.patch.object(site_pdf, 'fetch_pdf', side_effect=fetch), \
                mock.patch.object(site_pdf, 'chapter_pdf', side_effect=fake):
            self.assertEqual(self.build(repo, base_url='https://neu.example/lib', select_pdf_state=str(state)), 0)
        self.assertEqual(calls, [], 'unverändertes Kapitel wird nicht neu gesetzt')
        self.assertEqual(fetched, ['https://neu.example/lib'], 'nur die eigene aktuelle Adresse wird gefragt')
        self.assertTrue((self.out / 'pdf/eins/kapitel-01.pdf').is_file())

    def test_ohne_eigene_adresse_wird_neu_gesetzt(self):
        """Ohne veröffentlichte Adresse gibt es nichts zu holen: das Kapitel wird neu gesetzt."""
        repo = self.library_one(select_pdf=True)
        self.assertEqual(self.build_with_pdf(repo), 0)
        state = self.tmp / 'state.json'
        state.write_text(self.page('select-pdf-state.json'), encoding='utf-8')
        calls = []

        def fake(book, chapter, target, ts, style_header, license_line=''):
            calls.append(chapter['number'])
            Path(target).write_bytes(MINIMAL_PDF)
            return Path(target)
        with mock.patch.object(site_pdf, 'tools_ready', return_value=True), \
                mock.patch.object(site_pdf, 'typesetting', return_value=({}, '')), \
                mock.patch.object(site_pdf, 'fetch_pdf', return_value=MINIMAL_PDF), \
                mock.patch.object(site_pdf, 'chapter_pdf', side_effect=fake):
            self.assertEqual(self.build(repo, select_pdf_state=str(state)), 0)
        self.assertEqual(calls, [1])

    def test_geaendertes_kapitel_wird_neu_gesetzt(self):
        repo = self.library_one(select_pdf=True)
        self.assertEqual(self.build_with_pdf(repo), 0)
        state = self.tmp / 'state.json'
        state.write_text(self.page('select-pdf-state.json'), encoding='utf-8')
        calls = []

        def fake(book, chapter, target, ts, style_header, license_line=''):
            calls.append(chapter['number'])
            Path(target).write_bytes(MINIMAL_PDF)
            return Path(target)
        with mock.patch.object(site_pdf, 'tools_ready', return_value=True), \
                mock.patch.object(site_pdf, 'typesetting', return_value=({'font': 'sans'}, '')), \
                mock.patch.object(site_pdf, 'fetch_pdf', return_value=MINIMAL_PDF), \
                mock.patch.object(site_pdf, 'chapter_pdf', side_effect=fake):
            self.assertEqual(self.build(repo, select_pdf_state=str(state)), 0)
        self.assertEqual(calls, [1], 'geänderter Satz setzt das Kapitel neu')


class BrowserTest(unittest.TestCase):
    """Das Zusammenfügen im Browser (templates/site/auswahl.js) mit dem mitgelieferten pdf-lib, echt gerechnet."""

    HARNESS = """
const path = require('path');
globalThis.window = globalThis;
require(process.argv[2]);
const PDFLib = require(process.argv[3]);
(async () => {
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage(); doc.addPage();
  const bytes = await doc.save();
  const manifest = {title: 'Bücherei', download: 'auswahl.pdf',
    text: {title_page: 'Auswahl', chosen: 'Gewählte Kapitel', chapter: 'Kapitel', license: 'Lizenz',
           source: 'Quelle', notices: 'Hinweise', created: 'Erstellt am'},
    books: [{slug: 'eins', title: 'Buch eins', author: 'A. Autor', license: 'Lizenz: MIT',
             source: 'https://example.org/buch/eins/index.html', notices: ['Nur zum Lesen'],
             chapters: [{file: 'pdf/eins/kapitel-01.pdf', number: '1', title: 'Anfang'}]}]};
  const entries = GWPDF.plan(manifest, ['eins/1']);
  const result = await GWPDF.build(PDFLib, manifest, entries,
    {'pdf/eins/kapitel-01.pdf': bytes}, {date: '2027-01-02'});
  const out = await PDFLib.PDFDocument.load(result.bytes);
  console.log(JSON.stringify({pages: result.pages, loaded: out.getPageCount(),
                              chosen: entries.length, plan: GWPDF.plan(manifest, []).length}));
})();
"""

    def test_zusammenfuegen_ergibt_titelseite_kapitel_und_schlussseite(self):
        node = shutil.which('node')
        if not node:
            self.skipTest('ohne node nicht prüfbar')
        harness = Path(tempfile.mkdtemp()) / 'harness.cjs'
        harness.write_text(self.HARNESS, encoding='utf-8')
        run = subprocess.run([node, str(harness), str(ROOT / 'templates/site/auswahl.js'),
                              str(ROOT / 'templates/site/vendor/pdf-lib.min.js')],
                             capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stderr[-2000:])
        result = json.loads(run.stdout.strip().splitlines()[-1])
        self.assertEqual(result['chosen'], 1)
        self.assertEqual(result['plan'], 0, 'ohne Auswahl entsteht nichts')
        self.assertEqual(result['loaded'], result['pages'])
        self.assertEqual(result['pages'], 4, 'Titelseite, zwei Kapitelseiten, Schlussseite')


    BIG = """
const fs = require('fs');
globalThis.window = globalThis;
require(process.argv[2]);
const PDFLib = require(process.argv[3]);
(async () => {
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage(); doc.addPage();
  const bytes = await doc.save();
  const chapters = [];
  for (let i = 1; i <= 80; i += 1) {
    chapters.push({file: 'pdf/eins/kapitel-' + i + '.pdf', number: String(i), title: 'T' + i});
  }
  const long = new Array(400).fill('Hinweis').join(' ') + ' ENDE-DER-HINWEISE';
  const source = 'https://example.org/' + new Array(400).fill('a').join('') + '/ende.html';
  const manifest = {title: 'Bücherei', download: 'auswahl.pdf',
    text: {title_page: 'Auswahl', chosen: 'Gewählte Kapitel', chapter: 'Kapitel', license: 'Lizenz',
           source: 'Quelle', notices: 'Hinweise', created: 'Erstellt am'},
    books: [{slug: 'eins', title: 'Buch eins', author: 'A. Autor', license: 'Lizenz: MIT',
             source: source, notices: [long], chapters: chapters}]};
  const files = {};
  chapters.forEach((c) => { files[c.file] = bytes; });
  const entries = GWPDF.plan(manifest, chapters.map((c) => 'eins/' + c.number));
  const result = await GWPDF.build(PDFLib, manifest, entries, files, {date: '2027-01-02'});
  fs.writeFileSync(process.argv[4], Buffer.from(result.bytes));
  const fake = {widthOfTextAtSize: (value) => value.length * 5};
  console.log(JSON.stringify({pages: result.pages, chapters: entries[0].chapters.length,
                              safe: GWPDF.safe('ć Ž Ł'), split: GWPDF.wrap(source, fake, 10, 100).length}));
})();
"""

    def test_viele_kapitel_und_lange_hinweise_stehen_vollstaendig_in_der_pdf(self):
        """80 Kapitel, ein sehr langer Hinweis und eine sehr lange Adresse: nichts fällt weg (#829, Durchsicht)."""
        node = shutil.which('node')
        if not node:
            self.skipTest('ohne node nicht prüfbar')
        work = Path(tempfile.mkdtemp())
        harness = work / 'harness.cjs'
        harness.write_text(self.BIG, encoding='utf-8')
        target = work / 'auswahl.pdf'
        run = subprocess.run([node, str(harness), str(ROOT / 'templates/site/auswahl.js'),
                              str(ROOT / 'templates/site/vendor/pdf-lib.min.js'), str(target)],
                             capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stderr[-2000:])
        result = json.loads(run.stdout.strip().splitlines()[-1])
        self.assertEqual(result['chapters'], 80)
        self.assertGreater(result['pages'], 3, 'Titelseite und Schlussseite werden auf weiteren Seiten fortgesetzt')
        self.assertEqual(result['safe'], 'c Ž ?', 'WinAnsi bleibt, Akzente werden abgetrennt, erst der Rest wird ersetzt')
        self.assertGreater(result['split'], 20, 'zu lange Wörter werden am Zeichenrand getrennt')

        chunks = pdf_chunks(pdf_text(target.read_bytes()))
        for number in (1, 2, 40, 80):
            self.assertIn(f'Kapitel {number}: T{number}', chunks, f'Kapitel {number} fehlt in der Titelseite')
        self.assertTrue(any('ENDE-DER-HINWEISE' in chunk for chunk in chunks),
                        'der lange Hinweis steht vollständig in der PDF')
        url = 'https://example.org/' + 'a' * 400 + '/ende.html'
        self.assertIn(url, ''.join(chunks), 'die lange Adresse geht nicht verloren')
        self.assertFalse(any(url in chunk for chunk in chunks), 'die lange Adresse wird umbrochen')


class BibliothekTest(BuildSiteCase):
    """Zwei Bücher in der Auswahl; ein Buch ohne public.show fehlt (Abnahme aus #829)."""

    def test_zwei_buecher_mit_ihren_lizenzen(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'select_pdf': True, 'license': 'A'},
                                             'zwei': {'show': True, 'select_pdf': True, 'license': 'B'},
                                             'drei': {'select_pdf': True}})

        def fake(book, chapter, target, ts, style_header, license_line=''):
            Path(target).write_bytes(MINIMAL_PDF)
            return Path(target)
        with mock.patch.object(site_pdf, 'tools_ready', return_value=True), \
                mock.patch.object(site_pdf, 'typesetting', return_value=({}, '')), \
                mock.patch.object(site_pdf, 'chapter_pdf', side_effect=fake):
            self.assertEqual(self.build(repo), 0)
        data = json.loads(self.page('pdf/auswahl.json'))
        self.assertEqual(sorted(b['slug'] for b in data['books']), ['eins', 'zwei'])
        self.assertEqual(sorted(b['license'] for b in data['books']), ['Lizenz: A', 'Lizenz: B'])
        self.assertTrue((self.out / 'pdf/eins/kapitel-01.pdf').is_file())
        self.assertTrue((self.out / 'pdf/zwei/kapitel-01.pdf').is_file())


if __name__ == '__main__':
    unittest.main()
