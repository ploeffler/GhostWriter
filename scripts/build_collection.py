#!/usr/bin/env python3
"""Dynamische Sammelbände (#1579, Stufe 2): eine Auflage aus Verweisen auf Kapitel und Abschnitte mehrerer Bücher.

Ein Sammelband liegt auf der Bibliotheksebene als `plugins/sammelband/<slug>.yml` auf dem
Standard-Branch. Er hat keinen eigenen Manuskripttext: `parts` verweist in eigener Reihenfolge
auf Kapitel und Abschnitte der Bücher (`buch/<slug>` oder ein Ordner mit `ghostwriter.yml`).
Gelesen wird beim Bau aus den Quellbüchern, nie kopiert; eine Korrektur im Quellbuch erscheint
beim nächsten Bau.

Eingeschaltet wird das Plugin in den Bibliothek-Einstellungen (`assistant.yml` → `plugins.sammelband`,
#1883); ohne Einschaltung tut dieses Modul nichts.

Aufrufe (im Standard-Branch der Bibliothek):
  python scripts/build_collection.py list [--library PFAD] [--json]
  python scripts/build_collection.py show <slug> [--library PFAD] [--json]
  python scripts/build_collection.py check [--library PFAD] [--json]
  python scripts/build_collection.py build <slug> --edition N [--library PFAD] [--source latest|edition]
                                    [--out ORDNER] [--date JJJJ-MM-TT] [--formats pdf,epub] [--check]

`source` bestimmt den Stand der Quellbücher: `latest` (Vorgabe) nimmt den aktuellen Branch-Stand,
`edition` die neueste Auflage je Quellbuch (Tag `<kurztitel>-auflage-N`). Die Auflage des
Sammelbands zählt eigenständig (`<slug>-auflage-N`); `edition.yml` im Ausgabeordner hält fest,
welche Quellstände enthalten sind.
"""
import argparse
import datetime
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import library as lib  # noqa: E402
import plugins  # noqa: E402
from render_view import section_file, tag_slug  # noqa: E402

PLUGIN = 'sammelband'
DATA = Path('plugins') / PLUGIN
SOURCES = ('latest', 'edition')
BAND_KEYS = ('slug', 'title', 'subtitle', 'isbn', 'volume', 'source', 'parts', 'matter', 'note', 'page_size', 'formats')
OUT_DIR = Path('editions') / 'sammelband'


def _git(root, *args):
    return subprocess.run(['git', '-C', str(root), *args], capture_output=True, text=True)


def library_root(start='.'):
    """Bibliotheksordner: der nächste Ordner mit .git oder ghostwriter-manifest.yml."""
    path = Path(start or '.').resolve()
    for candidate in (path, *path.parents):
        if (candidate / '.git').exists() or (candidate / 'ghostwriter-manifest.yml').is_file():
            return candidate
    return path


def enabled(root):
    """True, wenn das Plugin sammelband in den Bibliothek-Einstellungen eingeschaltet und gültig ist."""
    return PLUGIN in {p['name'] for p in plugins.library_enabled(root)}


def band_files(root):
    folder = Path(root) / DATA
    return sorted(p for p in folder.glob('*.yml') if p.is_file()) if folder.is_dir() else []


def read_band(path):
    data = yaml.safe_load(Path(path).read_text(encoding='utf-8'))
    if not isinstance(data, dict):
        raise ValueError('kein YAML-Mapping')
    data['_path'] = Path(path)
    data['_slug'] = str(data.get('slug') or Path(path).stem)
    return data


def bands(root):
    out = []
    for path in band_files(root):
        try:
            out.append(read_band(path))
        except (yaml.YAMLError, ValueError, OSError):
            continue
    return out


def load_band(root, key):
    path = Path(key)
    if path.is_file():
        return read_band(path)
    for candidate in band_files(root):
        if candidate.stem == key or candidate.name == key:
            return read_band(candidate)
    return None


