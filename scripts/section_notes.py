#!/usr/bin/env python3
"""Hinweisliste je Abschnitt (#1031): Notizen, Fragen und Änderungsaufträge zu Textstellen, ohne KI festgehalten.

Der Autor markiert eine Textstelle und hält fest, was ihm dazu einfällt. Die Hinweise stehen versioniert in
`hinweisliste/<abschnitts-id>.yml` (Schema `schemas/section-notes.schema.json`), eine Datei je Abschnitt bzw. Teil
von Vor-/Nachspann. Das Erfassen ändert den Manuskripttext nie und ruft keine KI auf. Unabhängig davon bleiben
`story/hints.yml` (automatische Sprachanalyse, wird neu erzeugt) und `editorial/` (Prüfberichte und ihre Durchsicht,
`hinweise.py`); die Hinweisliste ist die einzige Ablage, die der Autor selbst pflegt.

  python3 scripts/section_notes.py <buch> add 3.2 --kind note|question|change_request --text "…" [--quote "…"] [--before …] [--after …]
      neuer Hinweis; mit --quote an eine Textstelle gebunden (Umgebung, Absatz und Ausgangsfassung ergänzt das Skript aus dem
      Manuskript), ohne --quote zum ganzen Abschnitt. --id wiederholt eine Aufnahme ohne Doppelung (gleiche Kennung = derselbe Hinweis)
  python3 scripts/section_notes.py <buch> list [3.2] [--open|--done] [--json] [--count]
      Hinweise mit Zustand der Fundstelle; --json für Web-App und Assistent
  python3 scripts/section_notes.py <buch> done hw-1a2b3c4d [--note "…"]   |   reopen hw-1a2b3c4d
      erledigt erst, wenn der Punkt tatsächlich bearbeitet ist; nie als Nebenwirkung einer Anzeige
  python3 scripts/section_notes.py <buch> reanchor hw-1a2b3c4d --quote "…" [--before …] [--after …]
      Fundstelle nach einer Textänderung ausdrücklich neu setzen (Zuordnung nie still)
  python3 scripts/section_notes.py merge <datei-a> <datei-b>
      zwei Stände derselben Hinweisliste (z. B. Arbeits-Branch und Buch-Branch) ohne Verlust und ohne Doppelung zusammenführen

Fundstelle (`anchor`): markiertes Zitat im Wortlaut der Abschnittsdatei, bis zu 60 Zeichen Umgebung davor und danach im selben
Absatz, Absatznummer und Ausgangsfassung (`base`, Fingerabdruck des Manuskripts wie `dg`; `base_commit`, wenn bekannt). Leerraum
zählt nicht; Absätze trennt eine Leerzeile. Nach Textänderungen ordnet `resolve` die Stelle neu zu, **nur lesend**:

  found      das Zitat steht genau einmal da (oder genau einmal mit passender Umgebung) und die Umgebung stimmt
  check      das Zitat steht genau einmal da, aber die Umgebung hat sich geändert: sichtbar prüfen
  ambiguous  das Zitat steht mehrfach, die Umgebung entscheidet nicht: sichtbar wählen lassen
  changed    das Zitat gibt es nicht mehr, aber Umgebung bzw. Textanfang führen zu genau einer Stelle: Vorschlag, nie Übernahme
  lost       die Stelle ist nicht mehr zu finden; der Hinweis bleibt erhalten
  section    Hinweis zum ganzen Abschnitt

Nur `found` gilt als zugeordnet. Alles andere braucht die Prüfung durch den Autor; geändert wird die Fundstelle erst durch
`reanchor`. Ein Hinweis verschwindet nie, auch nicht bei gelöschter Textstelle.
"""
import argparse
import datetime
import json
import re
import secrets
import sys
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

FOLDER = 'hinweisliste'
KINDS = ('note', 'question', 'change_request')
KIND_DE = {'note': 'Notiz', 'question': 'Frage', 'change_request': 'Änderungsauftrag'}
STATES = ('open', 'done')
STATE_DE = {'open': 'offen', 'done': 'erledigt'}
CONTEXT = 60          # Zeichen Umgebung vor und nach dem Zitat
PARTIAL = 40          # Länge des Textanfangs für die Suche nach geänderten Stellen
GAP_MAX = 300         # längster Wortlaut, den `changed` als aktuelle Fassung zeigt
RESOLUTION_DE = {
    'section': '',
    'found': '',
    'check': 'Umgebung geändert – Stelle prüfen',
    'ambiguous': 'mehrdeutig – Stelle wählen',
    'changed': 'Wortlaut geändert – Stelle prüfen',
    'lost': 'Textstelle nicht mehr vorhanden – Hinweis bleibt erhalten',
}
NEEDS_REVIEW = ('check', 'ambiguous', 'changed', 'lost')


