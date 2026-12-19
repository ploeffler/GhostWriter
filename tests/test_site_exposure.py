"""Q406 (#925): öffentliches Repository mit nicht veröffentlichtem Buchtext prüfen (scripts/site_exposure.py)."""
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import site_exposure  # noqa: E402
from test_build_site import git, make_book  # noqa: E402


def library(tmp, lib_public, books, edit=None):
    """Bibliothek mit Standard-Branch ohne Kapitel und je einem Buch-Branch; books = {Kurztitel: public-Block}."""
    repo = tmp / 'lib'
    repo.mkdir()
    git(repo, 'init', '-q', '-b', 'main')
    (repo / 'ghostwriter.yml').write_text(
        yaml.safe_dump({'project': {'title': '', 'title_short': ''}, 'public': lib_public}), encoding='utf-8')
    git(repo, 'add', '-A')
    git(repo, 'commit', '-qm', 'start')
    for short, public in books.items():
        git(repo, 'checkout', '-q', '-b', f'buch/{short}', 'main')
        for item in repo.iterdir():
            if item.name != '.git':
                shutil.rmtree(item) if item.is_dir() else item.unlink()
        work = tmp / f'w-{short}'
        make_book(work, short, **public)
        if edit:
            edit(work)
        for item in work.iterdir():
            (shutil.copytree if item.is_dir() else shutil.copy2)(item, repo / item.name)
        git(repo, 'add', '-A')
        git(repo, 'commit', '-qm', short)
    git(repo, 'checkout', '-q', 'main')
    return repo


def only_first_chapter(base):
    """Nur Kapitel 1 trägt Text; die übrigen Kapitel bleiben leer, damit nichts Unfreigegebenes übrig ist."""
    config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))
    for chapter in config['structure']['chapters'][1:]:
        for section in chapter['sections']:
            path = base / section['path']
            path.write_text(path.read_text(encoding='utf-8').split('## Manuskript\n', 1)[0] + '## Manuskript\n',
                            encoding='utf-8')


