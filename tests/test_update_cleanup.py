"""#664: Der tägliche Update-Lauf räumt am Ende Branches auf, nur in Forks und nur nach fehlerfreiem Update."""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import update_from_upstream as up  # noqa: E402


def load(name):
    data = yaml.safe_load((ROOT / '.github/workflows' / name).read_text(encoding='utf-8'))
    data['_on'] = data.get('on', data.get(True))
    return data


class UpdateCleanupTest(unittest.TestCase):
    def setUp(self):
        self.update = load('update.yml')
        self.cleanup = load('cleanup.yml')
        self.job = self.update['jobs']['cleanup']
        self.cond = ' '.join(str(self.job['if']).split())

    def test_cleanup_is_reusable_and_still_manual(self):
        self.assertIn('workflow_dispatch', self.cleanup['_on'])
        self.assertIn('dry_run', self.cleanup['_on']['workflow_call']['inputs'])

    def test_job_runs_after_update_through_the_same_checked_logic(self):
        self.assertEqual(self.job['needs'], 'update')
        self.assertEqual(self.job['uses'], './.github/workflows/cleanup.yml')
        self.assertEqual(self.job['with'], {'dry_run': False})
        self.assertEqual(self.job['permissions'], {'contents': 'write', 'pull-requests': 'read'})

    def test_conditions_cover_error_dry_run_pause_single_branch_program_and_opt_out(self):
        for part in ("needs.update.result == 'success'", "needs.update.outputs.applied == 'success'",
                     "needs.update.outputs.program != 'true'", "needs.update.outputs.paused != 'true'",
                     'inputs.dry_run != true', "inputs.branch == ''", "vars.GHOSTWRITER_AUTO_CLEANUP != 'false'"):
            self.assertIn(part, self.cond)

    def test_update_job_exposes_what_the_condition_reads(self):
        out = self.update['jobs']['update']['outputs']
        self.assertEqual(set(out), {'program', 'paused', 'applied'})
        self.assertIn('steps.apply.outcome', out['applied'])

    def where(self, repository, upstream):
        step = next(s for s in self.update['jobs']['update']['steps'] if s.get('id') == 'where')
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / 'ghostwriter-manifest.yml').write_text(yaml.safe_dump({'upstream': {'repo': upstream}}) if upstream else '', encoding='utf-8')
            out = Path(d) / 'out'
            env = {**os.environ, 'GITHUB_REPOSITORY': repository, 'GITHUB_OUTPUT': str(out)}
            r = subprocess.run(['bash', '-e', '-o', 'pipefail', '-c', step['run']], cwd=d, env=env, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            return out.read_text(encoding='utf-8').strip()

    def test_program_repository_is_recognised(self):
        self.assertEqual(self.where('ploeffler/GhostWriter', 'ploeffler/GhostWriter'), 'program=true')
        self.assertEqual(self.where('Ploeffler/ghostwriter', 'ploeffler/GhostWriter'), 'program=true')
        self.assertEqual(self.where('chillyconcane/YAWA', 'ploeffler/GhostWriter'), 'program=false')
        self.assertEqual(self.where('chillyconcane/YAWA', None), 'program=false')

    def test_where_step_runs_after_dependencies(self):
        names = [s.get('name') for s in self.update['jobs']['update']['steps']]
        self.assertLess(names.index('Abhängigkeiten installieren'), names.index('Programm-Repository erkennen'))


class WebsiteManagedTest(unittest.TestCase):
    """#1109: `website/` gehört zum Programm; das Update zieht die Startseiten samt Versionszeile mit."""

    def test_manifest_manages_website(self):
        manifest = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
        self.assertIn('website/', manifest['managed'])
        self.assertNotIn('website/', manifest['book'])
        for name in ('website/index.html', 'website/index.en.html'):
            self.assertTrue((ROOT / name).is_file(), name)

    def test_update_replaces_starter_page_with_upstream_state(self):
        def git(cwd, *args):
            return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *args], cwd=cwd, check=True,
                                  capture_output=True, text=True).stdout.strip()

        with tempfile.TemporaryDirectory() as d:
            wt = Path(d)
            git(wt, 'init', '-q', '-b', 'main')
            (wt / 'website').mkdir()
            (wt / 'website/index.html').write_text('<p>Starter ohne Versionsangabe</p>\n', encoding='utf-8')
            git(wt, 'add', '-A')
            git(wt, 'commit', '-qm', 'Alter Starter')
            git(wt, 'checkout', '-q', '-b', 'up')
            (wt / 'website/index.html').write_text('<p>Veröffentlicht ist Version 9.9.9.</p>\n', encoding='utf-8')
            git(wt, 'add', '-A')
            git(wt, 'commit', '-qm', 'Neuer Programmstand')
            up_rev = git(wt, 'rev-parse', 'up')
            git(wt, 'checkout', '-q', 'main')

            conflicts, skipped = up.resolve_paths(str(wt), up_rev, {'managed': ['website/'], 'book': []}, True)

            self.assertEqual((conflicts, skipped), ([], []))
            self.assertIn('Version 9.9.9', (wt / 'website/index.html').read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
