#!/usr/bin/env python3
"""Plugins per Update-Lauf ins Buch einspielen (ghostwriter-plugins#2, Stufe 2; GhostWriter#811).

Aufruf (vom Update-Lauf, scripts/update_from_upstream.py, im Buch-Branch):
  python scripts/plugin_sync.py [<buch>] [--channel release|rc|main] [--core-version X.Y.Z]
                                [--dry-run] [--json DATEI]

Nur eingeschaltete Plugins (`ghostwriter.yml` → `plugins.<name>`) werden eingespielt, und zwar ins Buch, das sie
einschaltet; der Standard-Branch einer Bibliothek bleibt ohne Plugin-Code. Die Version eines Plugins kommt über
seinen Tag `<name>-v<version>` im Plugin-Repository (Kanal wie der Kern: `release` ohne Vorabversionen, `rc` mit,
`main` = laufender Stand des Standard-Branchs). Ziel ist `.ghostwriter/plugins/<name>/` (ohne `tests/`); der Stand
steht in `ghostwriter-plugins.yml` (Quelle, Tag, Quellcommit, Prüfsumme). Danach entstehen die Hüllen neu
(`scripts/plugins.py wrappers`). Plugins ausgeschalteter Namen verlieren ihr Programm, ihre Daten unter `plugins/`
bleiben.

Ist die Kernversion zu alt für ein Plugin (`plugin.yml` → `ghostwriter`), bleibt der eingespielte Stand und der Lauf
meldet „wartet“; es geht nichts kaputt. Ein Plugin ohne Tag wird nicht eingespielt und gemeldet.

Umgebung:
  GHOSTWRITER_PLUGINS_URL    Git-URL des Plugin-Repositorys (Vorgabe: github.com/ploeffler/ghostwriter-plugins; nur für Tests)
  GHOSTWRITER_UPDATE_TOKEN   optional, falls das Plugin-Repository ohne Anmeldung nicht lesbar ist

Weitere Quellen (`plugin_sources`) gibt es noch nicht; sie folgen als eigene Stufe.
"""
import argparse
import datetime
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plugins  # noqa: E402

STATE = 'ghostwriter-plugins.yml'
DEFAULT_REPO = 'ploeffler/ghostwriter-plugins'
CHANNELS = ('release', 'rc', 'main')
TAG_RE = re.compile(r'^(?P<name>[a-z0-9][a-z0-9-]*)-v(?P<ver>\d+\.\d+\.\d+)(?:-rc\.(?P<rc>\d+))?$')
SKIP_DIRS = {'tests', '__pycache__', '.git'}


def git(*args, cwd=None, check=True):
    r = subprocess.run(['git', *args], cwd=cwd, text=True, capture_output=True)
    if check and r.returncode:
        raise RuntimeError(f'git {" ".join(args)}: {(r.stderr or r.stdout).strip()[-400:]}')
    return r.stdout.strip()


def pick_tag(tags, name, channel):
    """Neuester Tag `<name>-v<version>` nach Version; `release` ohne Vorabversionen. Ein Release steht über seinen
    Vorabversionen. Gibt den Tag oder None zurück."""
    best = None
    for tag in tags:
        m = TAG_RE.match(tag)
        if not m or m.group('name') != name or (channel == 'release' and m.group('rc')):
            continue
        key = (*plugins.parse_version(m.group('ver')), 0 if m.group('rc') else 1, int(m.group('rc') or 0))
        if best is None or key > best[0]:
            best = (key, tag)
    return best[1] if best else None


def tree_digest(folder):
    """sha256 über Dateipfade und Inhalte (ohne tests/), unabhängig von Reihenfolge und Zeitstempeln."""
    h = hashlib.sha256()
    for path in sorted(p for p in Path(folder).rglob('*') if p.is_file()):
        rel = path.relative_to(folder).as_posix()
        h.update(rel.encode('utf-8') + b'\0' + hashlib.sha256(path.read_bytes()).digest())
    return h.hexdigest()


