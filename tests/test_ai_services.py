"""#1125 (Q211): KI-Dienste auflösen – Buch vor Bibliothek vor Programm, fehlende Datei, unbekannter Anbieter,
fehlender Schlüssel je Anbieter, Ausgabe des Aufrufs."""
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import ai_services as ai  # noqa: E402


def repo(tmp, book=None, library=None, program=None):
    """Verzeichnis mit den drei Dateien; `None` = Datei fehlt."""
    root = Path(tmp)
    if book is not None:
        (root / 'ghostwriter.yml').write_text(yaml.safe_dump(book, allow_unicode=True), encoding='utf-8')
    if library is not None:
        (root / 'ai.yml').write_text(yaml.safe_dump(library, allow_unicode=True), encoding='utf-8')
    if program is not None:
        (root / 'providers.yml').write_text(yaml.safe_dump(program, allow_unicode=True), encoding='utf-8')
    return root


PROGRAM = {'providers': [{'id': 'anthropic', 'api_key_secret': 'ANTHROPIC_API_KEY'},
                         {'id': 'openai', 'api_key_secret': 'OPENAI_API_KEY'}],
           'special': [{'id': 'chat'}],
           'model_defaults': {'anthropic': {'research': {'model': 'claude-vorgabe', 'checked_at': '2026-12-01'}}}}


class OrderTest(unittest.TestCase):
    def test_book_wins_over_library_and_program(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, book={'ai_providers': {'default': {'provider': 'openai', 'model': 'gpt-aus-buch'}}},
                        library={'ai': {'default_provider': 'anthropic', 'default_model': 'claude-aus-bibliothek'}}, program=PROGRAM)
            r = ai.resolve(root)
        self.assertEqual((r['provider'], r['model']), ('openai', 'gpt-aus-buch'))
        self.assertEqual((r['provider_origin'], r['model_origin']), ('book', 'book'))

    def test_book_without_choice_inherits_the_library(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, book={'ai_providers': {'default': {'provider': 'chat'}}},
                        library={'ai': {'default_provider': 'anthropic', 'default_model': 'claude-aus-bibliothek'}}, program=PROGRAM)
            r = ai.resolve(root)
        self.assertEqual((r['provider'], r['provider_origin']), ('anthropic', 'library'), "chat wird nicht mehr übernommen (#1322a)")
        self.assertEqual((r['model'], r['model_origin']), ('claude-aus-bibliothek', 'library'))

    def test_library_wins_over_the_program_default_model(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, book={}, library={'ai': {'default_provider': 'anthropic'}}, program=PROGRAM)
            r = ai.resolve(root)
        self.assertEqual((r['model'], r['model_origin']), ('claude-vorgabe', 'program'))
        self.assertEqual(r['provider_origin'], 'library')

    def test_without_any_file_nothing_is_set(self):
        with tempfile.TemporaryDirectory() as tmp:
            r = ai.resolve(repo(tmp))
        self.assertEqual((r['provider'], r['model'], r['provider_origin'], r['model_origin']), ('', '', 'none', 'none'))

    def test_library_reports_local_server_and_provider_details(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, library={'ai': {'default_provider': 'openai', 'local_server': {'url': 'http://127.0.0.1:1234', 'model': 'qwen'},
                                            'providers': {'openai': {'model': 'gpt-klein', 'base_url': 'https://beispiel.test/v1'}}}})
            r = ai.resolve(root)
        self.assertEqual(r['local_server'], {'url': 'http://127.0.0.1:1234', 'model': 'qwen'})
        self.assertEqual(r['library_providers']['openai']['base_url'], 'https://beispiel.test/v1')

    def test_unknown_provider_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, library={'ai': {'default_provider': 'gibtsnicht'}}, program=PROGRAM)
            r = ai.report(root)
        self.assertFalse(r['provider_known'])
        self.assertTrue(any('gibtsnicht' in line for line in ai.lines(r)))

    def test_openhands_access_counts_as_known(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, book={'ai_providers': {'default': {'provider': 'openhands'}}},
                        library={'ai': {'accesses': {'openhands': {'enabled': True, 'boss': True}}}}, program=PROGRAM)
            r = ai.report(root)
        self.assertTrue(r['provider_known'])

    def test_access_boss_supplies_provider_and_model(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, library={'ai': {'accesses': {'openhands': {'enabled': True, 'boss': True, 'model': 'deepseek-v4.1-flash', 'key_name': 'OPENHANDS_API_KEY'}}}}, program=PROGRAM)
            r = ai.resolve(root)
        self.assertEqual((r['provider'], r['model'], r['key_name']), ('openhands', 'deepseek-v4.1-flash', 'OPENHANDS_API_KEY'))


