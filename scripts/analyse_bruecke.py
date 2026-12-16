#!/usr/bin/env python3
"""Brücke Analyse → Prüfbericht (#1389): `analysis/<art>/run-NNN.json` in `editorial/analyse-<art>.yml` übersetzen.

Ein Analyselauf (`scripts/analyze.py`, auch eine geprüfte Chat-Rückgabe) legt Vorschläge unter
`analysis/<art>/run-NNN.json` ab; die Hinweisdurchsicht (`scripts/hinweise.py`) liest dagegen nur Befunddateien
`editorial/<bericht>.yml` nach `schemas/findings.schema.json`. Dieses Werkzeug übersetzt das eine ins andere und
schreibt nichts weiter: Lauf, Manuskript und Durchsicht bleiben unberührt.

  python3 scripts/analyse_bruecke.py <buch> --art language [--run run-003] [--out PFAD] [--trocken]

Je Befund: `abschnitt` (Abschnitts-ID zum `where` des Laufs), `art` (Befundart zum Analysebefund), `befund` (Text
des Laufs), `alt` (wörtliche Fundstelle, nur wenn sie im Manuskript genau einmal steht; sonst `absatz` als
Zusammenhang), `frage`, `schweregrad`,
`muster` (Analysebefund für die Gruppenentscheidung, #570), `status: offen` und `quelle`
(`analysis/<art>/run-NNN.json#<Nummer>`). Die Analyseart steht damit in `quelle` und im Dateinamen; ein eigenes
Feld braucht es nicht, weil das Schema keines zulässt. `bericht` nennt den Laufbericht `analysis/<art>/run-NNN.md`.

Die Datei je Analyseart bleibt bestehen: bekannte Befunde behalten `id` und `status` (auch `erledigt` und
`entschieden`), neue kommen mit der nächsten freien Nummer dazu. Offene Befunde, die der Lauf im selben Umfang
nicht mehr meldet, fallen weg; Befunde außerhalb des Umfangs und entschiedene bleiben stehen. Derselbe Lauf
zweimal übersetzt ändert die Datei deshalb nicht. Vor dem Schreiben wird der Bericht gegen das Schema geprüft.
"""
import argparse
import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import checks  # noqa: E402
from render_view import load, matter_items  # noqa: E402

SCHEMA = ROOT / 'schemas' / 'findings.schema.json'
BOOK = 'book'

# Analysebefund (`kind` im Lauf) → Befundart und Schweregrad der Durchsicht. Ohne Eintrag wird der Befund
# übergangen und gemeldet, nie geraten.
KIND_MAP = {
    'spelling': ('rechtschreibung', 'mittel'), 'grammar': ('grammatik', 'mittel'),
    'punctuation': ('zeichensetzung', 'mittel'), 'typography': ('zeichensetzung', 'gering'),
    'ai_pattern': ('sprache', 'gering'), 'filler': ('sprache', 'gering'),
    'long_sentence': ('satzbau', 'gering'), 'same_start': ('satzbau', 'gering'),
    'repetition': ('wiederholung', 'gering'),
    'no_conflict': ('aufbau', 'gering'), 'no_goal': ('aufbau', 'gering'), 'no_obstacle': ('aufbau', 'gering'),
    'flat_tension': ('aufbau', 'gering'), 'reflection_only': ('aufbau', 'gering'),
    'no_scene_change': ('aufbau', 'gering'), 'slow_pace': ('aufbau', 'gering'), 'fast_pace': ('aufbau', 'gering'),
    'long_sentences': ('satzbau', 'gering'),
}
FRAGE = {
    'rechtschreibung': 'Welche Schreibweise gilt hier?',
    'grammatik': 'Wie lautet die Stelle grammatisch richtig?',
    'zeichensetzung': 'Wie soll die Zeichensetzung hier lauten?',
    'wiederholung': 'Soll die Wiederholung ersetzt oder gestrichen werden?',
    'satzbau': 'Soll der Satz kürzer oder anders gebaut werden?',
    'sprache': 'Soll diese Stelle anders formuliert werden?',
    'aufbau': 'Soll Aufbau, Tempo oder Spannung hier geändert werden?',
}