def extract(repo, commit, name, target):
    """plugins/<name>/ aus dem Stand `commit` nach `target` entpacken (nur Dateien, nichts außerhalb, ohne tests/)."""
    r = subprocess.run(['git', 'archive', '--format=tar', commit, f'plugins/{name}'], cwd=repo, capture_output=True)
    if r.returncode:
        raise RuntimeError(f'plugins/{name}/ fehlt im Plugin-Repository ({commit[:7]})')
    prefix = f'plugins/{name}/'
    with tarfile.open(fileobj=io.BytesIO(r.stdout)) as tar:
        for m in tar.getmembers():
            if not m.isfile() or not m.name.startswith(prefix):
                continue
            rel = Path(m.name[len(prefix):])
            if rel.is_absolute() or '..' in rel.parts or SKIP_DIRS & set(rel.parts):
                continue
            dest = Path(target) / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(tar.extractfile(m).read())


def fetch_source(repo, channel, url, token):
    """Plugin-Repository in einen leeren temporären Ordner holen (Tags, bei `main` auch den Standard-Branch)."""
    git('init', '-q', cwd=repo)
    specs = ['+refs/tags/*:refs/tags/*', '+HEAD:refs/heads/source-head'] if channel == 'main' else ['+refs/tags/*:refs/tags/*']
    import base64
    attempts = [[]]   # erst ohne Anmeldung (öffentliches Repository), dann mit Token
    if token and not os.environ.get('GHOSTWRITER_PLUGINS_URL'):
        basic = base64.b64encode(f'x-access-token:{token}'.encode()).decode()
        attempts.append(['-c', f'http.extraheader=Authorization: Basic {basic}'])
    error = ''
    for extra in attempts:
        r = subprocess.run(['git', *extra, 'fetch', '-q', url, *specs], cwd=repo, text=True, capture_output=True)
        if not r.returncode:
            return
        error = r.stderr.strip()[-300:]
    raise RuntimeError(f'Plugin-Repository nicht erreichbar ({error or "unbekannter Fehler"})')


def read_state(book):
    path = Path(book, STATE)
    data = (yaml.safe_load(path.read_text(encoding='utf-8')) or {}) if path.is_file() else {}
    data.setdefault('format', 1)
    data.setdefault('plugins', {})
    return data


def write_state(book, state):
    Path(book, STATE).write_text(yaml.safe_dump(state, allow_unicode=True, sort_keys=False), encoding='utf-8')


def sync_one(book, repo, name, channel, core, state, dry_run):
    """Ein Plugin einspielen. Gibt ein dict mit name, status (updated|current|waiting|missing|failed), text zurück."""
    installed = Path(book, plugins.INSTALL_DIR, name)
    old = (state['plugins'].get(name) or {})
    res = {'name': name, 'status': 'current', 'old': old.get('version'), 'version': old.get('version')}
    if channel == 'main':
        tag, commit = 'main', git('rev-parse', 'refs/heads/source-head', cwd=repo)
    else:
        tag = pick_tag(git('tag', '--list', cwd=repo).splitlines(), name, channel)
        if not tag:
            return {**res, 'status': 'missing',
                    'text': f'Plugin „{name}“: im Plugin-Repository gibt es keinen Tag `{name}-v<version>`'
                            f'{" (auch keine Vorabversion)" if channel == "rc" else ""}; nicht eingespielt'}
        commit = git('rev-parse', f'refs/tags/{tag}^{{commit}}', cwd=repo)
    with tempfile.TemporaryDirectory(prefix='gw-plugin-') as tmp:
        new = Path(tmp, name)
        try:
            extract(repo, commit, name, new)
        except RuntimeError as e:
            return {**res, 'status': 'failed', 'text': f'Plugin „{name}“ ({tag}): {e}'}
        errors = plugins.check(new, core)
        if errors:
            old_core = [e for e in errors if e.startswith('Kernversion zu alt')]
            if old_core and len(old_core) == len(errors):
                return {**res, 'status': 'waiting',
                        'text': f'Plugin „{name}“ ({tag}) wartet: {old_core[0]}; der eingespielte Stand bleibt'}
            return {**res, 'status': 'failed',
                    'text': f'Plugin „{name}“ ({tag}) ist fehlerhaft, nicht eingespielt: ' + '; '.join(errors)}
        version = str(plugins.load(new).get('version'))
        digest = tree_digest(new)
        res['version'] = version
        entry = {'version': version, 'tag': tag, 'commit': commit, 'sha256': digest}
        if (old.get('commit') == commit and old.get('sha256') == digest and installed.is_dir()
                and tree_digest(installed) == digest):
            return {**res, 'text': f'Plugin „{name}“ {version}: aktuell'}
        res.update(status='updated', text=f'Plugin „{name}“ {res["old"] + " → " if res["old"] and res["old"] != version else ""}{version} ({tag})')
        if not dry_run:
            if installed.exists():
                shutil.rmtree(installed)
            installed.parent.mkdir(parents=True, exist_ok=True)
            shutil.copytree(new, installed)
            state['plugins'][name] = entry
    return res


