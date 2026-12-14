"""#555, Stufe 1: Fähigkeits-Matrix als Textansicht, ohne Aktion und ohne Widget."""
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import client_capabilities  # noqa: E402


class ClientCapabilitiesTest(unittest.TestCase):
    def test_matrix_has_all_clients_and_capabilities(self):
        d = client_capabilities.data()
        self.assertEqual([c['id'] for c in d['clients']],
                         ['chatgpt', 'codex', 'claude', 'claude_code', 'claude_web', 'openwebui'])
        self.assertEqual(len(d['capabilities']), 8)
        self.assertEqual([row[0] for row in client_capabilities.matrix('de')][:3],
                         ['Textfassung aller Ansichten', 'Native Auswahlfragen', 'GhostWriter-Widgets'])
        for _, states in client_capabilities.matrix('de'):
            self.assertTrue(set(states) <= set(client_capabilities.ICON))
            self.assertEqual(len(states), len(d['clients']))

    def test_text_de_en_is_explicit_about_limits_and_planning(self):
        de = client_capabilities.text_view('de')
        self.assertIn('# Clients und Fähigkeiten', de)
        self.assertIn('## Funktionsmatrix', de)
        self.assertIn('ChatGPT', de)
        self.assertIn('Codex (Desktop, CLI, IDE)', de)
        self.assertIn('queued', de)
        self.assertIn('## Planung (nicht verfügbar)', de)
        self.assertIn('keine interaktive Oberfläche', de)
        en = client_capabilities.text_view('en')
        self.assertIn('# Clients and capabilities', en)
        self.assertIn('## Capability matrix', en)
        self.assertIn('## Planning (not available)', en)
        self.assertIn('not an interactive interface', en)

    def test_cli_outputs_text_only_in_both_languages(self):
        base = ROOT / 'tests' / 'fixtures' / 'leeres-projekt'
        command = [sys.executable, str(ROOT / 'scripts' / 'render_view.py'), str(base), 'capabilities', '--repo', 'owner/book']
        for language in ('de', 'en'):
            with self.subTest(language=language):
                result = subprocess.run(command + ['--language', language], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertTrue(result.stdout.startswith('# '))
                self.assertNotIn('<script', result.stdout)
                self.assertNotIn('GW.render', result.stdout)
                self.assertIn('Fähigkeit' if language == 'de' else 'capabilities', result.stdout)

    def test_docs_name_the_text_view_and_match_the_matrix(self):
        d = client_capabilities.data()
        for path, lang in (('docs/CLIENT-FAEHIGKEITEN.md', 'de'), ('docs/CLIENT-CAPABILITIES.en.md', 'en')):
            text = (ROOT / path).read_text(encoding='utf-8')
            self.assertIn('render_view.py . capabilities', text)
            for client in d['clients']:
                self.assertIn(client['name'][lang], text)
            for capability in d['capabilities']:
                self.assertIn(capability['name'][lang], text)


if __name__ == '__main__':
    unittest.main()
