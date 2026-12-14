"""#1216 V0: Ressourcenvertrag und gemeinsame Fixtures prüfen; keine Cloud, keine Secrets."""
import json
import sys
import unittest
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import migrate_project  # noqa: E402

SCHEMA = json.loads((ROOT / 'schemas/provider-resources.schema.json').read_text(encoding='utf-8'))
FIXTURES = ROOT / 'tests/fixtures/provider-resources'


class ProviderResourcesTest(unittest.TestCase):
    def fixture(self, name):
        return json.loads((FIXTURES / name).read_text(encoding='utf-8'))

    def test_all_fixtures_validate(self):
        validator = Draft202012Validator(SCHEMA, format_checker=FormatChecker())
        for path in sorted(FIXTURES.glob('*.json')):
            data = json.loads(path.read_text(encoding='utf-8'))
            errors = sorted(validator.iter_errors(data), key=lambda e: list(e.path))
            self.assertFalse(errors, f'{path.name}: {errors[0].message if errors else ""}')

    def test_required_cases_are_covered(self):
        self.assertEqual(self.fixture('empty.json')['resources'], [])
        creating = self.fixture('creating.json')['resources'][0]
        self.assertEqual(creating['state'], 'creating')
        self.assertEqual(creating['operation']['dispatch_status'], 'not_sent')
        self.assertNotIn('sandbox_id', creating)
        ready = self.fixture('ready.json')['resources'][0]
        self.assertEqual(ready['state'], 'ready')
        self.assertTrue(ready['sandbox_id'])
        uncertain = self.fixture('dispatch-uncertain.json')['resources'][0]
        self.assertEqual(uncertain['state'], 'dispatch_uncertain')
        self.assertEqual(uncertain['operation']['dispatch_status'], 'uncertain')
        self.assertNotIn('sandbox_id', uncertain)
        accounts = self.fixture('two-accounts.json')['resources']
        self.assertEqual(len({r['provider_account_id'] for r in accounts}), 2)
        self.assertEqual(len({r['repository_id'] for r in accounts}), 1)
        repos = self.fixture('two-repos.json')['resources']
        self.assertEqual(len({r['repository_id'] for r in repos}), 2)
        self.assertEqual(len({r['provider_account_id'] for r in repos}), 1)
        unclear = self.fixture('unclear-outcome.json')['resources'][0]
        self.assertEqual(unclear['state'], 'dispatch_uncertain')
        self.assertEqual(unclear['operation']['dispatch_status'], 'uncertain')
        self.assertEqual(unclear['error_code'], 'NO_START_EVIDENCE')
        self.assertNotIn('sandbox_id', unclear)

    def test_contract_definitions(self):
        self.assertEqual(SCHEMA['$defs']['provider_result']['properties']['operation']['enum'],
                         ['capabilities', 'submit', 'poll', 'continue', 'cancel', 'usage'])
        self.assertIn('capability_missing', SCHEMA['$defs']['provider_result']['properties']['status']['enum'])
        self.assertEqual(SCHEMA['$defs']['after_success']['properties']['mode']['enum'], ['all', 'any', 'at_least'])
        usage = SCHEMA['$defs']['usage']['properties']
        for field in ('sandbox_start', 'sandbox_reuse', 'sandbox_resume', 'sandbox_id', 'start_task_id',
                      'quota_before', 'quota_after', 'reuse_fallback', 'input_tokens', 'output_tokens',
                      'cost_status', 'cost_missing', 'error_class'):
            self.assertIn(field, usage)

    def test_new_schema_does_not_change_fingerprint(self):
        self.assertIsNone(migrate_project.fingerprint_problem())


if __name__ == '__main__':
    unittest.main()
