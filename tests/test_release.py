import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import release  # noqa: E402


def make_root(tmp, version='1.0.0', de=True, en=True):
    root = Path(tmp)
    (root / 'docs').mkdir()
    (root / 'ghostwriter-manifest.yml').write_text(f'version: {version}\n')
    (root / 'docs/UPDATES.md').write_text(('**1.0.0:** Neu.\n\n' if de else '') + '**0.9.0:** Alt.\n')
    (root / 'docs/UPDATES.en.md').write_text(('**1.0.0** adds new.\n\n' if en else '') + '**0.9.0:** Old.\n')
    return root


class ReleaseTest(unittest.TestCase):
    def test_tag_name_follows_existing_tags(self):
        self.assertEqual(release.tag_name('0.9.0'), 'v0.9')
        self.assertEqual(release.tag_name('1.0.0'), 'v1.0')
        self.assertEqual(release.tag_name('1.0.1'), 'v1.0.1')
        with self.assertRaises(ValueError):
            release.tag_name('1.0')

    def test_prerelease_tag_and_branch_rules(self):
        self.assertEqual(release.tag_name('1.0.0', '1'), 'v1.0-rc.1')
        self.assertEqual(release.tag_name('1.0.1', 2), 'v1.0.1-rc.2')
        for bad in ('0', 'a', '-1'):
            with self.assertRaises(ValueError):
                release.tag_name('1.0.0', bad)
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            self.assertEqual(release.check('1.0.0', '1.0.0', root, prerelease='1', ref='release/1.0.0'), [])
            self.assertTrue(release.check('1.0.0', '1.0.0', root, prerelease='1', ref='main'))
            self.assertTrue(release.check('1.0.0', '1.0.0', root, ref='release/1.0.0'))
            self.assertEqual(release.check('1.0.0', '1.0.0', root, ref='main'), [])

    def test_check_passes_with_matching_confirmation(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(release.check('1.0.0', '1.0.0', make_root(tmp)), [])

    def test_check_refuses_open_milestone(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            problems = ' '.join(release.check('1.0.0', '1.0.0', root, milestone=31))
            self.assertIn('31 nicht gelieferte Issues', problems)
            self.assertIn('Meilenstein 1.0.0', problems)

    def test_check_accepts_empty_milestone(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(release.check('1.0.0', '1.0.0', make_root(tmp), milestone=0), [])

    def test_milestone_trennt_geliefert_und_offen(self):
        def api(path):
            if path.startswith('/milestones'):
                return [{'number': 7, 'title': 'v1.0.0'}]
            if path.startswith('/issues'):
                return [{'number': n} for n in (1, 2, 3)]
            if path.startswith('/pulls'):
                return [{'number': 9, 'merged_at': '2026-01-01', 'title': '#1: fertig',
                         'body': 'Refs #1'},
                        {'number': 10, 'merged_at': None, 'title': '#2: offen', 'body': 'Closes #2'}]
            return None
        self.assertEqual(release.milestone_status('1.0.0', api=api),
                         {'open': 3, 'delivered': 1, 'pending': 2})
        self.assertEqual(release.milestone_open_issues('1.0.0', api=api), 2)

    def test_milestone_ohne_treffer(self):
        def api(path):
            return [{'number': 7, 'title': 'v2.0.0'}] if path.startswith('/milestones') else []
        self.assertEqual(release.milestone_status('1.0.0', api=api),
                         {'open': 0, 'delivered': 0, 'pending': 0})

    def test_milestone_unlesbar(self):
        self.assertIsNone(release.milestone_status('1.0.0', api=lambda path: None))
        self.assertIsNone(release.milestone_status('unsinn', api=lambda path: []))

    def test_check_refuses_wrong_confirmation_version_or_missing_notes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp, version='0.9.0', en=False)
            problems = ' '.join(release.check('1.0.0', 'ok', root))
            self.assertIn('Manifest', problems)
            self.assertIn('Bestätigung', problems)
            self.assertIn('UPDATES.en.md', problems)

    def test_notes_extracts_only_version_paragraph(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            self.assertEqual(release.notes('1.0.0', root), '**1.0.0:** Neu.')
            self.assertIsNone(release.notes('2.0.0', root))

    def test_site_check(self):
        good = {'/build-info.json': json.dumps({'version': '1.0.0'}),
                '/de/index.html': '<strong>1.0.0</strong>', '/en/index.html': '<strong>1.0.0</strong>'}
        get = lambda url: good[url.removeprefix('https://x')]
        self.assertEqual(release.check_site('https://x/', '1.0.0', get), [])
        stale = dict(good, **{'/build-info.json': json.dumps({'version': '0.6.0'})})
        problems = release.check_site('https://x', '1.0.0', lambda url: stale[url.removeprefix('https://x')])
        self.assertTrue(any('0.6.0' in p for p in problems))

    def test_workflow_is_manual_main_only_and_has_dry_run(self):
        wf = yaml.load((ROOT / '.github/workflows/release.yml').read_text(), Loader=yaml.BaseLoader)
        self.assertEqual(set(wf['on']), {'workflow_dispatch'})
        inputs = wf['on']['workflow_dispatch']['inputs']
        self.assertEqual(inputs['dry_run']['default'], 'false')
        self.assertIn('confirm', inputs)
        cond = wf['jobs']['release']['if']
        self.assertIn("github.ref == 'refs/heads/main'", cond)
        self.assertIn("startsWith(github.ref, 'refs/heads/release/')", cond)
        self.assertIn('prerelease', inputs)
        steps = wf['jobs']['release']['steps']
        publishing = [s for s in steps if 'gh release create' in s.get('run', '') or s.get('id') == 'deployment']
        self.assertEqual(len(publishing), 2)
        for step in publishing:
            self.assertIn('!inputs.dry_run', step['if'])
        website = [s for s in steps if s.get('id') == 'deployment' or s.get('uses', '').startswith(('actions/configure-pages', 'actions/upload-pages'))
                   or s.get('name') in ('Öffentliche Website nachprüfen', 'Dokumentationswebsite bauen und prüfen')]
        self.assertEqual(len(website), 5)
        for step in website:
            self.assertIn("inputs.prerelease == ''", step['if'])   # Vorabversion veröffentlicht keine Website
        text = (ROOT / '.github/workflows/release.yml').read_text()
        self.assertIn('--prerelease --title', text)
        self.assertIn("inputs.prerelease == '' && 'github-pages' || ''", text)   # Umgebung nur für main


    def test_merged_prs_with_empty_body(self):
        """Ein Merge-Commit ohne Rumpf darf den Entwurf nicht abbrechen (str.strip() entfernt das Trennzeichen \\x1f)."""
        import subprocess
        with tempfile.TemporaryDirectory() as d:
            g = lambda *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True,
                                          capture_output=True, text=True)
            g('init', '-q', '-b', 'main')
            g('commit', '-q', '--allow-empty', '-m', 'Start')
            g('tag', 'v1.0')
            g('switch', '-q', '-c', 'x')
            g('commit', '-q', '--allow-empty', '-m', 'Arbeit')
            g('switch', '-q', 'main')
            g('merge', '-q', '--no-ff', '-m', 'Merge pull request #7 from o/x', 'x')   # ohne Rumpf
            g('switch', '-q', '-c', 'y')
            g('commit', '-q', '--allow-empty', '-m', 'Mehr')
            g('switch', '-q', 'main')
            g('merge', '-q', '--no-ff', '-m', 'Merge pull request #8 from o/y', '-m', 'Titel des PR', 'y')
            self.assertEqual(release.merged_prs('v1.0', Path(d)), [(7, 'Merge pull request #7 from o/x'), (8, 'Titel des PR')])

    def test_prepare_sets_version_and_inserts_draft_that_blocks_publishing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp, version='0.9.0', de=False, en=False)
            release.prepare('1.0.0', root, prs=[(541, 'Release veröffentlichen')])
            self.assertIn('version: 1.0.0', (root / 'ghostwriter-manifest.yml').read_text())
            de = (root / 'docs/UPDATES.md').read_text()
            self.assertTrue(de.startswith('**1.0.0:** Release veröffentlichen (#541).'))
            self.assertLess(de.index('**1.0.0:**'), de.index('**0.9.0:**'))
            self.assertIn('**1.0.0** ', (root / 'docs/UPDATES.en.md').read_text())
            self.assertTrue(any('Entwurf' in p for p in release.check('1.0.0', '1.0.0', root)))
            release.prepare('1.0.0', root, prs=[(999, 'anders')])  # zweiter Lauf: Entwurf bleibt
            self.assertNotIn('#999', (root / 'docs/UPDATES.md').read_text())

    def web_app_copy(self, tmp):
        """Wurzel mit echter Web-App (Kopie von apps/), Manifest 0.9.0 und Notes-Dateien."""
        root = make_root(tmp, version='0.9.0', de=False, en=False)
        shutil.copytree(ROOT / 'apps', root / 'apps', ignore=shutil.ignore_patterns('node_modules', '__pycache__'))
        return root

    def web_check(self, root):
        return subprocess.run([sys.executable, str(root / 'apps/web/build.py'), '--check'], cwd=root, capture_output=True, text=True)

    def test_prepare_rebuilds_web_app_for_the_new_version(self):   # #850
        with tempfile.TemporaryDirectory() as tmp:
            root = self.web_app_copy(tmp)
            subprocess.run([sys.executable, str(root / 'apps/web/build.py')], cwd=root, check=True, capture_output=True)
            self.assertEqual(self.web_check(root).returncode, 0)   # Ausgangslage: gebaut für 0.9.0
            (root / 'ghostwriter-manifest.yml').write_text('version: 1.2.3\n')
            self.assertEqual(self.web_check(root).returncode, 1)   # der Befund: nur das Manifest zu ändern genügt nicht
            (root / 'ghostwriter-manifest.yml').write_text('version: 0.9.0\n')
            release.prepare('1.2.3', root, prs=[])
            done = self.web_check(root)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            self.assertEqual(json.loads((root / 'apps/web/version.json').read_text())['version'], '1.2.3')
            release.prepare('1.2.3', root, prs=[])   # zweiter Lauf auf vorhandenem Branch ändert nichts
            self.assertEqual(self.web_check(root).returncode, 0)

    def test_rebuild_web_app_without_web_app_does_nothing(self):   # #850
        with tempfile.TemporaryDirectory() as tmp:
            self.assertFalse(release.rebuild_web_app(make_root(tmp)))

    def test_rebuild_web_app_failure_stops_prepare(self):   # #850
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp, version='0.9.0', de=False, en=False)
            (root / 'apps/web').mkdir(parents=True)
            (root / 'apps/web/build.py').write_text('import sys\nprint("kaputt")\nsys.exit(3)\n')
            with self.assertRaisesRegex(RuntimeError, '(?s)nicht neu gebaut.*kaputt'):
                release.prepare('1.0.0', root, prs=[])
            self.assertNotIn('Entwurf', (root / 'docs/UPDATES.md').read_text())   # kein Notes-Entwurf nach dem Abbruch

    def test_prepare_workflow_commits_built_web_app_files(self):   # #850
        text = (ROOT / '.github/workflows/release-prepare.yml').read_text()
        self.assertIn('release.py prepare', text)
        self.assertRegex(text, r'commit -qam')   # nimmt alle geänderten, verfolgten Dateien mit, also auch apps/web/index.html, sw.js, version.json
        for built in ('index.html', 'sw.js', 'version.json'):
            tracked = subprocess.run(['git', 'ls-files', f'apps/web/{built}'], cwd=ROOT, capture_output=True, text=True).stdout.strip()
            self.assertTrue(tracked, f'apps/web/{built} muss im Repository liegen')

    def test_languages_reports_gaps_for_partial_language(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for folder in release.CATALOGS:
                (root / folder).mkdir(parents=True)
                (root / folder / 'de.json').write_text(json.dumps({'a': 'Hallo {name}', 'b': 'x'}))
                (root / folder / 'en.json').write_text(json.dumps({'a': 'Hi {name}', 'b': 'x'}))
                (root / folder / 'fr.json').write_text(json.dumps({'a': 'Salut {nom}'}))
            (root / 'docs').mkdir()
            (root / 'docs/site.json').write_text(json.dumps({'pages': [{'id': 'index', 'source': {'de': 'a.md', 'en': 'b.md'}}]}))
            report = release.languages(root)
            self.assertEqual(report['en']['status'], 'vollständig')
            self.assertEqual(report['fr']['status'], 'Lücken')
            gaps = ' '.join(report['fr']['gaps'])
            self.assertIn('Schlüssel fehlen', gaps)
            self.assertIn('Platzhalter', gaps)
            self.assertIn('Doku-Seiten ohne Fassung: index', gaps)

    def test_repository_languages_de_en_complete(self):
        report = release.languages()
        self.assertEqual(report['de']['status'], 'vollständig')
        self.assertIn('en', report)

    def test_report_verdict(self):
        langs = {'de': {'status': 'vollständig', 'gaps': []}, 'en': {'status': 'vollständig', 'gaps': []},
                 'fr': {'status': 'Lücken', 'gaps': ['x']}}
        text, ready = release.render_report('1.0.0', langs, {'Doku': True}, [{'number': 1, 'title': 'Wunsch', 'labels': []}], 'v1.0')
        self.assertTrue(ready)
        self.assertIn('bereit zum Scharfschalten', text)
        text, ready = release.render_report('1.0.0', langs, {'Doku': False},
                                            [{'number': 476, 'title': 'Fehler', 'labels': ['bug']}], 'v1.0')
        self.assertFalse(ready)
        self.assertIn('nicht bereit', text)
        self.assertIn('#476', text)
        langs['en'] = {'status': 'Lücken', 'gaps': ['y']}
        self.assertFalse(release.render_report('1.0.0', langs, {}, [], 'v1.0')[1])

    def test_testplan_open_rows_are_reported(self):
        path, open_rows = release.testplan('1.0.0')
        self.assertEqual(path, 'docs/TESTPLAN-v1.0.md')
        self.assertGreater(open_rows, 0)
        text, ready = release.render_report('1.0.0', {'de': {'status': 'vollständig', 'gaps': []},
                                                      'en': {'status': 'vollständig', 'gaps': []}}, {}, [], 'v1.0', (path, 3))
        self.assertTrue(ready)
        self.assertIn('3 Prüfungen offen', text)
        self.assertEqual(release.testplan('9.9.0'), (None, 0))

    def test_prepare_workflow_is_manual_and_never_publishes(self):
        text = (ROOT / '.github/workflows/release-prepare.yml').read_text()
        wf = yaml.load(text, Loader=yaml.BaseLoader)
        self.assertEqual(set(wf['on']), {'workflow_dispatch'})
        self.assertNotIn('pages', wf.get('permissions', {}))
        self.assertIn('--skip tests', text)
        self.assertNotIn('-f base=main', text)  # PR legt die Sitzung an, damit validate läuft
        for forbidden in ('gh release', 'deploy-pages', 'git tag'):
            self.assertNotIn(forbidden, text)


def write_pins(root, ui='1.0.0', skills='1.0.0', commit='a' * 40):
    """Bindungsdateien wie im Hauptrepo (#837)."""
    (root / 'templates/ui').mkdir(parents=True, exist_ok=True)
    (root / 'templates/ui/ghostwriter-ui.yml').write_text(f'repo: ploeffler/ghostwriter-ui\nversion: {ui}\ncommit: {commit}\n')
    (root / 'ghostwriter-skills.yml').write_text(f'format: 1\nversion: {skills}\ncommit: {"b" * 40}\nskills: {{}}\n')


class PinsTest(unittest.TestCase):
    """#837: ghostwriter-ui und ghostwriter-skills tragen die Version des Releases (X.Y.Z, dazwischen X.Y.Z-dev.N, kein -rc.N)."""

    def test_release_with_matching_pins_passes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            write_pins(root)
            self.assertEqual(release.check('1.0.0', '1.0.0', root), [])
            self.assertEqual(release.pin_problems('1.0.0', root), [])

    def test_dev_or_other_version_blocks_the_release_with_the_next_step(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            write_pins(root, ui='1.0.0-dev.3')
            problems = release.check('1.0.0', '1.0.0', root)
            self.assertEqual(len(problems), 1)
            self.assertIn('ghostwriter-ui trägt Version 1.0.0-dev.3', problems[0])
            self.assertIn('VERSION auf 1.0.0', problems[0])
            self.assertIn('templates/ui/ghostwriter-ui.yml', problems[0])
            write_pins(root, skills='0.9.0')
            problems = release.pin_problems('1.0.0', root)
            self.assertEqual(len(problems), 1)
            self.assertIn('ghostwriter-skills trägt Version 0.9.0', problems[0])
            self.assertIn('sync_skills.py', problems[0])
            write_pins(root, ui='1.0.0-dev.1', skills='1.0.0-dev.2')
            self.assertEqual(len(release.pin_problems('1.0.0', root)), 2)   # UI und Skills einzeln

    def test_release_candidate_may_carry_dev_of_the_same_number(self):   # E3: ein Kandidat darf -dev.N tragen
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            write_pins(root, ui='1.0.0-dev.4', skills='1.0.0')
            self.assertEqual(release.check('1.0.0', '1.0.0', root, prerelease='1', ref='release/1.0.0'), [])
            write_pins(root, ui='1.1.0-dev.1')
            self.assertTrue(release.check('1.0.0', '1.0.0', root, prerelease='1', ref='release/1.0.0'))

    def test_rc_and_malformed_versions_are_rejected(self):   # Entscheidung Eigentümer: kein -rc.N in UI und Skills
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            for bad in ('1.0.0-rc.1', '1.0', '1.0.0-beta', 'v1.0.0', '1.0.0-dev', ''):
                write_pins(root, ui=bad)
                for prerelease in ('', '1'):
                    problems = release.pin_problems('1.0.0', root, prerelease)
                    self.assertEqual(len(problems), 1, bad)
                    self.assertIn('nicht die Form X.Y.Z oder X.Y.Z-dev.N', problems[0])

    def test_missing_pin_files_are_skipped(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(release.pin_problems('1.0.0', make_root(tmp)), [])

    def test_repository_pins_have_a_valid_form(self):
        found = release.pins(ROOT)
        self.assertEqual(set(found), {'ui', 'skills'})
        for pin in found.values():
            self.assertRegex(pin['version'], r'^\d+\.\d+\.\d+(-dev\.\d+)?$')
            self.assertRegex(pin['commit'], r'^[0-9a-f]{40}$')

    def test_pins_command_exit_codes(self):
        run = lambda *a: subprocess.run([sys.executable, str(ROOT / 'scripts/release.py'), *a], cwd=ROOT, capture_output=True, text=True)
        result = run('pins', '--version', '9.9.9')      # das Repository trägt -dev.N einer anderen Nummer
        self.assertEqual(result.returncode, 1)
        self.assertIn('verlangt 9.9.9', result.stderr)

    def test_tag_warnings_use_the_main_repository_names_and_never_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            write_pins(root, commit='c' * 40)
            tags = {'ploeffler/ghostwriter-ui': {'v1.0': 'c' * 40}, 'ploeffler/ghostwriter-skills': {'v1.0': 'd' * 40}}
            warnings = release.tag_warnings('1.0.0', root, lambda repo: tags[repo])
            self.assertEqual(len(warnings), 1)
            self.assertIn('ghostwriter-skills: Tag v1.0 zeigt auf ddddddd', warnings[0])
            missing = release.tag_warnings('1.0.0', root, lambda repo: {})
            self.assertEqual(len(missing), 2)
            self.assertIn('Tag v1.0 fehlt', missing[0])
            self.assertEqual(release.tag_warnings('1.0.1', root, lambda repo: {'v1.0.1': 'c' * 40}),
                             ['ghostwriter-skills: Tag v1.0.1 zeigt auf ccccccc, eingetragen ist bbbbbbb'])

            def offline(repo):
                raise OSError('kein Netz')
            self.assertTrue(all('nicht abrufbar' in w for w in release.tag_warnings('1.0.0', root, offline)))

    def test_workflows_run_the_pin_check_and_the_tag_warning(self):
        prepare = (ROOT / '.github/workflows/release-prepare.yml').read_text()
        self.assertIn('release.py pins --version "$VERSION"', prepare)
        self.assertIn('Versionen von ghostwriter-ui und ghostwriter-skills', prepare)
        wf = yaml.load((ROOT / '.github/workflows/release.yml').read_text(), Loader=yaml.BaseLoader)
        steps = [s for s in wf['jobs']['release']['steps'] if 'release.py tags' in s.get('run', '')]
        self.assertEqual(len(steps), 1)
        self.assertEqual(steps[0]['continue-on-error'], 'true')         # nur Warnung
        self.assertIn("inputs.prerelease == ''", steps[0]['if'])        # Kandidaten-Tags gibt es nur im Hauptrepo
        self.assertNotIn('git tag', steps[0]['run'])


if __name__ == '__main__':
    unittest.main()
