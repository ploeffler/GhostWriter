"""Doku-Abgleich: die Prüfung selbst läuft und findet nichts (ohne ghostwriter-ui)."""
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from shutil import copy2, copytree
from unittest.mock import patch

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import check_docs
import build_start


class CheckDocsTest(unittest.TestCase):
    def test_upstream_only_workflows_match_the_manifest(self):
        """#1380: Jeder Workflow, dessen Jobs alle die Bedingung tragen, steht im Manifest unter upstream_only."""
        problems = []
        check_docs.check_upstream_only(problems)
        self.assertEqual(problems, [])
        real = check_docs.read
        with patch.object(check_docs, 'read',
                          lambda rel: 'name: x\n' if rel == 'ghostwriter-manifest.yml' else real(rel)):
            problems = []
            check_docs.check_upstream_only(problems)
        self.assertTrue(any('upstream_only' in p and 'queue-watch.yml' in p for p in problems), problems)

    def test_step_condition_does_not_make_a_workflow_upstream_only(self):
        """#1495: cleanup.yml trägt die Bedingung nur am Step „Namen“; der Workflow läuft auch in Bibliotheken."""
        text = (ROOT / '.github/workflows/cleanup.yml').read_text(encoding='utf-8')
        self.assertFalse(check_docs.is_upstream_only_workflow(text))
        manifest = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
        self.assertNotIn('.github/workflows/cleanup.yml', manifest.get('upstream_only') or [])

    def test_job_condition_marks_a_workflow_upstream_only(self):
        text = ("jobs:\n  x:\n    if: github.repository == 'ploeffler/GhostWriter'\n"
                "    runs-on: ubuntu-latest\n    steps: []\n")
        self.assertTrue(check_docs.is_upstream_only_workflow(text))

    def test_local_workflow_calls_are_found_and_checked(self):
        """#1495: update.yml ruft cleanup.yml auf; der Aufruf muss auf einen ausgelieferten Workflow zeigen."""
        text = "jobs:\n  cleanup:\n    uses: ./.github/workflows/cleanup.yml\n"
        self.assertEqual(check_docs.local_workflow_calls(text), ['cleanup.yml'])
        problems = []
        check_docs.check_local_workflow_calls(problems)
        self.assertEqual(problems, [])

    def test_local_call_to_an_upstream_only_workflow_is_reported(self):
        """#1495: Wird der aufgerufene Workflow im Buch entfernt, bleibt update.yml dort ungültig (HTTP 422)."""
        real = check_docs.read
        with patch.object(check_docs, 'read',
                          lambda rel: 'upstream_only:\n  - .github/workflows/cleanup.yml\n'
                          if rel == 'ghostwriter-manifest.yml' else real(rel)):
            problems = []
            check_docs.check_local_workflow_calls(problems)
        self.assertTrue(any('update.yml' in p and 'cleanup.yml' in p for p in problems), problems)

    def test_upstream_only_entries_without_the_condition_are_reported(self):
        real = check_docs.read
        extra = '\nupstream_only:\n  - .github/workflows/validate.yml\n'
        with patch.object(check_docs, 'is_upstream_repository', lambda manifest: True), \
                patch.object(check_docs, 'read',
                             lambda rel: real(rel) + extra if rel == 'ghostwriter-manifest.yml' else real(rel)):
            problems = []
            check_docs.check_upstream_only(problems)
        self.assertTrue(any('validate.yml' in p and 'upstream_only' in p for p in problems), problems)

    def test_upstream_only_missing_files_are_no_error_in_a_book(self):
        """#1380: In Buch- und Bibliotheksrepos fehlen die Upstream-Workflows absichtlich, das ist kein Fehler."""
        with patch.object(check_docs, 'is_upstream_repository', lambda manifest: False):
            problems = []
            check_docs.check_upstream_only(problems)
        self.assertEqual(problems, [])

    def test_data_model_runs_links(self):
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/check_docs.py')], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_schema_subfields_need_documentation_without_book(self):
        """Unterfelder aus dem Schema (z. B. print.paper) müssen im Datenmodell stehen, auch wenn das Repository
        kein Buch mit diesen Feldern hat (Fehler in Bibliotheken, z. B. chillyconcane/YAWA#140)."""
        real = check_docs.read

        def fake(rel):
            text = real(rel)
            return text.replace('`paper`', 'Papier') if rel == 'docs/DATA-MODEL.md' else text
        problems = []
        with patch.object(check_docs, 'read', fake):
            check_docs.check_data_model(problems)
        self.assertIn('Feld `print.paper` aus ghostwriter.yml fehlt in docs/DATA-MODEL.md', problems)
        problems = []
        check_docs.check_data_model(problems)
        self.assertEqual(problems, [])

    def test_plugin_names_under_plugins_are_not_data_model_fields(self):
        """Pluginnamen unter `plugins` (z. B. plugins.erinnerung) sind keine Felder des Datenmodells (#1018)."""
        real = check_docs.read

        def fake(rel):
            if rel == 'ghostwriter.yml':
                return real(rel) + '\nplugins:\n  erinnerung: {}\n  film:\n    x: 1\n'
            return real(rel)
        problems = []
        with patch.object(check_docs, 'read', fake):
            check_docs.check_data_model(problems)
        self.assertEqual(problems, [])

    def test_planning_links_work_in_managed_book_files(self):
        manifest = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
        planning_docs = [
            'docs/AUFTRAEGE-v1.0.md',
            'docs/ENTSCHEIDUNGEN-v1.0.md',
            'docs/PLANUNGSSTAND-v1.0.md',
        ]
        with tempfile.TemporaryDirectory() as tmp:
            book = Path(tmp)
            for entry in manifest['managed']:
                source, target = ROOT / entry, book / entry
                if source.is_dir():
                    copytree(source, target)
                elif source.is_file():
                    target.parent.mkdir(parents=True, exist_ok=True)
                    copy2(source, target)
            for path in planning_docs:
                self.assertTrue((book / path).is_file(), path)
            problems = []
            with patch.object(check_docs, 'ROOT', book), patch.object(check_docs, 'DOCS', planning_docs):
                check_docs.check_links(problems)
            self.assertEqual(problems, [], '\n'.join(problems))

    def test_doc_links_work_in_library_without_apps(self):
        """Ein Buch-Branch einer Bibliothek hat nur verwaltete Dateien und Buchdateien, z. B. kein `apps/` (#466).
        Alle Doku-Links müssen dort trotzdem auflösen."""
        manifest = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
        with tempfile.TemporaryDirectory() as tmp:
            book = Path(tmp)
            for entry in manifest['managed'] + manifest.get('book', []):
                # Programmdateien unter apps/ werden in einer Bibliothekskopie
                # nicht mitgeführt; dieses Szenario prüft Links ohne App-Hülle.
                if entry == 'apps' or entry.startswith('apps/'):
                    continue
                source, target = ROOT / entry, book / entry
                if source.is_dir():
                    copytree(source, target)
                elif source.is_file():
                    target.parent.mkdir(parents=True, exist_ok=True)
                    copy2(source, target)
            self.assertFalse((book / 'apps').exists())
            docs = [rel for rel in check_docs.DOCS if (book / rel).is_file()]
            self.assertIn('docs/CHAT-APPS.md', docs)
            self.assertIn('docs/CHAT-APPS.en.md', docs)
            problems = []
            with patch.object(check_docs, 'ROOT', book), patch.object(check_docs, 'DOCS', docs):
                check_docs.check_links(problems)
            self.assertEqual(problems, [], '\n'.join(problems))

    def test_codex_credit_requires_its_own_line_in_both_languages(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'templates').mkdir()
            (root / 'assets').mkdir()
            (root / 'assets/logo.svg').write_text('<svg/>')
            (root / 'templates/branding.yml').write_text(
                'credit:\n  text: Claude Deutsch\n  text_en: Claude English\n'
                '  codex_text: Codex Deutsch\n  codex_text_en: Codex English\n')
            logo = '<img src="assets/logo.svg">'
            with patch.object(check_docs, 'ROOT', root), patch.object(check_docs, 'DOCS', ['README.md', 'README.en.md']):
                for suffix, language in [('', 'Deutsch'), ('.en', 'English')]:
                    (root / f'README{suffix}.md').write_text(
                        f'<p><sub>Claude {language}<br>Codex {language}</sub>{logo}</p>')
                problems = []
                check_docs.check_credit(problems)
                self.assertEqual(problems, [])
                for bad in ['Claude English', 'Claude English · Codex English', 'Codex English<br>Claude English']:
                    with self.subTest(footer=bad):
                        (root / 'README.en.md').write_text(f'<p><sub>{bad}</sub>{logo}</p>')
                        problems = []
                        check_docs.check_credit(problems)
                        self.assertTrue(any('Codex-Hinweis' in message for message in problems))
                (root / 'templates/test.md').write_text('Codex Deutsch')
                problems = []
                check_docs.check_credit(problems)
                self.assertTrue(any('Buchvorlage templates/test.md' in message for message in problems))



class GeneratedStartTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.ui = self.root / 'ui'
        self.write('ui/templates/test.html', '<button data-a="section.update">')
        self.write('templates/ui/BEFUELLUNG.md', '| `section.update` | `PATCH /v1/example` |\n')
        self.write('docs/API-CONTRACT.md', '`/v1/example`\n')
        self.write('templates/branding.yml', 'credit:\n  text: Beispielhinweis\n')
        self.root_patch = patch.object(check_docs, 'ROOT', self.root)
        self.root_patch.start()
        self.addCleanup(self.root_patch.stop)

    def write(self, name, content):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding='utf-8')

    def test_generated_start_checks_actions_in_modules(self):
        self.write('START.md', check_docs.GENERATED_START_MARKER + '\nEinstieg\n')
        self.write('docs/start/schreiben-ins-repository.md', 'Ablauf `section.update`\n')
        problems = []
        check_docs.check_actions(self.ui, problems)
        self.assertEqual(problems, [])
        self.write('docs/start/schreiben-ins-repository.md', 'Aktion fehlt\n')
        check_docs.check_actions(self.ui, problems)
        self.assertTrue(any('section.update' in message for message in problems))

    def test_real_generated_starts_preserve_action_checks(self):
        source = (ROOT / 'START.md').read_text(encoding='utf-8')
        table = (ROOT / 'templates/ui/BEFUELLUNG.md').read_text(encoding='utf-8')
        api = (ROOT / 'docs/API-CONTRACT.md').read_text(encoding='utf-8')
        self.write('templates/ui/BEFUELLUNG.md', table)
        self.write('docs/API-CONTRACT.md', api)
        buttons = '\n'.join(f'<button data-a="{name}">'
                            for name in check_docs.action_table(table))
        self.write('ui/templates/test.html', buttons)
        self.write('START.md', source)
        canonical = []
        check_docs.check_actions(self.ui, canonical)
        for language in ('de', 'en'):
            with self.subTest(language=language):
                template = (ROOT / f'templates/start/{language}.md').read_text(encoding='utf-8')
                outputs = build_start.render(source, template, repo='owner/books',
                                             branch='buch/test', default_branch='main', config={})
                for name, content in outputs.items():
                    self.write(name, content)
                problems = []
                check_docs.check_actions(self.ui, problems)
                self.assertEqual(problems, canonical)

    def test_missing_generated_write_instructions_are_reported(self):
        self.write('START.md', check_docs.GENERATED_START_MARKER + '\nEinstieg\n')
        problems = []
        check_docs.check_actions(self.ui, problems)
        self.assertTrue(any('schreiben-ins-repository.md fehlt' in message for message in problems))

    def test_full_start_still_requires_actions(self):
        self.write('START.md', '# Vollständige Anleitung\n')
        self.write('docs/start/schreiben-ins-repository.md', '`section.update`\n')
        problems = []
        check_docs.check_actions(self.ui, problems)
        self.assertTrue(any('section.update' in message for message in problems))

    def test_credit_exemption_applies_only_to_generated_start(self):
        self.write('START.md', check_docs.GENERATED_START_MARKER + '\nEinstieg\n')
        self.write('README.md', '# Ohne Fußzeile\n')
        with patch.object(check_docs, 'DOCS', ['START.md', 'README.md']):
            problems = []
            check_docs.check_credit(problems)
            self.assertFalse(any('START.md' in message for message in problems))
            self.assertTrue(any('README.md' in message for message in problems))
            self.write('START.md', '# Vollständige Anleitung\n')
            problems = []
            check_docs.check_credit(problems)
            self.assertTrue(any('START.md' in message for message in problems))


