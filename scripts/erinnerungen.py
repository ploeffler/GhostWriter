#!/usr/bin/env python3
"""Erinnerungs-Queue (#1032): ein dauerhaftes Issue „Merkliste / Wiedereinstieg“ je Bibliothek.

Ein Autor ohne verfügbare KI hält in der Web-App Dinge für den nächsten Chat fest („Für später merken“); der Chat liest die
Queue beim Wiedereinstieg und zeigt, was zum gewählten Buch passt. Genau ein Issue je Bibliotheks-Repository, nicht eines je
Erinnerung. Die Queue liegt nur im Bibliotheks-Repository (nie im Programm-Repository), hat dessen Sichtbarkeit und kommt nie
in Auflagen, Buchausgaben oder Websites. Ausführliche, textbezogene Hinweise bleiben in der Hinweisliste (`section_notes.py`,
#1031); ein Eintrag verweist darauf (`ref.note`), er kopiert sie nicht.

**Kennzeichnung (nicht der Titel):** das Label `ghostwriter-merkliste` dient dem Finden, die erste Zeile des Issue-Textes
`<!-- ghostwriter:merkliste v1 -->` bestätigt es. Als Queue gilt nur ein offenes Issue (kein Pull Request) mit dieser
Markierung im Text. Entstehen durch gleichzeitiges Anlegen zwei, gilt das mit der niedrigsten Nummer; die übrigen bleiben
unangetastet und werden gemeldet (`pick`). Die Issue-Nummer wird nur zwischengespeichert (Browser, Chat) und vor jedem
Schreiben gegen die Markierung geprüft; eine Datei im Repository gibt es dafür nicht.

**Einträge** sind Aufgabenpunkte im Issue-Text, jeder mit einer maschinenlesbaren Markierung am Zeilenende:

    - [ ] **Adria · Abschnitt 3.2:** Quelle für die Zahl suchen <!-- gw:q {"id":"q-1a2b3c4d","state":"open","created":"…","ref":{…}} -->

`state`: `open`, `done` (Kästchen angehakt) oder `later` (zurückgestellt, Kästchen leer, Text mit „⏸ “). Das Kästchen gewinnt: ein im
Browser angehakter Eintrag ist erledigt, ein wieder geleerter offen. Zeilen ohne Markierung (von Hand ergänzt) sind Einträge mit
abgeleiteter Kennung; alles andere im Text (Überschriften, Erklärungen, Freitext) bleibt bei jeder Änderung zeichengenau erhalten.
`ref` (alles optional): `book` (Buch-Branch), `chapter` (`ch-…`), `section` (`sec-…`/`mat-…`), `note` (`hw-…` der Hinweisliste
dieses Abschnitts), `pr` (Nummer des Änderungspakets). Verweise nennen nur Kennungen, nie Branch-Namen des Arbeitsstands oder
Commits; so gelten sie im offenen Arbeits-Branch und nach dem Übernehmen gleichermaßen.

  python3 scripts/erinnerungen.py pick --issues <issues.json> [--cached N]
      welches Issue die Queue ist (JSON: {status, issue, duplicates}); `none`: noch keine, wird beim ersten Eintrag angelegt
  python3 scripts/erinnerungen.py new-body [--lang de|en]                 Text eines neuen Queue-Issues
  python3 scripts/erinnerungen.py add --body-file <datei> --text "…" [--book B] [--chapter C] [--section S] [--note hw-…] [--pr N] [--label "…"] [--id q-…]
      gibt den neuen Issue-Text aus; gleiche Kennung = derselbe Eintrag (Wiederholen ohne Doppelung)
  python3 scripts/erinnerungen.py state --body-file <datei> <q-…> open|done|later
  python3 scripts/erinnerungen.py has --body-file <datei> <q-…> [--state S]       Exit 0, wenn der Eintrag im Text steht (Übertragung bestätigen)
  python3 scripts/erinnerungen.py merge --body-file <queue> --other <doppelt>        Einträge eines doppelt entstandenen Issues übernehmen (nach Bestätigung)
  python3 scripts/erinnerungen.py show --issues <issues.json> [--book B] [--section S] [--project <buch>] [--later]
  python3 scripts/erinnerungen.py show --unchecked                        „ungeprüft“, wenn kein Lesezugriff besteht

Geschrieben wird der Text immer so: Issue frisch lesen, Änderung auf diesem Stand berechnen, sofort speichern, danach neu lesen
und mit `has` prüfen. Erst dann gilt der Eintrag als übertragen. Offline nur lokal vormerken und als „noch nicht übertragen“
kennzeichnen; die Outbox wiederholt mit derselben Kennung. Anzeigen erledigt nie einen Eintrag.
"""
import argparse
import datetime
import hashlib
import json
import re
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

