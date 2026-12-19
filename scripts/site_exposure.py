"""Öffentliches Repository, verborgener Buchtext: prüfen und warnen (#925, Q406).

Die Website zeigt nur Bücher mit `public.show: true` und je nach `public.content` nur freigegebene
Abschnitte. Das Repository selbst bleibt vollständig lesbar, sobald es öffentlich ist: Entwürfe,
frühere Fassungen und Bücher ohne Freigabe stehen dann auf GitHub. Dieses Skript prüft nur; es ändert
nichts, veröffentlicht nichts und nennt keinen Manuskripttext.

    python3 scripts/site_exposure.py --repo owner/name
    python3 scripts/site_exposure.py --public --json --root /pfad/zur/bibliothek

Sichtbarkeit: `--public`/`--private` setzen sie fest (für Proben und ohne Netz). Sonst fragt das
Skript `GET /repos/{owner}/{name}` (Token aus `GITHUB_TOKEN` oder `GH_TOKEN`, ohne Token nur
öffentliche Repositories). Bleibt sie unbekannt, warnt es nicht.

Rückgabewert: 0 = nichts zu beanstanden, 1 = Warnungen.
"""
import argparse
import json
import os
import re
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import assemble  # noqa: E402
import build_site  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MODES = build_site.CONTENT_MODES
REASONS = {
    'nicht-veroeffentlicht': 'nicht veröffentlicht (public.show fehlt)',
    'nur-eintrag': 'nur als Eintrag ohne Text (public.content: listing)',
    'nur-leseprobe': 'nur als Leseprobe (public.content: excerpt)',
    'nicht-freigegeben': 'in nicht freigegebenen Abschnitten',
}
TEXT_MODES = ('approved', 'draft', 'edition', 'excerpt')


def repo_private(name, timeout=20):
    """Sichtbarkeit über die GitHub-API: True (privat), False (öffentlich), None (unbekannt)."""
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', str(name or '')):
        return None
    token = os.environ.get('GITHUB_TOKEN') or os.environ.get('GH_TOKEN')
    headers = {'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    req = urllib.request.Request(f'https://api.github.com/repos/{name}', headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = json.loads(r.read() or b'{}')
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return None
    return bool(data['private']) if isinstance(data, dict) and 'private' in data else None


def word_count(text):
    return len(text.split())


def counts(base, config, mode):
    """(Wörter im Branch, davon auf der Website sichtbar) – dieselben Regeln wie build_site.book_model."""
    total = shown = 0
    for ci, chapter in enumerate((config.get('structure') or {}).get('chapters') or [], start=1):
        for section in chapter.get('sections') or []:
            explicit = section.get('public') if isinstance(section.get('public'), bool) else chapter.get('public')
            try:
                head, _, _, manuscript = assemble.section_file(base, section)
            except (OSError, yaml.YAMLError, AttributeError):
                continue
            if not manuscript.strip():
                continue
            n = word_count(manuscript)
            total += n
            if mode not in TEXT_MODES or explicit is False:
                continue
            if mode == 'draft':
                shown += n
            elif mode == 'excerpt' and ci > 1:
                continue
            else:
                approved = assemble.section_approved(base, section, head, manuscript)
                if approved or (explicit is True and mode == 'approved'):
                    shown += n
    return total, shown


def book_finding(entry):
    base, config = assemble.load(entry['dir'])
    pub = build_site.public_block(config)
    project = config.get('project') or {}
    mode = pub.get('content') if pub.get('content') in MODES else 'approved'
    if pub.get('show') is not True:
        mode, reason = 'listing', 'nicht-veroeffentlicht'   # nichts davon zeigt die Website
    elif mode == 'listing':
        reason = 'nur-eintrag'
    elif mode == 'draft':
        reason = None
    elif mode == 'excerpt':
        reason = 'nur-leseprobe'
    else:
        reason = 'nicht-freigegeben'
    total, shown = counts(base, config, mode)
    exposed = max(total - shown, 0)
    return {'branch': entry['branch'] or '(Standard-Branch)', 'slug': entry['slug'],
            'title': project.get('title') or project.get('working_title') or entry['slug'],
            'words': total, 'published': shown, 'exposed': exposed, 'reason': reason if exposed else None}


def examine(root, namespace='refs/heads', repo=None, private=None):
    """Bericht über alle Bücher der Bibliothek; `private` vorab gesetzt, sonst über die API ermittelt."""
    root = Path(root).resolve()
    if private is None and repo:
        private = repo_private(repo)
    with tempfile.TemporaryDirectory(prefix='gw-exposure-') as work:
        _, entries = build_site.discover(root, namespace, work)
        books = [book_finding(e) for e in entries]
    findings = [b for b in books if b['exposed'] and b['reason']]
    return {'repo': repo or '', 'root': str(root), 'private': private, 'public': private is False,
            'books': books, 'findings': findings}


def number(n):
    return f'{n:,}'.replace(',', '.')


def lines(report):
    """Meldung in Alltagssprache; nennt Branch, Titel und Wörter, nie Text."""
    out = []
    if not report['books']:
        return ['· Kein Buch gefunden: kein Buch-Branch und kein Buch im Standard-Branch.']
    if report['private'] is None:
        return ['· Sichtbarkeit des Repositories unbekannt; keine Warnung. Mit --public oder --private festlegen.']
    if report['private']:
        return [f'✓ Repository privat: Buchtext bleibt privat ({len(report["books"])} Bücher geprüft).']
    if not report['findings']:
        return [f'✓ Öffentliches Repository ohne verborgenen Buchtext ({len(report["books"])} Bücher geprüft).']
    out.append('⚠ Öffentliches Repository: nicht veröffentlichter Buchtext ist auf GitHub lesbar (#925).')
    for b in report['findings']:
        out.append(f'  - {b["branch"]} ({b["title"]}): {number(b["words"])} Wörter, davon '
                   f'{number(b["published"])} auf der Website – {REASONS[b["reason"]]}')
    out.append('Hinweis: Ein privates Buch gehört in eine private Bibliothek; der geplante Weg für „private '
               'Bücher, öffentliche Seite“ ist ein eigenes Seiten-Repository (#925, Variante C).')
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description='Öffentliches Repository mit nicht veröffentlichtem Buchtext prüfen (#925).')
    ap.add_argument('--root', default=str(ROOT), help='Bibliothek oder Buch (Vorgabe: dieses Repository)')
    ap.add_argument('--namespace', default='refs/heads', help='Namespace der Buch-Branches (Vorgabe: refs/heads)')
    ap.add_argument('--repo', default='', help='owner/name für die Sichtbarkeitsabfrage')
    vis = ap.add_mutually_exclusive_group()
    vis.add_argument('--public', dest='private', action='store_false', default=None, help='Repository gilt als öffentlich')
    vis.add_argument('--private', dest='private', action='store_true', help='Repository gilt als privat')
    ap.add_argument('--json', action='store_true', help='Bericht als JSON')
    args = ap.parse_args(argv)
    report = examine(args.root, args.namespace, args.repo or None, args.private)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print('\n'.join(lines(report)))
    return 1 if report['public'] and report['findings'] else 0


if __name__ == '__main__':
    sys.exit(main())