class SiteExposure(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        env = mock.patch.dict(os.environ, {'GHOSTWRITER_DEFAULT_BRANCH': 'main'})
        env.start()
        self.addCleanup(env.stop)
        self.n = 0

    def library(self, lib_public, books, edit=None):
        self.n += 1
        folder = self.tmp / f'lib{self.n}'
        folder.mkdir()
        return library(folder, lib_public, books, edit)

    def run_main(self, *args):
        out = io.StringIO()
        with redirect_stdout(out):
            code = site_exposure.main(list(args))
        return code, out.getvalue()

    def test_privates_repository_warnt_nicht(self):
        repo = self.library({'site': True}, {'eins': {}})
        report = site_exposure.examine(repo, 'refs/heads', 'owner/repo', private=True)
        self.assertTrue(report['private'])
        self.assertIn('✓ Repository privat', '\n'.join(site_exposure.lines(report)))
        self.assertEqual(self.run_main('--root', str(repo), '--private')[0], 0)

    def test_oeffentliches_repository_ohne_show_warnt_und_nennt_keinen_text(self):
        repo = self.library({'site': True}, {'eins': {}})
        report = site_exposure.examine(repo, 'refs/heads', 'owner/repo', private=False)
        self.assertTrue(report['public'])
        finding = report['findings'][0]
        self.assertEqual((finding['branch'], finding['reason']), ('buch/eins', 'nicht-veroeffentlicht'))
        self.assertGreater(finding['words'], 0)
        self.assertEqual((finding['published'], finding['exposed']), (0, finding['words']))
        code, text = self.run_main('--root', str(repo), '--public')
        self.assertEqual(code, 1)
        self.assertIn('buch/eins', text)
        self.assertIn('nicht veröffentlicht (public.show fehlt)', text)
        sentence = self.sentence(repo)
        self.assertNotIn(sentence, text)
        self.assertNotIn(sentence, json.dumps(report, ensure_ascii=False))

    def test_veroeffentlichtes_buch_ohne_warnung(self):
        repo = self.library({'site': True}, {'eins': {'show': True}}, only_first_chapter)
        report = site_exposure.examine(repo, 'refs/heads', 'owner/repo', private=False)
        self.assertEqual([b['reason'] for b in report['books']], [None])
        self.assertEqual(report['findings'], [])
        self.assertIn('✓ Öffentliches Repository ohne verborgenen Buchtext', '\n'.join(site_exposure.lines(report)))
        self.assertEqual(self.run_main('--root', str(repo), '--public')[0], 0)

    def test_nicht_freigegebene_abschnitte_werden_gemeldet(self):
        repo = self.library({'site': True}, {'eins': {'show': True}})
        report = site_exposure.examine(repo, 'refs/heads', 'owner/repo', private=False)
        finding = report['findings'][0]
        self.assertEqual(finding['reason'], 'nicht-freigegeben')
        self.assertGreater(finding['published'], 0)
        self.assertGreater(finding['exposed'], 0)
        self.assertEqual(finding['published'] + finding['exposed'], finding['words'])

    def test_nur_eintrag_zaehlt_als_verborgen(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'content': 'listing'}})
        finding = site_exposure.examine(repo, 'refs/heads', 'owner/repo', private=False)['findings'][0]
        self.assertEqual((finding['reason'], finding['published']), ('nur-eintrag', 0))
        self.assertEqual(finding['exposed'], finding['words'])

    def test_leseprobe_zaehlt_als_verborgen(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'content': 'excerpt'}})
        finding = site_exposure.examine(repo, 'refs/heads', 'owner/repo', private=False)['findings'][0]
        self.assertEqual(finding['reason'], 'nur-leseprobe')
        self.assertGreater(finding['published'], 0)
        self.assertGreater(finding['exposed'], 0)

    def test_entwurfsansicht_ist_oeffentlich_und_warnt_nicht(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'content': 'draft'}})
        report = site_exposure.examine(repo, 'refs/heads', 'owner/repo', private=False)
        self.assertEqual(report['findings'], [])
        self.assertEqual(report['books'][0]['published'], report['books'][0]['words'])

    def test_unbekannte_sichtbarkeit_warnt_nicht(self):
        repo = self.library({'site': True}, {'eins': {}})
        with mock.patch.object(site_exposure, 'repo_private', return_value=None):
            report = site_exposure.examine(repo, 'refs/heads', 'owner/repo')
        self.assertIsNone(report['private'])
        self.assertIn('unbekannt', '\n'.join(site_exposure.lines(report)))
        self.assertEqual(self.run_main('--root', str(repo), '--repo', 'owner/repo')[0], 0)

    def test_json_bericht_hat_die_erwarteten_felder(self):
        repo = self.library({'site': True}, {'eins': {}})
        code, text = self.run_main('--root', str(repo), '--public', '--json')
        self.assertEqual(code, 1)
        report = json.loads(text)
        self.assertEqual(sorted(report), ['books', 'findings', 'private', 'public', 'repo', 'root'])
        self.assertEqual(sorted(report['findings'][0]),
                         ['branch', 'exposed', 'published', 'reason', 'slug', 'title', 'words'])

    def sentence(self, repo):
        """Ein Satz aus dem Manuskript eines Buch-Branchs; er darf in keiner Meldung auftauchen."""
        text = subprocess.run(['git', 'show', 'buch/eins:ghostwriter.yml'], cwd=repo, capture_output=True, text=True,
                              check=True).stdout
        config = yaml.safe_load(text)
        section = config['structure']['chapters'][1]['sections'][0]
        body = subprocess.run(['git', 'show', f'buch/eins:{section["path"]}'], cwd=repo, capture_output=True,
                              text=True, check=True).stdout.split('## Manuskript\n', 1)[1]
        return next(line.strip() for line in body.splitlines() if len(line.strip()) > 40)
