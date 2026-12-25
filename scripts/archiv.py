#!/usr/bin/env python3
"""Buch archivieren und wiederherstellen (#761).

  python3 scripts/archiv.py <repo-ordner> anzeigen <buch>
  python3 scripts/archiv.py <repo-ordner> archivieren <buch> --confirm "<Titel>" [--repo owner/name] [--ohne-sicherung] [--serie] [--trockenlauf]
  python3 scripts/archiv.py <repo-ordner> wiederherstellen <buch> [--serie <ser-id>] [--repo owner/name] [--trockenlauf]

Ein archiviertes Buch verschwindet aus dem Regal, bleibt aber wiederherstellbar: Buch-Branch und Arbeits-Branch
wandern nach `archiv/…` (`archiv/buch/<slug>`, `archiv/ghostwriter/buch/<slug>`). Auflagen, Tags und Releases
bleiben unverändert, gelöscht wird nichts – endgültiges Löschen bleibt beim Eigentümer in GitHub.

`anzeigen` nennt vor dem Archivieren, was dazugehört: offenes Änderungspaket, wartende Aufträge, Band einer Serie,
Auflagen, Sicherungen und ausgecheckte Bereiche. `archivieren` verlangt den Titel als Bestätigung, sichert vorher
das Repository (sofern nicht `--ohne-sicherung`) und benennt die Branches über die GitHub-API um; `--serie` trägt
den Band zusätzlich aus seinen Serien aus (die Änderung wird nur im Arbeitsordner geschrieben, Commit und Push
nennt das Skript). `wiederherstellen` macht die Namen rückgängig und prüft vorher, ob der Name frei ist.

Ohne `GITHUB_TOKEN` (bzw. `GH_TOKEN`) und `--repo` ändert das Skript nichts und nennt die Schritte zum Selbsttun.
"""
import argparse
import datetime
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import library
import series

ROOT = Path(__file__).resolve().parent.parent
API = 'https://api.github.com'


