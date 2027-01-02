"""A10 (#812): Testplugin „demo“ und Schnittstellentests der Plugin-Registry (B0): ein Haken je Art, der Kern verhält sich ohne Plugin unverändert,
Haken können nie Kernbefunde entfernen oder Freigaben setzen, kein Plugin-Code wird im Kern ausgeführt, Update lässt Plugin-Daten unangetastet.
Nur lesend am Programm: keine Änderung an Kern-Skripten; alles mit lokalen Attrappen, kein Netz."""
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
sys.path.insert(0, str(ROOT / 'tests'))
import plugin_fixtures as P  # noqa: E402
import plugins  # noqa: E402
import validate_project  # noqa: E402

REAL = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
# Beleg je Art im Testplugin: Datei bzw. Feld, an dem der Haken hängt
EVIDENCE = {'instructions': 'ANLEITUNG.md', 'templates': 'templates/kapitel.md', 'checks': 'checks/pruefung.py', 'jobs': 'jobs/auftrag.yml',
            'views': 'views/ansicht.html', 'site': 'site/sidebar.py'}


def book_findings(book):
    """Kernbefunde eines Buchs: (Fehler aus check_project, Hinweise aus plugin_warnings)."""
    return validate_project.check_project(book), validate_project.plugin_warnings(book)


class TempCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.n = 0

    def book(self, **kw):
        self.n += 1
        return P.demo_book(self.tmp / f'buch{self.n}', **kw)


class DemoPluginTest(TempCase):
    def test_fixture_is_a_valid_plugin_with_every_kind(self):
        self.assertEqual(plugins.check(P.DEMO), [])
        data = plugins.load(P.DEMO)
        self.assertEqual(data['kinds'], list(plugins.KINDS))                                   # alle neun Arten, in der Reihenfolge des Kerns
        for kind, rel in EVIDENCE.items():
            with self.subTest(kind=kind):
                self.assertTrue((P.DEMO / rel).is_file(), rel)
        self.assertEqual(data['data_levels'], ['book', 'series', 'library'])
        self.assertEqual([c['short'] for c in data['commands']], ['DE', 'ST'])

    def test_check_through_the_command_line(self):
        run = subprocess.run([sys.executable, str(ROOT / 'scripts/plugins.py'), 'check', str(P.DEMO)], capture_output=True, text=True)
        self.assertEqual((run.returncode, run.stdout.strip().startswith('✓')), (0, True), run.stdout + run.stderr)

    def test_blocks_and_hooks_reference_existing_files_inside_the_plugin(self):
        data = plugins.load(P.DEMO)
        self.assertEqual(sorted(data['blocks']), ['koordinate', 'steckbrief'])
        self.assertEqual([b['kind'] for b in data['blocks'].values()], ['block', 'inline'])
        for name, block in data['blocks'].items():
            self.assertIn('text', block['render'], name)                                        # Rückfall auf Text für jede fehlende Ausgabe
        self.assertEqual(sorted(data['blocks']['steckbrief']['render']), ['docx', 'html', 'latex', 'text'])
        self.assertEqual({k: v['priority'] for k, v in data['hooks'].items()}, {'back_matter': 50, 'front_matter': 900})
        files = plugins._referenced_files(data)
        self.assertEqual(len(files), 5 + 2 + 1)                                                # 4 + 1 Darstellungen, 2 Hook-Skripte, 1 Einklinkstelle
        for where, rel in files:
            self.assertTrue((P.DEMO / rel).is_file(), where)
            self.assertFalse(Path(rel).is_absolute() or '..' in Path(rel).parts)

    def test_settings_schema_of_the_plugin_is_enforced(self):
        book = self.book(settings={'region': 'Adria', 'stufe': 'klein'})
        self.assertEqual(plugins.book_problems(book, yaml.safe_load((book / 'ghostwriter.yml').read_text(encoding='utf-8'))), ([], []))
        bad = self.book(settings={'stufe': 'mittel', 'frei': 1})
        errors, _ = plugins.book_problems(bad, yaml.safe_load((bad / 'ghostwriter.yml').read_text(encoding='utf-8')))
        self.assertEqual(len(errors), 2)
        self.assertTrue(all(e.startswith('ghostwriter.yml: plugins.demo') for e in errors), errors)

    def test_block_attributes_schema_validates_the_attributes(self):
        from jsonschema import Draft202012Validator
        schema = plugins.load(P.DEMO)['blocks']['steckbrief']['attributes']
        v = Draft202012Validator(schema)
        self.assertEqual(list(v.iter_errors({'ort': 'pl-triest'})), [])
        for bad in ({}, {'ort': 'triest'}, {'ort': 'pl-x', 'extra': 1}):
            self.assertTrue(list(v.iter_errors(bad)), bad)