def run_file(base, art, run_id=None):
    """Laufdatei der Art; ohne `--run` der neueste Lauf."""
    folder = Path(base) / 'analysis' / art
    if not folder.is_dir():
        raise SystemExit(f'Keine Analyse der Art „{art}“: {folder} fehlt. Erst einen Lauf starten '
                         f'(scripts/analyze.py <buch> run --kind {art}).')
    if run_id:
        path = folder / f'{run_id}.json'
        if not path.is_file():
            raise SystemExit(f'Lauf {run_id} fehlt: {path}')
        return path
    found = [p for p in folder.glob('run-[0-9]*.json') if re.fullmatch(r'run-\d+', p.stem)]
    if not found:
        raise SystemExit(f'Kein Lauf in {folder}; erst einen Lauf starten.')
    return max(found, key=lambda p: int(p.stem.split('-')[1]))


def read_run(path):
    data = json.loads(Path(path).read_text(encoding='utf-8'))
    if not isinstance(data, dict) or not isinstance(data.get('items'), list):
        raise SystemExit(f'{path}: kein Analyselauf (Feld „items“ fehlt).')
    return data


def section_index(config):
    """`where` des Laufs → (Abschnitts-ID, Rang): „1.2“ für Abschnitte, Titel und ID für Vor-/Nachspann, `book`."""
    out = {}
    for ci, ch in enumerate(config['structure']['chapters'], start=1):
        for si, section in enumerate(ch['sections'], start=1):
            out[f'{ci}.{si}'] = (section['id'], ci * 100 + si)
    for n, (_, item) in enumerate(matter_items(config), start=1):
        for name in (str(item.get('title') or ''), item['id']):
            if name:
                out[name] = (item['id'], 10000 + n)
    out[BOOK] = (BOOK, 20000)
    return out


def place(where, index):
    """Abschnitt zum `where` des Laufs; überlange Abschnitte tragen `--part-NNNN` (#652)."""
    return index.get(re.sub(r'--part-\d+$', '', str(where or '').strip()))


def verbatim(text, quote):
    """Wörtliche Stelle im Manuskript zum Zitat des Laufs: genau ein Treffer, sonst ''.

    Das Zitat prüft der Lauf ohne Rücksicht auf Leerraum; für `alt` in der Befunddatei muss es im Manuskript
    genau einmal stehen, sonst nimmt `hinweise.py collect` den Befund nicht auf."""
    wanted = ' '.join(str(quote or '').split())
    if not wanted or not text:
        return ''
    rx = re.compile(r'\s+'.join(re.escape(word) for word in wanted.split(' ')))
    hits = [m.group() for m in rx.finditer(text)]
    return hits[0] if len(hits) == 1 and text.count(hits[0]) == 1 else ''


def paragraph_of(text, quote):
    """Absatznummer (1-basiert, durch Leerzeilen getrennt) der Stelle, an der das Zitat beginnt, oder None.

    Für Befunde ohne eindeutige Fundstelle gibt die Durchsicht so den Absatz als Zusammenhang (#473); gesucht wird
    der längste Anfang des Zitats, der noch wörtlich im Manuskript steht."""
    words = ' '.join(str(quote or '').split()).split(' ')
    for n in range(len(words), 0, -1):
        m = re.compile(r'\s+'.join(re.escape(word) for word in words[:n])).search(text)
        if m:
            return sum(1 for sep in re.finditer(r'\n\s*\n', text) if sep.end() <= m.start()) + 1
    return None


def key(finding):
    return (finding['abschnitt'], finding['art'], finding['befund'])


