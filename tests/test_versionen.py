"""Anzeige der Versionen von ghostwriter-ui und ghostwriter-skills (#837): Entwicklungsstand bei Abweichung von der Programmversion."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import library  # noqa: E402
import render_view  # noqa: E402


class UiTextTest(unittest.TestCase):
    def setUp(self):
        self.language = render_view.UI.get('language')
        self.addCleanup(render_view.UI.__setitem__, 'language', self.language)

    def text(self, language='de', **prog):
        render_view.UI['language'] = language
        return render_view.ui_text(prog)

    def test_equal_versions_show_no_development_state(self):
        self.assertEqual(self.text(version='1.8.0', ui_version='1.8.0', ui_commit='a' * 40, skills_version='1.8.0'),
                         'ghostwriter-ui 1.8.0 · Commit aaaaaaa · ghostwriter-skills 1.8.0')

    def test_dev_version_of_ui_or_skills_shows_development_state(self):
        for ui, skills in (('1.8.0-dev.2', '1.8.0'), ('1.8.0', '1.8.0-dev.1'), ('1.8.0-dev.1', '1.8.0-dev.1')):
            text = self.text(version='1.8.0', ui_version=ui, ui_commit='b' * 40, skills_version=skills)
            self.assertTrue(text.endswith(' · Entwicklungsstand'), text)
        self.assertIn('ghostwriter-ui 1.8.0-dev.2 · Commit bbbbbbb', text := self.text(version='1.7.2', ui_version='1.8.0-dev.2', ui_commit='b' * 40))
        self.assertTrue(text.endswith('Entwicklungsstand'))

    def test_english_and_missing_values(self):
        text = self.text('en', version='1.8.0', ui_version='1.8.0-dev.1', ui_commit='c' * 40, skills_version='1.8.0-dev.1')
        self.assertEqual(text, 'ghostwriter-ui 1.8.0-dev.1 · commit ccccccc · ghostwriter-skills 1.8.0-dev.1 · development state')
        self.assertEqual(self.text(), 'ghostwriter-ui ? · Commit ')                    # ältere library.json ohne Angaben
        self.assertEqual(self.text(version='1.8.0', ui_version='1.8.0', ui_commit='d' * 40), 'ghostwriter-ui 1.8.0 · Commit ddddddd')

    def test_program_info_reads_skills_version(self):
        info = library.program_info(ROOT)
        lock = yaml.safe_load((ROOT / 'ghostwriter-skills.yml').read_text(encoding='utf-8'))
        self.assertEqual(info['skills_version'], lock['version'])
        self.assertEqual(info['ui_version'], yaml.safe_load((ROOT / 'templates/ui/ghostwriter-ui.yml').read_text(encoding='utf-8'))['version'])

    def test_web_app_text_matches_python(self):
        """apps/shared/s16-daten-seite.js zeigt dieselbe Zeile (deutsch) wie render_view.ui_text."""
        cases = [dict(version='1.8.0', ui_version='1.8.0', ui_commit='a' * 40, skills_version='1.8.0'),
                 dict(version='1.7.2', ui_version='1.8.0-dev.1', ui_commit='b' * 40, skills_version='1.8.0-dev.1'),
                 dict(version='1.8.0', ui_version='1.8.0-dev.1', ui_commit='c' * 40), {}]
        script = (ROOT / 'apps/shared/s16-daten-seite.js').read_text(encoding='utf-8')
        start = script.index('function uiText(prog)')
        body = script[start:script.index('\n}\n', start) + 3]
        js = body + '\nconsole.log(JSON.stringify(' + json.dumps(cases) + '.map(uiText)));'
        done = subprocess.run(['node', '-e', js], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(json.loads(done.stdout), [self.text(**c) for c in cases])


if __name__ == '__main__':
    unittest.main()
