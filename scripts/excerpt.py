#!/usr/bin/env python3
"""Auszug als Teil-Auflage (#713): freigegebene Kapitel, Abschnitte oder Unterabschnitte
aus einem oder mehreren Büchern als eigenes PDF, EPUB oder DOCX.

Aufruf:
  python scripts/build_edition.py <bibliothek> --excerpt jobs/request-001.yml
  python scripts/build_edition.py <bibliothek> --excerpt jobs/request-001.yml --check
  python scripts/build_edition.py <bibliothek> --excerpt jobs/request-001.yml --out editions/auszuege

Der Auftrag steht unter `jobs/request-NNN.yml` (Schema schemas/job.schema.json):

  type: excerpt
  excerpt:
    title: "Mein Törn Kvarner"
    sources:
      - book: buch/revier-adria
        units: [sec-03-02-opatija-rijeka, sec-03-06-cres#ankerplaetze]
    order: given
    formats: [pdf]
    page_size: a6
    extras: {guide: {map: true}}

`book` ist ein Ordner mit ghostwriter.yml (absolut, relativ zur Bibliothek oder unter
books/) oder ein Buch-Branch der Bibliothek. `units` nennt Kapitel (ch-… oder Nummer), Abschnitte (sec-… oder 2.1) oder
Unterabschnitte (sec-…#anker). Nur freigegebene Abschnitte kommen in den Auszug;
andere werden genannt und weggelassen. Der Auszug zählt nie als Auflage des Buchs.
"""
import datetime
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ai_disclosure  # noqa: E402
import assemble  # noqa: E402
import images  # noqa: E402
from render_view import MARKER_TEXT, load, section_file, tag_slug  # noqa: E402

TEXT = {
    'de': {'excerpt': 'Auszug', 'from': 'Auszug aus', 'stand': 'Stand', 'not_edition':
           'Nicht als Auflage des Buchs gezählt.', 'not_navigation': 'Nicht zur Navigation geeignet.',
           'no_units': 'Kein Kapitel, Abschnitt oder Unterabschnitt ausgewählt.',
           'made': 'Zusammengestellt mit GhostWriter.'},
    'en': {'excerpt': 'Excerpt', 'from': 'Excerpt from', 'stand': 'As of', 'not_edition':
           'Not counted as an edition of the book.', 'not_navigation': 'Not suitable for navigation.',
           'no_units': 'No chapter, section or subsection selected.',
           'made': 'Compiled with GhostWriter.'},
}


def _t(config):
    return TEXT['en' if str(((config or {}).get('project') or {}).get('language') or '').lower().startswith('en') else 'de']


def read_request(path):
    """Auftrag lesen und die Pflichtfelder prüfen."""
    path = Path(path)
    data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    req = data.get('excerpt')
    if data.get('type') != 'excerpt' or not isinstance(req, dict):
        raise SystemExit(f'{path}: type: excerpt mit Block excerpt fehlt')
    if not str(req.get('title') or '').strip():
        raise SystemExit(f'{path}: excerpt.title fehlt')
    sources = req.get('sources')
    if not isinstance(sources, list) or not sources:
        raise SystemExit(f'{path}: excerpt.sources fehlt')
    for source in sources:
        if not isinstance(source, dict) or not source.get('book') or not isinstance(source.get('units'), list) or not source['units']:
            raise SystemExit(f'{path}: jede Quelle braucht book und eine nicht leere Liste units')
    if req.get('order', 'given') not in ('given', 'book'):
        raise SystemExit(f'{path}: excerpt.order muss given oder book sein')
    formats = req.get('formats') or []
    if not isinstance(formats, list) or any(f not in ('pdf', 'pdf_print', 'booklet', 'epub', 'docx') for f in formats):
        raise SystemExit(f'{path}: unbekanntes Format in excerpt.formats')
    if req.get('page_size') and req['page_size'] not in ('a6', 'a5', '12x19', '13.5x21.5', 'a4'):
        raise SystemExit(f'{path}: unbekanntes Seitenformat „{req["page_size"]}“')
    return data


