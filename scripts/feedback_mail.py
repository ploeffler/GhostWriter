#!/usr/bin/env python3
"""Feedback aus E-Mail-Stapeln aufnehmen und als Befunde ablegen (#657).

Der Kern ruft keinen Maildienst auf. Ein Chat-/Mail-Konnektor liefert einen JSON-Stapel
(oder eine einzelne Mail) an `ingest`; der Kern erkennt, ob eine Mail zu diesem Buch
gehört, entdoppelt über Nachrichten-IDs und schreibt Befunde in die Hinweiskette.
Keine vollständigen Mails und keine Adressen gelangen in das Buch-Repository.

  python3 scripts/feedback_mail.py <buch> ingest <stapel.json|-> [--date JJJJ-MM-TT] [--dry-run] [--json]
  python3 scripts/feedback_mail.py <buch> status [--json]
  python3 scripts/feedback_mail.py fingerprint <adresse>

Stapelformat:
  {"messages": [{"id": "…", "label": ["GhostWriter/Buch"], "subject": "…",
                 "to": ["name+buch@example.org"], "from": "leser@example.org",
                 "date": "2026-12-14", "text": "…",
                 "items": [{"text": "…", "quote": "…", "section": "1.2", "kind": "ton"}]}]}

`items` ist optional. Ohne `items` wird der Text in Absätze bzw. Aufzählungspunkte
zerlegt; ein Zitat in „…“ oder eine Zeile mit `>` wird zur Fundstelle. Eine Angabe
`section` (Abschnitts-ID oder „1.2“) geht der Zitat-Suche vor. Ohne Fundstelle wird
der Befund buchweit (`abschnitt: book`); ein Zitat ohne Fundstelle zählt zusätzlich
im Bericht als unklar.
"""
import argparse
import datetime
import hashlib
import json
import re
import sys
from email.utils import parseaddr
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))

INBOX = Path('editorial') / 'feedback-eingang.yml'
FORMAT = 'gwfm1'
KINDS = ('fakt', 'kontinuitaet', 'ton', 'aufbau', 'buchweit')
SEVERITIES = ('gering', 'mittel', 'wesentlich', 'blockierend')
READER_RE = re.compile(r'^[A-Za-z0-9_-]{1,20}$')
GW_RE = re.compile(r'\bGW-[A-HJ-NP-Z2-9]{4}\b')
QUOTE_RE = re.compile(r'[„“"»«]([^“”„«»]{3,500})[“”"»«]')
LIST_LINE = re.compile(r'^\s*(?:[-*•]|\d+[.)])\s+')
SIGNATURE = re.compile(r'^--\s*$')
ELLIPSIS = re.compile(r'…|\.\.\.')
BOOK = 'book'


def read_yaml(path):
    try:
        return yaml.safe_load(Path(path).read_text(encoding='utf-8')) or {}
    except (OSError, yaml.YAMLError):
        return {}


def write_yaml(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=100), encoding='utf-8')


def settings(config):
    """`feedback.mail`; ein vorhandener Block ist eingeschaltet, sofern `enabled` nicht false ist."""
    feedback = config.get('feedback') or {}
    mail = feedback.get('mail') if isinstance(feedback, dict) else None
    if not isinstance(mail, dict):
        return {}
    out = dict(mail)
    out['enabled'] = bool(out.get('enabled', True))
    return out


def normalize(text):
    return re.sub(r'\s+', ' ', str(text or '')).strip()


def normalized(text):
    return normalize(text).casefold()


def address(value):
    _, addr = parseaddr(str(value or ''))
    return (addr or str(value or '')).strip().casefold()


def addresses(message, *keys):
    out = []
    for key in keys:
        value = message.get(key)
        values = value if isinstance(value, list) else [value] if value else []
        out += [address(item) for item in values if address(item)]
    return out


def fingerprint(value):
    return 'sha256:' + hashlib.sha256(address(value).encode('utf-8')).hexdigest()


