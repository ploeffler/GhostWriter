"""#1790, #1792 (QQ488): wirksamer Seitentitel und `public.standalone` je Buch – in `library.py site` und im Chat-Menü."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
BOOK_CFG = 'project:\n  title: {title}\n  title_short: {title}\npublic:\n  show: true  # bleibt\n'


def git(cwd, *args):
    return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.org', *args], cwd=cwd,
                          check=True, capture_output=True, text=True)


class WebsiteBibliothekTest(unittest.TestCase):
    """Bibliothek mit zwei Bänden einer Reihe in einem eigenen Git-Repository."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.d = Path(tmp.name)
        git(self.d, 'init', '-q', '-b', 'main', '.')
        git(self.d, 'remote', 'add', 'origin', 'https://github.com/eigen/bibliothek.git')
        (self.d / 'series' / 'ser-krimi').mkdir(parents=True)
        (self.d / 'series' / 'ser-krimi' / 'series.yml').write_text(
            'id: ser-krimi\ntitle: Krimi\nkind: continuous\nvolumes:\n  - buch/eins\n  - buch/zwei\n', encoding='utf-8')
        self.cfg = self.d / 'ghostwriter.yml'
        self.cfg.write_text('project:\n  title: Bibliothek\npublic:\n  site: true\n  site_repo: eigen/seite  # bleibt\n',
                            encoding='utf-8')
        git(self.d, 'add', '-A')
        git(self.d, 'commit', '-qm', 'Bibliothek')
        self.book('buch/eins', 'Eins')
        self.book('buch/zwei', 'Zwei')
        self.origin()
        git(self.d, 'checkout', '-q', 'main')

    def book(self, branch, title):
        """Buch-Branch von main aus mit eigener ghostwriter.yml."""
        git(self.d, 'checkout', '-q', '-b', branch, 'main')
        (self.d / 'ghostwriter.yml').write_text(BOOK_CFG.format(title=title), encoding='utf-8')
        git(self.d, 'add', '-A')
        git(self.d, 'commit', '-qm', f'Buch {title}')

    def origin(self):
        """origin/<branch> und origin/HEAD wie nach einem fetch (series.load_all liest den Standard-Branch)."""
        for branch in ('main', 'buch/eins', 'buch/zwei'):
            git(self.d, 'update-ref', f'refs/remotes/origin/{branch}', branch)
        git(self.d, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')

    def site(self, *args):
        return subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'site', *args, '--repo', str(self.d)],
                              capture_output=True, text=True, env=dict(os.environ, SECRETS_PRESENT='{}'))

    def view(self, *args):
        return subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.d), *args,
                               '--repo', 'eigen/bibliothek', '--text'],
                              capture_output=True, text=True, env=dict(os.environ, GITHUB_REPOSITORY=''))

    def test_show_nennt_den_wirksamen_titel_des_repositorys(self):
        r = self.site('show')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('Seitentitel: bibliothek (Name des Repositorys)', r.stdout)
        data = json.loads(self.site('show', '--json').stdout)
        self.assertEqual(data['site_title_effective'], 'bibliothek')
        self.assertEqual(data['site_title_origin'], 'Name des Repositorys')

    def test_show_nennt_eigenen_seitentitel(self):
        self.cfg.write_text(self.cfg.read_text(encoding='utf-8').replace(
            'public:\n', 'public:\n  site_title: Aufgeschrieben\n'), encoding='utf-8')
        r = self.site('show')
        self.assertIn('Seitentitel: Aufgeschrieben (public.site_title)', r.stdout)
        self.assertEqual(json.loads(self.site('show', '--json').stdout)['site_title_effective'], 'Aufgeschrieben')

    def test_show_nennt_den_band_der_reihe(self):
        git(self.d, 'checkout', '-q', 'buch/eins')
        r = self.site('show')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('Darstellung: Band 1 der Reihe „Krimi“ (in der Reihenkachel)', r.stdout)
        self.assertEqual(json.loads(self.site('show', '--json').stdout)['series'],
                         {'id': 'ser-krimi', 'title': 'Krimi', 'volume': 1})

    def test_standalone_setzen_haelt_kommentare_und_nennt_die_reihe(self):
        git(self.d, 'checkout', '-q', 'buch/eins')
        r = self.site('set', '--standalone', 'an', '--write')
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn('Krimi, Band 1', r.stdout)
        text = (self.d / 'ghostwriter.yml').read_text(encoding='utf-8')
        self.assertIn('# bleibt', text)
        self.assertIs(yaml.safe_load(text)['public']['standalone'], True)
        self.assertIn('Einzelbuch im Regal (public.standalone)', self.site('show').stdout)
        self.assertIs(json.loads(self.site('show', '--json').stdout)['standalone'], True)

    def test_standalone_ausserhalb_einer_reihe_ist_ein_hinweis(self):
        git(self.d, 'checkout', '-q', '-b', 'test/einzelband', 'main')
        (self.d / 'ghostwriter.yml').write_text(BOOK_CFG.format(title='Einzelband'), encoding='utf-8')
        vorher = (self.d / 'ghostwriter.yml').read_text(encoding='utf-8')
        r = self.site('set', '--standalone', 'an', '--write')
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn('nur für ein Buch in einer Reihe', r.stdout)
        self.assertEqual((self.d / 'ghostwriter.yml').read_text(encoding='utf-8'), vorher)

    def test_standalone_aus_bleibt_erlaubt(self):
        git(self.d, 'checkout', '-q', '-b', 'test/einzelband', 'main')
        (self.d / 'ghostwriter.yml').write_text(BOOK_CFG.format(title='Einzelband'), encoding='utf-8')
        r = self.site('set', '--standalone', 'aus', '--write')
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIs(yaml.safe_load((self.d / 'ghostwriter.yml').read_text(encoding='utf-8'))['public']['standalone'], False)

    def test_ungueltiger_wert_wird_abgelehnt(self):
        git(self.d, 'checkout', '-q', 'buch/eins')
        vorher = (self.d / 'ghostwriter.yml').read_text(encoding='utf-8')
        r = self.site('set', '--standalone', 'vielleicht', '--write')
        self.assertEqual(r.returncode, 2, r.stdout)
        self.assertEqual((self.d / 'ghostwriter.yml').read_text(encoding='utf-8'), vorher)

    def test_show_warnt_bei_standalone_ohne_reihe(self):
        self.cfg.write_text(self.cfg.read_text(encoding='utf-8').replace(
            'public:\n', 'public:\n  standalone: true\n'), encoding='utf-8')
        r = self.site('show')
        self.assertIn('gehört aber zu keiner Reihe', r.stdout)

    def test_chat_menue_zeigt_titel_und_einzelbuch(self):
        git(self.d, 'checkout', '-q', 'buch/eins')
        self.assertEqual(self.site('set', '--standalone', 'an', '--write').returncode, 0)
        git(self.d, 'commit', '-qam', 'Einzelbuch')
        self.origin()
        git(self.d, 'checkout', '-q', 'main')
        r = self.view('website')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('Seitentitel:** bibliothek (Name des Repositorys)', r.stdout)
        self.assertIn('| 1 | **Eins** | Krimi, Band 1 | Einzelbuch |', r.stdout)
        self.assertIn('| 2 | **Zwei** | Krimi, Band 2 | Reihenkachel |', r.stdout)
        self.assertIn('`Reihe 1`', r.stdout)
        self.assertIn('`Einzelbuch 2`', r.stdout)

    def test_buecherregal_menue_fuehrt_zur_website(self):
        r = self.view('library')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('`W` Website: Seitentitel und Einzelbuch', r.stdout)


if __name__ == '__main__':
    unittest.main()
