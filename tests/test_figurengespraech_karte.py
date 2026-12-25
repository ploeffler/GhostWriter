"""#431: Steuerkarte für das Figurengespräch – Daten für das Widget, Textfassung, nichts vorangehakt, nichts geändert."""
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import characters  # noqa: E402
from tests.widget_helpers import widget_json  # noqa: E402


class TalkCardTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        characters.add(self.base, 'Strolchi', 'main', 'Ein neugieriger kleiner Hund')
        characters.add(self.base, 'Opi', 'supporting')
        characters.update(self.base, 'opi', {'traits': ['brummig']})

    def view(self, *args):
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'character-talk', *args, '--repo', 'o/r'],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def make_series(self, volumes=('buch/test', 'buch/zwei')):
        if not shutil.which('git'):
            self.skipTest('git fehlt')
        (self.base / 'series/test').mkdir(parents=True)
        (self.base / 'series/test/series.yml').write_text(
            'id: test\ntitle: Testreihe\nvolumes: [' + ', '.join(volumes) + ']\n', encoding='utf-8')
        git = ['git', '-C', str(self.base), '-c', 'user.email=t@example.org', '-c', 'user.name=Test']
        subprocess.run(git + ['init', '-q', '-b', 'buch/test'], check=True)
        subprocess.run(git + ['add', '-A'], check=True)
        subprocess.run(git + ['commit', '-qm', 'Serie'], check=True)

    def data(self, *args):
        return widget_json(re.search(r'GW\.render\("figurengespraech",(.*)\)</script>', self.view(*args)).group(1))

    def test_start_lists_figures_and_places(self):
        d = self.data()
        self.assertEqual(d['TALK_PHASE'], 'start')
        self.assertEqual([f['F_NAME'] for f in d['FIGURES']], ['Strolchi', 'Opi'])
        values = [p['P_VALUE'] for p in d['PLACES']]
        self.assertIn('1', values)
        self.assertIn('1.1', values)
        self.assertEqual((d['SK_ENABLED'], d['SK_VOLUME_LIST'], d['SK_BLOCKED'], d['SK_SAVED'], d['SK_VOLUMES']),
                         ('', '', '', '', ''))            # ohne Reihe nichts zu beschränken

    def test_start_fills_knowledge_restriction_from_series(self):
        self.make_series()
        characters.update(self.base, 'opi', {'series_knowledge': {'volumes': [1], 'blocked': ['Ostheim', 'Der Brief']}})
        d = self.data('Opi')
        self.assertEqual(d['SK_ENABLED'], '1')
        self.assertEqual((d['SK_VOLUME_LIST'], d['SK_BLOCKED']), ('1', 'Ostheim, Der Brief'))
        self.assertEqual([(r['SKV_N'], r['SKV_LABEL']) for r in d['SK_VOLUMES']], [('1', 'Band 1 (dieser Band)'), ('2', 'Band 2')])
        self.assertEqual(d['SK_SAVED'], '')
        self.assertEqual(self.data('Opi', '--draft', json.dumps({'phase': 'start', 'saved': 1}))['SK_SAVED'], '1')
        text = self.view('--text')
        self.assertIn('Wissen einschränken', text)
        self.assertIn('"series_knowledge"', text)
        self.assertNotIn('Wissen einschränken', self.view('--text', '--language', 'en'))
        self.assertIn('Restrict knowledge', self.view('--text', '--language', 'en'))

    def test_active_shows_knowledge_source_and_validates_place(self):
        d = self.data('Opi', '--draft', json.dumps({'phase': 'active', 'until': '1.1'}))
        self.assertEqual((d['TALK_FIGURE_ID'], d['TALK_UNTIL']), ('char-opi', '1.1'))
        self.assertIn('Ereignis', d['TALK_KNOWLEDGE_TEXT'])
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'character-talk', 'Opi', '--draft',
                            json.dumps({'until': '99.9'}), '--repo', 'o/r'], capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'character-talk', 'Gibtsnicht', '--repo', 'o/r'],
                           capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)

    def test_insights_are_suggestions_with_current_value_and_change_nothing(self):
        before = (self.base / 'characters/char-opi.md').read_text()
        d = self.data('Opi', '--draft', json.dumps({'phase': 'insights', 'insights': [
            {'field': 'traits', 'text': 'geduldig'}, {'field': 'voice', 'text': 'leise'}]}))
        self.assertEqual([(i['I_FIELD'], i['I_CURRENT']) for i in d['INSIGHTS']], [('traits', 'brummig'), ('voice', '–')])
        self.assertEqual((self.base / 'characters/char-opi.md').read_text(), before)      # nichts übernommen
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'character-talk', 'Opi', '--draft',
                            json.dumps({'phase': 'insights', 'insights': [{'field': 'nonsense', 'text': 'x'}]}), '--repo', 'o/r'],
                           capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)                                                  # unbekanntes Feld

    def test_text_versions_in_both_languages(self):
        draft = json.dumps({'phase': 'insights', 'insights': [{'field': 'traits', 'text': 'geduldig'}]})
        de = self.view('Opi', '--text', '--draft', draft)
        en = self.view('Opi', '--text', '--language', 'en', '--draft', draft)
        self.assertIn('Ausbeute', de)
        self.assertIn('Results of the conversation', en)
        self.assertIn('nichts übernommen', de)
        self.assertIn('nothing is applied', en)
        self.assertIn('Gespräch sichern', de)
        self.assertIn('Save conversation', en)
        self.assertNotIn('{{', de + en)
        self.assertIn('Gespräch beenden', self.view('Opi', '--text', '--draft', json.dumps({'phase': 'active'})))

    def test_fund_shows_kind_target_source_and_changes_nothing(self):
        before = (self.base / 'characters/char-opi.md').read_text()
        d = self.data('Opi', '--draft', json.dumps({'phase': 'fund', 'fund': {
            'kind': 'anekdote', 'text': 'Streit am Zaun', 'source': 'Gespräch mit Opi, 17.12.2026'}}))
        self.assertEqual(d['TALK_PHASE'], 'fund')
        self.assertEqual((d['FUND_KIND'], d['FUND_KIND_TEXT'], d['FUND_TARGET'], d['FUND_TARGET_TEXT']),
                         ('anekdote', 'Anekdote', 'anekdoten/', 'anekdoten/'))
        self.assertEqual((d['FUND_SOURCE'], d['FUND_TEXT']), ('Gespräch mit Opi, 17.12.2026', 'Streit am Zaun'))
        self.assertEqual((self.base / 'characters/char-opi.md').read_text(), before)      # nichts geschrieben
        # Art bestimmt das Ziel, Feldnamen werden lesbar
        d = self.data('Opi', '--draft', json.dumps({'phase': 'fund', 'fund': {'kind': 'chronologie', 'text': 'x'}}))
        self.assertEqual((d['FUND_TARGET'], d['FUND_TARGET_TEXT']), ('story/timeline.yml', 'story/timeline.yml (Vorschlag)'))
        d = self.data('Opi', '--draft', json.dumps({'phase': 'fund', 'fund': {'kind': 'eigenschaft', 'target': 'voice', 'text': 'leise'}}))
        self.assertEqual(d['FUND_TARGET_TEXT'], 'Sprechweise')
        # Quelle hat eine Vorgabe mit Figur und Datum
        d = self.data('Opi', '--draft', json.dumps({'phase': 'fund', 'fund': {'kind': 'recherche', 'text': 'x'}}))
        self.assertTrue(d['FUND_SOURCE'].startswith('Gespräch mit Opi, '))
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'character-talk', 'Opi', '--draft',
                            json.dumps({'phase': 'fund', 'fund': {'kind': 'nonsense'}}), '--repo', 'o/r'], capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)                                              # unbekannte Art

    def test_fund_text_version_numbered_and_in_both_languages(self):
        draft = json.dumps({'phase': 'fund', 'fund': {'kind': 'anekdote', 'text': 'Streit am Zaun'}})
        de = self.view('Opi', '--text', '--draft', draft)
        en = self.view('Opi', '--text', '--language', 'en', '--draft', draft)
        self.assertIn('1 Übernehmen · 2 Nur im Gespräch lassen · 3 Später · 4 Verwerfen', de)
        self.assertIn('1 Apply · 2 Keep in conversation only · 3 Later · 4 Discard', en)
        self.assertIn('Nur „Übernehmen“ schreibt etwas.', de)
        self.assertNotIn('{{', de + en)

    def test_switches_start_unchecked_and_follow_the_draft(self):
        d = self.data('Opi', '--draft', json.dumps({'phase': 'active'}))
        self.assertEqual((d['TALK_EVAL'], d['TALK_SAVE'], d['TALK_TAKE']), ('', '', ''))
        d = self.data('Opi', '--draft', json.dumps({'phase': 'insights', 'eval': 1, 'save': 1, 'take': 1}))
        self.assertEqual((d['TALK_EVAL'], d['TALK_SAVE'], d['TALK_TAKE']), ('1', '1', '1'))

    def test_card_mentioned_in_docs(self):
        start = (ROOT / 'START.md').read_text(encoding='utf-8')
        befuellung = (ROOT / 'templates/ui/BEFUELLUNG.md').read_text(encoding='utf-8')
        for action in ('character.talk.start', 'character.talk.end', 'character.talk.until', 'character.talk.switch', 'character.talk.apply',
                       'character.talk.capture', 'character.talk.evaluate', 'character.talk.save'):
            self.assertIn(action, befuellung)
        self.assertIn('Fundstück', start)
        self.assertIn('character-talk', start)


if __name__ == '__main__':
    unittest.main()
