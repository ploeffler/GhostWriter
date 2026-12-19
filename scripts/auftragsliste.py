#!/usr/bin/env python3
"""Auftragsliste als Daten (#1397, Q405): liest, prüft und schreibt `queue.yml`.

Die Queue ist heute eine Tabelle im Issue #806. Hier liegt dieselbe Liste als Datei: je Arbeitszeile ein
Eintrag mit Nummer, Issue, Auftrag, Spur, Aufwand, Dateien, Abhängigkeiten, Welle, Abnahme und Zustand.
„Erledigt“ ist damit ein Zustand der Zeile und kein Vermerk, den jemand vergessen kann.

Diese Datei liest nur; die Live-Queue bleibt der Issue-Text, bis der Umbau ausdrücklich freigegeben ist
(#1397, Schritt 2). `import` wandelt einen Issue-Text in Daten um und bleibt ohne `--write` ein Probelauf.

  python scripts/auftragsliste.py check [--file queue.yml]
  python scripts/auftragsliste.py list [--file queue.yml] [--state open] [--track D] [--json]
  python scripts/auftragsliste.py next [--file queue.yml]
  python scripts/auftragsliste.py import --md issue-806.md [--out queue.yml] [--print] [--write]

Der Name ist bewusst nicht `queue.py`: `scripts/` steht in mehreren Skripten an erster Stelle in `sys.path`,
und ein `scripts/queue.py` würde dort das Standardmodul `queue` verdecken; `concurrent.futures` bricht dann mit
`AttributeError: module 'queue' has no attribute 'SimpleQueue'` ab.

Nicht zu verwechseln mit `scripts/queue_view.py` (Hintergrund-Aufträge eines Buchs aus `scripts/jobs.py`).
"""
import argparse
import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = ROOT / 'schemas' / 'queue.schema.json'
DEFAULT_FILE = ROOT / 'queue.yml'

STATES = ('open', 'done', 'cancelled')
STATE_TEXT = {'open': 'offen', 'done': 'erledigt', 'cancelled': 'abgebrochen'}

# Spaltennamen der Queue-Tabellen im Issue, über die Zeit unterschiedlich benannt.
COLUMNS = {
    'id': ('Nr', 'Q'),
    'issue': ('Issue',),
    'title': ('Auftrag', 'Ziel', 'Ziel in einem Satz'),
    'track': ('Spur',),
    'effort': ('Stufe, Aufwand', 'Stufe'),
    'files': ('Dateien',),
    'depends_on': ('Hängt ab von',),
    'parallel': ('Parallel', 'Parallel / Bearbeiter'),
    'wave': ('Welle',),
    'acceptance': ('Abnahme',),
    'handover': ('Übergabe',),
    'status': ('Stand',),
}
ORDER = ('id', 'issue', 'title', 'track', 'effort', 'files', 'depends_on', 'parallel', 'wave',
         'acceptance', 'state', 'status_text', 'pr', 'owner', 'note', 'handover')
PARTIAL_WORDS = ('offen', 'angelegt', 'nicht freigegeben', 'in arbeit', 'wartet', 'bereit', 'bei zeit',
                 'stufe 1 erledigt', 'teilweise')


class QueueError(Exception):
    """Fehler in der Auftragsliste, immer mit einem Satz, der sagt, was zu tun ist."""


def validate(data, schema=None):
    """Prüft die Daten gegen das Schema und gibt eine Liste deutscher Probleme zurück."""
    try:
        from jsonschema import Draft202012Validator
    except ImportError:
        raise QueueError('Für die Prüfung fehlt das Paket jsonschema; `pip install -r requirements-dev.txt` hilft.')
    if schema is None:
        schema = json.loads(SCHEMA_PATH.read_text(encoding='utf-8'))
    validator = Draft202012Validator(schema)
    problems = []
    for error in sorted(validator.iter_errors(data), key=lambda e: [str(p) for p in e.path]):
        where = '.'.join(str(p) for p in error.path) or 'Datei'
        problems.append(f'{where}: {error.message}')
    return problems


