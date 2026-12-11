"""Q153 (#1028): RSS-Feed und öffentlicher Änderungsverlauf der Bibliothekswebsite."""
import json
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import site_feeds  # noqa: E402
from test_build_site import BuildSiteCase  # noqa: E402

NOW = datetime(2026, 12, 11, 12, 0, tzinfo=timezone.utc)
BASE = 'https://owner.github.io/repo'


def book(slug, text='Text', title=None, series='', sections=2):
    return {'slug': slug, 'title': title or slug.title(), 'series': series,
            'chapters': [{'number': 1, 'sections': [
                {'number': f'1.{i}', 'title': f'Abschnitt {i}', 'text': text if i == 1 else f'{text} {i}'}
                for i in range(1, sections + 1)]}]}


class FeedTest(unittest.TestCase):
    def test_first_run_announces_visible_books_once(self):
        events, state = site_feeds.events_for([book('a')], site_feeds.load_state(None), NOW)
        self.assertEqual(len(events), 1)
        self.assertTrue(events[0]['first'])
        self.assertEqual(events[0]['sections'], 2)
        self.assertIn('neu in der Bibliothek', site_feeds.title_of(events[0]))

    def test_rebuild_without_change_is_no_news(self):
        first, state = site_feeds.events_for([book('a')], site_feeds.load_state(None), NOW)
        events, _ = site_feeds.events_for([book('a')], state, NOW)
        self.assertEqual([(e['id'], e['date']) for e in events], [(e['id'], e['date']) for e in first])
        self.assertEqual(state['books']['a']['digest'], site_feeds.snapshot([book('a')])['a']['digest'])

    def test_one_changed_section_is_one_message(self):
        _, state = site_feeds.events_for([book('a')], site_feeds.load_state(None), NOW)
        events, _ = site_feeds.events_for([book('a', 'Neu')], state, NOW)
        self.assertEqual(len(events), 2)   # Erstlauf und die neue Änderung
        self.assertFalse(events[0]['first'])
        self.assertIn('2 Abschnitte', site_feeds.title_of(events[0]))

    def test_changes_of_one_build_are_bundled(self):
        _, state = site_feeds.events_for([book('a', 'Alt')], site_feeds.load_state(None), NOW)
        events, _ = site_feeds.events_for([book('a', 'Neu')], state, NOW)
        self.assertEqual(len(events), 2)   # ein neuer Eintrag, beide Abschnitte zusammen
        self.assertEqual(events[0]['sections'], 2)

    def test_a_b_a_is_no_new_message(self):
        _, s1 = site_feeds.events_for([book('a', 'A')], site_feeds.load_state(None), NOW)
        _, s2 = site_feeds.events_for([book('a', 'B')], s1, NOW)
        events, s3 = site_feeds.events_for([book('a', 'A')], s2, NOW)
        self.assertEqual(len(events), 2)   # A und B, kein dritter Eintrag
        self.assertEqual(events[0]['id'], 'a:' + site_feeds.snapshot([book('a', 'B')])['a']['digest'][:12])
        self.assertEqual(len(s3['events']), 2)

    def test_dates_stay_stable(self):
        _, s1 = site_feeds.events_for([book('a')], site_feeds.load_state(None), NOW)
        later = datetime(2026, 12, 12, 8, 0, tzinfo=timezone.utc)
        _, s2 = site_feeds.events_for([book('a')], s1, later)
        self.assertEqual(s1['books']['a']['date'], s2['books']['a']['date'])
        self.assertEqual(s1['events'][0]['date'], s2['events'][0]['date'])

    def test_31_events_become_30(self):
        events = [{'id': f'e{i}', 'guid': f'e{i}', 'slug': 'a', 'title': 'A', 'series': '', 'sections': 1,
                   'date': f'2026-12-{(i % 28) + 1:02d}T00:00:00+00:00'} for i in range(31)]
        events, state = site_feeds.events_for([book('a', 'Neu')], {'version': 1, 'books': {}, 'events': events}, NOW)
        self.assertEqual(len(events), site_feeds.MAX)
        self.assertEqual(len(state['events']), site_feeds.MAX)
        self.assertEqual(events[0]['slug'], 'a')   # die neue Meldung steht oben

    def test_hidden_book_is_no_event(self):
        _, state = site_feeds.events_for([book('a'), book('b')], site_feeds.load_state(None), NOW)
        events, _ = site_feeds.events_for([book('a'), book('b', 'Neu')], state, NOW)
        self.assertEqual([e['slug'] for e in events], ['b', 'a', 'b'])

    def test_book_without_visible_sections_is_ignored(self):
        hidden = {'slug': 'c', 'title': 'C', 'series': '', 'chapters': [{'number': 1, 'sections': []}]}
        self.assertEqual(site_feeds.snapshot([hidden]), {})

    def test_broken_state_counts_as_first_run(self):
        for bad in ['{kaputt', '[]', '{"version": 9}', '{"version": 1, "books": [], "events": 5}']:
            state = site_feeds.load_state(bad)
            self.assertEqual(state['books'], {})
            self.assertEqual(state['events'], [])

    def test_series_is_kept(self):
        _, state = site_feeds.events_for([book('a', series='reihe-x')], site_feeds.load_state(None), NOW)
        self.assertEqual(state['books']['a']['series'], 'reihe-x')
        self.assertEqual(state['events'][0]['series'], 'reihe-x')

    def test_rss_is_valid_shape_with_absolute_links(self):
        _, state = site_feeds.events_for([book('a', 'A & B <c>', title='Titel & „Zitat“')], site_feeds.load_state(None), NOW)
        xml = site_feeds.rss('Meine Bibliothek', BASE, 'de', state['events'], NOW)
        self.assertTrue(xml.startswith('<?xml version="1.0" encoding="utf-8"?>'))
        self.assertIn('<rss version="2.0"', xml)
        self.assertIn('<link>https://owner.github.io/repo/</link>', xml)
        self.assertIn('<link>https://owner.github.io/repo/buch/a/</link>', xml)
        self.assertIn('<guid isPermaLink="false">a:', xml)
        self.assertRegex(xml, r'<pubDate>\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} \+0000</pubDate>')
        self.assertIn('&amp;', xml)
        self.assertIn('Titel &amp; „Zitat“', xml)
        self.assertNotIn('A & B', xml)

    def test_rss_has_at_most_30_items(self):
        events = [{'id': f'e{i}', 'guid': f'e{i}', 'slug': 'a', 'title': 'A', 'sections': 1,
                   'date': '2026-12-01T00:00:00+00:00'} for i in range(31)]
        self.assertEqual(site_feeds.rss('B', BASE, 'de', events).count('<item>'), 30)

    def test_english_wording(self):
        event = {'title': 'Buch', 'sections': 1}
        self.assertEqual(site_feeds.title_of(event, 'en'), 'One section was updated in “Buch”.')

    def test_base_url_from_pages(self):
        self.assertEqual(site_feeds.absolute_base('https://x.github.io/y/'), 'https://x.github.io/y')
        self.assertEqual(site_feeds.absolute_base('', 'buecher.example.org'), 'https://buecher.example.org')
        self.assertEqual(site_feeds.absolute_base('', ''), '')
        self.assertEqual(site_feeds.absolute_base('kein-link'), '')


