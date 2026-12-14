"""Tests für die Limitwarnung (#62): 9 % übrig pausiert, 15 % warnt, 50 % ist ok, neuer Monat setzt zurück."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import limits  # noqa: E402
import validate_project  # noqa: E402
from render_view import load  # noqa: E402
from tests.widget_helpers import widget_json  # noqa: E402


class LimitTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.base = self.tmp / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)

    def setup(self, spent, budget=10, extra=None):
        cfg = self.base / 'ghostwriter.yml'
        lim = {'ai_budget_monthly': budget, **(extra or {})}
        cfg.write_text(cfg.read_text(encoding='utf-8') + yaml.safe_dump({'limits': lim}), encoding='utf-8')
        entry = lambda aid, when, amount, source='backend_api': {
            'activity_id': aid, 'occurred_at': when, 'source': source, 'provider': 'openai', 'model': 'gpt-5',
            'activity_type': 'research', 'currency': 'EUR', 'cost_amount': amount, 'cost_status': 'actual'}
        (self.base / 'costs').mkdir(exist_ok=True)
        (self.base / 'costs/project.yml').write_text(yaml.safe_dump({'scope': 'project', 'entries': [
            entry('act-1', '2026-11-02T10:00:00+01:00', spent),
            entry('act-2', '2026-10-30T10:00:00+01:00', 50),                          # Vormonat
            entry('act-3', '2026-11-03T10:00:00+01:00', 99, 'legacy_chat_estimate'),  # zählt nicht
        ]}, allow_unicode=True), encoding='utf-8')
        return load(self.base)[1]

    def state(self, spent, month='2026-11', **kw):
        config = self.setup(spent, **kw)
        return limits.summary(limits.evaluate(self.base, config, month))

    def test_levels(self):
        self.assertEqual(self.state(9.1), ('pause', 'Automatik pausiert: KI-Budget 9 % übrig (9,10 von 10,00 € verbraucht)'))
        self.assertEqual(validate_project.check_project(self.base), [])

    def test_warn(self):
        self.assertEqual(self.state(8.5), ('warn', 'Vorwarnung: KI-Budget 15 % übrig (8,50 von 10,00 € verbraucht)'))

    def test_ok(self):
        self.assertEqual(self.state(5), ('ok', ''))

    def test_over_budget_and_new_month(self):
        self.assertEqual(self.state(12)[0], 'pause')
        config = load(self.base)[1]
        self.assertEqual(limits.summary(limits.evaluate(self.base, config, '2026-12')), ('ok', ''))

    def test_exhausted_with_zero_pause_threshold(self):
        config = self.setup(10, extra={'pause_below_percent': 0})
        self.assertEqual(limits.summary(limits.evaluate(self.base, config, '2026-11'))[0], 'pause')
        rows = limits.evaluate(self.base, config, '2026-12', {'api_rate': (5000, 5000)})
        self.assertEqual(next(r['state'] for r in rows if r['key'] == 'api_rate'), 'pause')

    def test_no_limits(self):
        self.assertEqual(limits.evaluate(self.base, load(self.base)[1], '2026-11'), [])

    def test_live_rows(self):
        config = self.setup(1, extra={'actions_minutes_monthly': 2000})
        rows = limits.evaluate(self.base, config, '2026-11', {'actions_minutes_used': 1850, 'api_rate': (4900, 5000)})
        self.assertEqual([(r['key'], r['state']) for r in rows],
                         [('ai_budget', 'ok'), ('actions_minutes', 'warn'), ('api_rate', 'pause')])   # 92,5 % verbraucht: Warnung ab 90 %, Pause erst ab 95 % (#787)
        self.assertEqual(rows[1]['text'], 'Actions-Minuten 8 % übrig (1850 von 2000 min verbraucht, noch 150 min)')

    def test_minutes_left_absolute(self):
        # #277: feste Restminuten greifen auch bei großem Kontingent (5 % von 3000 wären 150)
        config = self.setup(1, extra={'actions_minutes_monthly': 3000, 'actions_warn_used_percent': 100, 'actions_pause_used_percent': 100})
        state = lambda used: limits.evaluate(self.base, config, '2026-11', {'actions_minutes_used': used})[1]['state']
        self.assertEqual([state(2500), state(2750), state(2950)], ['ok', 'warn', 'pause'])
        config = self.setup(1, extra={'actions_minutes_monthly': 3000, 'actions_warn_used_percent': 100, 'actions_pause_used_percent': 100,
                                      'actions_minutes_warn_below': None, 'actions_minutes_pause_below': 50})
        self.assertEqual(limits.evaluate(self.base, config, '2026-11', {'actions_minutes_used': 2940})[1]['state'], 'ok')
        self.assertEqual(limits.evaluate(self.base, config, '2026-11', {'actions_minutes_used': 2960})[1]['state'], 'pause')

    def test_private_default_quota(self):
        config = self.setup(1)
        live = {'actions_minutes_used': 1950}
        self.assertEqual([r['key'] for r in limits.evaluate(self.base, config, '2026-11', live)], ['ai_budget'])
        os.environ['GHOSTWRITER_REPO_PRIVATE'] = 'true'
        self.addCleanup(os.environ.pop, 'GHOSTWRITER_REPO_PRIVATE', None)
        rows = limits.evaluate(self.base, config, '2026-11', live)
        self.assertEqual((rows[1]['key'], rows[1]['total'], rows[1]['state']), ('actions_minutes', 2000, 'pause'))   # 97,5 % verbraucht

    def test_minutes_thresholds_90_95(self):
        # #787: ab 90 % verbraucht Warnung, ab 95 % Pause; ohne Budget-Feld, auch bei festem Kontingent; die festen Restminuten (#277) gelten zusätzlich
        config = self.setup(1, extra={'actions_minutes_monthly': 10000, 'actions_minutes_warn_below': None, 'actions_minutes_pause_below': None})
        state = lambda used, c=config: limits.evaluate(self.base, c, '2026-11', {'actions_minutes_used': used})[1]['state']
        self.assertEqual([state(8999), state(9000), state(9499), state(9500), state(10000)], ['ok', 'warn', 'warn', 'pause', 'pause'])
        own = self.setup(1, extra={'actions_minutes_monthly': 10000, 'actions_minutes_warn_below': None, 'actions_minutes_pause_below': None,
                                   'actions_warn_used_percent': 80, 'actions_pause_used_percent': 98})
        self.assertEqual([state(7999, own), state(8000, own), state(9799, own), state(9800, own)], ['ok', 'warn', 'warn', 'pause'])

    def test_quota_from_budget(self):
        # #787: Freiminuten + Budget ÷ Minutenpreis, abgerundet; actions_minutes_monthly hat Vorrang
        quota = lambda **lim: limits.settings({'limits': lim})['actions_minutes_monthly']
        self.assertEqual(quota(actions_budget_monthly=40), 8666)
        self.assertEqual(quota(actions_budget_monthly=40, actions_minutes_monthly=3000), 3000)
        self.assertEqual(quota(actions_budget_monthly=40, actions_price_per_minute=0.01), 6000)
        self.assertEqual(quota(actions_budget_monthly=10, actions_minutes_included=3000), 4666)
        self.assertIsNone(quota())   # ohne Budget bleibt alles wie bisher
        self.assertIsNone(quota(actions_budget_monthly=0))

    def test_budget_text_in_row(self):
        config = self.setup(1, extra={'actions_budget_monthly': 40})
        rows = limits.evaluate(self.base, config, '2026-11', {'actions_minutes_used': 2000 + 5750})   # 5750 Minuten über den Freiminuten = 34,50 $
        row = [r for r in rows if r['key'] == 'actions_minutes'][0]
        self.assertEqual((row['total'], row['state']), (8666, 'ok'))   # 89,4 % verbraucht: noch keine Warnung
        self.assertIn('vom Budget 34,50 von 40,00 $ verbraucht, noch 5,50 $', row['text'])
        warn = limits.evaluate(self.base, config, '2026-11', {'actions_minutes_used': 8000})
        self.assertEqual([r['state'] for r in warn if r['key'] == 'actions_minutes'], ['warn'])   # 92,3 % verbraucht
        self.assertIn('noch 4,00 $', [r['text'] for r in warn if r['key'] == 'actions_minutes'][0])
        rows = limits.evaluate(self.base, self.setup(1, extra={'actions_minutes_monthly': 2000}), '2026-11', {'actions_minutes_used': 100})
        self.assertNotIn('Budget', [r for r in rows if r['key'] == 'actions_minutes'][0]['text'])

    def test_estimate_minutes(self):
        run = lambda a, b, conclusion='success', status='completed': {
            'status': status, 'conclusion': conclusion,
            'run_started_at': f'2026-11-10T10:{a}Z', 'updated_at': f'2026-11-10T10:{b}Z'}
        runs = [run('00:00', '00:30'), run('00:00', '01:01'), run('00:00', '00:00', 'skipped'),
                run('00:00', '00:00', 'failure'),            # „job was not started“
                run('00:00', '05:00', None, 'in_progress'), run('00:00', '02:00', 'cancelled')]
        self.assertEqual(limits.estimate_minutes(runs), 1 + 2 + 2)

    def test_month_runs_pages(self):
        pages = {1: {'total_count': 230, 'workflow_runs': [{}] * 100}, 2: {'total_count': 230, 'workflow_runs': [{}] * 100},
                 3: {'total_count': 230, 'workflow_runs': [{}] * 30}}
        calls = []
        def fake(path):
            n = int(path.rsplit('page=', 1)[1]); calls.append(n); return pages[n]
        orig = limits.gh_json
        limits.gh_json = fake
        try:
            self.assertEqual(len(limits.month_runs('o/r', '2026-11')), 230)
        finally:
            limits.gh_json = orig
        self.assertEqual(calls, [1, 2, 3])

    def test_automation_output(self):
        self.setup(9.5)
        out = self.tmp / 'out.txt'
        env = dict(os.environ, GITHUB_OUTPUT=str(out))
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/limits.py'), str(self.base), 'check', '--automation',
                            '--month', '2026-11'], capture_output=True, text=True, env=env)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('paused=true', out.read_text(encoding='utf-8'))
        self.assertIn('minutes_state=unknown', out.read_text(encoding='utf-8'))   # ohne Messung nichts ändern
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/limits.py'), str(self.base), 'check', '--month', '2026-11'],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 3)

    def run_view(self, *args):
        return subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), *args],
                              capture_output=True, text=True, check=True).stdout

    def widget(self, *args):
        m = re.search(r'GW\.render\("([^"]+)",(.*)\)</script>', self.run_view(*args))
        return widget_json(m.group(2).replace('<\\/', '</'))

    def test_views(self):
        self.setup(9.5)
        j = self.tmp / 'lim.json'
        subprocess.run([sys.executable, str(ROOT / 'scripts/limits.py'), str(self.base), 'check', '--month', '2026-11',
                        '--json', str(j)], capture_output=True)
        data = self.widget('project', '--limits', str(j))
        self.assertEqual(data['LIMIT_STATE'], 'pause')
        self.assertIn('KI-Budget 5 % übrig', data['LIMIT_TEXT'])
        self.assertIn('> ⏸ **Automatik pausiert', self.run_view('project', '--limits', str(j), '--text'))
        j.write_text(json.dumps({'state': 'ok', 'text': ''}), encoding='utf-8')
        self.assertNotIn('LIMIT_STATE', self.widget('project', '--limits', str(j)))
        s = self.widget('project-settings')
        self.assertEqual((s['LIMIT_BUDGET'], s['LIMIT_MINUTES']), ('10', ''))
        self.assertEqual((s['LIMIT_ACTIONS_BUDGET'], s['ACTIONS_BUDGET_FIELD']), ('', '1'))   # #787, UI 0.82.0
        self.assertEqual((s['SOURCES_NOTES'], s['SOURCES_STYLE'], s['SOURCES_BIB_GROUP'], s['SOURCES_BIB_SCOPE']), ('footnotes', 'notes', 'book', 'cited'))
        self.assertIn('| KI-Budget je Monat | 10 |', self.run_view('project-settings', '--text'))

    def test_project_settings_sources(self):
        cfg = self.base / 'ghostwriter.yml'
        cfg.write_text(cfg.read_text(encoding='utf-8') + yaml.safe_dump({'sources': {'notes': 'none', 'style': 'numeric', 'bibliography': {'scope': 'all'}}}), encoding='utf-8')
        s = self.widget('project-settings')
        self.assertEqual((s['SOURCES_NOTES'], s['SOURCES_STYLE'], s['SOURCES_BIB_SCOPE']), ('none', 'numeric', 'all'))
        text = self.run_view('project-settings', '--text')
        self.assertIn('| Verweise im Fließtext | keine Verweise |', text)
        self.assertIn('| Zitierstil | Zahlen [1], [2] |', text)
        self.assertIn('| Verzeichnis-Umfang | alle Quellen |', text)


    def test_sync_pause(self):
        # #62/#277: Variable nur bei Bedarf schreiben; ohne Recht no_permission
        def fake(existing, ok=True):
            calls = []
            def call(args):
                calls.append(' '.join(args))
                if args[1].startswith('repos/') and '--jq' in args:
                    return (0, existing + '\n') if existing is not None else (1, '')
                return (0, '') if ok else (1, '')
            return call, calls
        call, calls = fake(None)
        self.assertEqual(limits.sync_pause('o/r', True, call), 'set')
        self.assertIn('-X POST repos/o/r/actions/variables -f name=GHOSTWRITER_ACTIONS_PAUSED -f value=true', calls[-1])
        call, calls = fake('false')
        self.assertEqual(limits.sync_pause('o/r', True, call), 'set')
        self.assertIn('-X PATCH', calls[-1])
        call, calls = fake('true')
        self.assertEqual(limits.sync_pause('o/r', True, call), 'unchanged')
        self.assertEqual(len(calls), 1)
        self.assertEqual(limits.sync_pause('o/r', False, fake('true')[0]), 'cleared')
        self.assertEqual(limits.sync_pause('o/r', False, fake(None)[0]), 'unchanged')
        self.assertEqual(limits.sync_pause('o/r', True, fake(None, ok=False)[0]), 'no_permission')


if __name__ == '__main__':
    unittest.main()