class NoteError(ValueError):
    """Fehler mit verständlicher Meldung für den Aufrufer."""


def _validator():
    schema = json.loads((ROOT / 'schemas' / 'section-notes.schema.json').read_text(encoding='utf-8'))
    return Draft202012Validator(schema, format_checker=FormatChecker())


# ---------- Ablage ----------

def path(base, sid):
    return Path(base) / FOLDER / f'{sid}.yml'


def _plain(value):
    """YAML liest unquotierte Daten als date/datetime; die Hinweisliste kennt nur Text."""
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_plain(v) for v in value]
    if isinstance(value, datetime.datetime):
        return value.isoformat().replace('+00:00', 'Z')
    if isinstance(value, datetime.date):
        return value.isoformat()
    return value


def read_file(file):
    """Inhalt einer Datei der Hinweisliste (leer = None); Fehler als NoteError."""
    try:
        data = yaml.safe_load(Path(file).read_text(encoding='utf-8'))
    except (OSError, yaml.YAMLError) as exc:
        raise NoteError(f'{file}: nicht lesbar: {exc}') from exc
    return _plain(data)


def load(base, sid):
    """Hinweisliste eines Abschnitts; gibt es keine Datei, ein leeres Gerüst."""
    p = path(base, sid)
    if not p.is_file():
        return {'format': 1, 'section': sid, 'notes': []}
    data = read_file(p)
    if not isinstance(data, dict) or not isinstance(data.get('notes'), list):
        raise NoteError(f'{p}: keine gültige Hinweisliste')
    return data


def save(base, sid, data):
    p = path(base, sid)
    p.parent.mkdir(parents=True, exist_ok=True)
    out = {'format': 1, 'section': sid, 'notes': data['notes']}
    tmp = p.with_suffix('.yml.tmp')
    tmp.write_text(yaml.safe_dump(out, allow_unicode=True, sort_keys=False, width=100), encoding='utf-8')
    tmp.replace(p)
    return p


def known_sections(config):
    """{id: Eintrag} aller Abschnitte und Teile von Vor-/Nachspann mit Nummer bzw. Art."""
    from render_view import matter_items
    out = {}
    for c, ch in enumerate(config['structure']['chapters'], start=1):
        for s, sec in enumerate(ch['sections'], start=1):
            out[sec['id']] = dict(sec, number=f'{c}.{s}')
    for _, item in matter_items(config):
        out[item['id']] = dict(item, number=item['id'])
    return out


def locate(config, key):
    """Abschnitts-ID zu Nummer (3.2), ID (sec-…, mat-…) oder Teil von Vor-/Nachspann (Art, Titel)."""
    sections = known_sections(config)
    key = str(key or '').strip()
    if key in sections:
        return key
    import stale
    try:
        return stale.locate(None, config, key)['id']
    except ValueError as exc:
        raise NoteError(str(exc)) from exc


def all_notes(base, config):
    """[(abschnitts-id, hinweis)] in Buchreihenfolge; Abschnitte ohne Datei fehlen."""
    out = []
    for sid in known_sections(config):
        if path(base, sid).is_file():
            out += [(sid, n) for n in load(base, sid)['notes']]
    return out


# ---------- Text und Fundstelle ----------

def norm(text):
    """Leerraum zusammenfassen; Absätze (Leerzeile) bleiben als einzelner Zeilenwechsel erhalten."""
    paragraphs = [' '.join(p.split()) for p in re.split(r'\n[ \t\r]*\n', str(text or '').replace('\r\n', '\n'))]
    return '\n'.join(p for p in paragraphs if p)


def norm_context(text):
    """Umgebung eines Zitats: Leerraum zusammenfassen, Rand-Leerzeichen bleiben (sie gehören zur Umgebung)."""
    return re.sub(r'\s+', ' ', str(text or ''))