def git(base, *args, check=True):
    r = subprocess.run(['git', '-C', str(base), *args], capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(f'git {args[0]}: {(r.stderr or r.stdout).strip()[:300]}')
    return r


def token():
    return os.environ.get('GITHUB_TOKEN') or os.environ.get('GH_TOKEN') or ''


def api(repo, path, data=None, method='POST'):
    """GitHub-API aufrufen; 404 gibt None zurück, alles andere bricht mit der Meldung ab."""
    secret = token()
    if not secret:
        raise RuntimeError('Ohne GITHUB_TOKEN (bzw. GH_TOKEN) lässt sich kein Branch umbenennen.')
    body = json.dumps(data).encode('utf-8') if data is not None else None
    req = urllib.request.Request(f'{API}/repos/{repo}{path}', data=body, method=method,
                                 headers={'Authorization': f'Bearer {secret}', 'Accept': 'application/vnd.github+json',
                                          'Content-Type': 'application/json', 'User-Agent': 'GhostWriter'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode('utf-8') or 'null')
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        detail = exc.read().decode('utf-8', 'replace')[:300]
        raise RuntimeError(f'GitHub-API {path}: {exc.code} {detail}') from None


def rename_branch(repo, old, new):
    """Branch über die API umbenennen (Historie, Tags und offene PRs bleiben)."""
    path = f'/branches/{urllib.parse.quote(old, safe="")}/rename'
    out = api(repo, path, {'new_name': new})
    if out is None:
        raise RuntimeError(f'Branch {old} nicht gefunden')
    return out


def branch_exists(repo, name):
    return api(repo, f'/branches/{urllib.parse.quote(name, safe="")}', method='GET') is not None


def find(data, ref):
    """Buch aus der Bibliothek zu Branch, Slug oder Titel; archivierte Bücher eingeschlossen."""
    ref = (ref or '').strip()
    for kind in ('books', 'archived'):
        for entry in data.get(kind) or []:
            names = {entry['branch'], entry.get('archived_branch', ''), entry.get('slug', ''), entry.get('title', ''),
                     entry.get('title_short', '')}
            if ref in {n for n in names if n}:
                entry = dict(entry)
                entry['archived'] = kind == 'archived'
                return entry
    raise SystemExit(f'Buch „{ref}“ nicht im Regal gefunden')


def checks(base, entry, data=None):
    """Was am Buch hängt, bevor es archiviert wird (#761)."""
    manifest = library.load_manifest()
    branch, work = entry['branch'], entry['work_branch']
    status = {}
    try:
        import jobs
        status = jobs.remote_status(base, 'origin/')
    except Exception:   # noqa: BLE001 – ohne lesbare Warteschlange keine Zahlen
        status = {}
    waiting = status.get(branch) or {}
    in_series = []
    for sid, s in sorted(series.load_all(base).items()):
        if branch in series.volumes(s):
            in_series.append({'id': sid, 'title': s.get('title') or '', 'position': series.volumes(s).index(branch) + 1})
    backups = [s for s in (data or {}).get('sessions') or [] if s.get('book_branch') == branch]
    return {'branch': branch, 'work_branch': work,
            'open_pulls': (entry.get('open_pulls') or {}).get('total', 0),
            'pending': entry.get('pending', 0),
            'jobs_waiting': waiting.get('waiting', 0) + waiting.get('waiting_budget', 0),
            'series': in_series, 'editions': entry.get('editions') or [],
            'checkouts': entry.get('checkouts') or [], 'backups': backups,
            'archived': bool(entry.get('archived')),
            'archived_branch': library.archive_branch(branch, manifest),
            'archived_work_branch': library.archive_branch(work, manifest),
            'archive_taken': bool(git(base, 'rev-parse', '-q', '--verify',
                                      f'refs/remotes/origin/{library.archive_branch(branch, manifest)}',
                                      check=False).stdout.strip())}


def check_text(c):
    lines = [f'Buch: {c["branch"]} (Arbeits-Branch {c["work_branch"]})']
    lines.append(f'- offene Änderungen: {c["pending"]} Commit(s) auf dem Arbeits-Branch')
    lines.append(f'- offene Änderungspakete: {c["open_pulls"]}')
    lines.append(f'- wartende Aufträge: {c["jobs_waiting"]}'
                 + (' (laufen nach dem Archivieren nicht mehr; die Auftragsdateien bleiben im Branch erhalten)'
                    if c['jobs_waiting'] else ''))
    if c['series']:
        lines.append('- Band in Serie: ' + ', '.join(f'{s["id"]} (Band {s["position"]})' for s in c['series']))
    else:
        lines.append('- Band in Serie: nein')
    lines.append(f'- Auflagen: {len(c["editions"])} (bleiben unverändert erhalten)')
    if c['checkouts']:
        lines.append(f'- ausgecheckte Bereiche: {len(c["checkouts"])} (bleiben gesperrt)')
    if c['backups']:
        lines.append(f'- Gesprächssicherungen: {len(c["backups"])}')
    if c['open_pulls']:
        lines.append('- offenes Änderungspaket wird mitarchiviert; der Pull Request bleibt offen')
    if c['archive_taken'] and not c['archived']:
        lines.append(f'- ⚠️ {c["archived_branch"]} gibt es schon; erst den alten Archiv-Branch umbenennen')
    if c['archived']:
        lines += ['Endgültig löschen bleibt beim Eigentümer in GitHub; das Skript löscht nichts. Dort zu löschen:',
                  f'  - Branches {c["archived_branch"]} und {c["archived_work_branch"]}',
                  '  - offene Pull Requests des Buchs (Liste im Repository)']
        lines += [f'  - Auflage {e.get("number")}: Tag {e.get("tag")} samt Release und Auflagen-Branch'
                  for e in c['editions']]
    return '\n'.join(lines)


def backup_path(base, entry, out=None):
    return Path(out) if out else Path(base).parent / (
        f'{entry["slug"] or library.slug(entry["branch"])}-{datetime.date.today().isoformat()}.zip')


def backup(base, entry, repo, out=None):
    """Gesamtsicherung vor dem Archivieren (#489); ohne Netzzugriff, also ohne GitHub-Einstellungen."""
    import sicherung
    out = backup_path(base, entry, out)
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        sicherung.erstellen(Path(base), out, repo=repo, github=False)
    except Exception as exc:   # noqa: BLE001 – ohne Sicherung wird nicht archiviert
        raise SystemExit(f'Sicherung fehlgeschlagen ({exc}). Erst die Ursache beheben oder ausdrücklich mit '
                         '--ohne-sicherung archivieren. Nichts geändert.') from None
    return out


def series_commit(base, ids):
    """Serienänderung liegt im Arbeitsordner; Commit und Push nennt das Skript, es pusht nicht selbst."""
    return ('git add series && git commit -m "Buch archiviert (Serie)" -m "GhostWriter-Aktion: book.archive" '
            '&& git push origin HEAD')


def archive(base, entry, confirm, repo='', with_backup=True, with_series=False, dry_run=False, backup_file=None,
            data=None):
    manifest = library.load_manifest()
    title = entry.get('title') or entry.get('title_short') or ''
    if (confirm or '').strip() != title.strip():
        raise SystemExit(f'Bestätigung fehlt: --confirm "{title}" (Titel des Buchs) erforderlich; nichts geändert.')
    default = library.default_branch(base)
    if entry['branch'] == default:
        raise SystemExit('Das Einzelbuch auf dem Standard-Branch lässt sich nicht archivieren; '
                         'dafür einen Buch-Branch anlegen (bibliothek.new) oder den Branch in GitHub sichern.')
    c = checks(base, entry, data)
    if c['archive_taken'] and not c['archived']:
        raise SystemExit(f'{c["archived_branch"]} gibt es schon; erst den alten Archiv-Branch umbenennen. Nichts geändert.')
    steps = [f'{entry["branch"]} → {c["archived_branch"]}', f'{entry["work_branch"]} → {c["archived_work_branch"]}']
    lines = [check_text(c)]
    if with_backup:
        lines.append('- Sicherung: ' + str(backup_path(base, entry, backup_file)))
    if dry_run:
        return '\n'.join(lines + ['Trockenlauf, nichts geändert. Geplant:'] + [f'  {s}' for s in steps]) + '\n'
    if not repo:
        raise SystemExit('Ohne --repo owner/name wird nichts umbenannt. Offene Schritte:\n  '
                         + '\n  '.join(steps))
    if with_backup:
        out = backup(base, entry, repo, backup_file)
        lines.append(f'✓ Sicherung: {out}')
    for old, new in ((entry['branch'], c['archived_branch']), (entry['work_branch'], c['archived_work_branch'])):
        try:
            rename_branch(repo, old, new)
        except RuntimeError as exc:
            if old == entry['work_branch'] and 'nicht gefunden' in str(exc):
                lines.append(f'· Arbeits-Branch {old} fehlt, nichts umzubenennen')
                continue
            raise SystemExit(f'{exc}\nBereits umbenannt: '
                             + (c['archived_branch'] if old != entry['branch'] else 'nichts')) from None
        lines.append(f'✓ {old} → {new}')
    lines.append('✓ Auflagen, Tags und Releases unverändert; gelöscht wurde nichts')
    if with_series and c['series']:
        for s in c['series']:
            series.remove(base, s['id'], entry['branch'])
            lines.append(f'✓ aus Serie {s["id"]} ausgetragen (noch nicht committet)')
        lines.append('Zum Speichern im Arbeitsordner: ' + series_commit(base, [s['id'] for s in c['series']]))
    elif c['series']:
        lines.append('· Band einer Serie: austragen mit --serie oder von Hand: '
                     + ', '.join(f'series.py remove {s["id"]} {entry["branch"]}' for s in c['series']))
    return '\n'.join(lines) + '\n'


def restore(base, entry, repo='', ser='', dry_run=False):
    if not entry.get('archived'):
        raise SystemExit(f'{entry["branch"]} ist nicht archiviert; nichts geändert.')
    manifest = library.load_manifest()
    old_book, old_work = entry['archived_branch'], library.archive_branch(entry['work_branch'], manifest)
    lines = [f'Archiviert: {old_book} (Arbeits-Branch {old_work})']
    if dry_run:
        return '\n'.join(lines + [f'Trockenlauf, nichts geändert. Geplant: {old_book} → {entry["branch"]}']) + '\n'
    if not repo:
        raise SystemExit(f'Ohne --repo owner/name wird nichts umbenannt. Offener Schritt: {old_book} → {entry["branch"]}')
    if branch_exists(repo, entry['branch']):
        raise SystemExit(f'Der Name {entry["branch"]} ist wieder belegt; erst den anderen Branch umbenennen oder löschen.')
    rename_branch(repo, old_book, entry['branch'])
    lines.append(f'✓ {old_book} → {entry["branch"]}')
    if branch_exists(repo, old_work):
        rename_branch(repo, old_work, entry['work_branch'])
        lines.append(f'✓ {old_work} → {entry["work_branch"]}')
    if ser:
        series.add(base, ser, entry['branch'])
        lines.append(f'✓ wieder als Band in Serie {ser} eingetragen (noch nicht committet)')
        lines.append('Zum Speichern im Arbeitsordner: ' + series_commit(base, [ser]))
    return '\n'.join(lines) + '\n'


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('project', type=Path)
    sub = ap.add_subparsers(dest='cmd', required=True)
    a = sub.add_parser('anzeigen')
    a.add_argument('book')
    b = sub.add_parser('archivieren')
    b.add_argument('book')
    b.add_argument('--confirm', default='')
    b.add_argument('--repo', default='')
    b.add_argument('--ohne-sicherung', action='store_true')
    b.add_argument('--sicherung', default='', help='Zieldatei der Sicherung (Standard: neben dem Repository)')
    b.add_argument('--serie', action='store_true')
    b.add_argument('--trockenlauf', action='store_true')
    c = sub.add_parser('wiederherstellen')
    c.add_argument('book')
    c.add_argument('--repo', default='')
    c.add_argument('--serie', default='')
    c.add_argument('--trockenlauf', action='store_true')
    args = ap.parse_args(argv)
    base = args.project.resolve()
    data = library.build_library('refs/remotes/origin', base, library.load_manifest())
    entry = find(data, args.book)
    if args.cmd == 'anzeigen':
        out = check_text(checks(base, entry, data)) + '\n'
    elif args.cmd == 'archivieren':
        out = archive(base, entry, args.confirm, args.repo, not args.ohne_sicherung, args.serie, args.trockenlauf,
                      args.sicherung or None, data)
    else:
        out = restore(base, entry, args.repo, args.serie, args.trockenlauf)
    sys.stdout.write(out)


if __name__ == '__main__':
    main()
