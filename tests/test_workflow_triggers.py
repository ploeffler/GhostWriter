"""#287: Pushes auf Arbeits-Branches legen keine Workflow-Läufe an (weniger Läufe, weniger E-Mails)."""
import fnmatch
import pathlib
import tempfile
import unittest

import yaml

from scripts.check_workflow_consistency import workflow_trigger_errors

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORKFLOWS = ['validate.yml', 'index.yml', 'edition.yml', 'library.yml']
WORK_BRANCHES = ['ghostwriter/buch/x', 'ghostwriter/chat/2026-11-13-a', 'codex/x', 'claude/x', 'feat/x', 'fix/x']
BOOK_BRANCHES = ['main', 'buch/x']


def push_filter(name):
    data = yaml.safe_load((ROOT / '.github' / 'workflows' / name).read_text(encoding='utf-8'))
    on = data.get('on', data.get(True))
    return on['push'].get('branches-ignore', [])


def ignored(patterns, branch):
    # GitHub-Glob: ** passt auch über „/“ hinweg; fnmatch-* tut das ebenfalls.
    return any(fnmatch.fnmatchcase(branch, p.replace('**', '*')) for p in patterns)


class WorkflowTriggerTest(unittest.TestCase):
    def test_work_branches_start_no_push_run(self):
        for name in WORKFLOWS:
            patterns = push_filter(name)
            for b in WORK_BRANCHES:
                self.assertTrue(ignored(patterns, b), f'{name}: {b} würde einen Lauf starten')

    def test_book_branches_still_run(self):
        for name in WORKFLOWS:
            patterns = push_filter(name)
            for b in BOOK_BRANCHES:
                self.assertFalse(ignored(patterns, b), f'{name}: {b} wäre ausgeschlossen')


class ValidateDoubleRunTest(unittest.TestCase):
    """#485: kein zweiter Volllauf auf dem Standard-Branch für einen schon geprüften Baum."""

    def setUp(self):
        self.text = (ROOT / '.github' / 'workflows' / 'validate.yml').read_text(encoding='utf-8')
        self.data = yaml.safe_load(self.text)

    def steps(self):
        return self.data['jobs']['validate']['steps']

    def test_newest_push_cancels_older_run(self):
        self.assertIs(self.data['concurrency']['cancel-in-progress'], True)

    def test_full_pr_run_records_tree_as_last_step(self):
        last = self.steps()[-1]
        self.assertEqual(last.get('uses'), 'actions/upload-artifact@v4')
        self.assertEqual(last['with']['name'], 'validate-full-${{ steps.scope.outputs.tree }}')
        self.assertIn("github.event_name == 'pull_request'", last['if'])
        self.assertIn("steps.scope.outputs.mode == 'full'", last['if'])

    def test_default_branch_skips_tests_for_checked_tree(self):
        scope = next(s for s in self.steps() if s.get('id') == 'scope')
        self.assertIn('actions/artifacts?name=validate-full-$tree', scope['run'])
        self.assertIn('mode=skip', scope['run'])
        tests = next(s for s in self.steps() if s.get('name', '').startswith('Tests'))
        self.assertIn('"$MODE" = "skip"', tests['run'])
        self.assertEqual(self.data['permissions'].get('actions'), 'read')


class ValidateScopeTest(unittest.TestCase):
    """#833: Die volle Suite läuft nicht bei jedem Push; sie läuft im Release-PR und beim Handstart."""

    def setUp(self):
        self.data = yaml.safe_load((ROOT / '.github' / 'workflows' / 'validate.yml').read_text(encoding='utf-8'))
        steps = self.data['jobs']['validate']['steps']
        self.scope = next(s for s in steps if s.get('id') == 'scope')['run']

    def test_triggers_have_manual_start_and_no_schedule(self):
        on = self.data.get('on', self.data.get(True))
        self.assertIn('workflow_dispatch', on)
        self.assertNotIn('schedule', on)

    def test_manual_start_and_release_pr_run_everything(self):
        first = self.scope.index('workflow_dispatch')
        self.assertLess(first, self.scope.index('release/*'))
        self.assertLess(self.scope.index('release/*'), self.scope.index('select_tests.py'))   # vor jeder Auswahl
        self.assertIn('$HEAD_REF', self.scope)

    def test_default_branch_push_uses_selection_from_the_push(self):
        self.assertIn('select_tests.py --git-diff "$BEFORE" "$GITHUB_SHA"', self.scope)
        self.assertIn('github.event.before', yaml.safe_dump(self.data['jobs']['validate']['steps']))

    def test_unknown_state_ends_in_full_run(self):
        self.assertRegex(self.scope.rstrip(), r'else\s+full "Alle Tests"\s+fi$')

    def test_scope_script_is_valid_shell(self):
        import subprocess, tempfile
        with tempfile.NamedTemporaryFile('w', suffix='.sh', delete=False) as fh:
            fh.write(self.scope)
        done = subprocess.run(['bash', '-n', fh.name], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)


if __name__ == '__main__':
    unittest.main()


