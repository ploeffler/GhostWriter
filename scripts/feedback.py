#!/usr/bin/env python3
"""Leser-Feedback aus dem gedruckten Buch: Kennung GWF1 prüfen, auflösen und anlegen (#1073).

  python3 scripts/feedback.py <buch> check <kennung>
  python3 scripts/feedback.py <buch> resolve <kennung>
  python3 scripts/feedback.py <buch> ids sync [--auflage N]
  python3 scripts/feedback.py <buch> print [--auflage N]

Kennung: `GWF1-<ID><P>`. Die ID hat sechs Zeichen aus
`23456789ABCDEFGHJKMNPQRSTUVWXYZ` (ohne 0, 1, I, L, O), P ist eine Prüfziffer aus
demselben Alphabet. Die Prüfziffer ist die gewichtete Summe der Zeichenwerte mit
den Gewichten 10 bis 15 modulo 31; Beispiel `GWF1-K7F3Q9M`. Die Kennung gilt je
Kapitel und Auflage. Die Zuordnung steht in `feedback/kapitel-ids.yml` und wird
nie gelöscht; eine neue Auflage bekommt neue Kennungen. Teil B (#1074) setzt die
Kennung in die Fußzeile des Druckexports.
"""
import argparse
import datetime
import json
import re
import secrets
import sys
from pathlib import Path

import yaml

ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
ID_LEN = 6
PREFIX = 'GWF1'
ID_RE = re.compile(r'^[2-9A-HJKMNP-Z]{6}$')
FILE = Path('feedback') / 'kapitel-ids.yml'
WEIGHTS = tuple(range(10, 16))
# Häufige Verlesungen. Nur Vorschläge, nie automatisch übernehmen.
CONFUSABLE = {'0': 'QD', 'O': 'QD', '1': 'JT', 'I': 'JT', 'L': 'J7', 'S': '5', '5': 'S',
              'B': '8', '8': 'B', 'Z': '2', '2': 'Z', 'G': '6', '6': 'G', 'U': 'V', 'V': 'U'}


def value(char):
    return ALPHABET.index(char)


def checksum(id6):
    """Prüfziffer einer sechsstelligen ID."""
    return ALPHABET[sum(value(char) * weight for char, weight in zip(id6, WEIGHTS)) % len(ALPHABET)]


def kennung(id6):
    return f'{PREFIX}-{id6}{checksum(id6)}'


def new_id(existing=(), rng=None):
    pick = rng or secrets.choice
    while True:
        id6 = ''.join(pick(ALPHABET) for _ in range(ID_LEN))
        if id6 not in existing:
            return id6


def payload(text):
    """ID und gelesene Prüfziffer; Leerzeichen und Bindestriche werden entfernt."""
    raw = re.sub(r'[\s-]+', '', str(text or '')).upper()
    if raw.startswith(PREFIX):
        raw = raw[len(PREFIX):]
    if len(raw) != ID_LEN + 1:
        raise ValueError(f'Kennung muss {PREFIX}- und {ID_LEN + 1} Zeichen haben: {text!r}')
    return raw[:ID_LEN], raw[ID_LEN]


def corrections(id6, check_char):
    """IDs, die nach einer einzelnen Verlesung die gelesene Prüfziffer treffen."""
    out = []
    if all(char in ALPHABET for char in id6) and checksum(id6) != check_char:
        out.append(id6)
    for position, char in enumerate(id6):
        pool = CONFUSABLE.get(char, '') + ALPHABET
        for candidate in dict.fromkeys(pool):
            if candidate == char:
                continue
            trial = id6[:position] + candidate + id6[position + 1:]
            if any(char not in ALPHABET for char in trial):
                continue
            if checksum(trial) == check_char and trial not in out:
                out.append(trial)
    return out[:3]


def check(text):
    try:
        id6, check_char = payload(text)
    except ValueError as error:
        return {'ok': False, 'error': str(error), 'vorschlaege': []}
    invalid = sorted({char for char in id6 + check_char if char not in ALPHABET})
    if invalid:
        return {'ok': False, 'id': id6,
                'error': 'Zeichen nicht im Alphabet: ' + ', '.join(invalid),
                'vorschlaege': [kennung(candidate) for candidate in corrections(id6, check_char)]}
    expected = checksum(id6)
    if check_char != expected:
        return {'ok': False, 'id': id6,
                'error': f'Prüfziffer falsch: {check_char}, erwartet {expected}',
                'vorschlaege': [kennung(candidate) for candidate in corrections(id6, check_char)]}
    return {'ok': True, 'kennung': kennung(id6), 'id': id6, 'pruefziffer': check_char}


def path(base):
    return Path(base) / FILE