class KeysTest(unittest.TestCase):
    def test_missing_key_per_provider_names_the_secret(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, library={'ai': {'default_provider': 'anthropic', 'providers': {'openai': {'model': 'x'}}}}, program=PROGRAM)
            with mock.patch.dict(os.environ, {'ANTHROPIC_API_KEY': 'gesetzt'}, clear=True):
                r = ai.report(root)
        self.assertEqual(r['missing_keys']['anthropic'], {'secret': 'ANTHROPIC_API_KEY', 'set': True})
        self.assertEqual(r['missing_keys']['openai'], {'secret': 'OPENAI_API_KEY', 'set': False})

    def test_provider_without_secret_in_catalog_is_not_listed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, book={'ai_providers': {'default': {'provider': 'chat'}}}, program=PROGRAM)
            r = ai.report(root)
        self.assertEqual(r['missing_keys'], {})

    def test_lines_never_show_a_key_value(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, library={'ai': {'default_provider': 'anthropic'}}, program=PROGRAM)
            with mock.patch.dict(os.environ, {'ANTHROPIC_API_KEY': 'sk-geheim'}, clear=True):
                text = '\n'.join(ai.lines(ai.report(root)))
        self.assertIn('ANTHROPIC_API_KEY gesetzt', text)
        self.assertNotIn('sk-geheim', text)


class CliTest(unittest.TestCase):
    def run_main(self, *args):
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = ai.main(list(args))
        return code, buf.getvalue()

    def test_show_prints_origin_and_model(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, library={'ai': {'default_provider': 'anthropic', 'default_model': 'claude-x'}}, program=PROGRAM)
            code, out = self.run_main('show', '--root', str(root))
        self.assertEqual(code, 0)
        self.assertIn('anthropic (aus Bibliothek)', out)
        self.assertIn('claude-x (aus Bibliothek)', out)

    def test_json_carries_the_same_facts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = repo(tmp, book={'ai_providers': {'default': {'provider': 'openai', 'model': 'm'}}}, program=PROGRAM)
            code, out = self.run_main('show', '--root', str(root), '--json')
        data = json.loads(out)
        self.assertEqual((data['provider'], data['model'], data['provider_origin']), ('openai', 'm', 'book'))
        self.assertEqual(code, 0)

    def test_empty_repository_returns_one(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, out = self.run_main('show', '--root', str(tmp))
        self.assertEqual(code, 1)
        self.assertIn('keine Angabe', out)


class SchemaTest(unittest.TestCase):
    def test_ai_file_passes_its_schema(self):
        from jsonschema import Draft202012Validator
        schema = json.loads((ROOT / 'schemas' / 'ai.schema.json').read_text(encoding='utf-8'))
        data = {'ai': {'default_provider': 'anthropic', 'default_model': 'claude-x',
                       'providers': {'anthropic': {'model': 'claude-x', 'base_url': 'https://api.anthropic.com'}},
                       'local_server': {'url': 'http://127.0.0.1:1234', 'model': 'qwen'}}}
        self.assertEqual([e.message for e in Draft202012Validator(schema).iter_errors(data)], [])

    def test_schema_rejects_a_key_in_the_file(self):
        from jsonschema import Draft202012Validator
        schema = json.loads((ROOT / 'schemas' / 'ai.schema.json').read_text(encoding='utf-8'))
        data = {'ai': {'default_provider': 'anthropic', 'providers': {'anthropic': {'api_key': 'sk-geheim'}}}}
        self.assertTrue([e for e in Draft202012Validator(schema).iter_errors(data)])


if __name__ == '__main__':
    unittest.main()