def reader_code(value):
    if '@' in str(value or ''):
        return 'unbekannt'
    code = re.sub(r'[^A-Za-z0-9_-]', '', str(value or ''))[:20]
    return code if READER_RE.fullmatch(code) else 'unbekannt'


def reader_for(message, mail):
    if message.get('reader'):
        return reader_code(message['reader'])
    readers = mail.get('readers') if isinstance(mail.get('readers'), dict) else {}
    sender = str(message.get('from') or message.get('sender') or '')
    from_addr = address(sender)
    parsed_name = parseaddr(sender)[0]
    from_name = normalize(message.get('from_name') or message.get('sender_name') or parsed_name).casefold()
    for key, code in readers.items():
        k = str(key).strip()
        if k.startswith('sha256:'):
            if k.casefold() == fingerprint(from_addr):
                return reader_code(code)
        elif '@' in k:
            if address(k) == from_addr:
                return reader_code(code)
        elif (from_name and k.casefold() == from_name) or (from_addr and k.casefold() == from_addr.casefold()):
            return reader_code(code)
    return 'unbekannt'


def checkout_ids(base):
    data = read_yaml(Path(base) / 'checkouts.yml')
    return {str(e.get('id')) for e in data.get('checkouts') or [] if isinstance(e, dict) and e.get('id')}


def message_text(message):
    for key in ('text', 'body', 'snippet', 'content'):
        value = message.get(key)
        if isinstance(value, str) and value.strip():
            return value
    return ''


def labels(message):
    value = message.get('labels') or message.get('label')
    values = value if isinstance(value, list) else [value] if value else []
    return [normalize(v) for v in values if normalize(v)]


def matches(message, config, mail, checkouts):
    """Erkennungswege: Label, Betreff, Empfänger, Checkout-Kennung. Gibt die Treffer zurück."""
    hits = []
    wanted = mail.get('label')
    wanted = wanted if isinstance(wanted, list) else [wanted] if wanted else []
    found = labels(message)
    for want in (normalize(v) for v in wanted if normalize(v)):
        if any(label == want or label.startswith(want + '/') for label in found):
            hits.append('label')
            break
    subject = normalized(message.get('subject'))
    terms = list(mail.get('subject_terms')) if isinstance(mail.get('subject_terms'), list) else []
    project = config.get('project') or {}
    terms += [project.get('title'), project.get('title_short'), project.get('working_title')]
    if any(normalized(term) and normalized(term) in subject for term in terms):
        hits.append('subject')
    recipients = {address(v) for v in mail.get('recipients') if isinstance(mail.get('recipients'), list) and address(v)}
    if recipients & set(addresses(message, 'to', 'cc')):
        hits.append('recipient')
    if any(gw in checkouts for gw in GW_RE.findall(message_text(message) + ' ' + str(message.get('subject') or ''))):
        hits.append('checkout')
    return hits


def section_index(base, config):
    """{Abschnitts-ID: (Bezeichnung, Kapitel-ID, Manuskript)} in Buchreihenfolge."""
    import checks
    out = {}
    for ci, chapter in enumerate((config.get('structure') or {}).get('chapters') or [], start=1):
        for si, section in enumerate(chapter.get('sections') or [], start=1):
            out[section['id']] = (f'{ci}.{si}', chapter.get('id'), checks.manuscript(base, config, section['id']) or '')
    for item in checks.matter(config):
        out[item['id']] = (item.get('title') or item['id'], '', checks.manuscript(base, config, item['id']) or '')
    return out


def quote_parts(quote):
    parts = [normalize(p) for p in ELLIPSIS.split(quote) if normalize(p)]
    return [p for p in parts if len(p) >= 3]


def find_section(index, quote='', explicit=''):
    """(Abschnitts-ID, Trefferzahl) über explizite Angabe oder wörtliche Zitat-Suche."""
    explicit = normalize(explicit)
    if explicit == BOOK:
        return BOOK, 1
    if explicit:
        if explicit in index:
            return explicit, 1
        for sid, (where, _, _) in index.items():
            if where == explicit:
                return sid, 1
    parts = quote_parts(quote)
    if not parts:
        return '', 0
    hits = [sid for sid, (_, _, text) in index.items() if all(p.casefold() in normalized(text) for p in parts)]
    return (hits[0], len(hits)) if hits else ('', 0)


