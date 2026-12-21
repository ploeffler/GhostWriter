#!/usr/bin/env python3
"""Steht die veröffentlichte Website wirklich da? (#925)

Mit `public.site_repo` schiebt `site.yml` die Seite nach `gh-pages` des Seiten-Repos;
GitHub Pages baut dort danach asynchron. Dieses Skript holt die Adresse, bis sie
antwortet, und vergleicht den Stand mit `site-status.json`, das `build_site.py`
mitveröffentlicht. Damit ist belegt, dass die Adresse **diesen** Lauf zeigt und
nicht einen alten Stand.

    python scripts/site_probe.py --url https://owner.github.io/seite/
    python scripts/site_probe.py --url ... --repo owner/seite --timeout 120 --pause 10
    python scripts/site_probe.py --url ... --dry-run     nur die Adresse abrufen, kein Vergleich

Rückgabewert: 0 = Seite antwortet und zeigt diesen Stand, 1 = antwortet (noch) nicht
oder zeigt einen anderen Stand, 2 = Aufruffehler. Gibt nie einen Schlüssel aus.
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request


def fetch(url, opener=urllib.request.urlopen, timeout=20):
    """Status und Rumpf einer Adresse; Fehler des Netzes reicht der Aufrufer weiter."""
    req = urllib.request.Request(url, headers={'User-Agent': 'GhostWriter site_probe'})
    with opener(req, timeout=timeout) as r:
        return (r.status if hasattr(r, 'status') else r.getcode()), r.read()


def check(url, repo='', dry_run=False, opener=urllib.request.urlopen):
    """Ein Versuch: (ok, Meldung). Prüft die Startseite und `site-status.json`."""
    base = url if url.endswith('/') else url + '/'
    try:
        code, body = fetch(base, opener=opener)
    except urllib.error.HTTPError as e:
        return False, f'Adresse antwortet mit HTTP {e.code}.'
    except (OSError, ValueError) as e:
        return False, f'Adresse antwortet nicht ({type(e).__name__}).'
    if code != 200 or b'<html' not in body.lower():
        return False, f'Adresse antwortet mit HTTP {code}, liefert aber keine Seite.'
    if dry_run:
        return True, 'Adresse antwortet mit einer Seite (ohne Vergleich, --dry-run).'
    try:
        _, raw = fetch(base + 'site-status.json', opener=opener)
        stand = json.loads(raw.decode('utf-8'))
    except urllib.error.HTTPError as e:
        return False, f'Seite antwortet, aber site-status.json fehlt (HTTP {e.code}): dort liegt ein anderer Stand.'
    except (OSError, ValueError):
        return False, 'Seite antwortet, aber site-status.json fehlt oder ist unlesbar: dort liegt ein anderer Stand.'
    if stand.get('publish') is not True:
        return False, (f'Seite antwortet, meldet aber publish={stand.get("publish")}: '
                       'sie ist nicht als veröffentlicht gebaut.')
    if repo and (stand.get('site_repo') or '') != repo:
        return False, (f'Seite antwortet, gehört aber zu {stand.get("site_repo") or "keinem Seiten-Repo"} '
                       f'statt zu {repo}.')
    return True, (f'Seite antwortet und zeigt diesen Stand '
                  f'({len(stand.get("books") or [])} Buch/Bücher im Regal).')


def wait(url, repo='', timeout=0, pause=10, dry_run=False, sleep=time.sleep, probe=check):
    """Versuche bis `timeout` Sekunden; ohne Angabe genau ein Versuch."""
    deadline = time.monotonic() + max(timeout, 0)
    attempts = 0
    while True:
        attempts += 1
        ok, message = probe(url, repo, dry_run)
        if ok:
            return True, message
        if time.monotonic() >= deadline:
            if timeout:
                message += (f' Nach {attempts} Versuchen in {int(timeout)} s noch nicht bereit: '
                            'Pages baut vermutlich noch; später erneut prüfen.')
            return False, message
        sleep(pause)


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--url', required=True, help='Adresse der veröffentlichten Seite')
    ap.add_argument('--repo', default='', help='erwartetes Seiten-Repo owner/name')
    ap.add_argument('--timeout', type=int, default=0, help='Sekunden warten, bis die Seite antwortet (0 = einmal)')
    ap.add_argument('--pause', type=int, default=10, help='Sekunden zwischen zwei Versuchen')
    ap.add_argument('--dry-run', action='store_true', help='nur die Adresse abrufen, keinen Stand vergleichen')
    a = ap.parse_args(argv[1:])
    if not a.url.startswith(('http://', 'https://')):
        print(f'✗ --url braucht http:// oder https:// (nicht: {a.url})', file=sys.stderr)
        return 2
    ok, message = wait(a.url, repo=a.repo, timeout=a.timeout, pause=a.pause, dry_run=a.dry_run, probe=check)
    print(f'{"✓" if ok else "ⓘ"} {message}', file=sys.stdout if ok else sys.stderr)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv))