class UiVersionTest(unittest.TestCase):
    """#837: eingetragene UI-Version und VERSION am eingetragenen Commit stimmen überein."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / 'templates/ui').mkdir(parents=True)
        (self.root / 'ui').mkdir()
        patcher = patch.object(check_docs, 'ROOT', self.root)
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_check(self, pinned, actual):
        (self.root / 'templates/ui/ghostwriter-ui.yml').write_text(f'repo: x/y\nversion: {pinned}\ncommit: {"a" * 40}\n')
        if actual is not None:
            (self.root / 'ui/VERSION').write_text(actual + '\n')
        problems = []
        check_docs.check_ui_version(self.root / 'ui', problems)
        return problems

    def test_matching_versions_pass(self):
        self.assertEqual(self.run_check('1.8.0-dev.1', '1.8.0-dev.1'), [])
        self.assertEqual(self.run_check('1.8.0', '1.8.0'), [])

    def test_mismatch_is_reported_with_both_versions(self):
        problems = self.run_check('1.8.0-dev.1', '1.8.0-dev.2')
        self.assertEqual(len(problems), 1)
        self.assertIn('1.8.0-dev.1', problems[0])
        self.assertIn('1.8.0-dev.2', problems[0])

    def test_missing_version_file_and_wrong_form_are_reported(self):
        self.assertIn('keine Datei VERSION', ' '.join(self.run_check('1.8.0', None)))
        self.assertTrue(any('nicht die Form' in p for p in self.run_check('0.82.0-rc.1', '0.82.0-rc.1')))

    def test_repository_pin_form_is_valid(self):
        pin = yaml.safe_load((ROOT / 'templates/ui/ghostwriter-ui.yml').read_text(encoding='utf-8'))
        from sync_skills import VERSION_RE
        self.assertRegex(str(pin['version']), VERSION_RE)


class RoadmapPageTest(unittest.TestCase):
    """Prüfung 9 (#877): die öffentliche Roadmap fällt nicht hinter Manifest-Version und workflow.yml zurück."""

    def problems(self, manifest=None, de=None, en=None, workflow=None):
        real = check_docs.read
        replace = {'ghostwriter-manifest.yml': manifest, 'docs/ROADMAP.md': de, 'docs/ROADMAP.en.md': en, 'workflow.yml': workflow}

        def fake(rel):
            text = real(rel)
            func = replace.get(rel)
            return func(text) if func else text
        out = []
        with patch.object(check_docs, 'read', fake):
            check_docs.check_roadmap_page(out)
        return out

    def test_current_roadmap_matches(self):
        self.assertEqual(self.problems(), [])

    def test_parse_sections(self):
        # Den Parser an einem festen Beispiel prüfen; der reale Release-Stand wird separat geprüft.
        text = """# Roadmap
## Veröffentlicht
| Version | Schwerpunkt |
|---|---|
| **1.8** | Vorhanden |
## In Entwicklung (1.9, noch nicht veröffentlicht)
Nächster Schritt.
## Geplant
| Version | Planung |
|---|---|
| **2.5 · Übersetzung** | Später |
"""
        got = check_docs.parse_roadmap(text, 'de')
        self.assertIn((1, 8, 0, 0), got['released'])
        self.assertEqual(got['dev'], {(1, 9, 0, 0)})
        self.assertIn((2, 5, 0, 0), got['planned'])

    def test_new_release_without_roadmap_update(self):
        def add_stale(text):
            return text + '\n| **9.9.9** | Test |\n'
        out = self.problems(manifest=lambda t: re.sub(r'^version: \S+', 'version: 9.9.9', t, count=1, flags=re.M),
                            de=add_stale, en=add_stale)
        self.assertTrue(any('9.9.9 aus ghostwriter-manifest.yml fehlt unter „Veröffentlicht“' in p for p in out), out)
        self.assertTrue(any('9.9.9 stehen noch unter „In Entwicklung“' in p for p in out), out)
        self.assertEqual(len(out), 4)   # je Sprache beide Meldungen

    def test_release_candidate_needs_no_released_row(self):
        # Ein Release-Kandidat der nächsten Patch-Version braucht keine Zeile unter „Veröffentlicht“.
        # Aus der Manifest-Version abgeleitet: eine feste Nummer läge nach jedem Release hinter den Schritten in workflow.yml.
        major, minor, patch_no, _ = check_docs.version_key(yaml.safe_load(check_docs.read('ghostwriter-manifest.yml'))['version'])
        rc = f'version: {major}.{minor}.{patch_no + 1}-rc.1'
        out = self.problems(manifest=lambda t: re.sub(r'^version: \S+', rc, t, count=1, flags=re.M))
        self.assertEqual(out, [])

    def test_workflow_step_missing_in_roadmap(self):
        line = '      - {version: "v0.8", goal: manuscript_import_and_continuity_review}'
        out = self.problems(workflow=lambda t: t.replace(line, '      - {version: "v3.0", goal: later}\n' + line, 1))
        self.assertTrue(any('Schritt v3.0 aus workflow.yml fehlt' in p for p in out), out)
        self.assertEqual(len(out), 2)   # je Sprache

    def test_languages_must_match(self):
        out = self.problems(en=lambda t: t.replace('| **2.5 · Translation** |', '| **2.6 · Translation** |'))
        self.assertTrue(any('nicht dieselben Versionen: 2.5.0, 2.6.0' in p for p in out), out)

    def test_missing_file_is_reported(self):
        def boom(rel):
            raise OSError(rel)
        real = check_docs.read
        with patch.object(check_docs, 'read', lambda rel: boom(rel) if rel == 'docs/ROADMAP.en.md' else real(rel)):
            out = []
            check_docs.check_roadmap_page(out)
        self.assertEqual(out, ['docs/ROADMAP.en.md fehlt (öffentliche Roadmap, #877)'])


def real_text(rel):
    return (ROOT / rel).read_text(encoding='utf-8')


class VersionNotesTest(unittest.TestCase):
    """Prüfung 10 (#1068, #1660): README-Kachel, Startseite und die erzeugten Grafiken nennen die Manifest-Version."""

    def problems(self, strict=False, manifest=None, page=None):
        real = check_docs.read

        def fake(rel):
            text = real(rel)
            if manifest and rel == 'ghostwriter-manifest.yml':
                return manifest(text)
            if page and rel in page:
                return page[rel](text)
            return text
        problems, hints = [], []
        with patch.object(check_docs, 'read', fake):
            check_docs.check_version_notes(problems, hints, strict)
        return problems, hints

    def test_current_pages_match(self):
        self.assertEqual(self.problems(), ([], []))

    def test_stale_version_is_hint_outside_release(self):
        problems, hints = self.problems(manifest=lambda t: re.sub(r'^version: \S+', 'version: 9.9.9', t, count=1, flags=re.M))
        self.assertEqual(problems, [])
        self.assertEqual(len(hints), 6, 'vier Textstellen und die zwei erzeugten Kacheln (#1660)')
        self.assertTrue(all('Version 9.9.9 genannt' not in h for h in hints), hints)

    def test_stale_version_is_error_on_release(self):
        problems, hints = self.problems(strict=True, manifest=lambda t: re.sub(r'^version: \S+', 'version: 9.9.9', t, count=1, flags=re.M))
        self.assertEqual(hints, [])
        self.assertEqual(len(problems), 6)

    def test_kachel_hinweis_nennt_das_skript(self):
        """#1660: die erzeugten Roadmap-Kacheln werden über das Skript nachgezogen, nicht von Hand."""
        _, hints = self.problems(manifest=lambda t: re.sub(r'^version: \S+', 'version: 9.9.9', t, count=1, flags=re.M))
        kachel = [h for h in hints if h.startswith('assets/readme/ausblick.svg')]
        self.assertEqual(len(kachel), 1, hints)
        self.assertIn('build_readme_callouts.py', kachel[0])
        self.assertRegex(kachel[0], r'Version \d+\.\d+\.\d+ genannt')

    def test_missing_note_is_hint_outside_release(self):
        """Starter aus älteren Programmständen haben die Versionszeile nie bekommen (#1109)."""
        problems, hints = self.problems(page={'README.md': lambda t: re.sub(r'Veröffentlicht ist Version [\d.]+\.', '', t)})
        self.assertEqual(problems, [])
        self.assertEqual(len(hints), 1)
        self.assertTrue(hints[0].startswith('README.md: Versionsangabe fehlt'), hints)
        self.assertIn('älteren Starter', hints[0])

    def test_missing_note_is_error_on_release(self):
        problems, hints = self.problems(strict=True, page={'README.md': lambda t: re.sub(r'Veröffentlicht ist Version [\d.]+\.', '', t)})
        self.assertEqual(hints, [])
        self.assertTrue(any(p.startswith('README.md: Versionsangabe fehlt') for p in problems), problems)

    def test_starter_page_without_note_is_skipped_with_hint(self):
        """Buchbranches aus einem älteren Starter: die Startseite ohne Versionszeile blockiert validate nicht (#1109)."""
        strip = lambda t: re.sub(r'Veröffentlicht ist Version [\d.]+\.', '', t)
        problems, hints = self.problems(page={'website/index.html': strip})
        self.assertEqual(problems, [])
        self.assertEqual(len(hints), 1)
        self.assertTrue(hints[0].startswith('website/index.html: Versionsangabe fehlt'), hints)

    def test_release_branch_detected(self):
        with patch.dict('os.environ', {'GITHUB_HEAD_REF': 'release/1.8.15'}, clear=False):
            self.assertTrue(check_docs.on_release_branch())
        with patch.dict('os.environ', {'GITHUB_HEAD_REF': 'feat/x', 'GITHUB_REF_NAME': 'feat/x'}, clear=False):
            with patch.object(check_docs.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, 'feat/x\n', '')):
                self.assertFalse(check_docs.on_release_branch())


if __name__ == '__main__':
    unittest.main()
