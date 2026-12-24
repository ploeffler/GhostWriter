#!/usr/bin/env python3
"""Serienwissen als abschnittsweise Wissensquelle für das Figurengespräch (#1627, Teil A von #1624).

Das Serienwissen liegt auf dem Standard-Branch der Bibliothek unter `series/<ser-id>/wissen/`
(eine oder mehrere Markdown-Dateien) und bleibt dort; ins Hauptrepository wird nichts kopiert.
Jede Überschrift beginnt einen eigenen Abschnitt. Gelesen wird zuerst nur der Index (Titel,
Herkunft, Band, Umfang); einzelne Abschnitte kommen auf Anfrage nach, nie die ganze Datei.

Aufruf:
  python scripts/series_knowledge.py <repo> index <ser-id> [--volume N | --book buch/x] [--json]
  python scripts/series_knowledge.py <repo> find <ser-id> "<Begriffe>" [--volume N | --book buch/x] [--limit 5] [--json]
  python scripts/series_knowledge.py <repo> show <ser-id> <abschnitt-id> [<abschnitt-id> …] [--volume N | --book buch/x]
  python scripts/series_knowledge.py <repo> check <ser-id> --text <datei|-> [--volume N | --book buch/x] [--json]

Je Aufruf optional `--figure <Name|char-…>`: Dann gelten zusätzlich die Einschränkungen der Figur (#1624) aus
ihrem Kopf (`series_knowledge.volumes` = Bände, deren Wissen sie kennt; `series_knowledge.blocked` =
Abschnitts-IDs oder Stichwörter, die sie nicht wissen darf). Gesperrte Abschnitte werden nicht geladen und
nicht mit Titel genannt. `--figure` braucht den Buch-Checkout (`--book` und `characters/`).

Bandangabe und Spoilerschutz: Jeder Abschnitt gehört zu einem Band. Sichtbar ist er ab diesem Band;
der Gesprächsband kommt aus `--volume` oder, ersatzweise, aus `--book` über die Bandreihenfolge in
`series/<ser-id>/series.yml`. Abschnitte späterer Bände werden nicht geladen und im Index nicht mit
Titel genannt. Die Bandangabe steht im Ordner (`wissen/band-<N>/…`), sonst im Frontmatter der Datei
(`band: N`), sonst in der Überschrift (`## Figuren {band: 3}`); die genauere Angabe gewinnt.
Abschnitte ohne Bandangabe gelten als allgemeines Wissen und sind in jedem Band sichtbar.

Herkunft: Jeder Abschnitt trägt Datei und Überschrift; jede Ausgabe nennt beides.

Textübernahme: Das Serienwissen ist ein fremdes Sachbuch. `check` meldet wie
`scripts/books_knowledge.py` ab 12 gleichlautenden Wörtern in Folge eine „mögliche Textübernahme“
mit Herkunft (Hinweis, keine Sperre).

Nur lesend: Das Skript schreibt nichts und ändert keine Datei.
"""
import argparse
import json
import re
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import books_knowledge  # noqa: E402
import series  # noqa: E402

HEADING = re.compile(r'^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$')
BAND_MARK = re.compile(r'\s*\{\s*band\s*:\s*(\d+)\s*\}\s*$', re.I)
FENCE = re.compile(r'^\s*(`{3,}|~{3,})')
BAND_DIR = re.compile(r'^band-(\d+)$')
FRONT = re.compile(r'\A---\n(.*?)\n---\n', re.S)
SNIPPET = 90


class Failure(Exception):
    """Fehler mit einer Meldung für den Benutzer (unbekannte Serie, Band außerhalb der Reihe, …)."""


def slug(text):
    s = str(text or '').casefold().replace('ä', 'ae').replace('ö', 'oe').replace('ü', 'ue').replace('ß', 'ss')
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-') or 'abschnitt'


def band_of(value):
    """Bandnummer aus einer Angabe; None, wenn sie fehlt oder keine Zahl ist."""
    try:
        n = int(str(value).strip())
    except (TypeError, ValueError):
        return None
    return n if n >= 1 else None


