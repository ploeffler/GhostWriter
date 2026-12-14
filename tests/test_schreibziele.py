"""Schreibziele und Fortschritt aus Git (#656)."""
import datetime
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import schreibziele  # noqa: E402


def config(goals=None):
    data = {'project': {'title': 'Test', 'title_short': 'Test'},
            'structure': {'chapters': [{'id': 'ch-01', 'title': 'Kapitel', 'path': 'chapters/01', 'sections': [
                {'id': 'sec-01', 'title': 'Eins', 'path': 'chapters/01/01.md'},
                {'id': 'sec-02', 'title': 'Zwei', 'path': 'chapters/01/02.md'}]}]}}
    if goals:
        data['writing_goals'] = goals
    return data


class SummaryTest(unittest.TestCase):
    def test_goals_are_optional_and_read_known_fields(self):
        self.assertEqual(schreibziele.goals({}), {})
        self.assertEqual(schreibziele.goals({'writing_goals': {'words': 100, 'deadline': '2027-01-31',
                                                               'words_per_day': 5, 'label': 'Rohfassung'}}),
                         {'words': 100, 'words_per_day': 5, 'deadline': '2027-01-31', 'label': 'Rohfassung'})

    def test_remaining_needed_and_actual_pace(self):
        progress = {'words': 140, 'sections': {'total': 4, 'open': 1, 'written': 3, 'approved': 2},
                    'history': [{'date': '2026-11-30', 'words': 0},
                                {'date': '2026-12-07', 'words': 70},
                                {'date': '2026-12-14', 'words': 140}],
                    'goals': {'words': 1000, 'deadline': '2027-01-13', 'label': 'Rohfassung'}}
        got = schreibziele.summary(progress, today=datetime.date(2026, 12, 14))
        self.assertEqual(got['remaining'], 860)
        self.assertEqual(got['actual_day'], 10)
        self.assertEqual(got['needed_day'], 29)
        self.assertEqual(got['percent'], 14)
        self.assertEqual(got['state'], 'behind')
        self.assertIn('noch 860', got['text'])
        self.assertIn('nötig 29/Tag', got['text'])
        self.assertIn('aktuell 10/Tag', got['text'])

    def test_without_goal_only_progress_is_shown(self):
        got = schreibziele.summary({'words': 42, 'sections': {'total': 2, 'open': 1, 'written': 1, 'approved': 0},
                                    'history': [{'date': '2026-12-14', 'words': 42}], 'goals': {}},
                                   today=datetime.date(2026, 12, 14))
        self.assertEqual(got['state'], 'none')
        self.assertIn('42 Wörter', got['text'])


class GitProgressTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        (self.base / 'chapters/01').mkdir(parents=True)
        (self.base / 'ghostwriter.yml').write_text(yaml.safe_dump(config({'words': 100, 'deadline': '2027-01-13'}),
                                                                  allow_unicode=True), encoding='utf-8')
        (self.base / 'chapters/01/01.md').write_text('---\nid: sec-01\nstatus: planned\n---\n\n## Manuskript\n\n',
                                                     encoding='utf-8')
        (self.base / 'chapters/01/02.md').write_text('---\nid: sec-02\nstatus: planned\n---\n\n## Manuskript\n\n',
                                                     encoding='utf-8')
        self.git('init', '-q', '-b', 'main')
        self.git('add', '.')
        self.commit('leer', '2026-12-01T12:00:00+00:00')
        (self.base / 'chapters/01/01.md').write_text(
            '---\nid: sec-01\nstatus: planned\n---\n\n## Manuskript\n\nEins zwei drei vier fünf.\n', encoding='utf-8')
        self.git('add', '.')
        self.commit('fünf Wörter', '2026-12-10T12:00:00+00:00')
        (self.base / 'chapters/01/01.md').write_text(
            '---\nid: sec-01\nstatus: approved\n---\n\n## Manuskript\n\nEins zwei drei vier fünf sechs sieben acht neun zehn.\n',
            encoding='utf-8')
        self.git('add', '.')
        self.commit('zehn Wörter', '2026-12-14T12:00:00+00:00')

    def tearDown(self):
        self.tmp.cleanup()

    def git(self, *args):
        env = dict(os.environ, GIT_AUTHOR_NAME='t', GIT_AUTHOR_EMAIL='t@t',
                   GIT_COMMITTER_NAME='t', GIT_COMMITTER_EMAIL='t@t')
        subprocess.run(['git', *args], cwd=self.base, check=True, capture_output=True, env=env)

    def commit(self, message, date):
        env = dict(os.environ, GIT_AUTHOR_NAME='t', GIT_AUTHOR_EMAIL='t@t', GIT_COMMITTER_NAME='t',
                   GIT_COMMITTER_EMAIL='t@t', GIT_AUTHOR_DATE=date, GIT_COMMITTER_DATE=date)
        subprocess.run(['git', 'commit', '-qm', message], cwd=self.base, check=True, capture_output=True, env=env)

    def test_history_and_sections_come_from_commits(self):
        data = schreibziele.progress(self.base, config({'words': 100}), cwd=self.base,
                                     today=datetime.date(2026, 12, 14))
        self.assertEqual(data['words'], 10)
        self.assertEqual(data['sections'], {'total': 2, 'open': 1, 'written': 1, 'approved': 1})
        self.assertEqual([point['date'] for point in data['history']],
                         ['2026-12-01', '2026-12-10', '2026-12-14'])
        self.assertEqual([point['words'] for point in data['history']], [0, 5, 10])
        self.assertEqual(data['goals']['words'], 100)

    def test_ref_reads_the_same_stand(self):
        self.git('branch', 'buch/test')
        data = schreibziele.progress(self.base, config(), ref='refs/heads/buch/test', cwd=self.base,
                                     today=datetime.date(2026, 12, 14))
        self.assertEqual(data['words'], 10)
        self.assertEqual(data['history'][-1]['words'], 10)


if __name__ == '__main__':
    unittest.main()
