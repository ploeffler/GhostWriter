#!/usr/bin/env python3
"""Standabgleich im Arbeitsordner beim Sitzungsstart (#1820).

Eine Sitzung, die in einem Ordner beginnt, arbeitet mit dem Stand, den der Ordner beim Anlegen hatte.
Liegt der Branch inzwischen weiter, merkt das niemand: die Sitzung liest alte Dateien und schreibt
darauf. Dieses Skript ist der erste Schritt davor – gedacht für einen Hook beim Sitzungsstart und
für den Aufruf von Hand:

  git fetch origin --prune, Branch wählen, **nur vorspulen** (`git merge --ff-only`), Commit nennen.

Grenzen, bewusst benannt: nie `reset --hard`, nie Force, kein Push, kein Modellaufruf. Sind Änderungen
nicht gespeichert oder ist der Branch auseinandergelaufen, hält der Abgleich an und sagt es, statt
etwas zu überschreiben. Der Exit-Code bleibt 0: ein Hook soll die Sitzung nicht sperren; die Meldung
ist das Ergebnis.

Aufruf:
  python3 scripts/ordner_abgleich.py [ordner] [--branch buch/x] [--nur-pruefen] [--json]
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

BRANCH = re.compile(r'^[A-Za-z0-9._][A-Za-z0-9._/-]*$')
MELDUNG = {
    'aktuell': 'Stand aktuell',
    'aktualisiert': 'Stand wurde aktualisiert',
    'schmutzig': 'Abgleich angehalten: nicht gespeicherte Änderungen im Arbeitsordner',
    'divergiert': 'Abgleich angehalten: der Branch ist auseinandergelaufen',
    'voraus': 'Der Arbeitsordner ist dem entfernten Branch voraus',
    'veraltet': 'Der Stand im Arbeitsordner ist älter als der entfernte Branch',
    'keine_spur': 'Abgleich ohne Wirkung: dieser Branch liegt im Arbeitsordner nicht vor',
    'kein_repo': 'Abgleich nicht möglich: hier ist kein Git-Repository',
    'fehler': 'Abgleich fehlgeschlagen',
    'unbekannt': 'Abgleich ohne Antwort: der Stand im Arbeitsordner ist unbekannt',
}


def git(ordner, *args):
    return subprocess.run(['git', '-C', str(ordner), *args], capture_output=True, text=True)


def out(ordner, *args):
    """Erste Zeile einer Git-Abfrage, ohne Zeilenende."""
    return git(ordner, *args).stdout.strip()


def anzahl(ordner, einer, anderer):
    """Commits, die in `einer` liegen und nicht in `anderer`."""
    roh = out(ordner, 'rev-list', '--count', einer, '--not', anderer)
    return int(roh) if roh.isdigit() else 0


def stand(ordner, branch=None, merge=True):
    """Zustand des Ordners als Wörterbuch: was gilt, welcher Commit, wie viele eigene Commits."""
    ordner = Path(ordner)
    ergebnis = {'zustand': 'unbekannt', 'sha': '', 'anzahl': 0, 'meldung': '', 'branch': branch or ''}
    if git(ordner, 'rev-parse', '--git-dir').returncode != 0:
        ergebnis['zustand'] = 'kein_repo'
        return ergebnis
    if git(ordner, 'fetch', 'origin', '--prune').returncode != 0:
        ergebnis['zustand'] = 'fehler'
        ergebnis['sha'] = out(ordner, 'rev-parse', '--short', 'HEAD')
        ergebnis['meldung'] = 'Abrufen von origin fehlgeschlagen; der Ordner bleibt, wie er ist.'
        return ergebnis
    if branch:
        if not BRANCH.match(branch) or '..' in branch:
            ergebnis['zustand'] = 'fehler'
            ergebnis['meldung'] = 'Der Branch-Name enthält unerwartete Zeichen; es wird nichts ausgeführt.'
            return ergebnis
        if git(ordner, 'checkout', '-q', branch).returncode != 0:
            ergebnis['zustand'] = 'keine_spur'
            return ergebnis
    fern = out(ordner, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}')
    if not fern:
        # Rückfall: ohne gespeicherte Fernspur gilt origin/<Branch>, wenn es ihn gibt.
        name = out(ordner, 'rev-parse', '--abbrev-ref', 'HEAD')
        kandidat = 'origin/' + name
        if name and name != 'HEAD' and git(ordner, 'rev-parse', '--verify', '-q', kandidat).returncode == 0:
            fern = kandidat
        else:
            ergebnis['zustand'] = 'fehler'
            ergebnis['sha'] = out(ordner, 'rev-parse', '--short', 'HEAD')
            ergebnis['meldung'] = 'Keine Fernspur gefunden (kein Upstream und kein origin/<Branch>); der Ordner bleibt, wie er ist.'
            return ergebnis
    if out(ordner, 'status', '--porcelain'):
        ergebnis['zustand'] = 'schmutzig'
        ergebnis['sha'] = out(ordner, 'rev-parse', '--short', 'HEAD')
        return ergebnis
    if not merge:
        ergebnis['sha'] = out(ordner, 'rev-parse', '--short', 'HEAD')
        eigene = anzahl(ordner, 'HEAD', fern)
        hinter = anzahl(ordner, fern, 'HEAD')
        ergebnis['anzahl'] = eigene
        ergebnis['zustand'] = 'voraus' if eigene else ('veraltet' if hinter else 'aktuell')
        return ergebnis
    vor = out(ordner, 'rev-parse', '--short', 'HEAD')
    if git(ordner, 'merge', '--ff-only', fern).returncode != 0:
        ergebnis['zustand'] = 'divergiert'
        ergebnis['sha'] = vor
        return ergebnis
    nach = out(ordner, 'rev-parse', '--short', 'HEAD')
    eigene = anzahl(ordner, 'HEAD', fern)
    ergebnis['sha'] = nach
    if eigene:
        ergebnis['zustand'] = 'voraus'
        ergebnis['anzahl'] = eigene
    else:
        ergebnis['zustand'] = 'aktuell' if vor == nach else 'aktualisiert'
    return ergebnis


def text(ergebnis):
    """Das Ergebnis in einem Satz, ohne Pfade und ohne Rohausgabe."""
    zustand = ergebnis.get('zustand', 'unbekannt')
    kurz = ergebnis.get('sha') or ''
    stand_text = ' (' + kurz + ')' if kurz else ''
    satz = MELDUNG.get(zustand, MELDUNG['unbekannt']) + stand_text
    if zustand == 'voraus' and ergebnis.get('anzahl'):
        satz += ' (' + str(ergebnis['anzahl']) + ' eigene Commits)'
    if ergebnis.get('meldung'):
        return ergebnis['meldung']
    if zustand == 'veraltet':
        return satz + '. Mit „vorspulen“ wird der Ordner nachgezogen; von selbst ändert der Abgleich hier nichts.'
    if zustand in ('schmutzig', 'divergiert', 'voraus'):
        return satz + '. Nichts wurde überschrieben; bitte im Repository klären.'
    if zustand in ('fehler', 'unbekannt', 'kein_repo', 'keine_spur'):
        return satz + '. Der Abgleich ändert nichts von selbst.'
    return satz + '.'


def main(argv=None):
    p = argparse.ArgumentParser(description='Stand im Arbeitsordner abgleichen (nur vorspulen).')
    p.add_argument('ordner', nargs='?', default='.', type=Path)
    p.add_argument('--branch', help='Branch im Ordner wählen (sonst bleibt der ausgecheckte)')
    p.add_argument('--nur-pruefen', action='store_true', help='nur melden, nichts vorspulen')
    p.add_argument('--json', action='store_true')
    a = p.parse_args(argv)
    ergebnis = stand(a.ordner, a.branch, merge=not a.nur_pruefen)
    ergebnis['meldung'] = text(ergebnis)
    if a.json:
        print(json.dumps(ergebnis, ensure_ascii=False))
        return 0
    print('Stand im Arbeitsordner: ' + ergebnis['meldung'])
    return 0


if __name__ == '__main__':
    sys.exit(main())