class BuildFeedTest(BuildSiteCase):
    def test_site_gets_feed_history_and_state(self):
        repo = self.library({'site': True}, {'a': {'show': True, 'content': 'approved'}})
        self.assertEqual(self.build(repo, base_url=BASE), 0)
        self.assertEqual(self.page('rss.xml').count('<item>'), 1)
        self.assertIn('<link>https://owner.github.io/repo/buch/a/</link>', self.page('rss.xml'))
        self.assertIn('Änderungen', self.page('aenderungen.html'))
        self.assertIn('rel="alternate"', self.page('index.html'))
        state = json.loads(self.page('feed-state.json'))
        self.assertEqual(len(state['events']), 1)
        # Zweiter Bau mit dem Zustand: keine neue Meldung
        state_file = self.tmp / 'state.json'
        state_file.write_text(json.dumps(state), encoding='utf-8')
        self.assertEqual(self.build(repo, base_url=BASE, feed_state=str(state_file)), 0)
        self.assertEqual(self.page('rss.xml').count('<item>'), 1)
        self.assertEqual(json.loads(self.page('feed-state.json'))['events'][0]['id'], state['events'][0]['id'])

    def test_without_base_url_no_feed(self):
        repo = self.library({'site': True}, {'a': {'show': True, 'content': 'approved'}})
        self.assertEqual(self.build(repo), 0)
        self.assertFalse((self.out / 'rss.xml').exists())
        self.assertNotIn('rel="alternate"', self.page('index.html'))

    def test_unreachable_state_url_is_first_run(self):
        repo = self.library({'site': True}, {'a': {'show': True, 'content': 'approved'}})
        with mock.patch('urllib.request.urlopen', side_effect=OSError('kein Netz')):
            self.assertEqual(self.build(repo, base_url=BASE, feed_state_url=BASE + '/feed-state.json'), 0)
        self.assertEqual(self.page('rss.xml').count('<item>'), 1)

    def test_secret_in_book_text_is_not_published(self):
        repo = self.library({'site': True}, {'a': {'show': True, 'content': 'approved'}})
        self.assertEqual(self.build(repo, base_url=BASE), 0)
        self.assertNotIn('sk-', self.page('rss.xml'))