def findings(base, config, data, art, run_id):
    """Befunde des Laufs als (Rang, Eintrag) und die übergangenen Angaben mit Grund."""
    index = section_index(config)
    texts, out, skipped = {}, [], []
    for n, item in enumerate(data.get('items') or [], start=1):
        item = item if isinstance(item, dict) else {}
        kind, text = str(item.get('kind') or ''), ' '.join(str(item.get('text') or '').split())
        hit = place(item.get('where'), index)
        if not hit:
            skipped.append(f'#{n}: Abschnitt „{item.get("where")}“ unbekannt')
            continue
        if kind not in KIND_MAP:
            skipped.append(f'#{n}: Analysebefund „{kind}“ ohne Befundart')
            continue
        if not text:
            skipped.append(f'#{n}: ohne Beschreibung')
            continue
        sid, rank = hit
        if sid not in texts:
            texts[sid] = checks.manuscript(base, config, sid) or ''
        art_of, severity = KIND_MAP[kind]
        entry = {'abschnitt': sid, 'art': art_of, 'befund': text, 'frage': FRAGE[art_of],
                 'schweregrad': severity, 'muster': kind.replace('_', '-'), 'status': 'offen',
                 'quelle': f'analysis/{art}/{run_id}.json#{n}'}
        alt = verbatim(texts[sid], item.get('quote'))
        if alt:
            entry['alt'] = alt
        else:
            number = paragraph_of(texts[sid], item.get('quote'))
            if number:
                entry['absatz'] = number
        out.append((rank, entry))
    return out, skipped


def covered(config, scope):
    """Abschnitte, die ein Lauf im Umfang `scope` abdeckt: ganzes Buch, Kapitel (Nummer oder ID) oder Abschnitt."""
    scope = str(scope or 'book').strip()
    sections = [(ci, s) for ci, ch in enumerate(config['structure']['chapters'], start=1) for s in ch['sections']]
    if scope in ('', 'book', 'buch'):
        return {s['id'] for _, s in sections} | {item['id'] for _, item in matter_items(config)}
    for ci, ch in enumerate(config['structure']['chapters'], start=1):
        if scope in (ch['id'], str(ci)):
            return {s['id'] for s in ch['sections']}
    for _, section in sections:
        if scope == section['id']:
            return {section['id']}
    for _, item in matter_items(config):
        if scope in (item['id'], str(item.get('title') or '')):
            return {item['id']}
    return set()


def merge(config, old, new, scope):
    """Alte Einträge behalten `id` und `status`; offene Befunde im Umfang des Laufs, die er nicht mehr meldet,
    fallen weg. → (Einträge mit Rang, Zählung)"""
    index = section_index(config)
    known, stats = {}, {'neu': 0, 'bekannt': 0, 'weggefallen': 0, 'stehen_gelassen': 0, 'doppelt': 0}
    for entry in old.get('befunde') or []:
        known.setdefault(key(entry), entry)
    within, out = covered(config, scope), []
    seen = set()
    for rank, entry in new:
        if key(entry) in seen:
            stats['doppelt'] += 1
            continue
        seen.add(key(entry))
        before = known.pop(key(entry), None)
        if before:
            stats['bekannt'] += 1
            entry = dict(entry, id=before['id'])
            for field in ('status', 'neu', 'richtung'):
                if before.get(field) is not None:
                    entry[field] = before[field]
        else:
            stats['neu'] += 1
        out.append((rank, entry))
    for entry in known.values():
        if entry['abschnitt'] in within and entry.get('status', 'offen') == 'offen':
            stats['weggefallen'] += 1
            continue
        stats['stehen_gelassen'] += 1
        rank = place(entry['abschnitt'], index) or place(BOOK, index)
        out.append((rank[1], entry))
    used = [int(e['id'][2:]) for _, e in out if re.fullmatch(r'b-\d{3,}', str(e.get('id') or ''))]
    n = max(used, default=0)
    for _, entry in out:
        if not re.fullmatch(r'b-\d{3,}', str(entry.get('id') or '')):
            n += 1
            entry['id'] = f'b-{n:03d}'
    out.sort(key=lambda pair: (pair[0], int(pair[1]['id'][2:])))
    return [entry for _, entry in out], stats