def parse_file(text, rel, default_band=None):
    """Abschnitte einer Markdown-Datei: jede Überschrift beginnt einen Abschnitt mit dem Text bis zur
    nächsten Überschrift (auch Unterabschnitte sind eigene Abschnitte). Überschriften in Codeblöcken zählen nicht."""
    text = text or ''
    head, body, offset = {}, text, 0
    m = FRONT.match(text)
    if m:
        try:
            head = yaml.safe_load(m.group(1)) or {}
        except yaml.YAMLError:
            head = {}
        body = text[m.end():]
        offset = text[:m.end()].count('\n')
    file_band = band_of((head or {}).get('band')) if isinstance(head, dict) else None
    lines = body.split('\n')
    marks, fence = [], None
    for i, line in enumerate(lines):
        f = FENCE.match(line)
        if f:
            token = f.group(1)[0] * 3
            fence = None if fence == token else (token if fence is None else fence)
            continue
        if fence:
            continue
        h = HEADING.match(line)
        if not h:
            continue
        title, band = h.group(2).strip(), file_band or default_band
        mark = BAND_MARK.search(title)
        if mark:
            band, title = int(mark.group(1)), BAND_MARK.sub('', title).strip()
        marks.append({'line': i, 'level': len(h.group(1)), 'title': title or '(ohne Titel)', 'band': band})
    out = []
    for n, mk in enumerate(marks):
        end = marks[n + 1]['line'] if n + 1 < len(marks) else len(lines)
        content = '\n'.join(lines[mk['line'] + 1:end]).strip()
        out.append({'title': mk['title'], 'level': mk['level'], 'band': mk['band'], 'path': rel,
                    'line': mk['line'] + offset + 1, 'text': content, 'words': len(content.split()), 'chars': len(content)})
    seen = {}
    for sec in out:
        base = f'{Path(rel).stem}/{slug(sec["title"])}'
        seen[base] = seen.get(base, 0) + 1
        sec['id'] = base if seen[base] == 1 else f'{base}-{seen[base]}'
    return out


def dir_band(rel, sid):
    """Band aus dem Ordner `wissen/band-<N>/…` (None, wenn der Abschnitt direkt unter `wissen/` liegt)."""
    prefix = f'{series.SERIES_DIR}/{sid}/wissen/'
    parts = rel[len(prefix):].split('/') if rel.startswith(prefix) else []
    m = BAND_DIR.match(parts[0]) if len(parts) > 1 else None
    return int(m.group(1)) if m else None


def load(base, sid):
    """(Serie, Abschnitte, Dateien) des Serienwissens; Failure, wenn Serie oder Ablage nicht lesbar ist."""
    src = series.source(base)
    if src is None:
        raise Failure('Die Serie lässt sich nicht lesen: kein `series/` im Ordner und kein lesbarer Standard-Branch.')
    all_series = series.load_all(base, src)
    if sid not in all_series:
        known = ', '.join(sorted(all_series)) or 'keine'
        raise Failure(f'Serie {sid} gibt es nicht (vorhanden: {known}).')
    s = all_series[sid]
    prefix = f'{series.SERIES_DIR}/{sid}/wissen/'
    files = [rel for rel in src.files() if rel.startswith(prefix) and rel.lower().endswith('.md')]
    sections = []
    for rel in files:
        sections += parse_file(src.read(rel) or '', rel, dir_band(rel, sid))
    return s, sections, files


def volume_of(s, volume, book):
    """Gesprächsband: `--volume`, sonst über `--book` aus der Bandreihenfolge; None heißt „ohne Spoilerschutz“."""
    vols = series.volumes(s)
    if volume is not None:
        if not vols:
            raise Failure(f'Serie {s.get("id")} führt keine Bände; `--volume` ist nicht prüfbar.')
        if not 1 <= volume <= len(vols):
            raise Failure(f'Band {volume} gibt es in der Serie nicht (Bände 1–{len(vols)}).')
        return volume
    if book:
        book = book[len('ghostwriter/'):] if book.startswith('ghostwriter/') else book
        if book not in vols:
            raise Failure(f'{book} gehört nicht zur Serie {s.get("id")} (Bände: {", ".join(vols) or "keine"}).')
        return vols.index(book) + 1
    return None


