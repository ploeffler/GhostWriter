#!/usr/bin/env python3
"""KI-Kennzeichnung als Labels aus den Commit-Zeilen (#1828, Q526).

Die Web-App schreibt bei Änderungen am Buchtext zwei Zeilen in die Commit-Nachricht
(Q514): `KI: <modell>` und bei KI-Arbeit zusätzlich `KI-Art: <art>`. Diese Action liest
die Nachrichten aller Commits eines Pull Requests, setzt daraus die Labels `ki:<modell>`
und `ki-art:<art>` und legt fehlende Labels im Repository an. Veraltete `ki:*`- und
`ki-art:*`-Labels werden entfernt, damit die Labels den aktuellen Commits entsprechen.

Aufruf:
  python scripts/ki_labels.py --repo owner/repo --pr 123 --apply
  python scripts/ki_labels.py --messages commits.json          # nur auswerten, ohne Netz

Modellnamen: kleingeschrieben, `a-z`, `0-9`, Punkt und Bindestrich; `keine` für eine
Handänderung, `unbekannt`, wenn das Modell nicht bekannt ist. Arten: `korrektur`,
`sprache`, `inhalt`, `bild`; bei mehreren Arten in einem Commit gilt die weitestgehende.
Ungültige oder unbekannte Angaben werden ignoriert, nicht geraten. Keine Secrets, keine
Buchtexte; die Action liest nur Commit-Nachrichten und Labels.
"""
import argparse
import base64
import json
import re
import subprocess
from pathlib import Path
from urllib.parse import quote

MODEL_PREFIX = 'ki:'
ART_PREFIX = 'ki-art:'
ARTS = ('korrektur', 'sprache', 'inhalt', 'bild')
ART_RANK = {'korrektur': 1, 'sprache': 2, 'inhalt': 3, 'bild': 4}
MODEL_RE = re.compile(r'^[a-z0-9][a-z0-9.-]{0,39}$')
KI_RE = re.compile(r'^\s*KI:\s*(\S.*?)\s*$', re.I)
ART_RE = re.compile(r'^\s*KI-Art:\s*(\S.*?)\s*$', re.I)
PREFIXES = (MODEL_PREFIX, ART_PREFIX)
ART_COLOR = {'korrektur': 'fbca04', 'sprache': '1d76db', 'inhalt': 'd93f0b', 'bild': '5319e7'}
MODEL_COLOR = {'keine': 'cccccc', 'unbekannt': 'bfdadc'}


def _parts(value):
    return [p.strip().lower() for p in re.split(r'[,;]\s*', value) if p.strip()]


def parse_message(message):
    """(Modelle, Arten) aus einer Commit-Nachricht; je Commit zählt die weitestgehende Art."""
    models, arts = set(), []
    for line in str(message or '').splitlines():
        m = KI_RE.match(line)
        if m:
            models.update(x for x in _parts(m.group(1)) if MODEL_RE.match(x))
            continue
        m = ART_RE.match(line)
        if m:
            arts += [x for x in _parts(m.group(1)) if x in ARTS]
    return models, ({max(arts, key=lambda a: ART_RANK[a])} if arts else set())


def derive(messages):
    """{'models': [...], 'arts': [...]} aus allen Commit-Nachrichten eines Pull Requests."""
    models, arts = set(), set()
    for message in messages:
        m, a = parse_message(message)
        models |= m
        arts |= a
    return {'models': sorted(models), 'arts': sorted(arts)}


def label_name(kind, value):
    return (MODEL_PREFIX if kind == 'model' else ART_PREFIX) + value


def label_meta(name):
    """(Farbe, Beschreibung) für ein neues Label."""
    if name.startswith(MODEL_PREFIX):
        model = name[len(MODEL_PREFIX):]
        return MODEL_COLOR.get(model, '0e8a16'), f'KI-Modell: {model}'[:100]
    art = name[len(ART_PREFIX):]
    return ART_COLOR.get(art, 'ededed'), f'KI-Art: {art}'[:100]


