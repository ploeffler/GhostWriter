"""#825: Das Update schützt die eigenen Dateien einer Bibliothek (site/, LICENSE, own-*.yml) und baut generierte Dateien neu.

Alles mit lokalen Attrappen: ein Hauptrepository und ein Bibliotheks-Repository mit eigenem origin; kein Netz."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import library  # noqa: E402
import update_from_upstream as up  # noqa: E402

MANIFEST = {'name': 'GhostWriter', 'version': '1.0.0', 'upstream': {'repo': 'ploeffler/GhostWriter', 'ref': 'main'},
            'managed': ['README.md', 'scripts/', '.github/workflows/'],
            'upstream_only': ['.github/workflows/queue-watch.yml'],
            'book': ['ghostwriter.yml', 'chapters/', 'site/', 'LICENSE'],
            'generated': [{'path': 'README.md', 'source': 'site/readme.md'}],
            'update': {'skip_branches': ['main', 'gh-pages']}}


def git(cwd, *args):
    return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *args], cwd=cwd, check=True,
                          capture_output=True, text=True).stdout.strip()


def write(root, name, text):
    path = Path(root, name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8')


def program(repo, version, readme, tool='alt', workflow='alt', license_text=None, upstream_only='upstream'):
    """Stand des Hauptrepositorys (Programm); die Manifest-Version wird mit jedem Stand erhöht."""
    write(repo, 'ghostwriter-manifest.yml', yaml.safe_dump({**MANIFEST, 'version': version}, allow_unicode=True))
    write(repo, 'README.md', readme)
    write(repo, 'scripts/tool.txt', tool)
    write(repo, '.github/workflows/validate.yml', workflow)
    write(repo, '.github/workflows/queue-watch.yml', upstream_only)   # Upstream-only (#1380): gehört nie ins Buch
    write(repo, 'ghostwriter.yml', 'format: 1\n')
    if license_text is not None:
        write(repo, 'LICENSE', license_text)
    git(repo, 'add', '-A')
    git(repo, 'commit', '-qm', f'Programm {version}')


class LibraryUpdateTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.up = self.tmp / 'upstream'
        self.up.mkdir()
        git(self.up, 'init', '-q', '-b', 'main')
        program(self.up, '1.0.0', 'Programm-README alt\n')
        origin = self.tmp / 'lib.git'
        git(self.tmp, 'init', '-q', '--bare', '-b', 'main', str(origin))
        git(self.up, 'push', '-q', str(origin), 'main:refs/heads/main')
        self.lib = self.tmp / 'lib'
        git(self.tmp, 'clone', '-q', str(origin), str(self.lib))
        git(self.lib, 'remote', 'set-head', 'origin', 'main')
        self.origin = origin

    def own_files(self, readme_source=True):
        """Eigene Dateien der Bibliothek, wie sie bei einer öffentlichen Bibliothek vorkommen."""
        write(self.lib, 'site/logo.txt', 'Logo\n')
        write(self.lib, 'site/thema/farben.yml', 'blau: 1\n')
        if readme_source:
            write(self.lib, 'site/readme.md', '# Meine Bibliothek\n\nMit eigenem Text.\n')
        write(self.lib, 'LICENSE', 'Eigene Lizenz der Bibliothek\n')
        write(self.lib, '.github/workflows/own-test.yml', 'name: eigener Test\n')
        write(self.lib, 'chapters/ch-01/README.md', 'Kapitel\n')
        git(self.lib, 'add', '-A')
        git(self.lib, 'commit', '-qm', 'Eigene Dateien')
        git(self.lib, 'push', '-q', 'origin', 'main')

    def new_program_state(self, license_text=None):
        program(self.up, '1.1.0', 'Programm-README neu\n', tool='neu', workflow='neu', license_text=license_text)

    def run_update(self, extra=(), token=True):
        env = {k: v for k, v in os.environ.items() if not k.startswith(('GITHUB_', 'GHOSTWRITER_'))}
        env.update(GITHUB_REPOSITORY='me/lib', GHOSTWRITER_UPSTREAM_URL=str(self.up))
        if token:
            env['GHOSTWRITER_UPDATE_TOKEN'] = 'lokal'   # Token: Workflow-Dateien dürfen mit
        status = self.tmp / 'status.json'
        status.unlink(missing_ok=True)
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/update_from_upstream.py'), '--channel', 'main', '--status', str(status), *extra],
                           cwd=self.lib, env=env, capture_output=True, text=True)
        results = json.loads(status.read_text(encoding='utf-8')) if status.exists() else []
        return r, results

    def remote(self, path):
        done = subprocess.run(['git', '--git-dir', str(self.origin), 'show', f'main:{path}'], capture_output=True, text=True)
        return done.stdout if done.returncode == 0 else None

    def head(self):
        return git(self.lib, 'ls-remote', str(self.origin), 'refs/heads/main').split()[0]

    def test_own_files_survive_the_update(self):
        self.own_files()
        self.new_program_state()
        r, res = self.run_update()
        self.assertEqual((r.returncode, res[0]['status']), (0, 'updated'), r.stdout + r.stderr)
        self.assertEqual(self.remote('site/logo.txt'), 'Logo\n')
        self.assertEqual(self.remote('site/thema/farben.yml'), 'blau: 1\n')
        self.assertEqual(self.remote('LICENSE'), 'Eigene Lizenz der Bibliothek\n')
        self.assertEqual(self.remote('.github/workflows/own-test.yml'), 'name: eigener Test\n')
        self.assertEqual(self.remote('chapters/ch-01/README.md'), 'Kapitel\n')
        # Programmdateien kommen dagegen aus dem Hauptrepository, auch der Ordner der Workflows
        self.assertEqual(self.remote('scripts/tool.txt'), 'neu')
        self.assertEqual(self.remote('.github/workflows/validate.yml'), 'neu')

    def test_second_run_is_current_without_empty_commit(self):
        self.own_files()
        self.new_program_state()
        self.run_update()
        before = self.head()
        r, res = self.run_update()
        self.assertEqual((r.returncode, [x['status'] for x in res]), (0, ['current']), r.stdout + r.stderr)
        self.assertEqual(self.head(), before)   # eigene Dateien zählen nicht als Abweichung vom Hauptrepository

    def test_own_workflows_stay_without_token_too(self):
        self.own_files()
        self.new_program_state()
        # ohne Token: die Workflow-Dateien des Programms werden ausgelassen, eigene bleiben
        env = {k: v for k, v in os.environ.items() if not k.startswith(('GITHUB_', 'GHOSTWRITER_'))}
        env.update(GITHUB_REPOSITORY='me/lib', GHOSTWRITER_UPSTREAM_URL=str(self.up))
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/update_from_upstream.py'), '--channel', 'main'],
                           cwd=self.lib, env=env, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.remote('.github/workflows/own-test.yml'), 'name: eigener Test\n')
        self.assertEqual(self.remote('.github/workflows/validate.yml'), 'alt')   # ohne Token nicht angefasst
        self.assertEqual(self.remote('scripts/tool.txt'), 'neu')

    def test_readme_is_rebuilt_from_site_source(self):
        self.own_files(readme_source=True)
        self.new_program_state()
        r, res = self.run_update()
        self.assertEqual(res[0]['status'], 'updated', r.stdout + r.stderr)
        self.assertEqual(self.remote('README.md'), '# Meine Bibliothek\n\nMit eigenem Text.\n')   # nicht die Programm-README
        # Quelle ändert sich: das nächste Update baut die README neu, auch ohne neuen Programmstand
        git(self.lib, 'pull', '-q', '--ff-only', 'origin', 'main')   # das Update hat nach origin gepusht
        write(self.lib, 'site/readme.md', '# Meine Bibliothek\n\nNeuer Text.\n')
        git(self.lib, 'add', '-A')
        git(self.lib, 'commit', '-qm', 'Text')
        git(self.lib, 'push', '-q', 'origin', 'main')
        r, res = self.run_update()
        self.assertEqual(res[0]['status'], 'updated', r.stdout + r.stderr)
        self.assertEqual(self.remote('README.md'), '# Meine Bibliothek\n\nNeuer Text.\n')

    def test_without_source_the_program_readme_stays(self):
        self.own_files(readme_source=False)
        self.new_program_state()
        r, res = self.run_update()
        self.assertEqual(res[0]['status'], 'updated', r.stdout + r.stderr)
        self.assertEqual(self.remote('README.md'), 'Programm-README neu\n')

    def test_program_license_does_not_reach_a_library_without_license(self):
        self.new_program_state(license_text='Lizenz des Programms\n')   # das Hauptrepository bekommt eine LICENSE
        r, res = self.run_update()
        self.assertEqual((r.returncode, res[0]['status']), (0, 'updated'), r.stdout + r.stderr)
        self.assertIsNone(self.remote('LICENSE'))
        self.assertEqual(self.remote('scripts/tool.txt'), 'neu')

    def test_program_license_does_not_replace_own_license(self):
        self.own_files()
        self.new_program_state(license_text='Lizenz des Programms\n')
        r, res = self.run_update()
        self.assertEqual(res[0]['status'], 'updated', r.stdout + r.stderr)
        self.assertEqual(self.remote('LICENSE'), 'Eigene Lizenz der Bibliothek\n')

    def test_upstream_only_workflows_are_not_delivered(self):
        """#1380: Workflows, die nur im Hauptrepository laufen, kommen nicht ins Buch; Instanz- und eigene Workflows bleiben."""
        self.own_files()
        self.new_program_state()
        r, res = self.run_update()
        self.assertEqual((r.returncode, res[0]['status']), (0, 'updated'), r.stdout + r.stderr)
        self.assertIsNone(self.remote('.github/workflows/queue-watch.yml'))
        self.assertEqual(self.remote('.github/workflows/validate.yml'), 'neu')
        self.assertEqual(self.remote('.github/workflows/own-test.yml'), 'name: eigener Test\n')

    def test_existing_upstream_only_workflow_is_removed_from_a_current_book(self):
        """#1380: Auch ohne neuen Programmstand entfernt das Update eine vorhandene Kopie (sonst bliebe sie für immer)."""
        write(self.lib, '.github/workflows/queue-watch.yml', 'name: queue\n')
        git(self.lib, 'add', '-A')
        git(self.lib, 'commit', '-qm', 'Upstream-Workflow ausgeliefert')
        git(self.lib, 'push', '-q', 'origin', 'main')
        r, res = self.run_update()
        self.assertEqual((r.returncode, res[0]['status']), (0, 'updated'), r.stdout + r.stderr)
        self.assertIsNone(self.remote('.github/workflows/queue-watch.yml'))

    def test_fresh_fork_gets_no_upstream_only_workflows(self):
        """#1380: Auch ein frischer Fork (ohne eigene Commits, sonst Fast-Forward) bekommt keine Upstream-Workflows."""
        self.new_program_state()
        r, res = self.run_update()
        self.assertEqual((r.returncode, res[0]['status']), (0, 'updated'), r.stdout + r.stderr)
        self.assertIsNone(self.remote('.github/workflows/queue-watch.yml'))
        self.assertEqual(self.remote('.github/workflows/validate.yml'), 'neu')

    def test_without_token_upstream_only_workflow_stays_with_a_hint(self):
        """#1380: Ohne GHOSTWRITER_UPDATE_TOKEN löscht das Update keine Workflow-Datei, sondern nennt sie im Bericht."""
        write(self.lib, '.github/workflows/queue-watch.yml', 'name: queue\n')
        git(self.lib, 'add', '-A')
        git(self.lib, 'commit', '-qm', 'Upstream-Workflow ausgeliefert')
        git(self.lib, 'push', '-q', 'origin', 'main')
        r, res = self.run_update(token=False)
        self.assertEqual((r.returncode, res[0]['status']), (0, 'current'), r.stdout + r.stderr)
        self.assertEqual(self.remote('.github/workflows/queue-watch.yml'), 'name: queue\n')
        self.assertIn('GHOSTWRITER_UPDATE_TOKEN', res[0]['text'])
        self.assertIn('.github/workflows/queue-watch.yml', res[0]['text'])