def items_for(message):
    raw = message.get('items') or message.get('feedback')
    if isinstance(raw, dict):
        return [dict(raw)]
    if isinstance(raw, list) and raw:
        return [dict(item) for item in raw if isinstance(item, dict)]
    text = message_text(message).replace('\r\n', '\n').replace('\r', '\n')
    out = []
    for block in re.split(r'\n\s*\n', text):
        lines = [line.strip() for line in block.splitlines() if line.strip()]
        if not lines:
            continue
        kept = []
        for line in lines:
            if SIGNATURE.match(line):
                break
            if line.startswith('>'):
                out.append({'text': 'Rückmeldung zur zitierten Stelle', 'quote': line.lstrip('> ').strip()})
                continue
            kept.append(LIST_LINE.sub('', line))
        body = normalize(' '.join(kept))
        if body:
            quote = QUOTE_RE.search(body)
            out.append({'text': body, 'quote': quote.group(1) if quote else ''})
    return out


def quote_in(index, sid, quote):
    parts = quote_parts(quote)
    return bool(sid in index and parts and all(p.casefold() in normalized(index[sid][2]) for p in parts))


def finding(item, index, reader, mail_date):
    quote = normalize(item.get('quote') or item.get('alt'))
    explicit = item.get('section') or item.get('abschnitt') or ''
    sid, hits = find_section(index, quote, explicit)
    text = normalize(item.get('text') or item.get('befund')) or 'Rückmeldung zur zitierten Stelle'
    kind = item.get('kind') if item.get('kind') in KINDS else ('ton' if sid != BOOK else 'buchweit')
    severity = item.get('schweregrad') if item.get('schweregrad') in SEVERITIES else 'mittel'
    out = {'id': '', 'abschnitt': sid or BOOK, 'art': kind, 'befund': text, 'status': 'offen',
           'schweregrad': severity, 'quelle': f'leser:{reader}, mail {mail_date}',
           'gegenleser': reader, 'nenner': 1}
    found = quote_in(index, sid, quote)
    if found:
        out['alt'] = quote
    if item.get('frage'):
        out['frage'] = normalize(item['frage'])
    return out, bool(sid), bool(hits > 1 or (quote and not found))


def group(existing, new):
    """Gleicher Befund an derselben Stelle wird ein Thema mit mehreren Nennungen (#570)."""
    by_key = {(e.get('abschnitt'), normalized(e.get('befund'))): e for e in existing}
    used = [int(e['id'][2:]) for e in existing if re.fullmatch(r'b-\d+', str(e.get('id', '')))]
    nxt = max(used, default=0)
    added = []
    for item in new:
        key = (item.get('abschnitt'), normalized(item.get('befund')))
        hit = by_key.get(key)
        if hit:
            hit['nenner'] = int(hit.get('nenner') or 1) + 1
            readers = [x.strip() for x in str(hit.get('gegenleser') or '').split(',') if x.strip()]
            if item['gegenleser'] not in readers:
                readers.append(item['gegenleser'])
            hit['gegenleser'] = ', '.join(readers)
            sources = [x.strip() for x in str(hit.get('quelle') or '').split(';') if x.strip()]
            if item['quelle'] not in sources:
                sources.append(item['quelle'])
            hit['quelle'] = '; '.join(sources)
            continue
        nxt += 1
        item['id'] = f'b-{nxt:03d}'
        existing.append(item)
        by_key[key] = item
        added.append(item)
    return added


def load_messages(path):
    raw = sys.stdin.read() if str(path) == '-' else Path(path).read_text(encoding='utf-8')
    data = json.loads(raw)
    messages = data.get('messages') if isinstance(data, dict) else data
    if not isinstance(messages, list):
        raise ValueError('Stapel braucht eine Liste `messages`')
    return [m for m in messages if isinstance(m, dict)]


