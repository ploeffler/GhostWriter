"""Q28 (#813): Plugin-Prüfungen (Art checks) und Plugin-Aufträge (Art jobs). Plugins entstehen im Test (lokal, kein Netz)."""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import jobs  # noqa: E402
import plugins  # noqa: E402
import research  # noqa: E402
import validate_project  # noqa: E402
import test_jobs  # noqa: E402

READ = "import json,sys\nd=json.load(sys.stdin)\n"
CHECK_OK = READ + "print(json.dumps({'errors': ['Ort fehlt'] if d['scope']=='edition' else [], 'hints': ['Hinweis %s' % d['check']]}))\n"
CHECK_BOOM = "import sys\nsys.exit(2)\n"
CHECK_BAD = "print('kein json')\n"
JOB_OK = READ + ("print(json.dumps({'note': 'Fertig: %s' % d['fields']['ort'], 'files': ['plugins/pruef/ergebnis.md']}))\n")
JOB_EVIL = READ + "open(d['book'] + '/approvals.yml', 'a').write('# manipuliert\\n')\nprint('{}')\n"
JOB_TEXT = "print('nichts')\n"
FIELDS = {'type': 'object', 'required': ['ort'], 'properties': {'ort': {'type': 'string', 'minLength': 2}}, 'additionalProperties': False}