class LibraryStartsSiteAfterDeleteTest(unittest.TestCase):
    """#927: Nach dem Löschen eines Buch-Branches baut site.yml die Seite neu (ein Commit mit GITHUB_TOKEN startet sie nicht)."""

    def setUp(self):
        self.data = yaml.safe_load((ROOT / '.github' / 'workflows' / 'library.yml').read_text(encoding='utf-8'))

    def test_delete_event_triggers_library_run(self):
        self.assertIn('delete', self.data.get('on', self.data.get(True)))

    def test_step_dispatches_site_workflow_on_branch_delete_only(self):
        step = next(s for s in self.data['jobs']['library']['steps'] if 'site.yml' in s.get('run', ''))
        self.assertIn("github.event_name == 'delete'", step['if'])
        self.assertIn('gh workflow run site.yml', step['run'])
        self.assertTrue(step.get('continue-on-error'))

    def test_token_may_start_workflows(self):
        self.assertEqual(self.data['permissions'].get('actions'), 'write')


class BranchFetchTest(unittest.TestCase):
    """#950: „Branches holen“ lädt nur Bäume (blobless) und fällt auf den vollen Abruf zurück."""

    def setUp(self):
        self.text = (ROOT / '.github' / 'workflows' / 'validate.yml').read_text(encoding='utf-8')

    def test_branch_fetches_are_blobless_with_full_fallback(self):
        fetches = [line for line in self.text.splitlines() if 'refs/heads/*:refs/remotes/origin/*' in line]
        self.assertEqual(len(fetches), 3)
        for line in fetches:
            self.assertIn('--filter=blob:none', line)
            self.assertIn('|| git fetch', line)


class WorkflowRunTriggerTest(unittest.TestCase):
    """#1349: `workflow_run` muss vorhandene Workflows nennen, sonst ist die Datei ungültig."""

    def test_queue_watch_lists_existing_workflows(self):
        data = yaml.safe_load((ROOT / '.github' / 'workflows' / 'queue-watch.yml').read_text(encoding='utf-8'))
        on = data.get('on', data.get(True))
        self.assertEqual(on['workflow_run']['workflows'], ['Projektdateien prüfen', 'Merge-Wächter'])

    def test_checker_flags_missing_and_unknown_workflows(self):
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder)
            (path / 'a.yml').write_text('name: A\non:\n  workflow_run:\n    types: [completed]\n', encoding='utf-8')
            (path / 'b.yml').write_text('name: B\non:\n  workflow_run:\n    types: [completed]\n    workflows: [A, Fehlt]\n', encoding='utf-8')
            errors = workflow_trigger_errors(path)
        self.assertTrue(any('workflow_run braucht eine Liste workflows' in e for e in errors))
        self.assertTrue(any("unbekannten Workflow 'Fehlt'" in e for e in errors))


if __name__ == "__main__":
    unittest.main()


class PublishWorkflowTest(unittest.TestCase):
    """#1329, Q586: publish.yml startet die Ziele bibliotheksweiter Plugins nur von Hand (Probelauf oder veröffentlichen)."""

    def setUp(self):
        self.data = yaml.safe_load((ROOT / '.github' / 'workflows' / 'publish.yml').read_text(encoding='utf-8'))

    def steps(self):
        return self.data['jobs']['publish']['steps']

    def test_only_manual_start(self):
        on = self.data.get('on', self.data.get(True))
        self.assertEqual(list(on), ['workflow_dispatch'])
        self.assertEqual(set(on['workflow_dispatch']['inputs']), {'target', 'apply'})
        self.assertEqual(on['workflow_dispatch']['inputs']['apply']['type'], 'boolean')
        self.assertIs(on['workflow_dispatch']['inputs']['apply']['default'], False)
        self.assertEqual(on['workflow_dispatch']['inputs']['target']['default'], '')

    def test_not_in_program_repository(self):
        self.assertEqual(self.data['jobs']['publish']['if'], "github.repository != 'ploeffler/GhostWriter'")

    def test_minimal_permissions(self):
        self.assertEqual(self.data['permissions'], {'contents': 'write'})
        self.assertNotIn('permissions', self.data['jobs']['publish'])

    def test_secrets_only_in_the_run_step(self):
        holders = [s.get('name') for s in self.steps()
                   if any(str(v).startswith('${{ secrets.') for v in (s.get('env') or {}).values())]
        self.assertEqual(holders, ['Ziele ausführen'])
        scope = next(s for s in self.steps() if s.get('name') == 'Umfang aus den Eingaben')
        self.assertEqual(set(scope['env']), {'TARGET_IN', 'APPLY_IN'})

    def test_inputs_only_through_env(self):
        for step in self.steps():
            self.assertNotIn('${{ inputs.', str(step.get('run') or ''), step.get('name'))

    def test_state_is_committed(self):
        text = str(self.steps()[-1].get('run') or '')
        self.assertIn('plugins/publish/status.yml', text)
        self.assertIn('git pull --rebase', text, 'erst aufholen, dann schieben')
        self.assertIn('git push', text)

    def test_state_is_saved_even_when_a_target_fails(self):
        # Endet library-run rot, muss der Stand trotzdem auf die Karte; der Lauf bleibt rot (Schritt davor).
        self.assertEqual(self.steps()[-1].get('if'), 'always()')
        self.assertNotIn('if', self.steps()[-2], 'der Lauf selbst bleibt ohne Bedingung')

    def test_webspace_tools_are_installed(self):
        step = next(s for s in self.steps() if s.get('name') == 'Werkzeuge für Webspace-Ziele')
        for tool in ('lftp', 'rsync', 'openssh-client'):
            self.assertIn(tool, step['run'])

    def test_tools_like_the_site_workflow(self):
        # build_site.py braucht die Werkzeuge aus scripts/docsite/requirements.txt (wie site.yml).
        install = next(s for s in self.steps() if s.get('name') == 'Werkzeuge installieren')
        self.assertEqual(install['run'], 'pip install -r scripts/docsite/requirements.txt')
