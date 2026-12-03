#!/usr/bin/env python3
"""Vorschaubilder der Website-Themen erzeugen (#969, Folge zu #934).

Baut aus einer festen, kleinen Beispiel-Bibliothek (neutraler Text „Das Haus am Hafen“, ohne Netz, ohne Bezug zu
einem echten Buch) je Thema mit `scripts/build_site.py --theme <name>` eine Seite und fotografiert die Leseseite
mit Chromium (Playwright). Ergebnis: `templates/site/themes/<name>.png`, 960×600 Pixel (Anzeige 480×300 bei Faktor 2).

  python scripts/theme_previews.py            Bilder neu erzeugen (alle Themen)
  python scripts/theme_previews.py nacht      nur dieses Thema
  python scripts/theme_previews.py --check    nur prüfen, ob jedes Thema ein Bild hat (kein Browser nötig)

Das Bild zeigt die Startseite der Beispiel-Bibliothek: eine Reihe mit zwei Bänden (Reihenkachel, #971) und ein Einzelbuch.

Fehlt Playwright oder Chromium, endet das Erzeugen mit einer verständlichen Meldung und Rückgabewert 0, damit die CI
nicht scheitert. Die Schriften kommen vom System (die Themen laden keine externen Schriften); für gleiche Bilder
deshalb auf demselben Rechner bzw. mit denselben Systemschriften neu erzeugen.
"""
import argparse
import hashlib
import json
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import build_site  # noqa: E402

THEMES_DIR = ROOT / 'templates/site/themes'
VIEW = (1200, 750)      # Fenster; mit Skalierung 0,8 entstehen 960×600 Pixel
SCALE = 0.8
SIZE = (960, 600)
MAX_BYTES = 80 * 1024
PAGE = 'index.html'
DARK_THEMES = ('nacht',)

BOOKS = {
    'hafen': dict(title='Das Haus am Hafen', author='Anna Beispiel', type='Roman', color=(176, 120, 84),
                  description='Ein Sommer in einer kleinen Hafenstadt.', series='ser-kuestenchronik', volume=1),
    'leuchtfeuer': dict(title='Leuchtfeuer im Nebel', author='Anna Beispiel', type='Roman', color=(88, 112, 140),
                       description='Der zweite Sommer am Hafen.', series='ser-kuestenchronik', volume=2),
    'garten': dict(title='Kleine Gartenkunde', author='Anna Beispiel', type='Ratgeber', color=(104, 142, 96),
                   description='Was im Beet wann zu tun ist.'),
}
SERIES = [{'id': 'ser-kuestenchronik', 'title': 'Küstenchronik',
           'description': 'Zwei Sommer in einer kleinen Hafenstadt.'}]

CHAPTER_TITLE = 'Ankunft'
SECTIONS = (
    ('Der erste Abend', 'Der Zug hielt kurz vor acht. Auf dem Bahnsteig roch es nach Salz und nassem Holz, und '
     'irgendwo über den Dächern schrie eine Möwe. Mira nahm den Koffer, schob die Tür mit der Schulter auf und '
     'stand zum ersten Mal vor dem Haus, von dem sie so lange gehört hatte.\n\n'
     'Es lag am Ende der Mole, grau verputzt, mit grünen Fensterläden und einer Treppe, die direkt ins Wasser '
     'führte. Im Erdgeschoss brannte Licht.'),
    ('Was im Haus steht', 'Die Wirtin hieß Henrike und sprach, als hätte sie schon den ganzen Tag auf jemanden '
     'gewartet, dem sie alles erklären konnte. Sie führte Mira durch die Räume und zählte auf, was dazugehörte:\n\n'
     '- ein Tisch am Fenster, von dem aus man die Boote sieht\n'
     '- ein Ofen, der nur mit Geduld brennt\n'
     '- ein Regal mit Büchern, die niemand mehr zurückverlangt\n\n'
     '## Die Treppe\n\n'
     'Die Stufen zum Wasser sind nass, wenn die Flut kommt. **Wer sie benutzt, geht langsam.** Henrike sagte es '
     'zweimal, und beim zweiten Mal klang es wie ein Versprechen.\n\n'
     '> Das Meer ist ein guter Nachbar, solange man ihm nichts schuldet.\n\n'
     'Mira nickte und stellte den Koffer neben den Ofen. Draußen wurde es dunkel, und die Lichter der Boote '
     'zeichneten kleine Linien auf das Wasser.'),
    ('Morgens am Kai', 'Am nächsten Morgen lag Nebel über dem Hafen. Die Fischer riefen sich Wörter zu, die Mira '
     'nicht verstand, und trotzdem fühlte sie sich zum ersten Mal seit Wochen nicht fremd.'),
)