class SeriesFeedTest(unittest.TestCase):
    def events(self):
        return [{'id': 'a1', 'guid': 'a1', 'slug': 'a', 'title': 'Band A', 'series': 's1', 'volume': 1,
                 'sections': 2, 'date': '2026-12-10T10:00:00+00:00'},
                {'id': 'b1', 'guid': 'b1', 'slug': 'b', 'title': 'Band B', 'series': 's1', 'volume': 2,
                 'sections': 3, 'date': '2026-12-11T10:00:00+00:00'},
                {'id': 'c1', 'guid': 'c1', 'slug': 'c', 'title': 'Einzelband', 'series': '', 'volume': 0,
                 'sections': 1, 'date': '2026-12-09T10:00:00+00:00'}]

    def test_one_feed_per_series_with_volume_reference(self):
        out = site_feeds.series_feeds('Bibliothek', BASE, 'de', {'s1': self.events()}, {'s1': 'Reihe Eins'})
        self.assertEqual([rel for rel, _, _ in out], ['reihe/reihe-s1/rss.xml'])
        rel, xml, title = out[0]
        self.assertEqual(title, 'Reihe Eins')
        self.assertEqual(xml.count('<item>'), 2)
        self.assertIn('Band 2: ', xml)
        self.assertIn('https://owner.github.io/repo/reihe/reihe-s1/rss.xml', xml)
        self.assertNotIn('Einzelband', xml)

    def test_series_without_events_gets_empty_feed(self):
        out = site_feeds.series_feeds('B', BASE, 'de', {}, {'s2': 'Leer'})
        self.assertEqual(out[0][1].count('<item>'), 0)

    def test_state_keeps_events_per_series(self):
        models = [book('a', series='s1'), book('b', series='s2')]
        _, state = site_feeds.events_for(models, site_feeds.load_state(None), NOW)
        self.assertEqual(sorted(state['series']), ['s1', 's2'])
        self.assertEqual(state['series']['s1'][0]['slug'], 'a')
        self.assertEqual(state['series']['s1'][0]['volume'], 0)

    def test_series_lists_stay_at_thirty(self):
        events = [{'id': f'e{i}', 'guid': f'e{i}', 'slug': 'a', 'title': 'A', 'series': 's1', 'volume': 1,
                   'sections': 1, 'date': f'2026-12-{(i % 28) + 1:02d}T00:00:00+00:00'} for i in range(40)]
        _, state = site_feeds.events_for([book('a', series='s1')], {'version': 1, 'books': {}, 'events': events}, NOW)
        self.assertEqual(len(state['events']), site_feeds.MAX)
        self.assertEqual(len(state['series']['s1']), site_feeds.MAX)

    def test_series_slug_is_readable(self):
        self.assertEqual(site_feeds.series_slug('Serie Nord-Ost'), 'reihe-serie-nord-ost')


class BuildSeriesFeedTest(BuildSiteCase):
    def test_series_feed_and_link_on_home(self):
        repo = self.library({'site': True}, {'a': {'show': True, 'content': 'approved'}})
        cfg = repo / 'library.json'
        cfg.write_text(json.dumps({'books': [{'branch': 'buch/a', 'series': 's1', 'volume': 2}],
                                   'series': [{'id': 's1', 'title': 'Reihe Eins'}]}), encoding='utf-8')
        self.assertEqual(self.build(repo, base_url=BASE), 0)
        self.assertTrue((self.out / 'reihe' / 'reihe-s1' / 'rss.xml').is_file())
        self.assertIn('reihe/reihe-s1/rss.xml', self.page('index.html'))
        self.assertIn('Band 2: ', (self.out / 'reihe' / 'reihe-s1' / 'rss.xml').read_text(encoding='utf-8'))