def load_book(base, ref, worktrees=None):
    """Buchordner zu `book` finden: absolut, relativ zur Bibliothek, unter books/ oder als buch/<slug>.
    Ist `book` ein Branch der Bibliothek, wird ein temporärer Worktree angelegt (`worktrees` = Zielordner)."""
    base = Path(base).resolve()
    ref = str(ref)
    candidates = [Path(ref), base / ref, base / 'books' / ref, base / 'buch' / ref, base.parent / ref]
    if ref.startswith('buch/'):
        rest = ref.split('/', 1)[1]
        candidates += [base / rest, base / 'books' / rest]
    for candidate in candidates:
        if candidate.is_dir() and (candidate / 'ghostwriter.yml').is_file():
            path, config = load(candidate)
            return path.resolve(), config
    if worktrees:   # Bibliothek: Buch-Branches liegen nicht als Ordner im Standard-Branch
        subprocess.run(['git', '-C', str(base), 'worktree', 'prune'], capture_output=True)
        target = Path(worktrees) / assemble.file_slug(ref)
        added = subprocess.run(['git', '-C', str(base), 'worktree', 'add', '--detach', str(target), ref],
                               capture_output=True, text=True)
        if added.returncode == 0:
            path, config = load(target)
            return path.resolve(), config
    raise SystemExit(f'Buch „{ref}“ nicht gefunden: kein Ordner mit ghostwriter.yml und kein Branch')


def _find_chapter(config, key):
    try:
        number, chapter = assemble.find_chapter(config, key)
        return number, chapter, None, None
    except SystemExit:
        return None


def _find_section(config, key):
    for ci, chapter in enumerate(config['structure']['chapters'], start=1):
        for si, section in enumerate(chapter.get('sections') or [], start=1):
            if key == section.get('id') or key == f'{ci}.{si}':
                return ci, chapter, si, section
    return None


def _subsection(section, base, anchor):
    head, _, _, manuscript = section_file(base, section)
    for index, (title, text) in enumerate(images.subsection_units(manuscript)):
        if title and (assemble.file_slug(title) == anchor or title.casefold() == anchor.casefold()
                      or tag_slug(title) == anchor):
            return index, title, text
    return None


def _skip_reason(base, section, head, manuscript):
    if assemble.section_approved(base, section, head, manuscript):
        return ''
    if head.get('status') == 'approved':
        return 'Abschluss fehlt oder Manuskript seit Abschluss geändert'
    status = str(head.get('status') or '')
    return (assemble.STATUS_DE.get(status, status) + ', nicht freigegeben') if status else 'nicht freigegeben'


def _records(base, config, units, book_index):
    """Ausgewählte Einheiten eines Buchs als Datensätze; nicht freigegebene werden gesammelt."""
    out, skipped = [], []
    for unit in units:
        key, _, anchor = str(unit).partition('#')
        chapter_hit = _find_chapter(config, key)
        if chapter_hit:
            ci, chapter, _, _ = chapter_hit
            for si, section in enumerate(chapter.get('sections') or [], start=1):
                head, _, _, manuscript = section_file(base, section)
                reason = _skip_reason(base, section, head, manuscript)
                if reason:
                    skipped.append(f'{chapter.get("title")} · {section.get("title")} ({reason})')
                    continue
                if not manuscript.strip():
                    skipped.append(f'{chapter.get("title")} · {section.get("title")} (kein Manuskript)')
                    continue
                out.append({'book_index': book_index, 'chapter_index': ci, 'chapter': chapter,
                            'section_index': si, 'section': section, 'kind': 'section',
                            'sub_index': 0, 'title': None, 'text': manuscript})
            continue
        section_hit = _find_section(config, key)
        if not section_hit:
            raise SystemExit(f'Unbekannte Einheit „{unit}“ in {config.get("project", {}).get("title") or base}')
        ci, chapter, si, section = section_hit
        head, _, _, manuscript = section_file(base, section)
        reason = _skip_reason(base, section, head, manuscript)
        if reason:
            skipped.append(f'{chapter.get("title")} · {section.get("title")} ({reason})')
            continue
        if anchor:
            found = _subsection(section, base, anchor)
            if not found:
                raise SystemExit(f'Unterabschnitt „{anchor}“ in {section.get("title")} nicht gefunden')
            sub_index, title, text = found
            if not text.strip():
                skipped.append(f'{chapter.get("title")} · {section.get("title")} · {title} (kein Manuskript)')
                continue
            out.append({'book_index': book_index, 'chapter_index': ci, 'chapter': chapter,
                        'section_index': si, 'section': section, 'kind': 'subsection',
                        'sub_index': sub_index, 'title': title, 'text': text})
        else:
            if not manuscript.strip():
                skipped.append(f'{chapter.get("title")} · {section.get("title")} (kein Manuskript)')
                continue
            out.append({'book_index': book_index, 'chapter_index': ci, 'chapter': chapter,
                        'section_index': si, 'section': section, 'kind': 'section',
                        'sub_index': 0, 'title': None, 'text': manuscript})
    return out, skipped


