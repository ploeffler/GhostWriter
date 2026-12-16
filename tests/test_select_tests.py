"""#439: Tests für einen Pull Request nach den geänderten Dateien auswählen."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import select_tests


# Suchwörter zusammengesetzt, damit diese Datei sich nicht selbst als Doku- oder Satztest auswählt
DOCS = 'do' + 'cs'
TEX = 'pan' + 'doc'


class SelectTestsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        (self.tmp / 'test_docs_a.py').write_text(f"ROOT / '{DOCS}' / 'X.md'\n", encoding='utf-8')
        (self.tmp / 'test_tool.py').write_text('import tool\n', encoding='utf-8')
        (self.tmp / 'test_pdf.py').write_text(f'import tool\nshutil.which("{TEX}")\n', encoding='utf-8')
        for i in range(5):
            (self.tmp / f'test_other{i}.py').write_text('pass\n', encoding='utf-8')
        self.files = sorted(self.tmp.glob('test_*.py'))

    def sel(self, changed, removed=()):
        return select_tests.select(changed, removed, self.files)

    def test_docs_only_runs_the_docs_check_without_typesetting(self):   # #439
        """Doku wählt nur die Doku-Prüfung; hier gibt es sie nicht, also läuft nichts – aber nicht alles."""
        self.assertEqual(self.sel([f'{DOCS}/NEU.md', 'README.md']), ('subset', [], False))

    def test_changed_test_runs_itself(self):
        self.assertEqual(self.sel(['tests/test_other1.py']), ('subset', ['test_other1'], False))

    def test_script_runs_its_users_and_typesetting_when_needed(self):
        self.assertEqual(self.sel(['scripts/tool.py']), ('subset', ['test_pdf', 'test_tool'], True))

    def test_doubt_means_full_suite(self):
        for changed in (['workflow.yml'], ['schemas/x.schema.json'], ['templates/ui/a.md'],
                        ['.github/workflows/validate.yml'], ['scripts/unbekannt.py'], ['Makefile'], []):
            self.assertEqual(self.sel(changed)[0], 'full', changed)
        self.assertEqual(self.sel([f'{DOCS}/a.md'], removed=['scripts/tool.py'])[0], 'full')

    def test_docs_and_data_never_escalate_to_full(self):   # #439
        """Doku und reine Daten bekommen ihre Tests, auch wenn es viele sind."""
        for i in range(6):
            (self.tmp / f'test_docs_{i}.py').write_text(f"ROOT / '{DOCS}' / 'X{i}.md'\n", encoding='utf-8')
        self.files = sorted(self.tmp.glob('test_*.py'))
        for changed in ([f'{DOCS}/SITZUNGSSTART.md'], ['START.md'], ['AGENTS.md', 'CLAUDE.md'],
                        ['README.md'], ['providers.yml']):
            self.assertEqual(self.sel(changed)[0], 'subset', changed)

    def test_instruction_files_are_docs_and_never_full(self):   # #439
        (self.tmp / 'test_docs_a.py').unlink()
        self.files = sorted(self.tmp.glob('test_*.py'))
        self.assertEqual(self.sel(['AGENTS.md', 'CLAUDE.md']), ('subset', [], False))

    def test_data_with_app_change_stays_subset(self):   # #439
        (self.tmp / 'test_apps.py').write_text("ROOT / 'apps' / 'web' / 'index.html'\n", encoding='utf-8')
        self.files = sorted(self.tmp.glob('test_*.py'))
        mode, tests, _ = self.sel(['providers.yml', 'apps/web/index.html'])
        self.assertEqual(mode, 'subset')
        self.assertIn('test_apps', tests)

    def test_mapped_files_run_the_tests_that_name_them(self):
        """#485: START.md, Vorlagen und einzelne Workflows nicht mehr pauschal voll."""
        (self.tmp / 'test_start.py').write_text("ROOT / 'START.md'\n", encoding='utf-8')
        (self.tmp / 'test_vorlage.py').write_text("ROOT / 'templates' / 'zz' / 'neu.md'\n", encoding='utf-8')
        (self.tmp / 'test_wf.py').write_text("(ROOT / '.github' / 'workflows').glob('*.yml')\n", encoding='utf-8')
        (self.tmp / 'test_prosa.py').write_text('# siehe templates/zz/alt.md\n', encoding='utf-8')
        for i in range(5, 12):
            (self.tmp / f'test_other{i}.py').write_text('pass\n', encoding='utf-8')
        self.files = sorted(self.tmp.glob('test_*.py'))
        self.assertEqual(self.sel(['START.md']), ('subset', [], False))   # #439: START.md ist Doku
        self.assertEqual(self.sel(['templates/zz/neu.md']), ('subset', ['test_vorlage'], False))
        self.assertEqual(self.sel(['.github/workflows/zz-neu.yml']), ('subset', ['test_wf'], False))
        # nur im Kommentar genannt, Unterordner von .github außerhalb der Workflows: weiter voll
        self.assertEqual(self.sel(['templates/zz/alt.md'])[0], 'full')
        self.assertEqual(self.sel(['.github/ISSUE_TEMPLATE/x.md'])[0], 'full')

    def test_skill_sync_runs_skill_tests(self):
        """#567: Abgleich der allgemeinen Skills läuft nicht mehr voll."""
        skill = '.claude/skills/ghostwriter-lektorat/' + 'SKILL' + '.md'
        lock = 'ghostwriter-' + 'skills.yml'
        (self.tmp / 'test_skills.py').write_text(f"ROOT / '{lock}'\n", encoding='utf-8')
        for i in range(5, 12):
            (self.tmp / f'test_other{i}.py').write_text('pass\n', encoding='utf-8')
        self.files = sorted(self.tmp.glob('test_*.py'))
        self.assertEqual(self.sel([skill, lock]), ('subset', ['test_skills'], False))
        self.assertEqual(self.sel(['.claude/settings.json'])[0], 'full')   # übriges .claude/ bleibt voll
        mode, tests, _ = select_tests.select([skill, lock])
        self.assertEqual(mode, 'subset')
        self.assertTrue({'test_sync_skills', 'test_check_docs'} <= set(tests))

    def test_apps_files_run_the_tests_that_read_apps(self):
        (self.tmp / 'test_app_x.py').write_text("WEB = ROOT / 'apps' / 'web'\n", encoding='utf-8')
        files = sorted(self.tmp.glob('test_*.py'))
        for path in ('apps/web/app.js', 'apps/shared/x.js', 'apps/web/tests/sw.test.cjs'):
            self.assertEqual(select_tests.select([path], (), files), ('subset', ['test_app_x'], False))

    def test_real_repository_apps_change_runs_app_tests_only(self):
        mode, tests, _ = select_tests.select(['apps/web/app.js'])
        self.assertEqual(mode, 'subset')
        for name in ('test_app_build', 'test_app_web', 'test_team'):
            self.assertIn(name, tests)

    def test_real_repository_start_change_is_small(self):
        mode, tests, _ = select_tests.select(['START.md'])
        self.assertEqual(mode, 'subset')
        self.assertIn('test_check_docs', tests)

    def test_large_selection_becomes_full(self):
        changed = [f'tests/test_other{i}.py' for i in range(5)]
        self.assertEqual(self.sel(changed)[0], 'full')

    def test_importers_are_transitive(self):
        d = Path(tempfile.mkdtemp())
        (d / 'a.py').write_text('x = 1\n', encoding='utf-8')
        (d / 'b.py').write_text('import os, a\n', encoding='utf-8')
        (d / 'c.py').write_text('from b import y\n', encoding='utf-8')
        (d / 'd.py').write_text('# nennt a nur im Kommentar\n', encoding='utf-8')
        self.assertEqual(select_tests.importers('a', sorted(d.glob('*.py'))), {'a', 'b', 'c'})

    def test_real_repository_docs_change_is_small(self):
        mode, tests, satz = select_tests.select([f'{DOCS}/MARKTVERGLEICH-v1.0.md'])
        self.assertEqual(mode, 'subset')
        self.assertIn('test_check_docs', tests)
        self.assertFalse(satz)

    def test_conservative_fallbacks_stay_full(self):   # #833: Rückfälle bleiben erhalten
        for path in ('schemas/ghostwriter.schema.json', 'ghostwriter-manifest.yml', 'workflow.yml', '.github/dependabot.yml',
                     'tests/data/x.yml', 'starter/README.md', 'scripts/docsite/build.py', 'neue-datei-ohne-zuordnung.xyz'):
            self.assertEqual(select_tests.select([path])[0], 'full', path)
        self.assertEqual(select_tests.select(['START.md'], removed=['docs/alt.md'])[0], 'full')   # gelöschte Datei
        self.assertEqual(select_tests.select([])[0], 'full')   # nichts bekannt
        self.assertEqual(self.sel(['scripts/ohne_test.py'])[0], 'full')   # Skript ohne zugeordneten Test

    def test_apps_never_fall_back_to_full_for_known_paths(self):   # #833
        for path in ('apps/web/boot-web.js', 'apps/web/index.html', 'apps/web/sw.js', 'apps/web/version.json',
                     'apps/web/tests/snap.test.cjs', 'apps/claude/app.js', 'apps/shared/x.js'):
            mode, tests, _ = select_tests.select([path])
            self.assertEqual(mode, 'subset', path)
            self.assertIn('test_app_web', tests, path)

    def git_repo(self):
        d = Path(tempfile.mkdtemp())
        run = lambda *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True, text=True)
        run('init', '-q')
        (d / 'a.txt').write_text('a\n'); (d / 'b.txt').write_text('b\n'); (d / 'c.txt').write_text('c\n')
        run('add', '-A'); run('commit', '-q', '-m', '1')
        first = run('rev-parse', 'HEAD').stdout.strip()
        (d / 'a.txt').write_text('a2\n'); (d / 'b.txt').unlink(); (d / 'n.txt').write_text('n\n')
        (d / 'c.txt').rename(d / 'c2.txt')
        run('add', '-A'); run('commit', '-q', '-m', '2')
        return d, first, run('rev-parse', 'HEAD').stdout.strip()

    def test_git_changes_between_commits(self):   # #833: Push auf den Standard-Branch
        d, first, last = self.git_repo()
        changed, removed = select_tests.git_changes(first, last, d)
        self.assertEqual((sorted(changed), sorted(removed)), (['a.txt', 'c2.txt', 'n.txt'], ['b.txt', 'c.txt']))   # Umbenennung = gelöscht + neu

    def test_git_diff_cli_and_unknown_base_means_full(self):   # #833
        out = self.tmp / 'out.txt'
        base = [sys.executable, str(ROOT / 'scripts/select_tests.py'), '--github-output', str(out)]
        done = subprocess.run(base + ['--git-diff', '0' * 40, 'HEAD'], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(done.returncode, 0)
        self.assertIn('mode=full', out.read_text(encoding='utf-8'))   # Vergleichsstand fehlt: im Zweifel alles
        done = subprocess.run(base, cwd=ROOT, capture_output=True, text=True)
        self.assertNotEqual(done.returncode, 0)   # weder --files noch --git-diff

    def test_cli_writes_github_output(self):
        files = self.tmp / 'changed.txt'
        files.write_text(f'{DOCS}/a.md\n', encoding='utf-8')
        out = self.tmp / 'out.txt'
        subprocess.run([sys.executable, str(ROOT / 'scripts/select_tests.py'), '--files', str(files),
                        '--github-output', str(out)], check=True, capture_output=True)
        text = out.read_text(encoding='utf-8')
        self.assertIn('mode=subset', text)
        self.assertIn('satz=0', text)


if __name__ == '__main__':
    unittest.main()