def plan(repo_labels, pr_labels, wanted):
    """Was zu tun ist: fehlende Labels anlegen, fehlende am PR ergänzen, veraltete entfernen."""
    repo_labels, pr_labels = set(repo_labels), set(pr_labels)
    wanted = set(wanted)
    stale = {x for x in pr_labels if x.startswith(PREFIXES) and x not in wanted}
    return {'create': sorted(wanted - repo_labels),
            'add': sorted(wanted - pr_labels),
            'remove': sorted(stale)}


def _gh(args, stdin=None):
    run = subprocess.run(['gh'] + args, input=stdin, capture_output=True, text=True)
    if run.returncode:
        raise SystemExit(f'gh {" ".join(args)}: {run.stderr.strip()[:300]}')
    return run.stdout


def fetch_messages(repo, pr):
    out = _gh(['api', f'repos/{repo}/pulls/{pr}/commits', '--paginate', '--jq', '.[].commit.message | @base64'])
    return [base64.b64decode(line).decode('utf-8') for line in out.splitlines() if line.strip()]


def fetch_labels(repo, pr=None):
    path = f'repos/{repo}/labels?per_page=100' if pr is None else f'repos/{repo}/issues/{pr}/labels?per_page=100'
    return [line for line in _gh(['api', path, '--paginate', '--jq', '.[].name']).splitlines() if line]


def create_label(repo, name):
    color, description = label_meta(name)
    _gh(['api', '-X', 'POST', f'repos/{repo}/labels', '-f', f'name={name}', '-f', f'color={color}',
         '-f', f'description={description}'])


def add_label(repo, pr, name):
    _gh(['api', '-X', 'POST', f'repos/{repo}/issues/{pr}/labels', '-f', f'labels[]={name}'])


def remove_label(repo, pr, name):
    _gh(['api', '-X', 'DELETE', f'repos/{repo}/issues/{pr}/labels/{quote(name, safe="")}'])


def apply(repo, pr):
    wanted = derive(fetch_messages(repo, pr))
    names = [label_name('model', m) for m in wanted['models']] + [label_name('art', a) for a in wanted['arts']]
    todo = plan(fetch_labels(repo), fetch_labels(repo, pr), names)
    for name in todo['create']:
        create_label(repo, name)
    for name in todo['add']:
        add_label(repo, pr, name)
    for name in todo['remove']:
        remove_label(repo, pr, name)
    print(f'KI-Labels: {len(todo["create"])} angelegt, {len(todo["add"])} gesetzt, '
          f'{len(todo["remove"])} entfernt' + (f' ({", ".join(names)})' if names else ''))
    return todo


def main(argv=None):
    ap = argparse.ArgumentParser(description='KI-Labels aus Commit-Zeilen setzen (#1828).')
    ap.add_argument('--repo', help='owner/repo')
    ap.add_argument('--pr', type=int, help='Pull-Request-Nummer')
    ap.add_argument('--apply', action='store_true', help='Labels wirklich setzen (sonst nur ausgeben)')
    ap.add_argument('--messages', help='JSON-Datei mit Commit-Nachrichten; wertet nur aus, ohne Netz')
    a = ap.parse_args(argv)
    if a.messages:
        messages = json.loads(Path(a.messages).read_text(encoding='utf-8'))
        if not isinstance(messages, list):
            raise SystemExit('--messages braucht eine JSON-Liste von Nachrichten')
        print(json.dumps(derive(messages), ensure_ascii=False, indent=2))
        return 0
    if not a.repo or not a.pr:
        ap.error('--repo und --pr sind nötig (oder --messages)')
    if not a.apply:
        wanted = derive(fetch_messages(a.repo, a.pr))
        names = [label_name('model', m) for m in wanted['models']] + [label_name('art', x) for x in wanted['arts']]
        print(json.dumps(plan(fetch_labels(a.repo), fetch_labels(a.repo, a.pr), names), ensure_ascii=False, indent=2))
        return 0
    apply(a.repo, a.pr)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