# ---------------------------------------------------------------- Beispiel-Bibliothek

def png_cover(path, color, width=240, height=340):
    """Platzhalter-Umschlag als PNG (nur Standardbibliothek): Farbfläche mit hellem Band und dunklem Fuß."""
    rows = []
    for y in range(height):
        row = bytearray([0])
        for x in range(width):
            if 0.16 * height < y < 0.24 * height and 0.12 * width < x < 0.88 * width:
                px = (245, 240, 230)
            elif y > 0.86 * height:
                px = tuple(int(c * 0.62) for c in color)
            else:
                k = 1 - 0.18 * y / height
                px = tuple(int(c * k) for c in color)
            row += bytes(px)
        rows.append(bytes(row))
    raw = zlib.compress(b''.join(rows), 9)

    def chunk(kind, data):
        body = kind + data
        return struct.pack('>I', len(data)) + body + struct.pack('>I', zlib.crc32(body) & 0xFFFFFFFF)

    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
                     + chunk(b'IDAT', raw) + chunk(b'IEND', b''))


def git(cwd, *args):
    subprocess.run(['git', '-c', 'user.name=Vorschau', '-c', 'user.email=vorschau@example.org', *args], cwd=cwd,
                   check=True, capture_output=True)


def write_book(dest, slug, spec):
    """Ein Buch mit einem abgeschlossenen Kapitel (drei Abschnitte) in den Ordner schreiben."""
    dest.mkdir(parents=True)
    chapter_dir = dest / 'chapters/01-ankunft'
    (chapter_dir / 'sections').mkdir(parents=True)
    sections, ledger = [], []
    for i, (title, text) in enumerate(SECTIONS, start=1):
        rel = f'chapters/01-ankunft/sections/{i:02d}.md'
        sec_id = f'sec-01-{i:02d}'
        manuscript = text.strip()
        head = (f'---\nid: {sec_id}\nnumber: "1.{i}"\ntitle: "{title}"\nstatus: approved\napprovals:\n  writing: true\n'
                f'  section: true\n---\n\n# 1.{i} {title}\n\n## Manuskript\n\n{manuscript}\n')
        (dest / rel).write_text(head, encoding='utf-8')
        sections.append({'id': sec_id, 'title': title, 'path': rel})
        ledger.append({'kind': 'section', 'id': sec_id, 'action': 'granted', 'at': '2026-12-03T12:00:00Z',
                       'by': 'vorschau', 'commit': '1234567',
                       'note': 'content_sha256=' + hashlib.sha256(manuscript.encode('utf-8')).hexdigest()})
    ledger.append({'kind': 'chapter', 'id': 'ch-01-ankunft', 'action': 'granted', 'at': '2026-12-03T12:00:00Z',
                   'by': 'vorschau', 'commit': '1234567'})
    (chapter_dir / 'README.md').write_text(f'# Kapitel 1 – {CHAPTER_TITLE}\n\n*Ein Sommer beginnt*\n', encoding='utf-8')
    config = {
        'project': {'title': spec['title'], 'title_short': slug, 'subtitle': '', 'author': spec['author'],
                    'language': 'de', 'description': spec['description'], 'book_type': spec['type'],
                    'status': 'concept', 'current_edition': 0},
        'structure': {'chapters': [{'id': 'ch-01-ankunft', 'title': CHAPTER_TITLE, 'path': 'chapters/01-ankunft',
                                    'status': 'approved', 'sections': sections}]},
        'public': {'show': True},
    }
    (dest / 'ghostwriter.yml').write_text(yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8')
    (dest / 'approvals.yml').write_text(yaml.safe_dump({'entries': ledger}, allow_unicode=True, sort_keys=False),
                                        encoding='utf-8')
    (dest / 'cover').mkdir()
    png_cover(dest / 'cover/front.png', spec['color'])


def make_library(base):
    """Bibliothek: Standard-Branch ohne Buch, je Buch ein Branch buch/<slug> (wie die echte Bibliothek)."""
    repo = base / 'lib'
    repo.mkdir()
    git(repo, 'init', '-q', '-b', 'main')
    (repo / 'ghostwriter.yml').write_text(yaml.safe_dump(
        {'project': {'title': '', 'title_short': ''},
         'public': {'site': True, 'title': 'Beispiel-Bibliothek', 'search': True}}, allow_unicode=True,
        sort_keys=False), encoding='utf-8')
    git(repo, 'add', '-A')
    git(repo, 'commit', '-qm', 'start')
    for slug, spec in BOOKS.items():
        git(repo, 'checkout', '-q', '-b', f'buch/{slug}', 'main')
        for item in repo.iterdir():
            if item.name != '.git':
                shutil.rmtree(item) if item.is_dir() else item.unlink()
        work = base / f'w-{slug}'
        write_book(work, slug, spec)
        for item in work.iterdir():
            (shutil.copytree if item.is_dir() else shutil.copy2)(item, repo / item.name)
        git(repo, 'add', '-A')
        git(repo, 'commit', '-qm', slug)
    git(repo, 'checkout', '-q', 'main')
    books = [{'branch': f'buch/{slug}', 'series': spec['series'], 'volume': spec['volume']}
             for slug, spec in BOOKS.items() if spec.get('series')]
    (repo / 'library.json').write_text(json.dumps({'books': books, 'series': SERIES}, ensure_ascii=False),
                                       encoding='utf-8')
    return repo


def build_theme(repo, out, theme):
    code = build_site.main(['build_site.py', str(repo), '-o', str(out), '--namespace', 'refs/heads',
                            '--theme', theme, '--repo', 'beispiel/bibliothek'])
    if code != 0:
        raise SystemExit(f'Website-Bau für „{theme}“ fehlgeschlagen (Rückgabewert {code}).')


# ---------------------------------------------------------------- Bild

def optimize(path):
    """PNG verkleinern (Farbpalette), wenn Pillow vorhanden ist; sonst unverändert."""
    try:
        from PIL import Image
    except ImportError:
        return
    img = Image.open(path).convert('RGB')
    for colors in (128, 64, 32):
        img.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)
        if path.stat().st_size <= MAX_BYTES:
            break


