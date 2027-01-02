#!/usr/bin/env python3
"""Auswahl als PDF auf der Bibliothekswebsite (#829, Q613): ein PDF je Kapitel, Auswahlseite, Zusammenfügen im Browser.

Wird von scripts/build_site.py aufgerufen und hat keinen eigenen Befehl. Was entsteht (nur mit `public.select_pdf: true`
im Buch, sonst nichts):

  pdf/<buch>/kapitel-<nr>.pdf   ein PDF je Kapitel im Satz der Auflagen (typesetting aus ghostwriter.yml, Pandoc und
                                XeLaTeX wie scripts/build_edition.py), Fußzeile mit Buch und Lizenz
  pdf/auswahl.json              Verzeichnis der Auswahl: Titel, Autor, Lizenz, Quelle und Hinweise je Buch
  auswahl.html                  Auswahlseite: Kapitel wählen und im Browser zu einer PDF zusammenfügen
  pdf/pdf-lib.min.js            mitgelieferte Fassung von pdf-lib (kein CDN; Lizenz daneben in pdf-lib.LICENSE)
  select-pdf-state.json         Zustand für den nächsten Bau (nur Geändertes wird neu gesetzt)

Nur was die Website zeigt: Kapitel und Abschnitte kommen aus dem Modell von build_site.py. Ein Abschnitt, den die
Website nicht zeigt (`public.show`, `public.content`, `public: false`, fehlender Abschluss), kommt auch nicht ins PDF.
`public.select_pdf: false` (Vorgabe) schaltet die Auswahl für ein Buch ab.

Nur Geändertes wird neu gebaut: Jedes Kapitel hat einen Schlüssel aus Satz-Einstellungen und Text. Stimmt er mit dem
veröffentlichten Zustand überein, wird die vorhandene PDF von der Website geholt statt neu gesetzt
(`--select-pdf-state` für einen lokalen Lauf, sonst `--select-pdf-state-url`).

Ohne pandoc und xelatex entsteht keine Auswahl; der Bau der Website läuft weiter und nennt den Grund.
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import assemble  # noqa: E402
import pdf_styles  # noqa: E402
import site_feeds  # noqa: E402
from build_edition import DIV, FONTS, PAGE, babel_tex, latex_escape, layout_tex, run  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / 'templates' / 'site'
BOOK = ROOT / 'templates' / 'book'

VERSION = 1          # Format des Zustands
GENERATOR = '1'      # Fassung der Erzeugung: ändert sich der Satz, wird alles neu gebaut
STATE_FILE = 'select-pdf-state.json'
MANIFEST = 'pdf/auswahl.json'
PAGE_FILE = 'auswahl.html'
DOWNLOAD = 'auswahl.pdf'
# Mitgeliefert wird mit Lizenz und Herkunft; im Ausgabeordner tragen beide .txt, weil die Ausgabeprüfung nur
# bekannte Dateiarten zulässt (#829).
ASSETS = {'pdf-lib.min.js': 'pdf-lib.min.js', 'pdf-lib.LICENSE': 'pdf-lib.LICENSE.txt',
          'pdf-lib.NOTICE': 'pdf-lib.NOTICE.txt'}

TEXT = {
    'de': {'select': 'Auswahl als PDF', 'intro': 'Kapitel auswählen und im Browser zu einer PDF zusammenfügen.',
           'merge': 'PDF zusammenstellen', 'merging': 'Die PDF wird zusammengestellt …',
           'nothing': 'Kein Kapitel ausgewählt.', 'ready': 'Fertig: {pages} Seiten.',
           'failed': 'Die PDF konnte nicht zusammengestellt werden ({error}).',
           'download': 'PDF herunterladen', 'noscript': 'Diese Seite braucht JavaScript.',
           'hint': 'Je Kapitel eine Datei im Satz der Auflagen. Zusammengefügt wird im Browser; nichts wird hochgeladen.',
           'title_page': 'Auswahl', 'chosen': 'Gewählte Kapitel', 'license': 'Lizenz', 'source': 'Quelle',
           'notices': 'Hinweise', 'created': 'Erstellt am', 'chapter': 'Kapitel', 'draft': 'Entwurf',
           'all': 'Alle', 'none': 'Keine'},
    'en': {'select': 'Selection as PDF', 'intro': 'Choose chapters and merge them into one PDF in your browser.',
           'merge': 'Build the PDF', 'merging': 'Building the PDF …',
           'nothing': 'No chapter selected.', 'ready': 'Done: {pages} pages.',
           'failed': 'The PDF could not be built ({error}).',
           'download': 'Download PDF', 'noscript': 'This page requires JavaScript.',
           'hint': 'One file per chapter, set in the typesetting of the editions. The merge happens in your browser; nothing is uploaded.',
           'title_page': 'Selection', 'chosen': 'Selected chapters', 'license': 'License', 'source': 'Source',
           'notices': 'Notices', 'created': 'Created on', 'chapter': 'Chapter', 'draft': 'Draft',
           'all': 'All', 'none': 'None'},
}


def esc(text):
    return html.escape(str(text or ''), quote=True)


# ---------------------------------------------------------------- Auswahl

def offered(models):
    """Bücher, die die Auswahl anbieten: public.select_pdf: true und mindestens ein Kapitel mit sichtbarem Text."""
    return [b for b in models if (b.get('public') or {}).get('select_pdf') is True and b.get('chapters')]


def chapters(book):
    """Kapitel der Auswahl in Buchreihenfolge; je Kapitel eine Datei, die kleinste Einheit ist das Kapitel."""
    out = []
    for c in book.get('chapters') or []:
        if not c.get('sections'):
            continue
        try:
            number = int(c['number'])
        except (KeyError, TypeError, ValueError):
            continue
        out.append({'number': number, 'title': c['title'],
                    'file': f"pdf/{book['slug']}/kapitel-{number:02d}.pdf", 'sections': c['sections']})
    return out


def typesetting(book):
    """Satz der Auflagen: typesetting aus ghostwriter.yml mit Vorgaben und Stilwerten (Q147); (ts, LaTeX-Zusätze)."""
    meta = assemble.metadata(book['config'], 0, '')
    ts = meta['typesetting']
    header = ''
    try:
        ts, style = pdf_styles.apply(book['base'], book['config'], 'pdf', ts, title=book['title'])
        header = '\n'.join(ts.pop('_style', []))
        for note in style.get('notes') or []:
            print(f'ⓘ {note}', file=sys.stderr)
    except Exception as error:   # noqa: BLE001 – ohne Stilwerte gilt der Satz aus ghostwriter.yml
        print(f'ⓘ PDF-Stilwerte nicht anwendbar ({error.__class__.__name__}: {error}); es gilt der Satz aus ghostwriter.yml.',
              file=sys.stderr)
    return ts, header


def chapter_key(book, chapter, ts, license_line='', style_header=''):
    """Schlüssel eines Kapitels: Satz-Einstellungen samt Stilwerten, Zeile der Fußzeile und der sichtbare Text.

    Auch die Entwurf-Kennzeichnung zählt mit: Sie ändert die Abschnittsüberschrift im PDF.
    """
    parts = [GENERATOR, json.dumps(ts, sort_keys=True, default=str), str(style_header or ''),
             str(book.get('title') or ''), str(license_line or ''), str(book.get('language') or '')]
    for s in chapter['sections']:
        parts.append('|'.join([str(s.get('number') or ''), str(s.get('title') or ''),
                               'draft' if s.get('draft') else '',
                               hashlib.sha256(str(s.get('md') or '').encode('utf-8')).hexdigest()]))
    return hashlib.sha256('\n'.join(parts).encode('utf-8')).hexdigest()[:16]


def section_markdown(section):
    """Abschnittstext für den Satz: ohne eigene Überschrift (die kommt aus dem Modell), Unterüberschriften ab h3."""
    text = str(section.get('md') or '').strip()
    text = re.sub(r'\A#{1,6}[ \t][^\n]*\n+', '', text)
    return assemble.shift_headings(text, 3).strip()


def chapter_markdown(book, chapter):
    """Ein Kapitel als Markdown für Pandoc; Nummern stehen im Text, weil die Website sie auch dort zeigt."""
    t = TEXT.get(book.get('language') or 'de', TEXT['de'])
    numbered = book.get('numbered', True)
    label = f'{t["chapter"]} {chapter["number"]}: {chapter["title"]}' if numbered else str(chapter['title'])
    lines = [f'# {label} {{.unnumbered}}', '']
    for s in chapter['sections']:
        head = f'{s.get("number") or ""} {s.get("title") or ""}'.strip() if numbered else str(s.get('title') or '')
        if s.get('draft'):
            head = f'{head} ({t["draft"]})'   # wie auf der Website: nicht abgeschlossene Abschnitte kennzeichnen
        lines += [f'## {head} {{.unnumbered}}', '', section_markdown(s), '']
    return '\n'.join(lines)


# ---------------------------------------------------------------- Satz

def tools_ready():
    """Pandoc und XeLaTeX sind nötig; ohne sie entsteht keine Auswahl."""
    return bool(shutil.which('pandoc') and shutil.which('xelatex'))


def footer_tex(book, license_line=''):
    """Fußzeile jeder Seite: Buch und Lizenz. Ohne Seitenzahl – die zählt der Browser beim Zusammenfügen."""
    line = ' · '.join(x for x in (str(book.get('title') or ''), str(license_line or '')) if x)
    return ('\\usepackage[automark]{scrlayer-scrpage}\n\\clearpairofpagestyles\n'
            '\\cfoot*{\\footnotesize ' + latex_escape(line) + '}\n\\pagestyle{scrheadings}\n')


def chapter_pdf(book, chapter, target, ts, style_header, license_line=''):
    """Ein Kapitel als PDF im Satz der Auflagen (Pandoc mit XeLaTeX); ein Fehler endet als SystemExit."""
    fonts = FONTS.get(ts.get('font'), FONTS['serif'])
    w, h = PAGE.get(ts.get('page_size'), PAGE['a5'])
    meta = {
        'documentclass': 'scrbook',
        'classoption': [f'paper={w}mm:{h}mm', f'fontsize={ts.get("font_size", 11)}pt',
                        f'DIV={DIV.get(ts.get("margins", "standard"), "calc")}', 'BCOR=8mm', 'titlepage=false', 'open=any',
                        'parskip=' + ('half' if ts.get('paragraph') == 'spacing' else 'false')],
        'mainfont': fonts[0], 'sansfont': 'TeX Gyre Heros', 'monofont': 'TeX Gyre Cursor',
        'linestretch': float(ts.get('line_spacing', 1.1)), 'colorlinks': False, 'header-includes': '',
    }
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)

        def write(name, text):
            (tmp / name).write_text(text, encoding='utf-8')
            return tmp / name

        headers = [str(write('sprache.tex', babel_tex(book.get('language') or 'de')))]
        layout = '\\setcounter{secnumdepth}{-1}\n' + layout_tex(ts, {'title': str(book.get('title') or '')})
        headers.append(str(write('satz.tex', layout)))
        if style_header:
            headers.append(str(write('stil.tex', style_header + '\n')))
        headers.append(str(write('fusszeile.tex', footer_tex(book, license_line))))
        cmd = ['pandoc', '--from', 'markdown+smart',
               '--lua-filter', str(BOOK / 'merkkasten.lua'), '--lua-filter', str(BOOK / 'tabellen.lua'),
               '--top-level-division=chapter', '--pdf-engine=xelatex',
               '--include-in-header', str(BOOK / 'header.tex'), '-o', str(target)]
        for header in headers:
            cmd += ['--include-in-header', header]
        source = write('kapitel.md', '---\n' + yaml.safe_dump(meta, allow_unicode=True, sort_keys=False)
                       + '---\n\n' + chapter_markdown(book, chapter))
        run(cmd + [str(source)], cwd=tmp)
    if not target.is_file() or target.stat().st_size < 1000:
        raise SystemExit(f'Das PDF zu Kapitel {chapter["number"]} ist leer geblieben.')
    return target


# ---------------------------------------------------------------- Zustand

def read_state(args):
    """Vorheriger Zustand aus Datei oder von der veröffentlichten Seite; ohne Zustand wird alles neu gebaut."""
    raw = None
    path = getattr(args, 'select_pdf_state', '') or ''
    if path:
        try:
            raw = Path(path).read_text(encoding='utf-8')
        except OSError as error:
            print(f'ⓘ Vorheriger PDF-Zustand nicht lesbar ({error}); es wird alles neu gebaut.', file=sys.stderr)
    url = getattr(args, 'select_pdf_state_url', '') or ''
    if raw is None and url:
        try:
            with urllib.request.urlopen(url, timeout=20) as fh:
                raw = fh.read().decode('utf-8')
        except (OSError, ValueError) as error:
            print(f'ⓘ Vorheriger PDF-Zustand nicht erreichbar ({error}); es wird alles neu gebaut.', file=sys.stderr)
    return load_state(raw)


def load_state(raw):
    """Zustand aus Text; ein kaputter oder fremder Zustand zählt als „nicht vorhanden“."""
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            return {'version': VERSION, 'base': '', 'chapters': {}}
    if not isinstance(raw, dict) or raw.get('version') != VERSION:
        return {'version': VERSION, 'base': '', 'chapters': {}}
    entries = raw.get('chapters') if isinstance(raw.get('chapters'), dict) else {}
    chapters = {}
    for name, item in entries.items():
        if isinstance(item, dict) and item.get('key') and item.get('file'):
            chapters[str(name)] = {'key': str(item['key']), 'file': str(item['file'])}
    return {'version': VERSION, 'base': str(raw.get('base') or ''), 'chapters': chapters}


def fetch_pdf(base, rel):
    """Vorhandene PDF von der veröffentlichten Seite holen; None, wenn sie fehlt oder keine PDF ist."""
    if not base:
        return None
    try:
        with urllib.request.urlopen(base.rstrip('/') + '/' + rel, timeout=30) as fh:
            data = fh.read()
    except (OSError, ValueError):
        return None
    return data if data[:5] == b'%PDF-' else None


# ---------------------------------------------------------------- Seite

def source_line(site, book):
    """Quelle des Texts: die Buchseite auf der Website, absolut sobald die Adresse bekannt ist."""
    rel = f'buch/{book["slug"]}/index.html'
    base = getattr(site, 'base_url', '') or ''
    return f'{base.rstrip("/")}/{rel}' if base else rel


def manifest(site, pairs):
    """Verzeichnis der Auswahl: nur Titel, Lizenz, Quelle und Hinweise, kein Buchtext."""
    return {'version': VERSION, 'title': site.name, 'text': TEXT.get(site.lang, TEXT['de']), 'download': DOWNLOAD,
            'books': [{'slug': book['slug'], 'title': book['title'], 'author': book.get('author') or '',
                       'license': site.license_text(book), 'source': source_line(site, book),
                       'notices': [str(n) for n in book.get('notices') or []],
                       'chapters': [{'file': c['file'], 'number': str(c['number']), 'title': c['title']} for c in chs]}
                      for book, chs in pairs]}


def script_json(data):
    """JSON für einen <script>-Block: „<“ wird maskiert, sonst beendet ein Titel mit </script> den Block."""
    return json.dumps(data, ensure_ascii=False).replace('<', '\\u003c')


def page_body(site, data):
    """Auswahlseite: je Buch die Kapitel zum Ankreuzen, ein Knopf, der die PDF im Browser zusammenfügt."""
    t = TEXT.get(site.lang, TEXT['de'])
    parts = [f'<h1>{esc(t["select"])}</h1>', f'<p class="lead">{esc(t["intro"])}</p>',
             f'<p class="muted">{esc(t["hint"])}</p>', '<form id="gw-pdf-form">']
    for book in data['books']:
        parts.append(f'<fieldset class="pdf-book"><legend>{esc(book["title"])}</legend>')
        if book['author']:
            parts.append(f'<p class="muted">{esc(book["author"])}</p>')
        for c in book['chapters']:
            name = esc(f'{book["slug"]}/{c["number"]}')
            parts.append(f'<label class="pdf-chapter"><input type="checkbox" name="kapitel" value="{name}" '
                         f'data-file="{esc(c["file"])}" data-book="{esc(book["slug"])}" '
                         f'data-number="{esc(c["number"])}"> {esc(t["chapter"])} {esc(c["number"])}: '
                         f'{esc(c["title"])}</label>')
        parts.append('</fieldset>')
    parts += ['</form>',
              f'<p><button type="button" id="gw-pdf-build">{esc(t["merge"])}</button></p>',
              '<p id="gw-pdf-status" role="status" aria-live="polite"></p>',
              f'<noscript><p>{esc(t["noscript"])}</p></noscript>',
              f'<script type="application/json" id="gw-pdf-manifest">{script_json(data)}</script>',
              '<script src="pdf/pdf-lib.min.js"></script>', '<script src="pdf/auswahl.js"></script>']
    return '\n'.join(parts)


def write_assets(site):
    """Mitgelieferte Dateien der Auswahlseite in den Ausgabeordner legen (pdf-lib fest, Lizenz daneben)."""
    target = site.out / 'pdf'
    target.mkdir(parents=True, exist_ok=True)
    for source, name in ASSETS.items():
        shutil.copy2(TEMPLATES / 'vendor' / source, target / name)
    (target / 'auswahl.js').write_text(site.template('auswahl.js'), encoding='utf-8')


# ---------------------------------------------------------------- Bau

def build(site, args):
    """PDFs, Verzeichnis und Auswahlseite schreiben; gibt die erzeugten .pdf-Dateien zurück (für die Ausgabeprüfung)."""
    books = offered(site.books)
    if not books:
        return set()
    if not tools_ready():
        print('ⓘ Ohne pandoc und xelatex entsteht keine Auswahl als PDF; die Website wird ohne sie gebaut.', file=sys.stderr)
        return set()
    site.base_url = site_feeds.absolute_base(getattr(args, 'base_url', ''),
                                             getattr(args, 'pages_cname', '') or '')
    previous = read_state(args)
    written, state, notes = set(), {}, []
    for book in books:
        ts, style_header = typesetting(book)
        license_line = site.license_text(book)
        for chapter in chapters(book):
            name = f"{book['slug']}/{chapter['number']}"
            key = chapter_key(book, chapter, ts, license_line, style_header)
            target = site.out / chapter['file']
            target.parent.mkdir(parents=True, exist_ok=True)
            old = previous['chapters'].get(name) or {}
            data = None
            if old.get('key') == key and old.get('file') == chapter['file'] and site.base_url:
                data = fetch_pdf(site.base_url, chapter['file'])
                if data:
                    print(f'ⓘ Kapitel {chapter["number"]} von „{book["title"]}“ ist unverändert: vorhandene PDF übernommen.',
                          file=sys.stderr)
            try:
                if data:
                    target.write_bytes(data)
                else:
                    chapter_pdf(book, chapter, target, ts, style_header, license_line)
            except SystemExit as error:
                notes.append(f'Kapitel {chapter["number"]} von „{book["title"]}“ fehlt in der Auswahl: {error}')
                continue
            written.add(chapter['file'])
            state[name] = {'key': key, 'file': chapter['file']}
    pairs = [(book, [c for c in chapters(book) if c['file'] in written]) for book in books]
    pairs = [(book, chs) for book, chs in pairs if chs]
    for note in notes:
        print(f'⚠ {note}', file=sys.stderr)
    if not pairs:
        print('⚠ Kein Kapitel ließ sich setzen; es entsteht keine Auswahl als PDF.', file=sys.stderr)
        return set()
    data = manifest(site, pairs)
    site.select_pdf = [book['slug'] for book, _ in pairs]
    (site.out / 'pdf').mkdir(parents=True, exist_ok=True)
    (site.out / MANIFEST).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    (site.out / STATE_FILE).write_text(json.dumps({'version': VERSION, 'base': site.base_url, 'chapters': state},
                                                  ensure_ascii=False, indent=2), encoding='utf-8')
    write_assets(site)
    site.page(PAGE_FILE, TEXT.get(site.lang, TEXT['de'])['select'], page_body(site, data))
    count = sum(len(chs) for _, chs in pairs)
    print(f'✓ Auswahl als PDF: {count} Kapitel aus {len(pairs)} Buch/Büchern → {site.out / PAGE_FILE}', file=sys.stderr)
    return written