def make_plugin(book, name='pruef', enable=True, **extra):
    folder = Path(book) / plugins.INSTALL_DIR / name
    files = {'checks/ok.py': CHECK_OK, 'checks/boom.py': CHECK_BOOM, 'checks/bad.py': CHECK_BAD,
             'jobs/ok.py': JOB_OK, 'jobs/evil.py': JOB_EVIL, 'jobs/text.py': JOB_TEXT}
    for rel, content in files.items():
        (folder / rel).parent.mkdir(parents=True, exist_ok=True)
        (folder / rel).write_text(content, encoding='utf-8')
    data = {'name': name, 'title': {'de': 'Prüfer', 'en': 'Checker'}, 'description': {'de': 'Test', 'en': 'Test'}, 'version': '0.1.0',
            'ghostwriter': '>=1.7', 'kinds': ['checks', 'jobs'], 'capabilities': {'scripts': ['check', 'job']},
            'checks': {'ok': {'script': 'checks/ok.py', 'title': {'de': 'Ok', 'en': 'Ok'}, 'scopes': ['project', 'edition']},
                       'boom': {'script': 'checks/boom.py'}, 'bad': {'script': 'checks/bad.py'}},
            'jobs': {'ok': {'script': 'jobs/ok.py', 'title': {'de': 'Ok', 'en': 'Ok'}, 'fields': FIELDS},
                     'evil': {'script': 'jobs/evil.py'}, 'text': {'script': 'jobs/text.py'}}}
    data.update(extra)
    (folder / 'plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
    for f in ('ANLEITUNG.md', 'README.md', 'README.en.md'):
        (folder / f).write_text('# Test\n', encoding='utf-8')
    if enable:
        cfg = Path(book) / 'ghostwriter.yml'
        config = yaml.safe_load(cfg.read_text(encoding='utf-8')) or {}
        config.setdefault('plugins', {})[name] = {}
        cfg.write_text(yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8')
    return folder


class ChecksTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)

    def test_findings_are_appended_with_prefix_and_scope_filters(self):
        make_plugin(self.base)
        errors, hints = plugins.run_checks(self.base, None, 'project')
        self.assertEqual(errors, [])
        self.assertIn('Plugin pruef: Hinweis ok', hints)
        errors, _ = plugins.run_checks(self.base, None, 'edition')
        self.assertEqual(errors, ['Plugin pruef: Ort fehlt'])

    def test_failing_or_invalid_script_is_only_a_hint(self):
        make_plugin(self.base)
        errors, hints = plugins.run_checks(self.base, None, 'project')
        self.assertEqual(errors, [])
        self.assertEqual(len([h for h in hints if 'nicht ausgewertet' in h]), 2)

    def test_disabled_plugin_does_nothing(self):
        make_plugin(self.base, enable=False)
        self.assertEqual(plugins.run_checks(self.base, None, 'edition'), ([], []))

    def test_check_needs_declared_capability_and_kind(self):
        folder = make_plugin(self.base, capabilities={'scripts': []})
        self.assertTrue(any('capabilities.scripts' in e for e in plugins.check(folder)))
        folder = make_plugin(self.base, kinds=['jobs'])
        self.assertTrue(any('Art „checks“' in e for e in plugins.check(folder)))

    def test_invalid_job_schema_is_rejected(self):
        folder = make_plugin(self.base, jobs={'ok': {'script': 'jobs/ok.py', 'fields': {'type': 'kaputt'}}})
        self.assertTrue(any('JSON-Schema' in e for e in plugins.check(folder)))

    def test_script_environment_has_no_foreign_secrets(self):
        import os
        folder = make_plugin(self.base)
        (folder / 'checks/env.py').write_text("import os,json\nprint(json.dumps({'hints': ['KEY' if 'GW_TEST_SECRET' in os.environ else 'rein']}))\n")
        os.environ['GW_TEST_SECRET'] = 'x'
        self.addCleanup(os.environ.pop, 'GW_TEST_SECRET', None)
        out, error = plugins.run_script(folder, 'checks/env.py', {}, self.base, 'pruef')
        self.assertIsNone(error)
        self.assertIn('rein', out)
        out, _ = plugins.run_script(folder, 'checks/env.py', {}, self.base, 'pruef', secrets=['GW_TEST_SECRET'])
        self.assertIn('KEY', out)
        self.assertIn('nicht im Plugin-Ordner', plugins.run_script(folder, '../../../scripts/jobs.py', {})[1])


class JobsTest(test_jobs.Base):
    def setUp(self):
        super().setUp()
        make_plugin(self.base)

    def test_registry_and_enqueue_validation(self):
        self.assertEqual(sorted(plugins.job_types(self.base)), ['pruef/evil', 'pruef/ok', 'pruef/text'])
        with self.assertRaises(ValueError):
            jobs.enqueue(self.base, 'plugin', fields={'name': 'pruef/unbekannt'})
        with self.assertRaises(ValueError):
            jobs.enqueue(self.base, 'plugin', fields={'name': 'pruef/ok', 'fields': {'ort': 'x'}})
        with self.assertRaises(ValueError):
            jobs.enqueue(self.base, 'plugin', fields={'name': 'pruef/ok', 'fields': {'ort': 'Triest', 'extra': 1}})
        path = jobs.enqueue(self.base, 'plugin', fields={'name': 'pruef/ok', 'fields': json.dumps({'ort': 'Triest'})})
        data = yaml.safe_load(path.read_text())
        self.assertEqual(data['plugin'], {'name': 'pruef/ok', 'fields': {'ort': 'Triest'}})
        import jsonschema
        jsonschema.validate(data, json.loads((ROOT / 'schemas/job.schema.json').read_text()))

    def test_process_runs_script_and_hands_over(self):
        path = jobs.enqueue(self.base, 'plugin', fields={'name': 'pruef/ok', 'fields': {'ort': 'Triest'}})
        results, _ = jobs.process(self.base, commit=False)
        self.assertTrue(results[0]['ok'], results)
        data = yaml.safe_load(path.read_text())
        self.assertIn('Fertig: Triest', data['handover']['note'])
        self.assertEqual(data['handover']['files'], ['plugins/pruef/ergebnis.md'])
        self.assertEqual(jobs.find(self.base, path.name)['state'], 'handover')

    def test_protected_files_changed_fails_job(self):
        (self.base / 'approvals.yml').write_text('chapters: {}\n')
        path = jobs.enqueue(self.base, 'plugin', fields={'name': 'pruef/evil'})
        results, _ = jobs.process(self.base, commit=False)
        self.assertFalse(results[0]['ok'])
        self.assertIn('Freigaben', json.dumps(results[0], ensure_ascii=False))
        self.assertTrue(path.exists())


if __name__ == '__main__':
    unittest.main()