def sync(book, channel='release', core=None, dry_run=False, url=None, token='', library=False):
    """Alle eingeschalteten Plugins im Buch einspielen. Gibt (Ergebnisse, Hüllenfehler) zurück.
    `library=True`: zusätzlich die bibliotheksweiten Plugins (`level: library`) aus `assistant.yml` der Bibliothek
    einspielen (#1579); sie landen im Standard-Branch, weil dort die Bibliothek liegt."""
    book = Path(book)
    core = core or plugins.core_version(book)
    state = read_state(book)
    wanted = sorted(set(plugins.enabled(book)) | (set(plugins.library_wanted(book)) if library else set()))
    results = []
    if wanted:
        url = url or os.environ.get('GHOSTWRITER_PLUGINS_URL') or f'https://github.com/{state.get("repository") or DEFAULT_REPO}.git'
        with tempfile.TemporaryDirectory(prefix='gw-plugin-src-') as tmp:
            try:
                fetch_source(tmp, channel, url, token)
            except RuntimeError as e:
                return [{'name': n, 'status': 'failed', 'text': f'Plugin „{n}“: {e}'} for n in wanted], []
            for name in wanted:
                results.append(sync_one(book, tmp, name, channel, core, state, dry_run))
    for name in sorted(set(state['plugins']) - set(wanted)):   # ausgeschaltet: Programm weg, Daten bleiben
        results.append({'name': name, 'status': 'updated', 'text': f'Plugin „{name}“ ist ausgeschaltet: Programm entfernt, Daten unter plugins/{name}/ bleiben'})
        if not dry_run:
            shutil.rmtree(Path(book, plugins.INSTALL_DIR, name), ignore_errors=True)
            del state['plugins'][name]
    state.update(repository=state.get('repository') or DEFAULT_REPO, channel=channel)
    if not dry_run:
        if any(r['status'] == 'updated' for r in results):
            state['updated_at'] = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        if state['plugins'] or Path(book, STATE).is_file():
            write_state(book, state)
        changed, errors = plugins.wrappers(book)
        return results, errors
    return results, []


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('book', nargs='?', default='.')
    ap.add_argument('--channel', default=os.environ.get('GHOSTWRITER_UPDATE_CHANNEL') or 'release')
    ap.add_argument('--core-version')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--library', action='store_true',
                    help='auch bibliotheksweite Plugins (level: library) aus assistant.yml einspielen (#1579)')
    ap.add_argument('--json', help='Ergebnisse als JSON in diese Datei schreiben')
    args = ap.parse_args(argv)
    channel = (args.channel or 'release').strip().lower()
    if channel not in CHANNELS:
        print(f'Unbekannter Kanal „{args.channel}“. Erlaubt: release, rc, main.', file=sys.stderr)
        return 2
    results, errors = sync(args.book, channel, args.core_version, args.dry_run,
                           token=os.environ.get('GHOSTWRITER_UPDATE_TOKEN', ''), library=args.library)
    icon = {'updated': '✓', 'current': '✓', 'waiting': '⏳', 'missing': '⚠', 'failed': '✗'}
    for r in results:
        print(f'{icon[r["status"]]} {r["text"]}')
    for e in errors:
        print(f'✗ {e}')
    if not results:
        print('Keine Plugins eingeschaltet.')
    if args.json:
        Path(args.json).write_text(json.dumps({'results': results, 'errors': errors}, ensure_ascii=False, indent=1), encoding='utf-8')
    return 1 if errors or any(r['status'] == 'failed' for r in results) else 0


if __name__ == '__main__':
    sys.exit(main())