TITLE = 'Merkliste / Wiedereinstieg'
LABEL = 'ghostwriter-merkliste'
LABEL_DESCRIPTION = 'GhostWriter: gemeinsame Erinnerungs-Queue dieser Bibliothek'
LABEL_COLOR = '0e8a16'
MARKER = '<!-- ghostwriter:merkliste v1 -->'
HEADING = '## Einträge'
STATES = ('open', 'done', 'later')
STATE_DE = {'open': 'offen', 'done': 'erledigt', 'later': 'zurückgestellt'}
TEXT_MAX = 1000
BODY_MAX = 60000      # GitHub erlaubt 65536 Zeichen im Issue-Text; Reserve für Ergänzungen von Hand
LATER_PREFIX = '⏸ '

ENTRY = re.compile(r'^(?P<indent> {0,3})[-*] \[(?P<box>[ xX])\](?: (?P<rest>.*))?$')
META = re.compile(r'\s*<!--\s*gw:q\s+(?P<json>\{.*\})\s*-->\s*$')
ID = re.compile(r'^q-[0-9a-f]{8}$')
REF_PATTERNS = {'book': r'[A-Za-z0-9][A-Za-z0-9._/-]*', 'chapter': r'ch-[a-z0-9][a-z0-9-]*',
                'section': r'(?:sec|mat)-[a-z0-9][a-z0-9-]*', 'note': r'hw-[0-9a-f]{8}'}

INTRO = {
    'de': ('Gemeinsame Erinnerungs-Queue dieser Bibliothek: Web-App und Chat tragen hier ein, was beim nächsten Einstieg '
           'nicht verloren gehen soll. Ein Eintrag ist eine Zeile `- [ ] …`; abhaken im Browser genügt. Das Issue bleibt dauerhaft '
           'offen. Ausführliche Hinweise zu Textstellen stehen in `hinweisliste/`, nicht hier. Eigene Zeilen und Texte dürfen '
           'ergänzt werden; sie bleiben erhalten. Bitte nur diese Queue verwenden, nicht je Erinnerung ein neues Issue.'),
    'en': ('Shared reminder queue of this library: the web app and the chat record here what must not get lost before the next '
           'session. An entry is one line `- [ ] …`; ticking it in the browser is enough. The issue stays open permanently. '
           'Detailed notes on passages live in `hinweisliste/`, not here. You may add your own lines and text; they are kept. '
           'Please use only this queue rather than a new issue per reminder.'),
}


class QueueError(ValueError):
    """Fehler mit verständlicher Meldung für den Aufrufer."""


# ---------- Issue erkennen ----------

def issue_list(data):
    """Issues aus einer JSON-Antwort: Liste oder einzelnes Objekt."""
    if isinstance(data, dict):
        data = [data]
    if not isinstance(data, list):
        raise QueueError('Die Issue-Liste muss eine JSON-Liste oder ein Issue sein.')
    return [i for i in data if isinstance(i, dict)]