def build_parts(base, request, sources):
    """(parts, skipped, used_images) für book_body; parts wie bei assemble.book_parts."""
    records, skipped = [], []
    for i, (path, config) in enumerate(sources):
        units = request['sources'][i]['units']
        found, missing = _records(path, config, units, i)
        records += found
        skipped += [f'{config.get("project", {}).get("title") or path.name}: {m}' for m in missing]
    if not records:
        raise SystemExit(_t(sources[0][1])['no_units'])
    if request.get('order', 'given') == 'book':
        records.sort(key=lambda r: (r['book_index'], r['chapter_index'], r['section_index'],
                                    r['sub_index']))
    multi = len(sources) > 1
    parts, used, number = [], [], 0
    current = None
    for record in records:
        group = (record['book_index'], record['chapter_index'])
        if group != current:
            number += 1
            current = group
            chapter = record['chapter']
            book_title = sources[record['book_index']][1].get('project', {}).get('title') or ''
            lines = [f'*{_t(sources[record['book_index']][1])["from"]} „{book_title}“*{{.excerpt-origin}}'] if multi else []
            lines += [f'# {chapter.get("title") or ""}', '']
            parts.append([number, {'id': f'{record["book_index"]}-{chapter.get("id")}', 'title': chapter.get('title') or ''},
                          lines, [], []])
        part = parts[-1]
        section, chapter = record['section'], record['chapter']
        lines = part[2]
        if not assemble.same_title(section.get('title'), chapter.get('title')):
            lines += [f'## {section.get("title") or ""}', '']
        if record['kind'] == 'subsection':
            lines += [f'### {record["title"]}', '']
            text = assemble.place_media(sources[record['book_index']][0], record['text'])
            lines += [assemble.shift_headings(text.strip(), 4), '']
        else:
            text = assemble.place_media(sources[record['book_index']][0], record['text'])
            lines += [assemble.shift_headings(text.strip(), 3), '']
        part[4] += [(f'{number}.{record["section_index"]}', m.group(0)) for m in MARKER_TEXT.finditer(record['text'])]
    for part in parts:
        part[2] = '\n'.join(part[2]).rstrip() + '\n'
    return [tuple(p) for p in parts], skipped, used


def imprint_lines(meta, sources, request, configs):
    """Pflichtangaben des Auszugs: Titel, Datum, Herkunft, KI-Hinweis, kurzes Impressum."""
    config = configs[0]
    t = _t(config)
    date = meta['date']
    shown = f'{date[8:10]}.{date[5:7]}.{date[:4]}'
    lines = [meta['title'] + (f' – {meta["subtitle"]}' if meta.get('subtitle') else ''),
             f'{t["excerpt"]} · {shown}', f'© {date[:4]} {meta.get("author", "")}'.rstrip()]
    titles = [c.get('project', {}).get('title') or p.name for p, c in sources]
    lines.append(f'{t["from"]}: ' + '; '.join(titles))
    lines.append(f'{t["stand"]}: {shown}')
    lines.append(t['not_edition'])
    pub = config.get('publication') or {}
    if pub.get('rights'):
        lines.append(pub['rights'].strip())
    if pub.get('publisher'):
        lines.append(pub['publisher'].strip() if pub['publisher'].strip().lower() == 'selbstverlag'
                     else f'Verlag: {pub["publisher"].strip()}')
    if (request.get('extras') or {}).get('guide'):
        lines.append(t['not_navigation'])
    seen = set()
    for cfg in configs:
        disc = ai_disclosure.for_book(cfg)
        if disc and disc[1] not in seen:
            seen.add(disc[1])
            lines += [line for line in disc[1].splitlines() if line.strip()]
    lines.append(t['made'])
    return lines