def manuscript(base, config, sid):
    import checks
    text = checks.manuscript(base, config, sid)
    if text is None:
        raise NoteError(f'Abschnitt {sid}: Datei nicht gefunden')
    return text


def digest(text):
    import checks
    return checks.digest(text)


def occurrences(doc, needle):
    """Anfangspositionen von `needle` in `doc`, auch überlappend."""
    out, i = [], doc.find(needle) if needle else -1
    while i != -1:
        out.append(i)
        i = doc.find(needle, i + 1)
    return out


def _paragraph(doc, pos):
    return doc.count('\n', 0, pos) + 1


def _context_ok(doc, start, end, before, after):
    left = doc[:start]
    right = doc[end:]
    ok_before = left.endswith(before) if before else (start == 0 or left.endswith('\n'))
    ok_after = right.startswith(after) if after else (end == len(doc) or right.startswith('\n'))
    return ok_before and ok_after


def capture(doc, quote, before=None, after=None):
    """Fundstelle (anchor ohne `base`) zu einem Zitat im bereinigten Manuskript `doc`; NoteError, wenn nicht eindeutig."""
    q = norm(quote)
    if not q:
        raise NoteError('Zitat ist leer')
    starts = occurrences(doc, q)
    if not starts:
        raise NoteError('Das Zitat steht nicht im Manuskript des Abschnitts.')
    b = norm_context(before) if before is not None else None
    a = norm_context(after) if after is not None else None
    if len(starts) > 1:
        if b is None and a is None:
            raise NoteError(f'Das Zitat steht {len(starts)}-mal im Abschnitt (Absätze '
                            f'{", ".join(str(_paragraph(doc, s)) for s in starts)}); Umgebung mit --before/--after angeben '
                            'oder ein längeres Zitat wählen.')
        fit = [s for s in starts if _context_ok(doc, s, s + len(q), b or '', a or '')]
        if len(fit) != 1:
            raise NoteError('Das Zitat steht mehrfach im Abschnitt und die angegebene Umgebung führt nicht zu genau einer Stelle.')
        starts = fit
    start = starts[0]
    end = start + len(q)
    line = doc.rfind('\n', 0, start) + 1
    line_end = doc.find('\n', end)
    line_end = len(doc) if line_end == -1 else line_end
    anchor = {'quote': q,
              'before': b if b is not None else doc[max(line, start - CONTEXT):start],
              'after': a if a is not None else doc[end:min(line_end, end + CONTEXT)],
              'paragraph': _paragraph(doc, start)}
    return anchor


def resolve(anchor, text):
    """Ordnet eine Fundstelle dem heutigen Manuskript zu (nur lesend, siehe Moduldoku).

    Rückgabe: {status, paragraph, candidates, current, unchanged, needs_review}.
    """
    out = {'status': 'section', 'paragraph': None, 'candidates': [], 'current': None, 'unchanged': None, 'needs_review': False}
    if not anchor:
        return out
    doc = norm(text)
    q = norm(anchor.get('quote'))
    b = norm_context(anchor.get('before'))
    a = norm_context(anchor.get('after'))
    out['unchanged'] = bool(anchor.get('base')) and anchor['base'] == digest(text)
    starts = occurrences(doc, q)
    if len(starts) == 1:
        s = starts[0]
        out['paragraph'] = _paragraph(doc, s)
        out['status'] = 'found' if _context_ok(doc, s, s + len(q), b, a) else 'check'
    elif len(starts) > 1:
        fit = [s for s in starts if _context_ok(doc, s, s + len(q), b, a)]
        out['candidates'] = sorted({_paragraph(doc, s) for s in starts})
        if len(fit) == 1:
            out['status'] = 'found'
            out['paragraph'] = _paragraph(doc, fit[0])
            out['candidates'] = []
        else:
            out['status'] = 'ambiguous'
    else:
        out.update(_changed(doc, q, b, a))
    out['needs_review'] = out['status'] in NEEDS_REVIEW
    return out