def is_queue(issue):
    """Offenes Issue (kein Pull Request) mit der Markierung der Queue im Text; Titel und Label allein genügen nie."""
    return ('pull_request' not in issue and issue.get('state', 'open') == 'open'
            and MARKER in str(issue.get('body') or '').splitlines()[:3])


def pick(issues, cached=None):
    """Welches Issue ist die Queue? {status, issue, duplicates, checked}.

    status `found` oder `none`; bei mehreren gilt die niedrigste Nummer, die übrigen stehen unter `duplicates` und werden nie
    beschrieben. `checked` ist falsch, wenn nur das zwischengespeicherte Issue geprüft wurde (Duplikate unbekannt)."""
    found = sorted(i['number'] for i in issues if is_queue(i))
    only_cache = cached is not None and len(issues) == 1 and issues[0].get('number') == cached
    if not found:
        return {'status': 'none', 'issue': None, 'duplicates': [], 'checked': not only_cache}
    return {'status': 'found', 'issue': found[0], 'duplicates': found[1:], 'checked': not only_cache}


# ---------- Text ----------

def new_body(lang='de'):
    return f'{MARKER}\n# {TITLE}\n\n{INTRO.get(lang, INTRO["de"])}\n\n{HEADING}\n'


def _meta_json(meta):
    text = json.dumps(meta, ensure_ascii=True, separators=(',', ':'))
    return text.replace('<', '\\u003c').replace('>', '\\u003e')


def _label(meta):
    if meta.get('label'):
        return meta['label']
    ref = meta.get('ref') or {}
    parts = []
    if ref.get('book'):
        parts.append(ref['book'])
    if ref.get('section'):
        parts.append(ref['section'])
    elif ref.get('chapter'):
        parts.append(ref['chapter'])
    return ' · '.join(parts)


def clean_text(text):
    """Einzeilig, ohne eingeschleuste Kommentar-Markierungen."""
    text = ' '.join(str(text or '').split())
    return text.replace('<!--', '&lt;!--').replace('-->', '--&gt;')


def _line(entry):
    meta = {'id': entry['id'], 'state': entry['state'], 'created': entry['created']}
    for key in ('updated', 'by', 'label'):
        if entry.get(key):
            meta[key] = entry[key]
    if entry.get('ref'):
        meta['ref'] = entry['ref']
    label = _label(meta)
    box = 'x' if entry['state'] == 'done' else ' '
    head = (LATER_PREFIX if entry['state'] == 'later' else '') + (f'**{label}:** ' if label else '')
    return f'- [{box}] {head}{entry["text"]} <!-- gw:q {_meta_json(meta)} -->'


def _parse_line(line, number):
    m = ENTRY.match(line)
    if not m:
        return None
    rest = m.group('rest') or ''
    meta, text = {}, rest
    mm = META.search(rest)
    if mm:
        try:
            parsed = json.loads(mm.group('json'))
            meta = parsed if isinstance(parsed, dict) else {}
        except ValueError:
            meta = {}
        text = rest[:mm.start()]
    box_done = m.group('box') in 'xX'
    state = 'done' if box_done else ('later' if meta.get('state') == 'later' else 'open')
    if state == 'later' and text.startswith(LATER_PREFIX):
        text = text[len(LATER_PREFIX):]
    label = _label(meta)
    if label and text.startswith(f'**{label}:** '):
        text = text[len(label) + 6:]
    text = text.strip()
    manual = not (isinstance(meta.get('id'), str) and ID.match(meta['id']))
    ident = 'q-' + hashlib.sha256(text.encode('utf-8')).hexdigest()[:8] if manual else meta['id']
    ref = meta.get('ref') if isinstance(meta.get('ref'), dict) else {}
    return {'id': ident, 'text': text, 'state': state, 'created': meta.get('created') or '', 'updated': meta.get('updated') or '',
            'by': meta.get('by') or '', 'label': meta.get('label') or '', 'ref': ref, 'manual': manual, 'line': number}


