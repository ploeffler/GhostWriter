"""Seiten-Repo (#925, Q434): fertige Website nach gh-pages schieben (scripts/site_publish.py)."""
import os
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import site_publish  # noqa: E402


def bare_repo(d):
    subprocess.run(['git', 'init', '-q', '--bare', str(Path(d, 'seite.git'))], check=True)
    return str(Path(d, 'seite.git'))


def site(d, text='<html>eins</html>'):
    out = Path(d, '_site')
    out.mkdir(exist_ok=True)
    Path(out, 'index.html').write_text(text, encoding='utf-8')
    return str(out)


def gh_pages(repo, name='index.html'):
    return subprocess.run(['git', '-C', repo, 'show', f'gh-pages:{name}'],
                          capture_output=True, text=True, check=True).stdout


class KeyTest(unittest.TestCase):
    def test_deploy_key_geht_vor_token(self):
        self.assertEqual(site_publish.key_from_env({'SITE_DEPLOY_KEY': 'k', 'SITE_TOKEN': 't'}), ('deploy-key', 'k'))
        self.assertEqual(site_publish.key_from_env({'SITE_TOKEN': 't'}), ('token', 't'))
        self.assertEqual(site_publish.key_from_env({}), ('', ''))
        self.assertEqual(site_publish.key_from_env({'SITE_DEPLOY_KEY': '  '}), ('', ''))

    def test_ohne_schluessel_klartext(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertEqual(site_publish.main(['site_publish.py', '_site', '--repo', 'owner/name']),
                             site_publish.NO_KEY)

    def test_mask(self):
        secret = 'geheim123'
        url = 'url https://x:' + secret + '@github.com/a/b'
        self.assertEqual(site_publish.mask(url, secret), 'url https://x:***@github.com/a/b')
        self.assertEqual(site_publish.mask('ohne', ''), 'ohne')


class AccessTest(unittest.TestCase):
    """Antworten der GitHub-API als Grenze (Mock), damit kein Netz nötig ist."""

    def opener(self, code, body=b'{}'):
        def open_(req):
            if code == 200:
                return mock.MagicMock(__enter__=lambda s: mock.MagicMock(read=lambda: body),
                                      __exit__=lambda *a: False)
            raise urllib.error.HTTPError(req.full_url, code, 'x', {}, None)
        return open_

    def test_ok(self):
        r = site_publish.token_access('owner/name', 't', self.opener(200))
        self.assertTrue(r)
        self.assertEqual(r.code, 0)

    def test_abgelehnt_401(self):
        r = site_publish.token_access('owner/name', 't', self.opener(401))
        self.assertEqual(r.code, site_publish.KEY)
        self.assertIn('abgelehnt', r.message)

    def test_ohne_recht_403(self):
        r = site_publish.token_access('owner/name', 't', self.opener(403))
        self.assertEqual(r.code, site_publish.KEY)
        self.assertIn('kein Recht', r.message)

    def test_repo_fehlt_404(self):
        r = site_publish.token_access('owner/name', 't', self.opener(404))
        self.assertEqual(r.code, site_publish.REPO)
        self.assertIn('nicht gefunden', r.message)

    def test_fehlermeldungen_aus_git(self):
        cases = {
            'git@github.com: Permission denied (publickey).': site_publish.KEY,
            'fatal: Authentication failed for https://github.com/a/b': site_publish.KEY,
            'remote: Repository not found.': site_publish.REPO,
            'fatal: does not appear to be a git repository': site_publish.REPO,
            'error: something else': site_publish.PUSH,
        }
        for text, code in cases.items():
            with self.subTest(text=text):
                self.assertEqual(site_publish.classify_git_error(text).code, code)


class PushTest(unittest.TestCase):
    def test_nichts_zu_schieben(self):
        with tempfile.TemporaryDirectory() as d:
            Path(d, '_site').mkdir()
            r = site_publish.push(Path(d, '_site'), 'owner/name', bare_repo(d), os.environ, 'url', '')
            self.assertEqual(r.code, site_publish.NOTHING)
            self.assertIn('index.html', r.message)

    def test_push_und_ersatz(self):
        with tempfile.TemporaryDirectory() as d:
            repo = bare_repo(d)
            out = site(d, '<html>eins</html>')
            r = site_publish.push(Path(out), 'owner/name', repo, os.environ, 'url', '')
            self.assertTrue(r, r.message)
            self.assertIn('eins', gh_pages(repo))
            Path(out, 'index.html').write_text('<html>zwei</html>', encoding='utf-8')
            Path(out, 'stil.css').write_text('body{}', encoding='utf-8')
            r = site_publish.push(Path(out), 'owner/name', repo, os.environ, 'url', '')
            self.assertTrue(r, r.message)
            self.assertIn('zwei', gh_pages(repo))
            self.assertEqual(gh_pages(repo, 'stil.css'), 'body{}')

    def test_trockenlauf_schiebt_nicht(self):
        with tempfile.TemporaryDirectory() as d:
            repo = bare_repo(d)
            r = site_publish.push(Path(site(d)), 'owner/name', repo, os.environ, 'url', '', dry_run=True)
            self.assertTrue(r, r.message)
            self.assertIn('Trockenlauf', r.message)
            code = subprocess.run(['git', '-C', repo, 'rev-parse', '--verify', 'gh-pages'],
                                  capture_output=True).returncode
            self.assertNotEqual(code, 0)

    def test_falsche_adresse_klartext_und_kein_schluessel_im_log(self):
        with tempfile.TemporaryDirectory() as d:
            out = site(d)
            secret = 'geheim123'
            url = 'https://x-access-token:' + secret + '@127.0.0.1:1/x.git'
            r = site_publish.push(Path(out), 'owner/name', url, os.environ, 'token', secret)
            self.assertEqual(r.code, site_publish.PUSH)
            self.assertNotIn(secret, r.message)

    def test_main_mit_url_und_trockenlauf(self):
        with tempfile.TemporaryDirectory() as d:
            repo = bare_repo(d)
            out = site(d)
            with mock.patch.dict(os.environ, {}, clear=True):
                self.assertEqual(site_publish.main(['site_publish.py', out, '--repo', 'owner/name',
                                                    '--url', repo, '--dry-run']), 0)


if __name__ == '__main__':
    unittest.main()
