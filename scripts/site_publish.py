#!/usr/bin/env python3
"""Fertige Website in ein öffentliches Seiten-Repo schieben (#925, Q434).

Die Bibliothek bleibt privat, öffentlich ist nur, was die Seite zeigt: `site.yml`
baut `_site` hier und dieses Skript legt den Ordner als neuen Stand auf `gh-pages`
im Seiten-Repo ab (`public.site_repo: owner/name`, Q433).

    python scripts/site_publish.py _site --repo owner/name
    python scripts/site_publish.py _site --repo owner/name --dry-run
    python scripts/site_publish.py _site --repo owner/name --url /pfad/zu/bare.git   (Probe ohne Netz)

Schlüssel (nur aus der Umgebung, nie in der Ausgabe):
    SITE_DEPLOY_KEY  privater SSH-Schlüssel eines Deploy-Keys mit Schreibrecht nur im Seiten-Repo
    SITE_TOKEN       fein abgestufter Token mit Schreibrecht nur im Seiten-Repo
Der Deploy-Key geht vor; ohne beide bricht das Skript mit Klartext ab.

Rückgabewert: 0 = geschoben bzw. Trockenlauf in Ordnung, 3 = kein Schlüssel,
4 = Schlüssel abgelehnt oder ohne Recht, 5 = Seiten-Repo nicht gefunden,
6 = Push fehlgeschlagen, 7 = nichts zu schieben.
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

OK, NOTHING, NO_KEY, KEY, REPO, PUSH = 0, 7, 3, 4, 5, 6
GITHUB = 'github.com'
MESSAGES = {
    NO_KEY: 'Kein Schlüssel für das Seiten-Repo hinterlegt: Secret SITE_DEPLOY_KEY (Deploy-Key) '
            'oder SITE_TOKEN (fein abgestufter Token) anlegen; Schreibrecht nur für das Seiten-Repo.',
    KEY: 'Der Schlüssel für das Seiten-Repo wurde abgelehnt (abgelaufen, widerrufen oder ohne Schreibrecht).',
    REPO: 'Das Seiten-Repo wurde nicht gefunden oder ist mit diesem Schlüssel nicht erreichbar '
          '(public.site_repo prüfen).',
    PUSH: 'Der Push in das Seiten-Repo ist fehlgeschlagen.',
    NOTHING: 'Nichts zu schieben: Der Ordner enthält keine index.html.',
}


class Result:
    def __init__(self, code, message=''):
        self.code, self.message = code, message

    def __bool__(self):
        return self.code == OK


def mask(text, *secrets):
    """Schlüssel aus einer Ausgabe entfernen, bevor sie ins Log geht."""
    for s in secrets:
        if s:
            text = text.replace(s, '***')
    return text


def key_from_env(env):
    key = (env.get('SITE_DEPLOY_KEY') or '').strip()
    if key:
        return 'deploy-key', key
    token = (env.get('SITE_TOKEN') or '').strip()
    if token:
        return 'token', token
    return '', ''


def token_access(repo, token, opener=urllib.request.urlopen):
    """GET /repos/{owner}/{name}: 200 = Schlüssel und Repo in Ordnung, sonst Klartext."""
    req = urllib.request.Request(f'https://api.github.com/repos/{repo}',
                                 headers={'Authorization': f'Bearer {token}',
                                          'Accept': 'application/vnd.github+json',
                                          'User-Agent': 'GhostWriter site_publish'})
    try:
        with opener(req) as r:
            r.read()
        return Result(OK)
    except urllib.error.HTTPError as e:
        if e.code == 401:
            return Result(KEY, MESSAGES[KEY])
        if e.code == 404:
            return Result(REPO, MESSAGES[REPO])
        if e.code == 403:
            return Result(KEY, 'Der Schlüssel hat kein Recht auf das Seiten-Repo (403).')
        return Result(KEY, f'GitHub antwortet auf die Prüfung des Seiten-Repos mit HTTP {e.code}.')
    except OSError as e:
        return Result(PUSH, f'GitHub ist nicht erreichbar ({type(e).__name__}).')


def classify_git_error(text):
    """Git-Ausgabe ohne Schlüssel in ein Fehlerbild übersetzen."""
    low = text.lower()
    if 'permission denied (publickey)' in low or 'authentication failed' in low \
            or 'could not read username' in low or 'invalid username or password' in low:
        return Result(KEY, MESSAGES[KEY])
    if 'repository not found' in low or 'does not appear to be a git repository' in low \
            or 'could not read from remote repository' in low:
        return Result(REPO, MESSAGES[REPO])
    if 'permission to' in low and 'denied' in low:
        return Result(KEY, 'Der Schlüssel hat kein Schreibrecht im Seiten-Repo.')
    return Result(PUSH, MESSAGES[PUSH])


def git(args, cwd, env, secrets):
    """Git aufrufen; Ausgabe mit maskierten Schlüsseln zurückgeben."""
    r = subprocess.run(['git', *args], cwd=cwd, env=env, capture_output=True, text=True)
    return r.returncode, mask(r.stdout, *secrets), mask(r.stderr, *secrets)


def push(out, repo, url, cwd_env, key_kind, key, dry_run=False):
    out = Path(out)
    if not (out / 'index.html').is_file():
        return Result(NOTHING, MESSAGES[NOTHING])
    with tempfile.TemporaryDirectory() as tmp:
        env = dict(cwd_env)
        env.update({'GIT_TERMINAL_PROMPT': '0', 'GIT_CONFIG_NOSYSTEM': '1'})
        if url is None:
            url = f'git@{GITHUB}:{repo}.git' if key_kind == 'deploy-key' else \
                  f'https://x-access-token:{key}@{GITHUB}/{repo}.git'
        secrets = [key] if key_kind == 'token' else []
        if key_kind == 'deploy-key':
            keyfile = Path(tmp, 'deploy_key')
            keyfile.write_text(key + ('\n' if not key.endswith('\n') else ''), encoding='utf-8')
            keyfile.chmod(0o600)
            env['GIT_SSH_COMMAND'] = (f'ssh -i {keyfile} -o IdentitiesOnly=yes '
                                      '-o StrictHostKeyChecking=accept-new -o BatchMode=yes')
        if dry_run:
            code, _, err = git(['ls-remote', url], tmp, env, secrets)
            return Result(OK, 'Trockenlauf: Schlüssel und Seiten-Repo sind erreichbar, nichts geschoben.') \
                if code == 0 else classify_git_error(err)
        code, _, err = git(['init', '-q'], tmp, env, secrets)
        if code:
            return Result(PUSH, MESSAGES[PUSH])
        git(['symbolic-ref', 'HEAD', 'refs/heads/gh-pages'], tmp, env, secrets)
        for item in sorted(out.iterdir()):
            target = Path(tmp, item.name)
            if item.is_dir():
                shutil.copytree(item, target)
            else:
                shutil.copy2(item, target)
        for args in (['add', '-A'],
                     ['-c', 'user.name=GhostWriter', '-c', 'user.email=ghostwriter@users.noreply.github.com',
                      'commit', '-q', '-m', 'Website veröffentlichen (GhostWriter)'],
                     ['push', '-q', '--force', url, 'gh-pages']):
            code, _, err = git(args, tmp, env, secrets)
            if code:
                return classify_git_error(err)
    return Result(OK, f'Website in {repo} nach gh-pages geschoben.')


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('out', help='Ordner der fertigen Website (_site)')
    ap.add_argument('--repo', required=True, help='Seiten-Repo owner/name')
    ap.add_argument('--url', help='abweichende Git-Adresse (Proben, Tests)')
    ap.add_argument('--dry-run', action='store_true', help='nur Schlüssel und Repo prüfen, nichts schieben')
    a = ap.parse_args(argv[1:])
    kind, key = key_from_env(os.environ)
    if a.url:
        kind = kind or 'url'
    elif not key:
        print(f'✗ {MESSAGES[NO_KEY]}', file=sys.stderr)
        return NO_KEY
    if not a.url and kind == 'token':
        r = token_access(a.repo, key)
        if not r:
            print(f'✗ {r.message}', file=sys.stderr)
            return r.code
    r = push(a.out, a.repo, a.url, os.environ, kind, key, a.dry_run)
    print(f'{"✓" if r else "✗"} {r.message}', file=sys.stderr if not r else sys.stdout)
    return r.code


if __name__ == '__main__':
    sys.exit(main(sys.argv))