class RegistryContractTest(TempCase):
    def test_every_kind_finds_the_plugin_only_through_the_registry(self):
        book = self.book()
        for kind in plugins.KINDS:
            with self.subTest(kind=kind):
                self.assertEqual([e['name'] for e in plugins.for_kind(book, kind)], ['demo'])
        entry = plugins.registry(book)[0]
        self.assertEqual((entry['version'], entry['levels'], entry['secrets']), ('0.3.0', ['book', 'series', 'library'], ['DEMO_KEY']))
        self.assertEqual(entry['capabilities'], {'chat': ['scaffold'], 'scripts': ['check', 'site'], 'network': []})
        self.assertEqual(entry['folder'], book / '.ghostwriter/plugins/demo')

    def test_the_four_states_never_change_the_core_findings(self):
        """Plugin nicht eingeschaltet, nicht eingespielt, fehlerhaft, in Ordnung: der Kern meldet immer dasselbe plus die eigenen Hinweise."""
        base = self.book(install=False, enable=False)
        core_errors, core_hints = book_findings(base)
        self.assertEqual((core_errors, core_hints), ([], []))
        installed_only = self.book(enable=False)                                               # eingespielt, nicht eingeschaltet
        self.assertEqual(book_findings(installed_only), ([], []))
        self.assertEqual(plugins.registry(installed_only), [])
        enabled_ok = self.book()
        self.assertEqual(book_findings(enabled_ok), ([], []))
        self.assertEqual([e['name'] for e in plugins.registry(enabled_ok)], ['demo'])
        missing = self.book(install=False)                                                     # eingeschaltet, nicht eingespielt
        errors, hints = book_findings(missing)
        self.assertEqual(errors, core_errors)                                                  # nur ein Hinweis, nie ein Fehler
        self.assertEqual(len(hints), 1)
        self.assertIn('noch nicht eingespielt', hints[0])
        self.assertEqual(plugins.registry(missing), [])
        broken = self.book()
        (broken / '.ghostwriter/plugins/demo/README.md').unlink()
        errors, hints = book_findings(broken)
        self.assertEqual(errors, [f'{broken}/.ghostwriter/plugins/demo: README.md fehlt'])      # genau der eigene Fehler
        self.assertEqual(hints, [])
        self.assertEqual(plugins.registry(broken), [])

    def test_a_book_without_the_plugin_is_unchanged_in_every_state(self):
        """Regression: Dateien und Befunde des Buchs hängen nicht vom Plugin ab, solange es ausgeschaltet oder nicht eingespielt ist."""
        plain = self.book(install=False, enable=False)
        for kw in ({'enable': False}, {'install': False}):
            other = self.book(**kw)
            for rel, data in P.snapshot(plain).items():
                if rel in ('ghostwriter.yml',):
                    continue
                self.assertEqual(P.snapshot(other).get(rel), data, (kw, rel))

    def test_a_plugin_cannot_remove_or_hide_core_findings(self):
        book = self.book()
        section = next(book.glob('chapters/*/sections/*.md'))
        section.write_text('kein Kopfbereich\n', encoding='utf-8')                             # ein echter Kernbefund
        core = validate_project.check_project(book)
        self.assertTrue(core)
        merged = plugins.merge_findings(core, 'demo', ['Ort pl-x unbekannt'])
        self.assertEqual(merged[:len(core)], core)                                             # alle Kernbefunde, gleiche Reihenfolge, vorn
        self.assertEqual(merged[len(core):], ['Plugin demo: Ort pl-x unbekannt'])
        self.assertEqual(len(plugins.merge_findings(core, 'demo', [])), len(core))
        self.assertEqual(validate_project.check_project(book), core)                           # die Registry ändert den Kernbefund nicht
        self.assertEqual(validate_project.check_project(self.book(install=False, enable=False)), [])

    def test_no_registry_call_writes_anything_not_even_approvals_or_editions(self):
        book = self.book()
        (book / 'approvals.yml').write_text('entries: []\n', encoding='utf-8')
        (book / 'editions').mkdir()
        (book / 'editions/auflage-1.txt').write_text('Auflage\n', encoding='utf-8')
        before = P.snapshot(book)
        plugins.registry(book)
        for kind in plugins.KINDS:
            plugins.for_kind(book, kind)
        plugins.status(book)
        plugins.check(book / '.ghostwriter/plugins/demo')
        plugins.merge_findings([], 'demo', ['x'])
        plugins.export_dir(book, 'demo')
        plugins.wrappers(book, write=False)
        validate_project.check_project(book)
        validate_project.plugin_warnings(book)
        self.assertEqual(P.snapshot(book), before)
        self.assertFalse((book / 'exports').exists())                                          # export_dir legt nichts an

    def test_exports_belong_next_to_the_book_per_plugin(self):
        book = self.book()
        self.assertEqual(plugins.export_dir(book, 'demo'), book / 'exports' / 'demo')