def output_dir(base, title, date, out=None):
    if out:
        path = Path(out)
        return path if path.is_absolute() else Path(base) / path
    return Path(base) / 'editions' / 'auszuege' / f'{date}-{tag_slug(title)}'


def build(base, request_path, *, out=None, date=None, formats=None, commit='', check=False):
    """Auszug bauen. check=True prüft nur Auswahl und Pflichtangaben, schreibt nichts."""
    request_path = Path(request_path)
    if not request_path.is_absolute() and not request_path.is_file():
        request_path = Path(base) / request_path
    data = read_request(request_path)
    request = data['excerpt']
    date = date or datetime.date.today().isoformat()
    with tempfile.TemporaryDirectory() as worktrees:
        sources = [load_book(base, source['book'], worktrees) for source in request['sources']]
        parts, skipped, _ = build_parts(base, request, sources)
        for line in skipped:
            print(f'ⓘ {line}')
        if check:
            print(f'✓ {len(parts)} Teil(e) aus {len(sources)} Buch/Büchern: ' + ', '.join(p[1]['title'] for p in parts))
            return 0
        import build_edition
        first_base, first_config = sources[0]
        meta = build_edition.metadata(first_config, 0, date)
        meta['title'] = request['title']
        if request.get('subtitle'):
            meta['subtitle'] = request['subtitle']
        if request.get('author'):
            meta['author'] = request['author']
        elif len(sources) > 1:
            meta['author'] = '; '.join(c.get('project', {}).get('author') or '' for _, c in sources).strip('; ')
        meta['edition_text'] = _t(first_config)['excerpt']
        ts = dict(meta['typesetting'])
        ts['page_size'] = request.get('page_size') or ts.get('page_size') or 'a5'
        ts['imprint'] = True
        meta['typesetting'] = ts
        if ts['page_size'] not in build_edition.PAGE:
            raise SystemExit(f'Unbekanntes Seitenformat „{ts["page_size"]}“')
        body = assemble.book_body(parts, [], None, '')
        body_pdf = body
        imprint = imprint_lines(meta, sources, request, [c for _, c in sources])
        shown = f'{date[8:10]}.{date[5:7]}.{date[:4]}'
        common_meta = {k: meta[k] for k in ('title', 'subtitle', 'author', 'lang') if k in meta}
        common_meta['date'] = f'{_t(first_config)["excerpt"]} · {shown}'
        short = first_config.get('project', {}).get('title_short') or meta['title']
        tag = f'{tag_slug(short)}-auszug-{date}-{tag_slug(request["title"])}'
        target = output_dir(base, request['title'], date, out)
        target.mkdir(parents=True, exist_ok=True)
        chosen = formats or request.get('formats') or ts.get('formats') or ['pdf']
        if isinstance(chosen, str):
            chosen = [x.strip() for x in chosen.split(',') if x.strip()]
        badge_config = next((c for _, c in sources if ai_disclosure.for_book(c)), None)
        results = build_edition.render(first_base, first_config, ts, meta, common_meta, imprint, body, body_pdf, '',
                                        target, tag, ','.join(chosen), False, '', date,
                                        chapter_headers=build_edition.chapter_heads(parts),
                                        badge=ai_disclosure.badge(badge_config) if badge_config else None)
        (target / 'excerpt.yml').write_text(yaml.safe_dump({
            'title': request['title'], 'date': date, 'sources': request['sources'],
            'order': request.get('order', 'given'), 'formats': chosen, 'page_size': ts['page_size'],
            'commit': commit, 'skipped': skipped, 'files': [r.name for r in results]},
            allow_unicode=True, sort_keys=False), encoding='utf-8')
        return 0