def parse(body):
    """Einträge des Issue-Textes in Reihenfolge: [{id, text, state, created, ref, manual, line, …}]."""
    out = []
    for number, line in enumerate(str(body or '').split('\n')):
        entry = _parse_line(line, number)
        if entry:
            out.append(entry)
    return out


def _check_ref(ref):
    clean = {}
    for key, pattern in REF_PATTERNS.items():
        value = (ref or {}).get(key)
        if value in (None, ''):
            continue
        if not isinstance(value, str) or not re.fullmatch(pattern, value):
            raise QueueError(f'Bezug „{key}“ hat ein ungültiges Format: {value!r}')
        clean[key] = value
    pr = (ref or {}).get('pr')
    if pr not in (None, ''):
        if not isinstance(pr, int) or isinstance(pr, bool) or pr < 1:
            raise QueueError('Bezug „pr“ muss eine Nummer sein.')
        clean['pr'] = pr
    return clean


def stamp():
    return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def add_entry(body, text, ref=None, entry_id=None, by=None, label=None, when=None):
    """Neuer Text des Issues mit einem zusätzlichen Eintrag; ein vorhandener Eintrag mit derselben Kennung ändert nichts.

    Rückgabe: (neuer Text, Eintrag, neu: bool)."""
    text = clean_text(text)
    if not text:
        raise QueueError('Der Text der Erinnerung fehlt.')
    if len(text) > TEXT_MAX:
        raise QueueError(f'Die Erinnerung ist zu lang (höchstens {TEXT_MAX} Zeichen); ausführliche Hinweise gehören in die Hinweisliste.')
    body = str(body or '')
    if MARKER not in body.splitlines()[:3]:
        raise QueueError('Das ist nicht der Text einer Merkliste (Markierung fehlt).')
    entries = parse(body)
    if entry_id is not None:
        if not ID.match(entry_id):
            raise QueueError('Kennung muss die Form q-1a2b3c4d haben.')
        for existing in entries:
            if existing['id'] == entry_id:
                return body, existing, False
    taken = {e['id'] for e in entries}
    while entry_id is None:
        candidate = 'q-' + secrets.token_hex(4)
        if candidate not in taken:
            entry_id = candidate
    entry = {'id': entry_id, 'text': text, 'state': 'open', 'created': when or stamp(), 'ref': _check_ref(ref)}
    if by:
        entry['by'] = by
    if label:
        entry['label'] = clean_text(label)
    lines = body.split('\n')
    if entries:
        at = entries[-1]['line'] + 1
    else:
        positions = [i for i, line in enumerate(lines) if line.strip() == HEADING]
        if positions:
            at = positions[0] + 1
        else:
            if lines and lines[-1] != '':
                lines.append('')
            lines += [HEADING]
            at = len(lines)
    lines.insert(at, _line(entry))
    result = '\n'.join(lines)
    if not result.endswith('\n'):
        result += '\n'
    if len(result) > BODY_MAX:
        raise QueueError('Die Merkliste ist voll; erledigte Einträge zuerst aus dem Text entfernen (auf Wunsch des Autors).')
    return result, next(e for e in parse(result) if e['id'] == entry_id), True


def set_state(body, entry_id, state, when=None):
    """Neuer Text mit geändertem Zustand eines Eintrags; nur dessen Zeile ändert sich."""
    if state not in STATES:
        raise QueueError(f'Zustand muss {", ".join(STATES)} sein.')
    lines = str(body or '').split('\n')
    for entry in parse(body):
        if entry['id'] == entry_id:
            entry = dict(entry, state=state, updated=when or stamp(), created=entry['created'] or when or stamp())
            lines[entry['line']] = _line(entry)
            return '\n'.join(lines), entry
    raise QueueError(f'Eintrag {entry_id} gibt es nicht.')


def has(body, entry_id, state=None):
    return any(e['id'] == entry_id and (state is None or e['state'] == state) for e in parse(body))