def load(path=DEFAULT_FILE):
    """Liest und prüft eine Auftragsliste; ein Verstoß gegen das Schema ist ein Fehler, keine Warnung."""
    path = Path(path)
    if not path.exists():
        raise QueueError(f'Auftragsliste fehlt: {path}')
    try:
        data = yaml.safe_load(path.read_text(encoding='utf-8'))
    except yaml.YAMLError as error:
        raise QueueError(f'{path} ist kein gültiges YAML: {error}')
    if not isinstance(data, dict):
        raise QueueError(f'{path} enthält keine Auftragsliste (oberste Ebene muss ein Objekt sein).')
    problems = validate(data)
    if problems:
        raise QueueError(f'{path} passt nicht zum Schema:\n' + '\n'.join(f'  - {p}' for p in problems))
    return data


def items(data, state=None, track=None, wave=None):
    """Zeilen der Liste, gefiltert nach Zustand, Spur und Welle."""
    rows = data.get('queue') or []
    if state:
        rows = [r for r in rows if r.get('state') == state]
    if track:
        rows = [r for r in rows if str(r.get('track') or '').upper() == track.upper()]
    if wave:
        rows = [r for r in rows if str(r.get('wave') or '').upper() == wave.upper()]
    return rows


def find(data, qid):
    for row in data.get('queue') or []:
        if row.get('id') == qid:
            return row
    return None


def next_item(data):
    """Erste offene Zeile, deren Abhängigkeiten fertig sind; dazu die unbekannten Abhängigkeiten."""
    rows = data.get('queue') or []
    known = {r['id'] for r in rows}
    done = {r['id'] for r in rows if r.get('state') == 'done'}
    for row in rows:
        if row.get('state') != 'open':
            continue
        deps = row.get('depends_on') or []
        if all(dep in done for dep in deps if dep in known):
            return row, [dep for dep in deps if dep not in known]
    return None, []


def clean(text):
    text = str(text or '').replace('**', '')
    return re.sub(r'\s+', ' ', text).strip()


def state_of(status):
    """Zustand aus dem bisherigen Stand-Text: erledigt, offen oder abgebrochen."""
    text = clean(status).lower()
    if not text or text in ('–', '-', '—'):
        return 'open'
    if any(word in text for word in ('abgebrochen', 'zurückgezogen', 'verworfen', 'entfällt')):
        return 'cancelled'
    if 'nicht erledigt' in text:
        return 'open'
    done = 'erledigt' in text or 'gemergt' in text or '✅' in text
    if done and not any(word in text for word in PARTIAL_WORDS):
        return 'done'
    return 'open'


def _cells(line):
    line = line.strip()
    if not line.startswith('|') or not line.endswith('|'):
        return None
    return [cell.strip() for cell in line.strip('|').split('|')]


def _is_separator(cells):
    return bool(cells) and all(re.fullmatch(r':?-{3,}:?', cell or '') for cell in cells)


def _column(name):
    name = clean(name).lower()
    for key, names in COLUMNS.items():
        if name in (alias.lower() for alias in names):
            return key
    return None


def _value(cells, columns, key):
    index = columns.get(key)
    if index is None or index >= len(cells):
        return ''
    return clean(cells[index])