def _changed(doc, quote, before, after):
    """Sucht nach einer geänderten Stelle über Umgebung oder Textanfang; liefert Vorschlag oder `lost`."""
    if len(before) + len(after) >= 20:
        pairs = set()
        if before:
            lefts = [s + len(before) for s in occurrences(doc, before)]
        else:
            lefts = [0] + [i + 1 for i, c in enumerate(doc) if c == '\n']
        for left in lefts:
            line_end = doc.find('\n', left)
            line_end = len(doc) if line_end == -1 else line_end
            right = doc.find(after, left, line_end) if after else line_end
            if right != -1:
                pairs.add((left, right))
        if len(pairs) == 1:
            left, right = next(iter(pairs))
            return {'status': 'changed', 'paragraph': _paragraph(doc, left), 'candidates': [], 'current': doc[left:right][:GAP_MAX]}
    if len(quote) > PARTIAL:
        starts = occurrences(doc, quote[:PARTIAL])
        if len(starts) == 1:
            return {'status': 'changed', 'paragraph': _paragraph(doc, starts[0]), 'candidates': [], 'current': None}
    return {'status': 'lost', 'paragraph': None, 'candidates': [], 'current': None}


def describe(resolution):
    """Kurzer Text zum Zustand der Fundstelle (leer, wenn nichts zu prüfen ist)."""
    text = RESOLUTION_DE.get(resolution['status'], '')
    if resolution['status'] == 'ambiguous' and resolution['candidates']:
        text += f' (Absätze {", ".join(map(str, resolution["candidates"]))})'
    elif resolution['status'] in ('changed', 'check') and resolution['paragraph']:
        text += f' (Absatz {resolution["paragraph"]})'
    return text


# ---------- Ändern ----------

def stamp():
    return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def new_id(taken):
    while True:
        value = 'hw-' + secrets.token_hex(4)
        if value not in taken:
            return value


def _find(base, config, note_id):
    for sid, note in all_notes(base, config):
        if note['id'] == note_id:
            return sid, note
    raise NoteError(f'Hinweis {note_id} gibt es nicht.')


def _anchor(base, config, sid, quote, before, after, base_commit=None):
    text = manuscript(base, config, sid)
    anchor = capture(norm(text), quote, before, after)
    anchor['base'] = digest(text)
    if base_commit:
        anchor['base_commit'] = base_commit
    return anchor


def add(base, config, section, kind, text, quote=None, before=None, after=None, author=None, note_id=None, when=None,
        base_commit=None):
    """Neuer Hinweis; die Kennung einer schon vorhandenen Aufnahme ändert nichts (Wiederholen ohne Doppelung).

    Rückgabe: (abschnitts-id, hinweis, neu: bool).
    """
    sid = locate(config, section)
    if kind not in KINDS:
        raise NoteError(f'Art muss {", ".join(KINDS)} sein.')
    text = (text or '').strip()
    if not text:
        raise NoteError('Der Text des Hinweises fehlt.')
    data = load(base, sid)
    taken = {n['id'] for _, n in all_notes(base, config)}
    if note_id:
        if not re.fullmatch(r'hw-[0-9a-f]{8}', note_id):
            raise NoteError('Kennung muss die Form hw-1a2b3c4d haben.')
        for sec, existing in all_notes(base, config):
            if existing['id'] == note_id:
                return sec, existing, False
    note = {'id': note_id or new_id(taken), 'kind': kind, 'text': text, 'state': 'open', 'created': when or stamp()}
    if author:
        note['author'] = author
    if quote:
        note['anchor'] = _anchor(base, config, sid, quote, before, after, base_commit)
    data['notes'].append(note)
    save(base, sid, data)
    return sid, note, True


def set_state(base, config, note_id, state, note=None, when=None):
    sid, found = _find(base, config, note_id)
    data = load(base, sid)
    entry = next(n for n in data['notes'] if n['id'] == note_id)
    when = when or stamp()
    entry['state'] = state
    entry['updated'] = when
    entry.pop('done_at', None)
    entry.pop('done_note', None)
    if state == 'done':
        entry['done_at'] = when
        if note:
            entry['done_note'] = note
    save(base, sid, data)
    return sid, entry


def reanchor(base, config, note_id, quote, before=None, after=None, when=None, base_commit=None):
    """Fundstelle ausdrücklich neu setzen; das Datum der Bestätigung steht in `reviewed`."""
    sid, found = _find(base, config, note_id)
    data = load(base, sid)
    entry = next(n for n in data['notes'] if n['id'] == note_id)
    when = when or stamp()
    entry['anchor'] = _anchor(base, config, sid, quote, before, after, base_commit)
    entry['anchor']['reviewed'] = when
    entry['updated'] = when
    save(base, sid, data)
    return sid, entry


