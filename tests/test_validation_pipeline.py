"""Regressionstests für die Validierung vor dem Aufbau der Buchübersicht."""
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / 'tests/fixtures/adhs'


class HistoricalApprovalTest(unittest.TestCase):
    def setUp(self):
        self.tmp = __import__('tempfile').TemporaryDirectory()
        self.project = Path(self.tmp.name)
        shutil.copytree(FIXTURE, self.project, dirs_exist_ok=True)
        sys.path.insert(0, str(ROOT / 'scripts'))
        import validate_project
        self.validate = validate_project.check_project
        self.entry = {'kind': 'writing', 'id': 'sec-alte-id', 'action': 'granted',
                      'at': '2026-11-04T11:58:24Z', 'by': 'chat', 'commit': '1234567'}
        self.ref = {'entry': 1, 'kind': 'writing', 'id': 'sec-alte-id', 'reason': 'Abschnitt aufgeteilt'}

    def tearDown(self):
        self.tmp.cleanup()

    def check(self, refs, entries=None):
        data = {'entries': entries if entries is not None else [self.entry], 'historical_references': refs}
        (self.project / 'approvals.yml').write_text(yaml.safe_dump(data), encoding='utf-8')
        return self.validate(self.project)

    def test_only_exact_documented_entry_is_exempt(self):
        self.assertFalse(any('sec-alte-id unbekannt' in e for e in self.check([self.ref])))
        errors = self.check([self.ref], [self.entry, self.entry])
        self.assertTrue(any('Eintrag 2:' in e and 'unbekannt' in e for e in errors), errors)
        self.assertTrue(any('unbekannt' in e for e in self.check([])))

    def test_bad_references_are_rejected(self):
        for ref in ({**self.ref, 'id': 'sec-andere-id'}, {**self.ref, 'entry': 2},
                    {**self.ref, 'reason': ' '}):
            with self.subTest(ref=ref):
                self.assertTrue(self.check([ref]))
        self.assertTrue(any('doppelt' in e for e in self.check([self.ref, self.ref])))


class ProfileDesignTest(unittest.TestCase):
    """#1448: profil/<login>.yml trägt nur design und updated; alles andere wird abgelehnt."""
    def setUp(self):
        self.tmp = __import__('tempfile').TemporaryDirectory()
        self.project = Path(self.tmp.name)
        shutil.copytree(FIXTURE, self.project, dirs_exist_ok=True)
        (self.project / 'profil').mkdir()
        sys.path.insert(0, str(ROOT / 'scripts'))
        import validate_project
        self.validate = validate_project.check_project

    def tearDown(self):
        self.tmp.cleanup()

    def profile_errors(self, name, text):
        path = self.project / 'profil' / name
        path.write_text(text, encoding='utf-8')
        return [e for e in self.validate(self.project) if str(path) in e]

    def test_valid_profile_is_accepted(self):
        self.assertEqual(self.profile_errors('peter.yml', 'design: papier\nupdated: "2026-12-17T12:00:00Z"\n'), [])

    def test_unknown_field_and_design_are_rejected(self):
        errors = self.profile_errors('peter.yml', 'design: papier\nupdated: "2026-12-17T12:00:00Z"\nsecret: x\n')
        self.assertTrue(any('secret' in e for e in errors), errors)
        errors = self.profile_errors('peter.yml', 'design: alt\nupdated: "2026-12-17T12:00:00Z"\n')
        self.assertTrue(any('alt' in e for e in errors), errors)

    def test_filename_is_the_lowercase_login(self):
        errors = self.profile_errors('Peter.yml', 'design: papier\nupdated: "2026-12-17T12:00:00Z"\n')
        self.assertTrue(any('Dateiname' in e for e in errors), errors)