def _row(cells, columns, width, lineno, problems):
    qid = _value(cells, columns, 'id').upper()
    if not re.fullmatch(r'Q\d+', qid):
        return None
    if len(cells) > width:
        problems.append(f'Zeile {lineno}: {qid} hat mehr Zellen als die Tabelle Spalten (ein „|“ im Text?)')
    title = _value(cells, columns, 'title') or qid
    if title == qid:
        problems.append(f'Zeile {lineno}: {qid} hat keinen Auftrag')
    match = re.search(r'#(\d+)', _value(cells, columns, 'issue')) or re.match(r'#(\d+)', title)
    depends_raw = _value(cells, columns, 'depends_on')
    depends = sorted(set(re.findall(r'Q\d+', depends_raw)), key=lambda q: int(q[1:]))
    rest = clean(re.sub(r'[;,+/&]', ' ', re.sub(r'Q\d+', ' ', depends_raw)).replace(' und ', ' '))
    rest = clean(re.sub(r'^[–\-—]\s*', '', rest))
    if rest in ('', '–', '-', '—'):
        rest = ''
    status = _value(cells, columns, 'status')
    track = _value(cells, columns, 'track')
    track = re.sub(r'^Spur\s+', '', track)
    pr = re.search(r'PR\s*#(\d+)|pull/(\d+)', status)
    item = {
        'id': qid,
        'issue': int(match.group(1)) if match else None,
        'title': title,
        'track': track,
        'effort': _value(cells, columns, 'effort'),
        'files': _value(cells, columns, 'files'),
        'depends_on': depends,
        'parallel': _value(cells, columns, 'parallel'),
        'wave': _value(cells, columns, 'wave'),
        'acceptance': _value(cells, columns, 'acceptance'),
        'state': state_of(status),
        'status_text': status,
        'pr': int(pr.group(1) or pr.group(2)) if pr else None,
        'note': f'Hängt ab von: {rest}' if rest else '',
        'handover': _value(cells, columns, 'handover'),
    }
    return {key: item[key] for key in ORDER if item.get(key) not in ('', None, [])}


def parse_issue(text):
    """Wandelt die Queue-Tabellen eines Issue-Textes in Zeilen um: (Zeilen, Probleme, übersprungene Zeilen)."""
    rows, problems, skipped = [], [], 0
    seen = {}
    lines = text.splitlines()
    index = 0
    while index < len(lines) - 1:
        header = _cells(lines[index])
        if header and _is_separator(_cells(lines[index + 1]) or []):
            columns = {key: pos for pos, name in enumerate(header) if (key := _column(name))}
            index += 2
            while index < len(lines) and _cells(lines[index]) is not None:
                cells = _cells(lines[index])
                lineno = index + 1
                row = _row(cells, columns, len(header), lineno, problems) if 'id' in columns else None
                if row is None:
                    skipped += 1
                elif row['id'] in seen:
                    problems.append(f'Zeile {lineno}: {row["id"]} steht doppelt (zuerst Zeile {seen[row["id"]]}); '
                                    'die spätere Zeile wird nicht übernommen')
                else:
                    seen[row['id']] = lineno
                    rows.append(row)
                index += 1
            continue
        index += 1
    rows.sort(key=lambda r: int(r['id'][1:]))
    return rows, problems, skipped


def render(rows, source=None, updated=None):
    """Die Zeilen als YAML-Text in der Feldreihenfolge des Schemas."""
    data = {'version': 1}
    if source:
        data['source'] = source
    if updated:
        data['updated'] = updated
    data['queue'] = rows
    return yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=200)


def summary(data):
    """Zählung je Zustand, für `check` und den Probelauf."""
    rows = data.get('queue') or []
    counts = {state: len(items(data, state=state)) for state in STATES}
    parts = ', '.join(f'{STATE_TEXT[state]} {counts[state]}' for state in STATES)
    return f'{len(rows)} Zeilen ({parts})'


def _print_list(rows, as_json):
    if as_json:
        print(json.dumps(rows, ensure_ascii=False, indent=2))
        return
    if not rows:
        print('Keine Zeile passt.')
        return
    for row in rows:
        issue = f'#{row["issue"]}' if row.get('issue') else 'ohne Issue'
        track = f'Spur {row["track"]}' if row.get('track') else ''
        wave = row.get('wave') or ''
        state = STATE_TEXT.get(row.get('state'), row.get('state'))
        extra = ' · '.join(part for part in (issue, track, wave, state) if part)
        print(f'{row["id"]}  {row["title"]}  [{extra}]')