def _moment(value):
    value = str(value or '')
    try:
        parsed = datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return datetime.datetime.min.replace(tzinfo=datetime.timezone.utc)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=datetime.timezone.utc)


def merge_notes(ours, theirs):
    """Zwei Stände derselben Hinweisliste vereinen: nichts geht verloren, nichts wird doppelt.

    Gleiche Kennung = derselbe Hinweis; es gilt der Stand mit dem jüngeren `updated` (sonst `created`), bei Gleichstand
    `ours`. Die Reihenfolge von `ours` bleibt, neue Hinweise von `theirs` folgen in ihrer Reihenfolge.
    """
    result = [dict(n) for n in ours]
    index = {n['id']: i for i, n in enumerate(result)}
    for other in theirs:
        i = index.get(other['id'])
        if i is None:
            index[other['id']] = len(result)
            result.append(dict(other))
        elif _moment(other.get('updated') or other.get('created')) > _moment(result[i].get('updated') or result[i].get('created')):
            result[i] = dict(other)
    return result


# ---------- Lesen ----------

def view(base, config, section=None, state=None):
    """Hinweise mit Zuordnung für Anzeige, Assistent und Web-App: [{section, number, title, note, resolution}]."""
    sections = known_sections(config)
    wanted = locate(config, section) if section else None
    out = []
    for sid, note in all_notes(base, config):
        if wanted and sid != wanted or state and note['state'] != state:
            continue
        resolution = resolve(note.get('anchor'), manuscript(base, config, sid))
        out.append({'section': sid, 'number': sections[sid]['number'], 'title': sections[sid]['title'], 'note': note,
                    'resolution': resolution})
    return out


def open_counts(base, config):
    """{abschnitts-id: Anzahl offener Hinweise}; nur Abschnitte mit offenen Hinweisen."""
    counts = {}
    for sid, note in all_notes(base, config):
        if note['state'] == 'open':
            counts[sid] = counts.get(sid, 0) + 1
    return counts


def format_line(item):
    note = item['note']
    mark = '☐' if note['state'] == 'open' else '☑'
    line = f'  {mark} {note["id"]} {KIND_DE[note["kind"]]}: {note["text"]}'
    anchor = note.get('anchor')
    if anchor:
        quote = anchor['quote'] if len(anchor['quote']) <= 70 else anchor['quote'][:67] + '…'
        line += f'\n      Stelle: „{quote}“'
        hint = describe(item['resolution'])
        if item['resolution']['status'] == 'found':
            line += f' (Absatz {item["resolution"]["paragraph"]})'
        elif hint:
            line += f'\n      ⚠ {hint}'
    if note.get('done_note'):
        line += f'\n      erledigt: {note["done_note"]}'
    return line


def format_list(items):
    if not items:
        return 'Keine Hinweise.'
    lines, current = [], None
    for item in items:
        if item['section'] != current:
            current = item['section']
            lines.append(f'{item["number"]} {item["title"]}')
        lines.append(format_line(item))
    return '\n'.join(lines)


# ---------- Prüfung (validate) ----------

def problems(base, config):
    """Fehler der Hinweislisten eines Buchs: Schema, Dateiname, bekannte Abschnitte, eindeutige Kennungen."""
    folder = Path(base) / FOLDER
    if not folder.is_dir():
        return []
    errors, seen = [], {}
    known = set(known_sections(config))
    known |= {r.get('id') for r in (config.get('structure') or {}).get('retired') or []}   # entfernte Abschnitte: Datei bleibt gültig (#293)
    validator = _validator()
    for file in sorted(folder.glob('*.yml')):
        try:
            data = read_file(file)
        except NoteError as exc:
            errors.append(str(exc))
            continue
        schema = [f'{file}: {"/".join(map(str, e.absolute_path)) or "(Wurzel)"}: {e.message}'
                  for e in sorted(validator.iter_errors(data), key=lambda e: list(map(str, e.absolute_path)))]
        errors += schema
        if schema:
            continue
        if data['section'] != file.stem:
            errors.append(f'{file}: `section` ({data["section"]}) passt nicht zum Dateinamen')
        if data['section'] not in known:
            errors.append(f'{file}: Abschnitt {data["section"]} unbekannt')
        for note in data['notes']:
            if note['id'] in seen:
                errors.append(f'{file}: ID doppelt: {note["id"]} (auch in {seen[note["id"]]})')
            seen[note['id']] = file.name
            if note['state'] == 'open' and ('done_at' in note or 'done_note' in note):
                errors.append(f'{file}: {note["id"]}: offen, aber mit Erledigt-Angaben')
    for other in folder.iterdir():
        if other.is_file() and other.suffix != '.yml' and not other.name.startswith('.'):
            errors.append(f'{other}: keine Hinweisliste (erwartet: <abschnitts-id>.yml)')
    return errors