def report_text(counts):
    topics = f"{counts['themen']} Thema" if counts['themen'] == 1 else f"{counts['themen']} Themen"
    return (f"Feedback-Mails: {counts['neu']} neu, {counts['doppelt']} schon verarbeitet, "
            f"{counts['nicht_zugeordnet']} nicht für dieses Buch.\n"
            f"{counts['rueckmeldungen']} Rückmeldungen: {counts['zugeordnet']} zugeordnet, "
            f"{counts['buchweit']} buchweit, {counts['unklar']} unklar.\n"
            f"Befunde: {counts['befunde']} ({topics} mit mehreren Nennungen).")


def write_report(base, date, counts):
    path = Path(base) / 'editorial' / f'feedback-{date}.md'
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f'# Feedback-Mails {date}\n\n{report_text(counts)}\n', encoding='utf-8')
    return path


def ingest(base, config, messages, date=None, dry_run=False):
    base = Path(base)
    mail = settings(config)
    if not mail or not mail.get('enabled'):
        raise ValueError('feedback.mail ist nicht eingeschaltet')
    date = date or datetime.date.today().isoformat()
    try:
        datetime.date.fromisoformat(date)
    except ValueError as error:
        raise ValueError('Datum muss JJJJ-MM-TT sein') from error
    inbox = read_yaml(base / INBOX)
    inbox.setdefault('format', FORMAT)
    inbox.setdefault('messages', {})
    checkouts = checkout_ids(base)
    index = section_index(base, config)
    path = base / 'editorial' / f'feedback-{date}.yml'
    data = read_yaml(path)
    data.setdefault('befunde', [])
    counts = {'mails': len(messages), 'neu': 0, 'doppelt': 0, 'nicht_zugeordnet': 0,
              'rueckmeldungen': 0, 'zugeordnet': 0, 'buchweit': 0, 'unklar': 0,
              'befunde': 0, 'themen': 0}
    seen = set()
    for message in messages:
        mid = str(message.get('id') or message.get('message_id') or '').strip()
        if not mid:
            mid = hashlib.sha256(json.dumps(message, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()
        if mid in inbox['messages'] or mid in seen:
            counts['doppelt'] += 1
            continue
        seen.add(mid)
        hits = matches(message, config, mail, checkouts)
        if not hits:
            counts['nicht_zugeordnet'] += 1
            continue
        counts['neu'] += 1
        reader = reader_for(message, mail)
        mail_date = str(message.get('date') or date)[:10]
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', mail_date):
            mail_date = date
        raw = []
        for item in items_for(message):
            found, assigned, ambiguous = finding(item, index, reader, mail_date)
            counts['rueckmeldungen'] += 1
            counts['zugeordnet'] += int(assigned)
            counts['buchweit'] += int(not assigned)
            counts['unklar'] += int(ambiguous)
            raw.append(found)
        group(data['befunde'], raw)
        refs = []
        for item in raw:
            key = (item.get('abschnitt'), normalized(item.get('befund')))
            hit = next((e for e in data['befunde'] if (e.get('abschnitt'), normalized(e.get('befund'))) == key), None)
            if hit:
                refs.append(f'{path.name}#{hit["id"]}')
        inbox['messages'][mid] = {'verarbeitet': date, 'leser': reader, 'befunde': refs}
    counts['befunde'] = len(data['befunde'])
    counts['themen'] = sum(1 for e in data['befunde'] if int(e.get('nenner') or 1) > 1)
    if dry_run:
        return {'dry_run': True, **counts, 'report': report_text(counts)}
    if counts['neu'] or data['befunde']:
        report = write_report(base, date, counts)
        data['bericht'] = report.relative_to(base).as_posix()
        write_yaml(path, data)
    if counts['neu'] or counts['doppelt']:
        write_yaml(base / INBOX, inbox)
    return {'dry_run': False, **counts, 'befund_datei': path.relative_to(base).as_posix() if data['befunde'] else '',
            'report': report_text(counts)}


def problems(base, config):
    """Fehler und Hinweise zu `feedback.mail` und `editorial/feedback-eingang.yml`."""
    errors, hints = [], []
    feedback = config.get('feedback') or {}
    if not isinstance(feedback, dict):
        return ['ghostwriter.yml: feedback muss ein Objekt sein'], hints
    mail = feedback.get('mail')
    if mail is None:
        return errors, hints
    if not isinstance(mail, dict):
        return ['ghostwriter.yml: feedback.mail muss ein Objekt sein'], hints
    for key in ('label',):
        value = mail.get(key)
        if value is not None and not isinstance(value, (str, list)):
            errors.append(f'ghostwriter.yml: feedback.mail.{key} muss Text oder Liste sein')
    for key in ('subject_terms', 'recipients'):
        value = mail.get(key)
        if value is not None and (not isinstance(value, list)
                                  or not all(isinstance(x, str) and x.strip() for x in value)):
            errors.append(f'ghostwriter.yml: feedback.mail.{key} muss eine Liste nicht leerer Texte sein')
    readers = mail.get('readers')
    if readers is not None and not isinstance(readers, dict):
        errors.append('ghostwriter.yml: feedback.mail.readers muss ein Objekt sein')
    elif isinstance(readers, dict):
        for key, value in readers.items():
            if not READER_RE.fullmatch(str(value or '')):
                errors.append(f'ghostwriter.yml: feedback.mail.readers.{key}: Kürzel {value!r} ist ungültig')
    inbox_path = Path(base) / INBOX
    if inbox_path.is_file():
        data = read_yaml(inbox_path)
        schema = json.loads((Path(__file__).resolve().parents[1] / 'schemas' / 'feedback-inbox.schema.json')
                            .read_text(encoding='utf-8'))
        from jsonschema import Draft202012Validator, FormatChecker
        validator = Draft202012Validator(schema, format_checker=FormatChecker())
        for error in sorted(validator.iter_errors(data), key=lambda e: list(e.absolute_path)):
            where = '/'.join(map(str, error.absolute_path)) or '(Wurzel)'
            errors.append(f'{INBOX.as_posix()}: {where}: {error.message}')
    if mail.get('enabled', True) and not any(mail.get(k) for k in ('label', 'subject_terms', 'recipients')):
        hints.append('feedback.mail nutzt nur den Buchtitel im Betreff; Label, Stichworte oder '
                     'Empfänger machen die Zuordnung sicherer')
    return errors, hints


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('buch', type=Path)
    sub = parser.add_subparsers(dest='command', required=True)
    command = sub.add_parser('ingest')
    command.add_argument('datei')
    command.add_argument('--date')
    command.add_argument('--dry-run', action='store_true')
    command.add_argument('--json', action='store_true')
    command = sub.add_parser('status')
    command.add_argument('--json', action='store_true')
    command = sub.add_parser('fingerprint')
    command.add_argument('adresse')
    args = parser.parse_args(argv)
    if args.command == 'fingerprint':
        print(fingerprint(args.adresse))
        return 0
    try:
        config = yaml.safe_load((args.buch / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    except (OSError, yaml.YAMLError) as error:
        print(error, file=sys.stderr)
        return 1
    if args.command == 'status':
        data = read_yaml(args.buch / INBOX)
        result = {'format': data.get('format', FORMAT), 'messages': len(data.get('messages') or {}),
                  'datei': INBOX.as_posix() if (args.buch / INBOX).is_file() else ''}
        print(json.dumps(result, ensure_ascii=False, indent=1) if args.json else
              f"{result['messages']} verarbeitete Mails" + (f" in {result['datei']}" if result['datei'] else ''))
        return 0
    try:
        messages = load_messages(args.datei)
        result = ingest(args.buch, config, messages, args.date, args.dry_run)
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f'✗ {error}', file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=1))
    else:
        print(('✓ Trockenlauf: ' if result.get('dry_run') else '✓ ') + result['report'].replace('\n', '\n  '))
        if result.get('befund_datei'):
            print(f"  Datei: {result['befund_datei']}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