def validate(data):
    """Schema und eindeutige IDs prüfen; bei einem Fehler wird nichts geschrieben."""
    from jsonschema import Draft202012Validator
    schema = json.loads(SCHEMA.read_text(encoding='utf-8'))
    errors = [f'{".".join(map(str, e.absolute_path)) or "(Wurzel)"}: {e.message}'
              for e in Draft202012Validator(schema).iter_errors(data)]
    ids = [f['id'] for f in data.get('befunde') or []]
    errors += [f'ID doppelt: {i}' for i in sorted({i for i in ids if ids.count(i) > 1})]
    if errors:
        raise SystemExit('Prüfbericht nicht geschrieben: ' + '; '.join(errors))


def build(base, config, art, run_id=None, target=None):
    """Befunddatei aus einem Lauf bauen, ohne zu schreiben. → (Pfad, Daten, Zusammenfassung)"""
    path = run_file(base, art, run_id)
    data = read_run(path)
    run_id = path.stem
    new, skipped = findings(base, config, data, art, run_id)
    target = Path(target) if target else Path(base) / 'editorial' / f'analyse-{art}.yml'
    old = (yaml.safe_load(target.read_text(encoding='utf-8')) or {}) if target.is_file() else {}
    entries, stats = merge(config, old, new, data.get('scope'))
    report = {'bericht': f'analysis/{art}/{run_id}.md', 'befunde': entries}
    validate(report)
    sections = {e['abschnitt'] for e in entries}
    stats.update({'lauf': f'{path.parent.name}/{run_id}',
                  'befunde': len(entries), 'abschnitte': len(sections),
                  'ohne_fundstelle': sum(1 for e in entries if not e.get('alt')),
                  'uebergangen': skipped, 'pfad': target})
    return target, report, stats


def summary_text(stats):
    lines = [f'Lauf {stats["lauf"]}: {stats["neu"]} neue Befunde, {stats["bekannt"]} bekannt',
             f'{stats["befunde"]} Befunde in {stats["abschnitte"]} Abschnitten, davon {stats["ohne_fundstelle"]} '
             'ohne wörtliche Fundstelle (Autorenentscheidung)']
    if stats['doppelt']:
        lines.append(f'{stats["doppelt"]} doppelte Angaben im Lauf nur einmal übernommen')
    if stats['weggefallen']:
        lines.append(f'{stats["weggefallen"]} offene Befunde gemeldet der Lauf nicht mehr, aus dem Bericht entfernt')
    if stats['stehen_gelassen']:
        lines.append(f'{stats["stehen_gelassen"]} Befunde außerhalb des Umfangs oder schon entschieden bleiben stehen')
    if stats['uebergangen']:
        lines.append('Übergangen: ' + '; '.join(stats['uebergangen']))
    return lines


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('project', help='Buch (Ordner mit ghostwriter.yml)')
    ap.add_argument('--art', required=True, help='Analyseart, z. B. language oder tension (Ordner unter analysis/)')
    ap.add_argument('--run', help='Lauf, z. B. run-003 (Vorgabe: neuester Lauf der Art)')
    ap.add_argument('--out', help='Ziel (Vorgabe: editorial/analyse-<art>.yml)')
    ap.add_argument('--trocken', action='store_true', help='nur zeigen, nichts schreiben')
    a = ap.parse_args(argv)
    base = Path(a.project)
    if not (base / 'ghostwriter.yml').is_file():
        raise SystemExit(f'{base}: keine ghostwriter.yml, das ist kein Buch.')
    _, config = load(base)
    out = (base / a.out if not Path(a.out).is_absolute() else Path(a.out)) if a.out else None
    target, report, stats = build(base, config, a.art, a.run, out)
    for line in summary_text(stats):
        print(line)
    if a.trocken:
        print(f'Nichts geschrieben (--trocken). Ziel wäre {target}.')
        return 0
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(yaml.safe_dump(report, allow_unicode=True, sort_keys=False, width=1000), encoding='utf-8')
    print(f'Geschrieben: {target.relative_to(base) if target.is_relative_to(base) else target}. '
          'Die Hinweisdurchsicht liest ihn mit scripts/hinweise.py collect.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