class NoPluginCodeTest(TempCase):
    def test_no_script_of_the_plugin_is_ever_executed_in_the_core(self):
        book = self.book()
        marker = self.tmp / 'ausgefuehrt.txt'
        old = os.environ.get('GW_DEMO_PLUGIN_RAN')
        os.environ['GW_DEMO_PLUGIN_RAN'] = str(marker)
        self.addCleanup(lambda: os.environ.pop('GW_DEMO_PLUGIN_RAN', None) if old is None else os.environ.update(GW_DEMO_PLUGIN_RAN=old))
        plugins.registry(book)
        for kind in plugins.KINDS:
            plugins.for_kind(book, kind)
        plugins.status(book)
        plugins.check(book / '.ghostwriter/plugins/demo')
        plugins.wrappers(book)
        validate_project.check_project(book)
        validate_project.plugin_warnings(book)
        subprocess.run([sys.executable, str(ROOT / 'scripts/validate_project.py'), str(book)], capture_output=True, text=True)
        self.assertFalse(marker.exists(), 'Plugin-Code wurde ausgeführt')
        self.assertTrue(all('SystemExit' not in p.read_text(encoding='utf-8') for p in P.DEMO.rglob('*.py')))

    def test_the_sentinel_really_marks_execution(self):
        """Gegenprobe: führt man ein Skript aus, entsteht die Markierung (der Test oben wäre sonst wirkungslos)."""
        marker = self.tmp / 'ausgefuehrt.txt'
        env = dict(os.environ, GW_DEMO_PLUGIN_RAN=str(marker))
        subprocess.run([sys.executable, str(P.DEMO / 'hooks/anhang.py')], env=env, check=True)
        self.assertTrue(marker.is_file())

    def test_a_symlink_leaving_the_plugin_folder_is_refused(self):
        """Befund A10 (Symlink-Pfadprüfung vor der Ausführung von Plugin-Code): `check` weist Dateien, auf die plugin.yml
        verweist (Bausteine, Hooks, Vorlagen), zurück, wenn sie per Symlink aus dem Plugin-Ordner zeigen (Q23, #812)."""
        book = self.book()
        outside = self.tmp / 'draussen.py'
        outside.write_text('# außerhalb\n', encoding='utf-8')
        target = book / '.ghostwriter/plugins/demo/hooks/anhang.py'
        target.unlink()
        target.symlink_to(outside)
        errors = plugins.check(book / '.ghostwriter/plugins/demo')
        self.assertTrue(any('Symlink' in e for e in errors), errors)