def launch(playwright):
    try:
        return playwright.chromium.launch()
    except Exception as first:
        fallback = Path('/opt/pw-browsers/chromium')
        if fallback.exists():
            try:
                return playwright.chromium.launch(executable_path=str(fallback))
            except Exception:
                pass
        raise first


def render(themes):
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print('ⓘ Playwright ist nicht installiert (pip install playwright, danach playwright install chromium); '
              'es wurden keine Bilder erzeugt.')
        return 0
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        base = Path(tmp)
        repo = make_library(base)
        try:
            browser = launch(pw)
        except Exception as exc:
            print(f'ⓘ Chromium lässt sich nicht starten ({str(exc).splitlines()[0]}); es wurden keine Bilder erzeugt.')
            return 0
        try:
            for theme in themes:
                out = base / f'site-{theme}'
                build_theme(repo, out, theme)
                page_file = out / PAGE
                context = browser.new_context(viewport={'width': VIEW[0], 'height': VIEW[1]}, device_scale_factor=SCALE,
                                              color_scheme='light', locale='de-DE')
                page = context.new_page()
                page.goto(page_file.as_uri())
                page.wait_for_load_state('load')
                target = THEMES_DIR / f'{theme}.png'
                page.screenshot(path=str(target), clip={'x': 0, 'y': 0, 'width': VIEW[0], 'height': VIEW[1]})
                context.close()
                optimize(target)
                print(f'✓ {target.relative_to(ROOT)} ({target.stat().st_size // 1024} KB)')
        finally:
            browser.close()
    return 0


# ---------------------------------------------------------------- Prüfung

def png_size(path):
    data = Path(path).read_bytes()[:24]
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        return None
    return struct.unpack('>II', data[16:24])


def check():
    """Jedes Thema hat ein Bild in der vereinbarten Größe und kein Bild gehört zu keinem Thema."""
    problems = []
    for theme in build_site.THEMES:
        image = THEMES_DIR / f'{theme}.png'
        if not image.is_file():
            problems.append(f'Vorschaubild fehlt: {image.relative_to(ROOT)}')
        elif png_size(image) != SIZE:
            problems.append(f'{image.relative_to(ROOT)}: Größe {png_size(image)}, erwartet {SIZE}')
    for image in sorted(THEMES_DIR.glob('*.png')):
        if image.stem not in build_site.THEMES:
            problems.append(f'Bild ohne Thema: {image.relative_to(ROOT)}')
    for problem in problems:
        print(f'✗ {problem}')
    if not problems:
        print(f'✓ {len(build_site.THEMES)} Themen, alle mit Vorschaubild ({SIZE[0]}×{SIZE[1]}).')
    return 1 if problems else 0


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('themes', nargs='*', help='nur diese Themen (Vorgabe: alle)')
    ap.add_argument('--check', action='store_true', help='nur prüfen, ob jedes Thema ein Bild hat')
    args = ap.parse_args(argv[1:])
    if args.check:
        return check()
    unknown = [t for t in args.themes if t not in build_site.THEMES]
    if unknown:
        print(f'Unbekanntes Thema: {", ".join(unknown)} (möglich: {", ".join(build_site.THEMES)})')
        return 2
    return render(args.themes or list(build_site.THEMES))


if __name__ == '__main__':
    sys.exit(main(sys.argv))