def visible(sections, volume):
    return [x for x in sections if volume is None or x['band'] is None or x['band'] <= volume]


def figure_rules(base, figure):
    """Einschränkungen je Figur (#1624) aus ihrem Kopf: bekannte Bände und gesperrte Abschnitte/Stichwörter."""
    if not figure:
        return None
    if not (base / 'ghostwriter.yml').is_file():
        raise Failure(f'Figur „{figure}“ nicht lesbar: {base} ist kein Buch-Checkout (dort liegen characters/).')
    import characters
    _, config = characters.load(base)
    item = characters.find_character(config, figure)
    if not item:
        raise Failure(f'Figur „{figure}“ nicht gefunden.')
    head, _, _ = characters.character_file(base, item)
    rules = head.get('series_knowledge') or {}
    return {'id': item['id'], 'name': item['name'],
            'volumes': sorted(int(v) for v in rules.get('volumes') or []),
            'blocked': [str(b) for b in rules.get('blocked') or []]}


def scope(sections, volume, rules=None):
    """Sichtbar nach Spoilerschutz (#1627) und Einschränkung der Figur (#1624) → (sichtbar, später, gesperrt)."""
    shown = visible(sections, volume)
    shown_ids = {x['id'] for x in shown}
    later = [x for x in sections if x['id'] not in shown_ids]
    if not rules:
        return shown, later, []
    cap = max(rules['volumes']) if rules['volumes'] else None
    keep, blocked = [], []
    for x in shown:
        if cap is not None and x['band'] is not None and x['band'] > cap:
            blocked.append(x)
        elif any(b == x['id'] or b.casefold() in (x['title'] + '\n' + x['text']).casefold() for b in rules['blocked']):
            blocked.append(x)
        else:
            keep.append(x)
    return keep, later, blocked


def rule_note(rules, blocked):
    """Ein Satz zur Einschränkung der Figur (#1624), ohne Titel gesperrter Abschnitte."""
    if not rules:
        return None
    parts = ['Wissen bis Band ' + str(max(rules['volumes']))] if rules['volumes'] else []
    if rules['blocked']:
        parts.append(count(len(rules['blocked']), 'gesperrte Angabe', 'gesperrte Angaben'))
    text = f'Figur „{rules["name"]}“: ' + ('; '.join(parts) or 'ohne Einschränkung')
    if blocked:
        text += f'; {count(len(blocked), "Abschnitt", "Abschnitte")} dadurch gesperrt (nicht genannt)'
    return text + '.'


def band_label(band):
    return f'Band {band}' if band else 'ohne Bandangabe'


def kb(size):
    return f'{size / 1024:.1f} KB'.replace('.', ',')


def count(n, one, many):
    return f'{n} {one if n == 1 else many}'


def index(s, sections, files, volume, rules=None):
    vols = series.volumes(s)
    shown, later, blocked = scope(sections, volume, rules)
    hidden = len(later)
    size = sum(x['chars'] for x in sections)
    lines = [f'Serie „{s.get("title") or s.get("id")}“ ({s.get("id")}) · {len(vols)} Bände'
             + (f' · Gespräch in Band {volume}' if volume else '')]
    lines.append(f'Wissen: {count(len(sections), "Abschnitt", "Abschnitte")} in {count(len(files), "Datei", "Dateien")}, {kb(size)}'
                 + (f'; sichtbar {len(shown)}, später {hidden}' if volume else '')
                 + (f'; durch die Figur gesperrt {len(blocked)}' if blocked else ''))
    if not sections:
        lines.append('Kein Serienwissen hinterlegt (series/' + str(s.get('id')) + '/wissen/ ist leer).')
    note = rule_note(rules, blocked)
    if note:
        lines.append(note)
    for x in shown:
        lines.append(f'[{x["id"]}] {x["title"]} · {band_label(x["band"])} · {x["words"]} Wörter · {x["path"]}:{x["line"]}')
    if hidden:
        lines.append(f'{count(hidden, "Abschnitt", "Abschnitte")} späterer Bände nicht geladen (Spoilerschutz bis Band {volume}).')
    return lines


