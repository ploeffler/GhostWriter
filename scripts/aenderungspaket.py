#!/usr/bin/env python3
"""Änderungspaket-Action (#599): PR für einen Push auf ghostwriter/<buch-branch> anlegen.

Die Action läuft im Buch-Repository. Sie prüft, ob zum Arbeits-Branch schon ein offener Pull Request mit Ziel
Buch-Branch besteht, und legt sonst „GhostWriter: offene Änderungen“ an. Clients ohne eigenes PR-Werkzeug können so
ihren Push abschließen; der PR wird nie selbst gemergt.

Aufruf (im Workflow, nach actions/checkout):
  python scripts/aenderungspaket.py --book buch/mein-buch --work ghostwriter/buch/mein-buch

Nur lesende Abfragen und ein PR-Anlegen über die GitHub-API (`gh`). Kein Push, kein Merge, keine Dateiänderung.
"""
import argparse
import json
import os
import re
import subprocess
import sys

WORK_PREFIX = 'ghostwriter/'
TITLE = 'GhostWriter: offene Änderungen'
BODY = 'Offene Änderungen aus GhostWriter. Übernommen wird erst nach Bestätigung.'


class PaketError(ValueError):
    """Ungültige Eingabe; der Workflow soll den Lauf mit Fehler beenden."""


def book_from_work(work):
    """`ghostwriter/buch/x` → `buch/x`; Sitzungssicherungen `ghostwriter/chat/…` sind kein Buch."""
    work = (work or '').strip()
    if not work.startswith(WORK_PREFIX) or work == WORK_PREFIX:
        raise PaketError(f'Arbeits-Branch muss mit {WORK_PREFIX} beginnen: {work!r}.')
    book = work[len(WORK_PREFIX):]
    if (book.startswith('chat/') or not re.fullmatch(r'[A-Za-z0-9._/-]+', book)
            or any(part in ('', '.', '..') for part in book.split('/'))):
        raise PaketError(f'Kein Buch-Arbeits-Branch: {work!r}.')
    return book


def needs_pull_request(open_pulls, ahead_by):
    """Nur anlegen, wenn kein offener PR besteht und der Arbeits-Branch Commits voraus hat."""
    try:
        return int(open_pulls) == 0 and int(ahead_by) > 0
    except (TypeError, ValueError):
        return False


def pull_payload(book, work, title=TITLE, body=BODY):
    return {'base': book, 'head': work, 'title': title, 'body': body}


def _gh(args):
    try:
        run = subprocess.run(['gh', *args], capture_output=True, text=True)
    except OSError:
        return None
    if run.returncode:
        return None
    try:
        return json.loads(run.stdout)
    except ValueError:
        return run.stdout.strip() or None


def _repository(value):
    repo = (value or os.environ.get('GITHUB_REPOSITORY') or '').strip()
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo):
        raise PaketError('Repository fehlt (GITHUB_REPOSITORY oder --repository).')
    return repo


def run(book, work, repository=None, title=TITLE, body=BODY):
    """Gibt (status, text) zurück: created, existing, unchanged, warning. `warning` ist kein Abbruch."""
    repository = _repository(repository)
    book = (book or '').strip()
    if not book or book != book_from_work(work):
        raise PaketError('Buch-Branch passt nicht zum Arbeits-Branch.')
    owner = repository.split('/', 1)[0]
    query = f'repos/{repository}/pulls?state=open&head={owner}:{work}&base={book}'
    open_pulls = _gh(['api', query])
    if open_pulls is None:
        return 'warning', 'Offene Pull Requests konnten nicht geprüft werden. Der Arbeits-Branch bleibt gespeichert.'
    if isinstance(open_pulls, list) and open_pulls:
        return 'existing', f'Änderungspaket vorhanden: {work}'
    compare = _gh(['api', f'repos/{repository}/compare/{book}...{work}'])
    if not isinstance(compare, dict) or compare.get('ahead_by') is None:
        return 'warning', 'Änderungen konnten nicht verglichen werden. Der Arbeits-Branch bleibt gespeichert.'
    if not needs_pull_request(len(open_pulls) if isinstance(open_pulls, list) else 0, compare['ahead_by']):
        return 'unchanged', f'Keine Änderungen auf {work}.'
    payload = pull_payload(book, work, title, body)
    created = _gh(['api', '-X', 'POST', f'repos/{repository}/pulls',
                   '-f', f'base={payload["base"]}', '-f', f'head={payload["head"]}',
                   '-f', f'title={payload["title"]}', '-f', f'body={payload["body"]}'])
    if not isinstance(created, dict) or not created.get('html_url'):
        return 'warning', ('Änderungspaket konnte nicht angelegt werden. Einstellung „Allow GitHub Actions to create '
                           'and approve pull requests“ prüfen oder den Pull Request im Chat anlegen lassen.')
    return 'created', f'Änderungspaket: {created["html_url"]}'


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--book', required=True, help='Buch-Branch, z. B. buch/mein-buch')
    ap.add_argument('--work', required=True, help='Arbeits-Branch, z. B. ghostwriter/buch/mein-buch')
    ap.add_argument('--repository', help='owner/repo (Standard: GITHUB_REPOSITORY)')
    ap.add_argument('--title', default=TITLE)
    ap.add_argument('--body', default=BODY)
    args = ap.parse_args(argv)
    try:
        status, text = run(args.book, args.work, args.repository, args.title, args.body)
    except PaketError as exc:
        print(f'Fehler: {exc}', file=sys.stderr)
        return 2
    prefix = '::warning::' if status == 'warning' else ''
    print(prefix + text)
    return 0


if __name__ == '__main__':
    sys.exit(main())