def load_ids(base):
    source = path(base)
    if not source.is_file():
        return {'format': 'gwf1', 'buch': '', 'ids': {}}
    data = yaml.safe_load(source.read_text(encoding='utf-8')) or {}
    data.setdefault('format', 'gwf1')
    data.setdefault('buch', '')
    data.setdefault('ids', {})
    return data


def save_ids(base, data):
    target = path(base)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')


def book_slug(config):
    project = config.get('project') or {}
    text = project.get('title_short') or project.get('working_title') or project.get('title') or ''
    return re.sub(r'[^a-z0-9]+', '-', str(text).lower()).strip('-') or 'buch'


def edition_of(config, auflage=None):
    if auflage is not None:
        return int(auflage)
    return int((config.get('project') or {}).get('current_edition') or 0) or 1


def chapters(config):
    return (config.get('structure') or {}).get('chapters') or []


def match(entries, edition, number, chapter_id):
    """Kennungseintrag einer Auflage; `kapitel_id` geht vor der Nummer."""
    for id6, entry in entries.items():
        if entry.get('auflage') != edition:
            continue
        if entry.get('kapitel_id'):
            if entry['kapitel_id'] == chapter_id:
                return id6
        elif entry.get('kapitel') == number:
            return id6
    return None


def sync(base, config, auflage=None, today=None, rng=None):
    edition = edition_of(config, auflage)
    data = load_ids(base)
    data['format'] = 'gwf1'
    data['buch'] = data.get('buch') or book_slug(config)
    entries = data.setdefault('ids', {})
    existing = set(entries)
    created = []
    for number, chapter in enumerate(chapters(config), start=1):
        chapter_id = chapter.get('id')
        if match(entries, edition, number, chapter_id):
            continue
        id6 = new_id(existing, rng)
        existing.add(id6)
        entries[id6] = {'auflage': edition, 'kapitel': number, 'kapitel_id': chapter_id,
                        'erzeugt': today or datetime.date.today().isoformat()}
        created.append({'kapitel': number, 'kapitel_id': chapter_id, 'kennung': kennung(id6)})
    save_ids(base, data)
    return {'buch': data['buch'], 'auflage': edition, 'created': created, 'ids': entries}


def rows(base, config, auflage=None):
    data = load_ids(base)
    edition = edition_of(config, auflage)
    entries = data.get('ids') or {}
    out = []
    for number, chapter in enumerate(chapters(config), start=1):
        id6 = match(entries, edition, number, chapter.get('id'))
        if id6:
            out.append({'kapitel': number, 'kapitel_id': chapter.get('id'), 'id': id6,
                        'titel': chapter.get('title') or chapter.get('id'), 'kennung': kennung(id6)})
    return edition, out


def payload_for(id6, feedback=None):
    """Inhalt des Fußzeilen-Codes (#1074): Kennung oder Link mit `{kennung}`/`{id}`."""
    code = kennung(id6)
    settings = feedback or {}
    if settings.get('modus') == 'link':
        pattern = str(settings.get('link') or '').strip()
        if not pattern:
            raise ValueError('feedback.modus ist link, feedback.link fehlt')
        if not any(token in pattern for token in ('{kennung}', '{id}')):
            raise ValueError('feedback.link braucht den Platzhalter {kennung} oder {id}')
        return pattern.replace('{kennung}', code).replace('{id}', id6)
    return code


def resolve(base, text):
    result = check(text)
    if not result['ok']:
        return result
    data = load_ids(base)
    entry = (data.get('ids') or {}).get(result['id'])
    if not entry:
        return {**result, 'ok': False,
                'error': f'Kennung {result["kennung"]} ist in diesem Buch nicht zugeordnet',
                'bekannt': len(data.get('ids') or {})}
    return {**result, 'buch': data.get('buch'), **entry}


def _schema():
    source = Path(__file__).resolve().parents[1] / 'schemas' / 'feedback.schema.json'
    return json.loads(source.read_text(encoding='utf-8'))