class ManifestRulesTest(unittest.TestCase):
    def setUp(self):
        self.manifest = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))

    def test_manifest_protects_site_and_license_and_declares_generated(self):
        self.assertIn('site/', self.manifest['book'])
        self.assertIn('LICENSE', self.manifest['book'])
        self.assertNotIn('LICENSE', self.manifest['managed'])
        self.assertEqual(self.manifest['generated'], [{'path': 'README.md', 'source': 'site/readme.md'}])
        self.assertIn('README.md', self.manifest['managed'])   # ohne Quelle gilt weiter die Programm-README
        self.assertEqual(set(up.OWN_ONLY), {'site', 'LICENSE'})

    def test_gh_pages_is_never_a_book(self):
        self.assertIn('gh-pages', self.manifest['update']['skip_branches'])
        cfg = {'structure': {'chapters': [{'id': 'ch-01'}]}}   # selbst mit Kapiteln: kein Buch
        self.assertFalse(library.is_book('gh-pages', cfg, self.manifest, 'main'))

    def test_own_workflow_names(self):
        for name in ('own-test.yml', 'own-site.yml'):
            self.assertTrue(up.is_own_workflow(f'.github/workflows/{name}'), name)
        for path in ('.github/workflows/validate.yml', '.github/workflows/own.yml', '.github/workflows/sub/own-x.yml',
                     'docs/own-test.yml', '.github/workflows/own-test.yaml'):
            self.assertFalse(up.is_own_workflow(path), path)

    def test_generated_entries_ignore_incomplete_rows(self):
        self.assertEqual(up.generated_entries({'generated': [{'path': 'A.md', 'source': 'x.md'}, {'path': 'B.md'}, 'C.md']}),
                         [('A.md', 'x.md')])
        self.assertEqual(up.generated_entries({}), [])

    def test_upstream_only_lists_the_workflows_of_the_main_repository(self):
        """#1380: Die Liste nennt die Workflows mit der Bedingung `github.repository == 'ploeffler/GhostWriter'`, nie own-*.yml."""
        listed = set(self.manifest['upstream_only'])
        self.assertIn('.github/workflows/queue-watch.yml', listed)
        self.assertIn('.github/workflows/merge-watch.yml', listed)
        self.assertNotIn('.github/workflows/validate.yml', listed)   # Instanz-Workflow
        self.assertFalse([p for p in listed if up.is_own_workflow(p)])
        self.assertEqual(up.upstream_only_paths({'upstream_only': [' .github/workflows/a.yml/ ', '.github/workflows/own-x.yml', '']}),
                         ['.github/workflows/a.yml'])


if __name__ == '__main__':
    unittest.main()