class MissingSectionFileTest(unittest.TestCase):
    def setUp(self):
        self.tmp = __import__('tempfile').TemporaryDirectory()
        self.project = Path(self.tmp.name)
        shutil.copytree(FIXTURE, self.project, dirs_exist_ok=True)
        self.config_path = self.project / 'ghostwriter.yml'
        self.config = yaml.safe_load(self.config_path.read_text(encoding='utf-8'))
        chapter_path = Path(self.config['structure']['chapters'][0]['path'])
        self.missing = self.project / chapter_path / 'sections' / 'nicht-vorhanden.md'
        self.config['structure']['chapters'][0]['sections'][0]['path'] = self.missing.relative_to(self.project).as_posix()
        self.config_path.write_text(yaml.safe_dump(self.config, allow_unicode=True, sort_keys=False),
                                    encoding='utf-8')

    def tearDown(self):
        self.tmp.cleanup()

    def test_validator_reports_missing_section_file(self):
        sys.path.insert(0, str(ROOT / 'scripts'))
        import validate_project
        errors = validate_project.check_project(self.project)
        self.assertTrue(any(str(self.missing) in error and 'fehlt' in error for error in errors), errors)

    def test_index_builder_reports_missing_file_without_traceback(self):
        result = subprocess.run([sys.executable, str(ROOT / 'scripts/build_index.py'), str(self.project)],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn('benötigte Projektdatei fehlt', result.stdout)
        self.assertIn(str(self.missing), result.stdout)
        self.assertNotIn('Traceback', result.stderr)

    def test_update_pipeline_validates_before_building_index(self):
        source = (ROOT / 'scripts/update_from_upstream.py').read_text(encoding='utf-8')
        migration = source.index("['scripts/migrate_project.py', '.']")
        validation = source.index("['scripts/validate_project.py', '.']")
        index = source.index("['scripts/build_index.py', '.']")
        self.assertLess(migration, validation)
        self.assertLess(validation, index)


if __name__ == '__main__':
    unittest.main()


class ManuscriptNoteWarningTest(unittest.TestCase):
    """#435: weitere ##-Überschrift nach „## Manuskript“ als Hinweis, nicht als Fehler."""

    def test_heading_after_manuscript_is_warned_not_failed(self):
        import subprocess
        import tempfile
        sys.path.insert(0, str(ROOT / 'scripts'))
        import validate_project
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp)
            shutil.copytree(FIXTURE, project, dirs_exist_ok=True)
            self.assertEqual(validate_project.manuscript_warnings(project), [])
            config = yaml.safe_load((project / 'ghostwriter.yml').read_text(encoding='utf-8'))
            rel = config['structure']['chapters'][0]['sections'][0]['path']
            path = project / rel
            text = path.read_text(encoding='utf-8')
            self.assertIn('\n## Manuskript\n', text)
            path.write_text(text.rstrip('\n') + '\n\n```\n## im Codeblock\n```\n\n## Figurenanalyse\n\nNotiz.\n',
                            encoding='utf-8')
            warnings = validate_project.manuscript_warnings(project)
            self.assertEqual(len(warnings), 1, warnings)
            line = path.read_text(encoding='utf-8').split('\n').index('## Figurenanalyse') + 1
            self.assertTrue(warnings[0].startswith(f'{rel}:{line}: Überschrift „## Figurenanalyse“'), warnings)
            run = subprocess.run([sys.executable, str(ROOT / 'scripts/validate_project.py'), str(project)],
                                 capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
            self.assertIn('⚠', run.stdout)


class AccessProviderTest(unittest.TestCase):
    """#1436: `provider: openhands` ist ein Zugang (ai.accesses), kein Dienst aus providers.yml."""

    def setUp(self):
        import tempfile
        self.tmp = tempfile.TemporaryDirectory()
        self.project = Path(self.tmp.name)
        shutil.copytree(FIXTURE, self.project, dirs_exist_ok=True)
        sys.path.insert(0, str(ROOT / 'scripts'))
        import validate_project
        self.validate = validate_project.check_project
        self.config_path = self.project / 'ghostwriter.yml'
        self.config = yaml.safe_load(self.config_path.read_text(encoding='utf-8'))

    def tearDown(self):
        self.tmp.cleanup()

    def errors_with(self, provider):
        self.config['ai_providers']['available'] = ['tavily']
        self.config['ai_providers']['default']['provider'] = provider
        self.config_path.write_text(yaml.safe_dump(self.config, allow_unicode=True, sort_keys=False), encoding='utf-8')
        return self.validate(self.project)

    def test_access_providers_need_no_entry_in_available(self):
        for provider in ('openhands', 'anthropic', 'google', 'openai', 'local'):
            with self.subTest(provider=provider):
                errors = self.errors_with(provider)
                self.assertFalse([e for e in errors if 'steht nicht in available' in e], errors)

    def test_unknown_provider_is_still_rejected(self):
        errors = self.errors_with('unbekannt')
        self.assertTrue(any('ai_providers.default.provider unbekannt steht nicht in available' in e for e in errors), errors)