def merge_duplicate(body, other):
    """Einträge eines doppelt entstandenen Issues in den Text der Queue übernehmen (nur nach Bestätigung des Autors).

    Gleiche Kennung = derselbe Eintrag, es bleibt der Stand der Queue. Rückgabe: (neuer Text, Anzahl übernommen)."""
    result, count = str(body or ''), 0
    for entry in parse(other):
        if not has(result, entry['id']):
            marked = dict(entry)
            lines = result.split('\n')
            last = parse(result)[-1]['line'] + 1 if parse(result) else len(lines)
            lines.insert(last, _line(marked))
            result = '\n'.join(lines)
            count += 1
    return result, count


# ---------- Anzeige für den Wiedereinstieg ----------

def relevant(entries, book=None, section=None):
    """Offene Einträge nach Bezug: Bibliothek (ohne Buch), dieses Buch, diesen Abschnitt; Rest nur gezählt."""
    open_entries = [e for e in entries if e['state'] == 'open']
    library = [e for e in open_entries if not e['ref'].get('book')]
    mine = [e for e in open_entries if book and e['ref'].get('book') == book and not (section and e['ref'].get('section') == section)]
    here = [e for e in open_entries if section and e['ref'].get('section') == section
            and (not book or e['ref'].get('book') in (None, book))]
    others = [e for e in open_entries if e['ref'].get('book') and e['ref'].get('book') != book]
    return {'library': library, 'book': mine, 'section': here, 'others': others,
            'later': [e for e in entries if e['state'] == 'later']}


def _note_state(project, ref):
    """Zustand des verwiesenen Hinweises der Hinweisliste im lokalen Stand: offen, erledigt oder fehlt."""
    if not project or not ref.get('note') or not ref.get('section'):
        return ''
    import section_notes
    try:
        notes = section_notes.load(project, ref['section'])['notes']
    except section_notes.NoteError:
        return 'Hinweis nicht lesbar'
    for note in notes:
        if note['id'] == ref['note']:
            return f'Hinweis {note["id"]} {section_notes.STATE_DE[note["state"]]}'
    return f'Hinweis {ref["note"]} nicht im lokalen Stand'


def _entry_line(entry, project=None):
    where = entry.get('label') or _label({'ref': entry['ref']})
    extra = _note_state(project, entry['ref'])
    tail = ' · '.join(x for x in (where, extra) if x)
    return f'  ☐ {entry["id"]} {entry["text"]}' + (f' ({tail})' if tail else '') + (' [von Hand ergänzt]' if entry['manual'] else '')


def format_show(issue, entries, book=None, section=None, project=None, show_later=False):
    sets = relevant(entries, book, section)
    number = issue['number'] if issue else '?'
    shown = len(sets['library']) + len(sets['book']) + len(sets['section'])
    lines = [f'{TITLE} (Issue #{number}): {shown} offen' + (f' für {book}' if book else '')]
    for title, key in (('Bibliothek', 'library'), ('Dieses Buch', 'book'), ('Dieser Abschnitt', 'section')):
        if sets[key]:
            lines.append(f'{title}:')
            lines += [_entry_line(e, project) for e in sets[key]]
    if not shown:
        lines.append('Nichts Offenes für diesen Einstieg.')
    if section and project:
        import section_notes
        from render_view import load
        base, config = load(project)
        items = section_notes.view(base, config, section, 'open')
        if items:
            lines.append('Hinweisliste dieses Abschnitts:')
            lines.append(section_notes.format_list(items))
    rest = []
    if sets['others']:
        rest.append(f'{len(sets["others"])} offen in anderen Büchern')
    if sets['later']:
        rest.append(f'{len(sets["later"])} zurückgestellt')
    if rest:
        lines.append(' · '.join(rest))
    if show_later and sets['later']:
        lines.append('Zurückgestellt:')
        lines += [_entry_line(e, project).replace('☐', '⏸', 1) for e in sets['later']]
    lines.append('Anzeigen erledigt nichts; über Bearbeiten, Erledigt oder Später entscheidet der Autor.')
    return '\n'.join(lines)


