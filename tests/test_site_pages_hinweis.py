"""Q60 (#906): Website-Action meldet fehlende Pages-Quelle statt rot zu werden; Daten-Seite nennt die fehlende site.yml."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import render_view  # noqa: E402

WF = yaml.safe_load((ROOT / '.github/workflows/site.yml').read_text(encoding='utf-8'))


def steps(job):
    return WF['jobs'][job]['steps']


def index(job, pred):
    return next(i for i, s in enumerate(steps(job)) if pred(s))


class SiteWorkflowTest(unittest.TestCase):
    def test_pages_of_the_site_repo_are_checked_after_publishing(self):
        """#925: Nach dem Schieben ins Seiten-Repo sagt der Lauf, ob Pages dort auf GitHub Actions steht."""
        publish = index('build', lambda s: s.get('name') == 'In das Seiten-Repo schieben')
        check = index('build', lambda s: s.get('name') == 'Pages im Seiten-Repo prüfen')
        self.assertLess(publish, check)
        step = steps('build')[check]
        self.assertEqual(step['if'], "steps.build.outputs.publish == 'true' && steps.build.outputs.site_repo != ''")
        self.assertEqual(set(step['env']), {'GH_TOKEN', 'SITE_REPO'})
        self.assertNotIn('exit 1', step['run'])
        self.assertIn('/pages', step['run'])
        self.assertIn('build_type', step['run'])
        self.assertIn('GitHub Actions', step['run'])
        self.assertIn('GITHUB_STEP_SUMMARY', step['run'])
        commands = [line.strip() for line in step['run'].splitlines() if line.strip() and not line.strip().startswith('#')]
        self.assertFalse([line for line in commands if '--jq' in line], "gh api --jq gibt bei 404 den Fehlertext aus (#1272)")
        self.assertTrue(all('| jq -r' in line for line in commands if line.startswith(('build_type=', 'url='))))

    def test_published_site_is_fetched_after_the_push(self):
        """#925: Nach dem Push wird die Adresse abgerufen und mit site-status.json verglichen."""
        publish = index('build', lambda s: s.get('name') == 'In das Seiten-Repo schieben')
        pages = index('build', lambda s: s.get('id') == 'pages_site')
        probe = index('build', lambda s: s.get('name') == 'Seite abrufen')
        self.assertLess(publish, pages)
        self.assertLess(pages, probe)
        step = steps('build')[probe]
        self.assertEqual(step['if'], "steps.build.outputs.publish == 'true' && steps.pages_site.outputs.url != ''")
        self.assertEqual(step['env']['SITE_URL'], '${{ steps.pages_site.outputs.url }}')
        self.assertIn('scripts/site_probe.py', step['run'])
        self.assertIn('--repo "$SITE_REPO"', step['run'])
        self.assertIn('|| true', step['run'])
        self.assertNotIn('exit 1', step['run'])
        self.assertIn('GITHUB_STEP_SUMMARY', step['run'])
        self.assertIn('echo "url=$url" >> "$GITHUB_OUTPUT"', steps('build')[pages]['run'])

    def test_pages_check_runs_before_configure_pages(self):
        check = index('build', lambda s: s.get('id') == 'pages')
        configure = index('build', lambda s: str(s.get('uses', '')).startswith('actions/configure-pages'))
        build = index('build', lambda s: s.get('id') == 'build')
        self.assertLess(build, check)
        self.assertLess(check, configure)

    def test_check_needs_no_secret_only_pages_read(self):
        step = steps('build')[index('build', lambda s: s.get('id') == 'pages')]
        self.assertEqual(step['env'], {'GH_TOKEN': '${{ github.token }}'})
        self.assertIn('/pages', step['run'])
        self.assertIn('GitHub Actions', step['run'])
        self.assertEqual(WF['jobs']['build']['permissions'], {'contents': 'read', 'pages': 'read'})

    def test_check_never_fails_the_run(self):
        run = steps('build')[index('build', lambda s: s.get('id') == 'pages')]['run']
        self.assertNotIn('exit 1', run)
        self.assertIn('2>/dev/null', run)

    def test_feed_reads_pages_through_a_pipe_so_the_error_text_stays_out(self):
        run = steps('build')[index('build', lambda s: s.get('id') == 'feed')]['run']
        commands = [line for line in run.splitlines() if line.strip() and not line.strip().startswith('#')]
        self.assertFalse([line for line in commands if '--jq' in line], "gh api --jq gibt bei 404 den Fehlertext aus (#1272)")
        self.assertTrue(all('| jq -r' in line for line in commands if line.startswith(('url=', 'cname='))))

    def test_build_gets_the_address_through_env_not_inline(self):
        step = steps('build')[index('build', lambda s: s.get('id') == 'build')]
        self.assertEqual(step['env']['BASE_URL'], '${{ steps.feed.outputs.base }}')
        self.assertEqual(step['env']['PAGES_CNAME'], '${{ steps.feed.outputs.cname }}')
        self.assertNotIn('steps.feed.outputs', step['run'])
        self.assertIn('"$BASE_URL"', step['run'])

    def test_without_pages_the_preview_is_attached_and_nothing_published(self):
        preview = steps('build')[index('build', lambda s: s.get('with', {}).get('name') == 'site-vorschau')]
        self.assertIn("steps.pages.outputs.ready != 'true'", preview['if'])
        self.assertIn("steps.build.outputs.publish != 'true'", preview['if'])
        for prefix in ('actions/configure-pages', 'actions/upload-pages-artifact'):
            step = steps('build')[index('build', lambda s: str(s.get('uses', '')).startswith(prefix))]
            self.assertIn("steps.pages.outputs.ready == 'true'", step['if'])
        self.assertIn("needs.build.outputs.pages_ready == 'true'", WF['jobs']['deploy']['if'])
        self.assertIn('pages_ready', WF['jobs']['build']['outputs'])


class SiteHintTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)

    def test_hint_when_site_is_on_but_the_workflow_is_missing(self):
        text = render_view.site_workflow_hint(self.base, {'public': {'site': True}})
        self.assertIn('Website-Action fehlt', text)
        self.assertIn('GHOSTWRITER_UPDATE_TOKEN', text)
        self.assertIn('.github/workflows/site.yml', text)

    def test_english_text(self):
        with mock.patch.dict(render_view.UI, {'language': 'en'}):
            self.assertIn('Website action missing', render_view.site_workflow_hint(self.base, {'public': {'site': True}}))

    def test_no_hint_with_the_workflow_or_without_site(self):
        self.assertEqual(render_view.site_workflow_hint(self.base, {'public': {'site': False}}), '')
        self.assertEqual(render_view.site_workflow_hint(self.base, {}), '')
        (self.base / '.github/workflows').mkdir(parents=True)
        (self.base / '.github/workflows/site.yml').write_text('name: x\n', encoding='utf-8')
        self.assertEqual(render_view.site_workflow_hint(self.base, {'public': {'site': True}}), '')

    def test_texts_exist_in_both_languages(self):
        for lang in ('de', 'en'):
            data = json.loads((ROOT / f'templates/i18n/views/{lang}.json').read_text(encoding='utf-8'))
            self.assertIn('view.data.site_workflow_missing', data)


if __name__ == '__main__':
    unittest.main()