def problems(base, config):
    """Fehler und Hinweise zu `feedback.*` und `feedback/kapitel-ids.yml`."""
    from jsonschema import Draft202012Validator, FormatChecker

    errors, hints = [], []
    feedback = config.get('feedback') or {}
    if not isinstance(feedback, dict):
        return ['ghostwriter.yml: feedback muss ein Objekt sein'], []
    if feedback.get('modus') == 'link':
        if not feedback.get('link'):
            errors.append('ghostwriter.yml: feedback.modus ist link, feedback.link fehlt')
        elif not any(placeholder in str(feedback['link']) for placeholder in ('{kennung}', '{id}')):
            errors.append('ghostwriter.yml: feedback.link braucht den Platzhalter {kennung} oder {id}')
    source = path(base)
    if not source.is_file():
        if feedback:
            hints.append('feedback/kapitel-ids.yml fehlt; Kennungen mit `python3 scripts/feedback.py . ids sync` anlegen')
        return errors, hints
    data = load_ids(base)
    validator = Draft202012Validator(_schema(), format_checker=FormatChecker())
    for error in sorted(validator.iter_errors(data), key=lambda e: list(e.absolute_path)):
        where = '/'.join(map(str, error.absolute_path)) or '(Wurzel)'
        errors.append(f'{FILE}: {where}: {error.message}')
    if not feedback:
        hints.append('feedback/kapitel-ids.yml vorhanden, aber feedback.* fehlt in ghostwriter.yml')
    entries = data.get('ids')
    if not isinstance(entries, dict):
        return errors, hints
    known = {chapter.get('id'): number for number, chapter in enumerate(chapters(config), start=1)}
    seen = set()
    for id6, entry in entries.items():
        if not isinstance(entry, dict):
            continue
        chapter_id = entry.get('kapitel_id')
        if chapter_id:
            if chapter_id not in known:
                hints.append(f'{FILE}: {kennung(id6)} gehört zu {chapter_id}, das es nicht mehr gibt (Verlauf bleibt stehen)')
            elif entry.get('kapitel') != known[chapter_id]:
                hints.append(f'{FILE}: {kennung(id6)} gehört zu {chapter_id}, das jetzt Kapitel {known[chapter_id]} ist')
            key = (entry.get('auflage'), chapter_id)
            if key in seen:
                errors.append(f'{FILE}: Auflage {entry.get("auflage")}, Kapitel {chapter_id} hat mehrere Kennungen')
            seen.add(key)
        elif not 1 <= entry.get('kapitel', 0) <= len(chapters(config)):
            hints.append(f'{FILE}: {kennung(id6)} nennt Kapitel {entry.get("kapitel")}, das es nicht gibt')
    if data.get('buch') and data['buch'] != book_slug(config):
        hints.append(f'{FILE}: Buchkürzel „{data["buch"]}“ weicht von project.title_short ab')
    return errors, hints


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('buch', type=Path)
    sub = parser.add_subparsers(dest='command', required=True)
    for name in ('check', 'resolve'):
        command = sub.add_parser(name)
        command.add_argument('kennung')
        command.add_argument('--json', action='store_true')
    command = sub.add_parser('ids')
    command.add_argument('action', choices=['sync'])
    command.add_argument('--auflage', type=int)
    command.add_argument('--json', action='store_true')
    command = sub.add_parser('print')
    command.add_argument('--auflage', type=int)
    command.add_argument('--json', action='store_true')
    args = parser.parse_args(argv)
    base = args.buch
    try:
        config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    except (OSError, yaml.YAMLError) as error:
        print(error, file=sys.stderr)
        return 1
    if args.command in ('check', 'resolve'):
        result = check(args.kennung) if args.command == 'check' else resolve(base, args.kennung)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=1))
        elif result['ok']:
            if args.command == 'check':
                print(f'✓ {result["kennung"]} (Prüfziffer {result["pruefziffer"]})')
            else:
                print(f'✓ {result["kennung"]} → {result.get("buch") or "Buch"}, Auflage {result.get("auflage")}, '
                      f'Kapitel {result.get("kapitel")} ({result.get("kapitel_id") or "ohne ID"})')
        else:
            print(f'✗ {result["error"]}', file=sys.stderr)
            for suggestion in result.get('vorschlaege') or []:
                print(f'  Vorschlag: {suggestion}', file=sys.stderr)
        return 0 if result['ok'] else 1
    if args.command == 'ids':
        result = sync(base, config, args.auflage)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=1))
        else:
            print(f'✓ Auflage {result["auflage"]}, Buch {result["buch"]}: '
                  f'{len(result["created"])} Kennungen neu, {len(result["ids"])} gesamt')
            for row in result['created']:
                print(f'  Kapitel {row["kapitel"]}: {row["kennung"]}  {row["kapitel_id"]}')
        return 0
    edition, table = rows(base, config, args.auflage)
    if args.json:
        print(json.dumps({'auflage': edition, 'kennungen': table}, ensure_ascii=False, indent=1))
    elif not table:
        print(f'Keine Kennungen für Auflage {edition}; zuerst `ids sync --auflage {edition}`.', file=sys.stderr)
        return 1
    else:
        print(f'Auflage {edition}:')
        for row in table:
            print(f'  Kapitel {row["kapitel"]}: {row["kennung"]}  {row["titel"]}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