UNCHECKED = f'{TITLE}: ungeprüft (kein Lesezugriff auf die Issues); das ist keine leere Merkliste.'
MISSING = f'{TITLE}: noch nicht vorhanden; sie wird beim ersten „Für später merken“ angelegt.'


# ---------- Aufruf ----------

def _read_json(path):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        raise QueueError(f'{path}: nicht lesbar: {exc}') from exc


def _body(path):
    try:
        return Path(path).read_text(encoding='utf-8')
    except OSError as exc:
        raise QueueError(f'{path}: nicht lesbar: {exc}') from exc


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('pick')
    p.add_argument('--issues', required=True)
    p.add_argument('--cached', type=int)
    p = sub.add_parser('new-body')
    p.add_argument('--lang', choices=('de', 'en'), default='de')
    p = sub.add_parser('add')
    p.add_argument('--body-file', required=True)
    p.add_argument('--text', required=True)
    for key in ('book', 'chapter', 'section', 'note', 'label', 'id', 'by', 'date'):
        p.add_argument(f'--{key}')
    p.add_argument('--pr', type=int)
    p = sub.add_parser('state')
    p.add_argument('--body-file', required=True)
    p.add_argument('entry')
    p.add_argument('new_state', choices=STATES)
    p.add_argument('--date')
    p = sub.add_parser('has')
    p.add_argument('--body-file', required=True)
    p.add_argument('entry')
    p.add_argument('--state', choices=STATES)
    p = sub.add_parser('merge')
    p.add_argument('--body-file', required=True)
    p.add_argument('--other', required=True)
    p = sub.add_parser('show')
    p.add_argument('--issues')
    p.add_argument('--unchecked', action='store_true')
    p.add_argument('--book')
    p.add_argument('--section')
    p.add_argument('--project')
    p.add_argument('--later', action='store_true')
    a = ap.parse_args(argv)
    try:
        if a.cmd == 'pick':
            print(json.dumps(pick(issue_list(_read_json(a.issues)), a.cached), ensure_ascii=False))
        elif a.cmd == 'new-body':
            print(new_body(a.lang), end='')
        elif a.cmd == 'add':
            ref = {k: getattr(a, k) for k in ('book', 'chapter', 'section', 'note')}
            ref['pr'] = a.pr
            body, entry, created = add_entry(_body(a.body_file), a.text, ref, a.id, a.by, a.label, a.date)
            print(body, end='')
            print(f'{entry["id"]} {"angelegt" if created else "schon vorhanden"}', file=sys.stderr)
        elif a.cmd == 'state':
            body, entry = set_state(_body(a.body_file), a.entry, a.new_state, a.date)
            print(body, end='')
            print(f'{entry["id"]}: {STATE_DE[entry["state"]]}', file=sys.stderr)
        elif a.cmd == 'merge':
            body, count = merge_duplicate(_body(a.body_file), _body(a.other))
            print(body, end='')
            print(f'{count} Einträge übernommen', file=sys.stderr)
        elif a.cmd == 'has':
            return 0 if has(_body(a.body_file), a.entry, a.state) else 1
        else:
            if a.unchecked:
                print(UNCHECKED)
                return 0
            if not a.issues:
                raise QueueError('--issues oder --unchecked angeben.')
            issues = issue_list(_read_json(a.issues))
            chosen = pick(issues)
            if chosen['status'] == 'none':
                print(MISSING)
                return 0
            issue = next(i for i in issues if i['number'] == chosen['issue'])
            print(format_show(issue, parse(issue.get('body')), a.book, a.section, a.project, a.later))
            if chosen['duplicates']:
                print('Hinweis: weitere Merklisten ' + ', '.join(f'#{n}' for n in chosen['duplicates'])
                      + ' gefunden; es gilt die niedrigste Nummer, die anderen bleiben unberührt.')
    except QueueError as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