class Ref:
    """Lesezugriff auf ein Quellbuch: Ordner mit ghostwriter.yml oder Git-Stand (Branch, Tag)."""

    def __init__(self, root, ref):
        self.root = Path(root)
        self.ref = str(ref or '').strip()
        self.folder = None
        self.git_ref = None
        self.config = {}
        candidates = [self.ref, self.ref.split('/', 1)[1] if self.ref.startswith('buch/') else '']
        for name in candidates:
            if not name:
                continue
            for folder in (self.root / name, self.root / 'books' / name, self.root / 'buch' / name):
                if folder.is_dir() and (folder / 'ghostwriter.yml').is_file():
                    self.folder = folder.resolve()
                    self.config = yaml.safe_load((self.folder / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
                    return
        for name in candidates:
            for candidate in (name, f'refs/heads/{name}', f'origin/{name}', f'refs/remotes/origin/{name}', f'refs/tags/{name}'):
                shown = _git(self.root, 'show', f'{candidate}:ghostwriter.yml')
                if shown.returncode == 0:
                    self.git_ref = candidate
                    self.config = yaml.safe_load(shown.stdout) or {}
                    return

    def found(self):
        return bool(self.folder or self.git_ref)

    def exists(self, rel):
        if self.folder:
            return (self.folder / rel).is_file()
        return _git(self.root, 'cat-file', '-e', f'{self.git_ref}:{rel}').returncode == 0

    def read(self, rel):
        if self.folder:
            return (self.folder / rel).read_text(encoding='utf-8')
        shown = _git(self.root, 'show', f'{self.git_ref}:{rel}')
        if shown.returncode != 0:
            raise OSError(f'git show {self.git_ref}:{rel}')
        return shown.stdout


def _find_chapter(config, key):
    key = str(key).strip()
    for number, chapter in enumerate((config.get('structure') or {}).get('chapters') or [], start=1):
        names = {str(chapter.get('id') or ''), str(number), f'{number:02d}', f'{number:03d}'}
        path = str(chapter.get('path') or '')
        if path:
            names.add(path.rstrip('/').rsplit('/', 1)[-1])
        if key in names:
            return number, chapter
    return None, None


def _find_section(chapter, key):
    key = str(key).strip()
    for number, section in enumerate(chapter.get('sections') or [], start=1):
        names = {str(section.get('id') or ''), str(number), f'{number:02d}'}
        path = str(section.get('path') or '')
        if path:
            names.add(Path(path).stem)
        if key in names:
            return number, section
    return None, None


def source_ref(root, ref, source):
    """Der Stand eines Quellbuchs: Branch (latest) oder Auflage-Tag (edition). Fehlertext oder ''."""
    if source != 'edition':
        return ref, ''
    probe = Ref(root, ref)
    if not probe.found():
        return ref, f'Buch „{ref}“ nicht gefunden'
    short = lib.short_title(probe.config)
    slug = lib.slug(short)
    last = lib.last_edition(slug, root)
    if not last:
        return ref, f'Buch „{ref}“ hat noch keine Auflage (source: edition)'
    return last['tag'], ''


def plan(root, band, source=None):
    """Verweise gegen die Quellbücher auflösen: (parts, errors, notes). `parts` nennt Buch, Kapitel,
    Abschnitte und den gelesenen Stand, ohne Text zu kopieren."""
    source = str(source or band.get('source') or 'latest')
    where = band['_path'].name if band.get('_path') else f"{band.get('slug') or 'Sammelband'}.yml"
    parts, errors = [], []
    if source not in SOURCES:
        return [], [f'{where}: source „{source}“ ist unbekannt (latest oder edition)']
    for number, part in enumerate(band.get('parts') or [], start=1):
        label = f'{where}: Teil {number}'
        if not isinstance(part, dict):
            errors.append(f'{label}: Eintrag ist kein Mapping mit book und chapter')
            continue
        ref, chapter_key = str(part.get('book') or '').strip(), str(part.get('chapter') or '').strip()
        if not ref or not chapter_key:
            errors.append(f'{label}: book und chapter sind Pflicht')
            continue
        stand, why = source_ref(root, ref, source)
        if why:
            errors.append(f'{label}: {why}')
            continue
        book = Ref(root, stand)
        if not book.found():
            errors.append(f'{label}: Buch „{ref}“ nicht gefunden (kein Ordner mit ghostwriter.yml, kein Branch)')
            continue
        chapter_number, chapter = _find_chapter(book.config, chapter_key)
        if chapter is None:
            errors.append(f'{label}: Kapitel „{chapter_key}“ fehlt in „{ref}“')
            continue
        wanted = part.get('sections')
        if wanted in (None, []):
            selected = list(enumerate(chapter.get('sections') or [], start=1))
        elif not isinstance(wanted, list):
            errors.append(f'{label}: sections ist keine Liste')
            continue
        else:
            selected = []
            for section_key in wanted:
                section_number, section = _find_section(chapter, section_key)
                if section is None:
                    errors.append(f'{label}: Abschnitt „{section_key}“ fehlt in Kapitel '
                                  f'„{chapter.get("title") or chapter.get("id")}“ von „{ref}“')
                else:
                    selected.append((section_number, section))
        sections = []
        for section_number, section in selected:
            rel = str(section.get('path') or '').strip()
            entry = {'id': str(section.get('id') or ''), 'number': section_number,
                     'title': str(section.get('title') or ''), 'path': rel}
            if not rel:
                errors.append(f'{label}: Abschnitt „{entry["id"] or section_number}“ hat keinen Pfad in „{ref}“')
            elif not book.exists(rel):
                errors.append(f'{label}: Abschnittsdatei „{rel}“ fehlt in „{ref}“')
            sections.append(entry)
        if not sections and not any(e.startswith(label) for e in errors):
            errors.append(f'{label}: Kapitel „{chapter.get("title") or chapter.get("id")}“ in „{ref}“ hat keine Abschnitte')
        parts.append({
            'book': ref,
            'book_title': str(((book.config.get('project') or {}).get('title')) or ''),
            'stand': stand,
            'title': str(part.get('title') or chapter.get('title') or ''),
            'chapter': {'id': str(chapter.get('id') or ''), 'number': chapter_number,
                        'title': str(chapter.get('title') or '')},
            'sections': sections,
        })
    return parts, errors


def show(root, band, source=None):
    parts, errors = plan(root, band, source)
    source = str(source or band.get('source') or 'latest')
    data = {'slug': band['_slug'], 'title': str(band.get('title') or ''),
            'subtitle': str(band.get('subtitle') or ''), 'isbn': str(band.get('isbn') or ''),
            'source': source, 'file': band['_path'].name if band.get('_path') else '', 'parts': parts}
    return data, errors


def problems(root):
    """Kaputte Verweise und Formatfehler aller Sammelbände: (errors, hints). Nur wenn das Plugin eingeschaltet ist."""
    root = Path(root)
    if not enabled(root):
        return [], []
    errors, hints, seen = [], [], {}
    for path in band_files(root):
        rel = path.relative_to(root).as_posix()
        try:
            band = read_band(path)
        except (yaml.YAMLError, ValueError, OSError) as error:
            errors.append(f'{rel}: nicht lesbar ({error.__class__.__name__})')
            continue
        for key in band:
            if key not in BAND_KEYS and not key.startswith('_'):
                hints.append(f'{rel}: unbekannter Schlüssel „{key}“ (wird ignoriert)')
        slug = band['_slug']
        if slug in seen:
            errors.append(f'{rel}: slug „{slug}“ schon in {seen[slug]}')
        seen[slug] = rel
        if str(band.get('slug') or '') and str(band['slug']) != path.stem:
            errors.append(f'{rel}: slug „{band["slug"]}“ passt nicht zum Dateinamen „{path.stem}“')
        if not str(band.get('title') or '').strip():
            errors.append(f'{rel}: title fehlt')
        source = str(band.get('source') or 'latest')
        if source not in SOURCES:
            errors.append(f'{rel}: source „{source}“ ist unbekannt (latest oder edition)')
        if not str(band.get('isbn') or '').strip():
            hints.append(f'{rel}: isbn noch leer (für die eigene Auflage eintragen)')
        if not isinstance(band.get('parts'), list) or not band.get('parts'):
            errors.append(f'{rel}: parts fehlt oder ist leer')
            continue
        parts, part_errors = plan(root, band, source if source in SOURCES else 'latest')
        errors += part_errors
        entries = [f'{p["book"]}:{s["id"] or s["path"]}' for p in parts for s in p['sections']]
        for entry in sorted({e for e in entries if entries.count(e) > 1}):
            errors.append(f'{rel}: Abschnitt „{entry}“ ist doppelt eingetragen')
    return errors, hints


def _excerpt_request(root, band, source):
    """Aus dem Sammelband einen excerpt-Auftrag bauen (dieselbe Lesestelle wie #713)."""
    sources, overrides = [], {}
    for index, part in enumerate(band.get('parts') or []):
        stand, why = source_ref(root, str(part.get('book') or ''), source)
        if why:
            raise SystemExit(why)
        book = Ref(root, stand)
        chapter_number, chapter = _find_chapter(book.config, part.get('chapter'))
        if chapter is None:
            raise SystemExit(f'Kapitel „{part.get("chapter")}“ fehlt in „{part.get("book")}“')
        if part.get('sections'):
            units = [str(_find_section(chapter, key)[1].get('id') or key) for key in part['sections']]
        else:
            units = [str(chapter.get('id') or chapter_number)]
        sources.append({'book': stand, 'units': units})
        if part.get('title') and part['title'] != chapter.get('title'):
            overrides[f'{index}-{chapter.get("id")}'] = str(part['title'])
    request = {'type': 'excerpt', 'excerpt': {
        'title': str(band.get('title') or ''), 'subtitle': str(band.get('subtitle') or ''),
        'sources': sources, 'order': 'given',
        'formats': list(band.get('formats') or []), 'page_size': band.get('page_size')}}
    return request, overrides


def _apply_titles(parts, overrides):
    """Eigene Kapiteltitel je Teil (optional) im fertigen Markdown ersetzen. parts sind Tupel."""
    out = []
    for part in parts:
        title = overrides.get(part[1]['id'])
        text = part[2]
        if title:
            lines = text.split('\n')
            for i, line in enumerate(lines):
                if line.startswith('# '):
                    lines[i] = f'# {title}'
                    break
            text = '\n'.join(lines)
        out.append((part[0], dict(part[1], title=title or part[1].get('title') or ''), text, part[3], part[4]))
    return out


def edition_record(root, slug):
    """Bisherige Auflagen eines Sammelbands aus den Tags <slug>-auflage-N: [{tag, number, date}]."""
    return lib.editions(slug, root)


def shelf_entries(root):
    """Sammelbände für library.json und das Bücherregal (#1579): nur wenn das Plugin eingeschaltet ist.
    Je Eintrag: slug, title, subtitle, isbn, source, parts (Zahl), books (Quellbücher), editions, latest_edition."""
    root = Path(root)
    if not enabled(root):
        return []
    out = []
    for band in bands(root):
        try:
            parts, errors = plan(root, band)
        except Exception:   # noqa: BLE001 – ein kaputter Sammelband darf das Regal nicht verhindern
            parts, errors = [], ['nicht lesbar']
        editions = edition_record(root, band['_slug'])
        out.append({
            'slug': band['_slug'], 'title': str(band.get('title') or ''),
            'subtitle': str(band.get('subtitle') or ''), 'isbn': str(band.get('isbn') or ''),
            'source': str(band.get('source') or 'latest'), 'parts': len(parts),
            'books': sorted({p['book'] for p in parts}),
            'sections': sum(len(p['sections']) for p in parts),
            'editions': editions,
            'latest_edition': editions[-1] if editions else None,
            'problems': errors,
        })
    return out


def build(root, slug, edition, *, source=None, out=None, date=None, formats=None, commit='', check=False):
    """Auflage eines Sammelbands bauen. check=True löst nur auf und schreibt nichts."""
    root = Path(root).resolve()
    if not enabled(root):
        print(f'✗ Plugin „{PLUGIN}“ ist nicht eingeschaltet (Bibliothek-Einstellungen → Bibliothek).', file=sys.stderr)
        return 1
    band = load_band(root, slug)
    if band is None:
        print(f'✗ Sammelband „{slug}“ nicht gefunden in {DATA}', file=sys.stderr)
        return 1
    source = str(source or band.get('source') or 'latest')
    if source not in SOURCES:
        print(f'✗ source „{source}“ ist unbekannt (latest oder edition)', file=sys.stderr)
        return 1
    if not str(band.get('title') or '').strip():
        print(f'✗ {band["_path"].name}: title fehlt', file=sys.stderr)
        return 1
    parts_info, errors = plan(root, band, source)
    if errors:
        print(f'Sammelband „{slug}“ kann nicht gebaut werden:', file=sys.stderr)
        for error in errors:
            print(f'  ✗ {error}', file=sys.stderr)
        return 1
    if check:
        print(f'✓ {slug}: {len(parts_info)} Teil(e), Quelle {source}')
        for part in parts_info:
            print(f'  · {part["book"]} ({part["stand"]}): {part["title"]} · {len(part["sections"])} Abschnitt(e)')
        return 0
    date = date or datetime.date.today().isoformat()
    edition = int(edition or 1)
    try:
        request, overrides = _excerpt_request(root, band, source)
    except SystemExit as error:
        print(f'✗ {error}', file=sys.stderr)
        return 1
    import excerpt
    with tempfile.TemporaryDirectory(prefix='gw-sammelband-') as worktrees:
        sources = [excerpt.load_book(root, source_entry['book'], worktrees) for source_entry in request['excerpt']['sources']]
        parts, skipped, _ = excerpt.build_parts(root, request['excerpt'], sources)
        for line in skipped:
            print(f'ⓘ {line}')
        if not parts:
            print('✗ Kein Abschnitt ausgewählt.', file=sys.stderr)
            return 1
        parts = _apply_titles(parts, overrides)
        import assemble
        import build_edition
        first_base, first_config = sources[0]
        meta = build_edition.metadata(first_config, edition, date)
        meta['title'] = str(band['title'])
        if band.get('subtitle'):
            meta['subtitle'] = str(band['subtitle'])
        author = str(band.get('author') or '')
        if not author:
            author = '; '.join(dict.fromkeys(c.get('project', {}).get('author') or '' for _, c in sources)).strip('; ')
        if author:
            meta['author'] = author
        meta['edition_text'] = f'{edition}. Auflage'
        ts = dict(meta['typesetting'])
        ts['page_size'] = str(band.get('page_size') or ts.get('page_size') or 'a5')
        ts['imprint'] = True
        meta['typesetting'] = ts
        if ts['page_size'] not in build_edition.PAGE:
            print(f'✗ Unbekanntes Seitenformat „{ts["page_size"]}“', file=sys.stderr)
            return 1
        body = assemble.book_body(parts, [], None, '')
        shown = f'{date[8:10]}.{date[5:7]}.{date[:4]}'
        imprint = build_edition.imprint_markdown(meta, f'{meta["title"]} – {edition}. Auflage', commit,
                                                first_config.get('publication') or {})
        imprint.insert(1, 'Quellen: ' + '; '.join(f'{p["book_title"] or p["book"]} ({p["stand"]})' for p in parts_info))
        if band.get('isbn'):
            imprint.append(f'ISBN {band["isbn"]}')
        imprint.append('Zusammengestellt mit GhostWriter.')
        common_meta = {k: meta[k] for k in ('title', 'subtitle', 'author', 'lang') if k in meta}
        common_meta['date'] = f'{edition}. Auflage · {shown}'
        tag = f'{tag_slug(slug)}-auflage-{edition}'
        target = Path(out) if out else root / OUT_DIR / slug / f'auflage-{edition}'
        if not target.is_absolute():
            target = (Path.cwd() / target).resolve()
        target.mkdir(parents=True, exist_ok=True)
        chosen = formats or band.get('formats') or ts.get('formats') or ['pdf']
        if isinstance(chosen, str):
            chosen = [x.strip() for x in chosen.split(',') if x.strip()]
        results = build_edition.render(first_base, first_config, ts, meta, common_meta, '\n'.join(imprint),
                                       body, body, '', target, tag, ','.join(chosen), False, '', date,
                                       chapter_headers=build_edition.chapter_heads(parts))
        (target / 'edition.yml').write_text(yaml.safe_dump({
            'title': band['title'], 'edition': edition, 'date': date, 'source': source,
            'parts': [{k: p[k] for k in ('book', 'book_title', 'stand', 'title', 'chapter', 'sections')}
                      for p in parts_info],
            'formats': chosen, 'commit': commit, 'skipped': skipped,
            'files': [r.name for r in results]}, allow_unicode=True, sort_keys=False), encoding='utf-8')
        print(f'✓ Auflage {edition} von „{band["title"]}“ gebaut: {target}')
        return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('command', choices=['list', 'show', 'check', 'build'])
    ap.add_argument('key', nargs='?', help='slug oder Datei eines Sammelbands (show, build)')
    ap.add_argument('--library', default='.', help='Bibliotheksordner (Vorgabe: der aktuelle)')
    ap.add_argument('--edition', type=int, help='Auflagennummer (build)')
    ap.add_argument('--source', choices=SOURCES, help='Stand der Quellbücher (sonst aus dem Sammelband)')
    ap.add_argument('--out', help='Ausgabeordner (build)')
    ap.add_argument('--date', help='Datum JJJJ-MM-TT (build)')
    ap.add_argument('--formats', help='Formate, Komma-getrennt (build)')
    ap.add_argument('--commit', default='', help='Quellcommit für edition.yml (build)')
    ap.add_argument('--check', action='store_true', help='build: nur auflösen, nichts schreiben')
    ap.add_argument('--json', action='store_true')
    args = ap.parse_args(argv)
    root = library_root(args.library)

    if args.command == 'list':
        items = [{'slug': b['_slug'], 'title': str(b.get('title') or ''),
                  'source': str(b.get('source') or 'latest'), 'parts': len(b.get('parts') or [])}
                 for b in bands(root)]
        if args.json:
            print(json.dumps({'enabled': enabled(root), 'collections': items}, ensure_ascii=False, indent=2))
        else:
            if not enabled(root):
                print(f'Plugin „{PLUGIN}“ ist nicht eingeschaltet.')
            print('\n'.join(i['slug'] for i in items) or 'Keine Sammelbände.')
        return 0

    if args.command == 'check':
        errors, hints = problems(root)
        if args.json:
            print(json.dumps({'errors': errors, 'hints': hints}, ensure_ascii=False, indent=2))
        else:
            for line in errors:
                print(f'✗ {line}')
            for line in hints:
                print(f'· {line}')
            print(f'{len(errors)} Fehler, {len(hints)} Hinweise')
        return 1 if errors else 0

    if not args.key:
        ap.error(f'{args.command} braucht einen slug oder eine Datei')
    band = load_band(root, args.key)
    if band is None:
        print(f'Sammelband „{args.key}“ nicht gefunden in {DATA}', file=sys.stderr)
        return 1
    if args.command == 'show':
        data, errors = show(root, band, args.source)
        if errors:
            for line in errors:
                print(f'✗ {line}', file=sys.stderr)
            return 1
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0
    if args.edition is None:
        ap.error('build braucht --edition N')
    return build(root, band['_slug'], args.edition, source=args.source, out=args.out, date=args.date,
                 formats=args.formats, commit=args.commit, check=args.check)


if __name__ == '__main__':
    sys.exit(main())