class UpdateKeepsPluginDataTest(unittest.TestCase):
    """Ein Programmupdate lässt Plugin-Daten, das eingespielte Plugin und ghostwriter-plugins.yml unangetastet (Manifest: book)."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.up = self.tmp / 'upstream'
        self.up.mkdir()
        self.git(self.up, 'init', '-q', '-b', 'main')
        self.program('1.0.0', 'alt')
        self.origin = self.tmp / 'lib.git'
        self.git(self.tmp, 'init', '-q', '--bare', '-b', 'main', str(self.origin))
        self.git(self.up, 'push', '-q', str(self.origin), 'main:refs/heads/main')
        self.lib = self.tmp / 'lib'
        self.git(self.tmp, 'clone', '-q', str(self.origin), str(self.lib))
        self.git(self.lib, 'remote', 'set-head', 'origin', 'main')

    @staticmethod
    def git(cwd, *args):
        return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *args], cwd=cwd, check=True,
                              capture_output=True, text=True).stdout.strip()

    def program(self, version, tool):
        manifest = {'name': 'GhostWriter', 'version': version, 'upstream': {'repo': 'ploeffler/GhostWriter', 'ref': 'main'},
                    'managed': ['scripts/', '.github/workflows/'], 'book': REAL['book'], 'update': {'skip_branches': ['main', 'gh-pages']}}
        for name, text in (('ghostwriter-manifest.yml', yaml.safe_dump(manifest, allow_unicode=True)), ('scripts/tool.txt', tool),
                           ('.github/workflows/validate.yml', tool), ('ghostwriter.yml', 'format: 1\n')):
            path = self.up / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding='utf-8')
        self.git(self.up, 'add', '-A')
        self.git(self.up, 'commit', '-qm', f'Programm {version}')

    def put_plugin_book(self):
        book = P.demo_book(self.tmp / 'quelle', settings={'region': 'Adria'})
        (book / 'plugins/demo').mkdir(parents=True)
        (book / 'plugins/demo/steckbriefe.yml').write_text('steckbriefe:\n- id: pl-triest\n', encoding='utf-8')
        (book / 'ghostwriter-plugins.yml').write_text('plugins:\n  demo:\n    repository: ploeffler/ghostwriter-plugins\n    tag: demo-v0.3.0\n',
                                                      encoding='utf-8')
        for rel, data in P.snapshot(book).items():
            path = self.lib / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        self.git(self.lib, 'add', '-A')
        self.git(self.lib, 'commit', '-qm', 'Buch mit Plugin')
        self.git(self.lib, 'push', '-q', 'origin', 'main')
        return {rel: data for rel, data in P.snapshot(self.lib).items()
                if rel not in ('ghostwriter-manifest.yml',) and not rel.startswith(('scripts/', '.github/'))}

    def update(self):
        env = {k: v for k, v in os.environ.items() if not k.startswith(('GITHUB_', 'GHOSTWRITER_'))}
        env.update(GITHUB_REPOSITORY='me/lib', GHOSTWRITER_UPSTREAM_URL=str(self.up), GHOSTWRITER_UPDATE_TOKEN='lokal')
        status = self.tmp / 'status.json'
        status.unlink(missing_ok=True)
        run = subprocess.run([sys.executable, str(ROOT / 'scripts/update_from_upstream.py'), '--channel', 'main', '--status', str(status)],
                             cwd=self.lib, env=env, capture_output=True, text=True)
        return run, (json.loads(status.read_text(encoding='utf-8')) if status.exists() else [])

    def remote(self, path):
        done = subprocess.run(['git', '--git-dir', str(self.origin), 'show', f'main:{path}'], capture_output=True)
        return done.stdout if done.returncode == 0 else None

    def test_plugin_data_installed_plugin_and_state_file_survive_byte_for_byte(self):
        data = self.put_plugin_book()
        for needed in ('plugins/demo/steckbriefe.yml', 'ghostwriter-plugins.yml', '.ghostwriter/plugins/demo/plugin.yml'):
            self.assertIn(needed, data)
        self.program('1.1.0', 'neu')
        run, res = self.update()
        self.assertEqual((run.returncode, res[0]['status']), (0, 'updated'), run.stdout + run.stderr)
        self.assertEqual(self.remote('scripts/tool.txt'), b'neu')
        for rel, content in data.items():
            with self.subTest(path=rel):
                self.assertEqual(self.remote(rel), content)

    def test_manifest_keeps_plugin_files_out_of_the_program(self):
        for entry in ('plugins/', 'ghostwriter-plugins.yml', '.ghostwriter/'):
            self.assertIn(entry, REAL['book'])
            self.assertNotIn(entry, REAL['managed'])


if __name__ == '__main__':
    unittest.main()