# ---------- Aufruf ----------

def _project(argument):
    from render_view import load as load_project
    base, config = load_project(argument)
    return Path(base), config


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    sub = ap.add_subparsers(dest='cmd', required=True)
    merge = sub.add_parser('merge')
    merge.add_argument('first')
    merge.add_argument('second')
    for name in ('add', 'list', 'done', 'reopen', 'reanchor'):
        p = sub.add_parser(name)
        p.add_argument('project')
        if name == 'add':
            p.add_argument('section')
            p.add_argument('--kind', choices=KINDS, default='note')
            p.add_argument('--text', required=True)
            p.add_argument('--author')
            p.add_argument('--id')
            p.add_argument('--date')
            p.add_argument('--base-commit')
        if name == 'list':
            p.add_argument('section', nargs='?')
            p.add_argument('--open', dest='state', action='store_const', const='open')
            p.add_argument('--done', dest='state', action='store_const', const='done')
            p.add_argument('--json', action='store_true')
            p.add_argument('--count', action='store_true')
        if name in ('done', 'reopen', 'reanchor'):
            p.add_argument('note_id')
            p.add_argument('--date')
        if name == 'done':
            p.add_argument('--note')
        if name in ('add', 'reanchor'):
            p.add_argument('--quote', required=name == 'reanchor')
            p.add_argument('--before')
            p.add_argument('--after')
        if name == 'reanchor':
            p.add_argument('--base-commit')
    argv = list(sys.argv[1:] if argv is None else argv)
    if len(argv) > 1 and argv[1] in sub.choices and argv[0] not in sub.choices:   # Aufruf wie bei den übrigen Skripten: <buch> <befehl>
        argv[0], argv[1] = argv[1], argv[0]
    a = ap.parse_args(argv)
    try:
        if a.cmd == 'merge':
            first, second = read_file(a.first), read_file(a.second)
            if first.get('section') != second.get('section'):
                raise NoteError('Die beiden Dateien gehören zu verschiedenen Abschnitten.')
            merged = {'format': 1, 'section': first['section'], 'notes': merge_notes(first['notes'], second['notes'])}
            print(yaml.safe_dump(merged, allow_unicode=True, sort_keys=False, width=100), end='')
            return 0
        base, config = _project(a.project)
        if a.cmd == 'add':
            sid, note, created = add(base, config, a.section, a.kind, a.text, a.quote, a.before, a.after, a.author, a.id,
                                     a.date, a.base_commit)
            print(f'{note["id"]} {"angelegt" if created else "schon vorhanden"}: {path(base, sid).relative_to(base)}')
        elif a.cmd == 'list':
            items = view(base, config, a.section, a.state)
            if a.json:
                print(json.dumps(items, ensure_ascii=False, indent=2))
            elif a.count:
                counts = open_counts(base, config)
                print(f'{sum(counts.values())} offene Hinweise in {len(counts)} Abschnitten'
                      if counts else 'Keine offenen Hinweise.')
            else:
                print(format_list(items))
        elif a.cmd in ('done', 'reopen'):
            _, entry = set_state(base, config, a.note_id, 'done' if a.cmd == 'done' else 'open',
                                 getattr(a, 'note', None), a.date)
            print(f'{entry["id"]}: {STATE_DE[entry["state"]]}')
        else:
            _, entry = reanchor(base, config, a.note_id, a.quote, a.before, a.after, a.date, a.base_commit)
            print(f'{entry["id"]}: Fundstelle neu gesetzt')
    except (NoteError, KeyError) as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