def cmd_check(args):
    data = load(args.file)
    print(f'{args.file}: {summary(data)}')
    return 0


def cmd_list(args):
    data = load(args.file)
    _print_list(items(data, state=args.state, track=args.track, wave=args.wave), args.json)
    return 0


def cmd_next(args):
    data = load(args.file)
    row, unknown = next_item(data)
    if row is None:
        print('Keine offene Zeile ohne offene Abhängigkeit.')
        return 0
    _print_list([row], False)
    if row.get('acceptance'):
        print(f'Abnahme: {row["acceptance"]}')
    if unknown:
        print('Nicht in der Liste, deshalb als erfüllt gezählt: ' + ', '.join(unknown))
    return 0


def cmd_import(args):
    path = Path(args.md)
    if not path.exists():
        raise QueueError(f'Issue-Text fehlt: {path}')
    rows, problems, skipped = parse_issue(path.read_text(encoding='utf-8'))
    if not rows:
        raise QueueError(f'{path} enthält keine Queue-Tabelle mit einer Spalte „Nr“ oder „Q“.')
    text = render(rows, source=args.source or f'{path.name} (Probelauf)', updated=args.updated)
    data = yaml.safe_load(text)
    schema_problems = validate(data)
    print(f'{path}: {len(rows)} Q-Zeilen, {skipped} andere Tabellenzeilen übersprungen')
    print(f'Zustand: {summary(data)}')
    if problems or schema_problems:
        print(f'Probleme ({len(problems) + len(schema_problems)}):')
        for problem in problems + schema_problems:
            print(f'  - {problem}')
    else:
        print('Probleme: keine')
    if args.print:
        print(text)
    if not args.write:
        print('Trockenlauf: nichts geschrieben (mit --write schreiben).')
        return 0
    if problems or schema_problems:
        raise QueueError('Nicht geschrieben: zuerst die gemeldeten Probleme beheben.')
    Path(args.out).write_text(text, encoding='utf-8')
    print(f'Geschrieben: {args.out}')
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description='Auftragsliste als Daten lesen und prüfen (#1397).')
    sub = parser.add_subparsers(dest='command', required=True)
    for name, func, text in (('check', cmd_check, 'Datei prüfen und zählen'),
                             ('list', cmd_list, 'Zeilen auflisten'),
                             ('next', cmd_next, 'nächste freie Zeile zeigen'),
                             ('import', cmd_import, 'Issue-Text in Daten umwandeln (Probelauf)')):
        part = sub.add_parser(name, help=text)
        part.set_defaults(func=func)
        if name == 'import':
            part.add_argument('--md', required=True, help='Datei mit dem Issue-Text')
            part.add_argument('--out', default=str(DEFAULT_FILE), help='Ziel der Daten (Standard: queue.yml)')
            part.add_argument('--write', action='store_true', help='schreiben; ohne diesen Schalter bleibt es ein Probelauf')
            part.add_argument('--print', dest='print', action='store_true', help='YAML zusätzlich ausgeben')
            part.add_argument('--source', help='Herkunft, die in die Datei geschrieben wird')
            part.add_argument('--updated', help='Datum JJJJ-MM-TT, das in die Datei geschrieben wird')
        else:
            part.add_argument('--file', default=str(DEFAULT_FILE), help='Auftragsliste (Standard: queue.yml)')
            if name == 'list':
                part.add_argument('--state', choices=STATES, help='nur dieser Zustand')
                part.add_argument('--track', help='nur diese Spur, etwa D')
                part.add_argument('--wave', help='nur diese Welle, etwa W3')
                part.add_argument('--json', action='store_true', help='als JSON ausgeben')
    args = parser.parse_args(argv)
    try:
        return args.func(args)
    except QueueError as error:
        print(f'Fehler: {error}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