def snippet(text, terms):
    """Kurzer Ausschnitt um das erste gefundene Wort – genug zur Auswahl, kein Volltext."""
    low = text.casefold()
    pos = min([p for p in (low.find(t) for t in terms) if p >= 0], default=0)
    start = max(0, pos - SNIPPET // 3)
    piece = ' '.join(text[start:start + SNIPPET].split())
    return ('… ' if start else '') + piece + (' …' if start + SNIPPET < len(text) else '')


def find(sections, query, volume, limit, rules=None):
    terms = [t for t in re.split(r'\s+', str(query or '').casefold()) if t]
    if not terms:
        raise Failure('Bitte Suchbegriffe angeben, z. B. `find ser-x "Hafen Nebel"`.')
    rows = []
    for x in scope(sections, volume, rules)[0]:
        hay = (x['title'] + '\n' + x['text']).casefold()
        if all(t in hay for t in terms):
            rows.append({**{k: v for k, v in x.items() if k != 'text'},
                         'hits': sum(hay.count(t) for t in terms), 'snippet': snippet(x['text'], terms)})
    rows.sort(key=lambda r: (-r['hits'], r['band'] or 0, r['title']))
    return rows[:max(1, limit)]


def show(sections, ids, volume, rules=None):
    """(geforderte Abschnitte, Meldungen zu fehlenden oder gesperrten Abschnitten)."""
    by_id = {x['id']: x for x in sections}
    blocked_ids = {x['id'] for x in scope(sections, volume, rules)[2]}
    out, missing = [], []
    for sid in ids:
        x = by_id.get(sid)
        if x is None:
            missing.append(f'{sid}: Abschnitt gibt es nicht (Index mit `index` ansehen).')
        elif sid in blocked_ids:
            missing.append(f'{sid}: für diese Figur gesperrt (Einschränkung in ihrem Profil).')
        elif volume is not None and x['band'] is not None and x['band'] > volume:
            missing.append(f'{sid}: gehört zu {band_label(x["band"])} und ist für ein Gespräch in Band {volume} gesperrt (Spoilerschutz).')
        else:
            out.append(x)
    return out, missing


def check(sections, text, volume, rules=None):
    """(geprüfte Abschnitte, Hinweise zur Textübernahme)."""
    rows = [x for x in scope(sections, volume, rules)[0] if x['text']]
    hints = []
    for x in rows:
        for line, phrase in books_knowledge.find_overlaps(text, x['text']):
            hints.append({'section': x['id'], 'path': x['path'], 'title': x['title'], 'band': x['band'],
                          'line': line, 'phrase': phrase})
    return rows, hints


def read_text(value):
    if value == '-':
        return sys.stdin.read()
    path = Path(value)
    if not path.is_file():
        raise Failure(f'Textdatei {value} gibt es nicht (oder `-` für die Standardeingabe).')
    return path.read_text(encoding='utf-8')


def main(argv=None):
    ap = argparse.ArgumentParser(description='Serienwissen abschnittsweise als Wissensquelle (#1627).')
    ap.add_argument('base', help='Bibliothek (Standard-Branch mit series/) oder ein Buch daraus')
    sub = ap.add_subparsers(dest='cmd', required=True)
    for name in ('index', 'find', 'show', 'check'):
        p = sub.add_parser(name)
        p.add_argument('series_id')
        p.add_argument('--volume', '--band', dest='volume', type=int,
                       help='Band, in dem das Gespräch spielt (Spoilerschutz)')
        p.add_argument('--book', help='Buch-Branch des Gesprächs; der Band kommt aus series.yml')
        p.add_argument('--figure', help='Figur (Name oder char-…): ihre Einschränkung gilt zusätzlich (#1624)')
        p.add_argument('--json', action='store_true')
        if name == 'find':
            p.add_argument('query')
            p.add_argument('--limit', type=int, default=5)
        if name == 'show':
            p.add_argument('ids', nargs='+')
        if name == 'check':
            p.add_argument('--text', required=True, help='Textdatei oder `-` für die Standardeingabe')
    a = ap.parse_args(argv)
    try:
        s, sections, files = load(Path(a.base), a.series_id)
        volume = volume_of(s, a.volume, a.book)
        rules = figure_rules(Path(a.base), a.figure)
        if a.cmd == 'index':
            shown, later, blocked = scope(sections, volume, rules)
            if a.json:
                meta = {'series': s.get('id'), 'title': s.get('title'), 'volumes': len(series.volumes(s)),
                        'volume': volume, 'hidden': len(later), 'blocked': len(blocked), 'figure': rules, 'files': files,
                        'sections': [{k: v for k, v in x.items() if k != 'text'} for x in shown]}
                print(json.dumps(meta, ensure_ascii=False, indent=1))
            else:
                print('\n'.join(index(s, sections, files, volume, rules)))
            return 0
        if a.cmd == 'find':
            rows = find(sections, a.query, volume, a.limit, rules)
            _, later, blocked = scope(sections, volume, rules)
            hidden = len(later)
            note = rule_note(rules, blocked)
            if a.json:
                print(json.dumps({'series': s.get('id'), 'query': a.query, 'volume': volume,
                                  'hidden': hidden, 'blocked': len(blocked), 'figure': rules,
                                  'results': rows}, ensure_ascii=False, indent=1))
            else:
                for r in rows:
                    print(f'[{r["id"]}] {r["title"]} · {band_label(r["band"])} · {r["hits"]} Treffer · {r["path"]}:{r["line"]}\n    {r["snippet"]}')
                print('Keine passenden Abschnitte.' if not rows
                      else f'{count(len(rows), "Abschnitt", "Abschnitte")}; mit `show {a.series_id} <id>` nachladen.')
                if hidden:
                    print(f'{count(hidden, "Abschnitt", "Abschnitte")} späterer Bände nicht durchsucht (Spoilerschutz bis Band {volume}).')
                if note:
                    print(note)
            return 0
        if a.cmd == 'show':
            rows, missing = show(sections, a.ids, volume, rules)
            note = rule_note(rules, scope(sections, volume, rules)[2])
            if note:
                print(note)
            for x in rows:
                print(f'## {x["title"]}\nHerkunft: {x["path"]}, Abschnitt „{x["title"]}“ · {band_label(x["band"])}')
                print(x['text'] or '(Abschnitt ohne eigenen Text; Unterabschnitte stehen im Index.)')
                print()
            for msg in missing:
                print(f'✗ {msg}')
            return 1 if missing else 0
        text = read_text(a.text)
        rows, hints = check(sections, text, volume, rules)
        _, later, blocked = scope(sections, volume, rules)
        hidden = len(later)
        note = rule_note(rules, blocked)
        if a.json:
            print(json.dumps({'series': s.get('id'), 'volume': volume, 'checked': len(rows),
                              'hidden': hidden, 'blocked': len(blocked), 'figure': rules,
                              'hints': hints}, ensure_ascii=False, indent=1))
        else:
            for h in hints:
                print(f'⚠ mögliche Textübernahme aus {h["path"]}, Abschnitt „{h["title"]}“ ({band_label(h["band"])}): '
                      f'{books_knowledge.THRESHOLD} gleichlautende Wörter ab „{h["phrase"][:60]} …“, Zeile {h["line"]} im Text; '
                      'in eigenen Worten wiedergeben oder als Zitat mit Quelle kennzeichnen')
            print('Keine Hinweise.' if not hints else f'{len(hints)} Hinweise (keine Sperre).')
            print(f'Geprüft gegen {count(len(rows), "sichtbaren Abschnitt", "sichtbare Abschnitte")}'
                  + (f'; {count(hidden, "Abschnitt", "Abschnitte")} späterer Bände nicht geladen' if hidden else '') + '.')
            if note:
                print(note)
        return 0
    except Failure as e:
        print(f'✗ {e}')
        return 1


if __name__ == '__main__':
    sys.exit(main())
