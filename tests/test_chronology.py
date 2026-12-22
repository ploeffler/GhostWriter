"""Chronologie aus Unterlagen (#354): Schema, Prüfung ohne KI, Textansicht."""
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import chronology as chr_  # noqa: E402
import validate_project  # noqa: E402
from render_view import load  # noqa: E402


def entry(i, kind='event', **kw):
    return dict({'id': f'chr-{i:03d}', 'kind': kind, 'what': kw.pop('what', f'Eintrag {i}'),
                 'status': kw.pop('status', 'documented')}, **kw)


def kinds(found):
    return sorted(f['kind'] for f in found)


class FindingsTest(unittest.TestCase):
    def test_partial_dates_are_ranges(self):
        self.assertEqual([str(d) for d in chr_.interval('1944')], ['1944-01-01', '1944-12-31'])
        self.assertEqual([str(d) for d in chr_.interval('2024-02')], ['2024-02-01', '2024-02-29'])
        self.assertIsNone(chr_.interval(''))

    def test_spans_overlap_only_at_different_places_and_gaps(self):
        data = {'entries': [
            entry(1, 'span', what='Kindheit', characters=['char-anna'], place='Graz', **{'from': '1930', 'to': '1944'}),
            entry(2, 'span', what='Lehre', characters=['char-anna'], place='Wien', **{'from': '1943', 'to': '1946'}),
            entry(3, 'span', what='Ehe', characters=['char-anna'], place='Linz', **{'from': '1950'}),
            # gleicher Ort darf sich überschneiden; Grenzjahr 1944/1944 ist keine sichere Überschneidung
            entry(4, 'span', what='Schule', characters=['char-anna'], place='Graz', **{'from': '1936', 'to': '1940'}),
            entry(5, 'span', what='Hof', characters=['char-ben'], place='Graz', **{'from': '1930', 'to': '1944'}),
            entry(6, 'span', what='Krieg', characters=['char-ben'], place='Front', **{'from': '1944', 'to': '1945'}),
        ]}
        found = chr_.findings(data, {'char-anna': 'Anna'})
        self.assertEqual(kinds(found), ['gap', 'overlap'])
        self.assertIn('Anna', found[0]['text'] + found[1]['text'])
        self.assertEqual([f['entries'] for f in found if f['kind'] == 'overlap'], [['chr-001', 'chr-002']])
        self.assertEqual([f['entries'] for f in found if f['kind'] == 'gap'], [['chr-002', 'chr-003']])
        self.assertNotIn(['chr-005', 'chr-006'], [f['entries'] for f in found])

    def test_two_dates_source_conflict_and_same_as(self):
        data = {'entries': [
            entry(1, what='Hochzeit in Graz', date='1948-06'),
            entry(2, what='Hochzeit  in graz', date='1949', status='reported', source='Gespräch mit Tante Maria'),
            entry(3, what='Umzug', date='1952', status='reported'),
            entry(4, what='Umzug nach Linz', date='1953', status='uncertain', same_as='chr-003'),
            entry(5, what='Taufe', date='1949-03', status='reported'),
            entry(6, what='Taufe', date='1949', status='reported'),   # passt zusammen
        ]}
        found = chr_.findings(data)
        self.assertEqual(kinds(found), ['source', 'two_dates'])
        self.assertIn('gegen belegt 1948-06', found[1]['text'] if found[1]['kind'] == 'source' else found[0]['text'])

    def test_birth_death_and_age(self):
        data = {'entries': [
            entry(1, 'birth', characters=['char-anna'], date='1930-05-10'),
            entry(2, 'death', characters=['char-anna'], date='1990'),
            entry(3, what='Brief an Anna', characters=['char-anna'], date='1992'),
            entry(4, what='Erste Schule', characters=['char-anna'], date='1929'),
            entry(5, what='Firmung', characters=['char-anna'], date='1942', age=12),
            entry(6, what='Matura', characters=['char-anna'], date='1948', age=12),
            entry(7, 'span', what='Pension', characters=['char-anna'], **{'from': '1985', 'to': '1995'}),
            entry(8, what='Notiz ohne Datum'),
        ]}
        found = chr_.findings(data)
        self.assertEqual(kinds(found), ['after_death', 'after_death', 'age', 'before_birth', 'undated'])
        self.assertIn('nach dem Geburtsdatum (1930-05-10) 17–18', [f for f in found if f['kind'] == 'age'][0]['text'])

    def test_empty_and_missing(self):
        self.assertEqual(chr_.findings({'entries': []}), [])
        self.assertEqual(chr_.findings(None), [])


class BookTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        _, self.config = load(self.base)
        self.chapter = self.config['structure']['chapters'][0]['id']

    def write(self, entries):
        (self.base / 'story').mkdir(exist_ok=True)
        (self.base / 'story/chronology.yml').write_text(yaml.safe_dump({'entries': entries}, allow_unicode=True), encoding='utf-8')

    def errors(self):
        _, config = load(self.base)
        return validate_project.story_errors(self.base, config)

    def view(self, *args):
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'timeline', '--text', *args,
                            '--repo', 'o/r'], capture_output=True, text=True, check=True)
        return r.stdout

    def test_validation(self):
        self.write([entry(1, date='1944', chapter=self.chapter, source='research/sources.md'),
                    entry(2, 'span', **{'from': '1950', 'to': '1948'}),
                    entry(3, date='1944-13'),
                    entry(4, 'birth', date='1930', characters=['char-niemand']),
                    entry(5, date='1950', same_as='chr-099', place='pl-unbekannt', chapter='ch-gibt-es-nicht')])
        errs = self.errors()
        self.assertTrue(any('chr-003' in e or '1944-13' in e for e in errs), errs)   # Schema: ungültiger Monat
        self.write([entry(1, date='1944', chapter=self.chapter, source='research/sources.md'),
                    entry(2, 'span', **{'from': '1950', 'to': '1948'}),
                    entry(4, 'birth', date='1930', characters=['char-niemand']),
                    entry(5, date='1950', same_as='chr-099', place='pl-unbekannt', chapter='ch-gibt-es-nicht'),
                    entry(6, 'event', **{'from': '1950'}), entry(6, date='1951')])
        errs = '\n'.join(self.errors())
        for text in ('chr-002: Ende vor dem Beginn', 'Figur char-niemand unbekannt', 'same_as chr-099 unbekannt',
                     'Ort pl-unbekannt unbekannt', 'Kapitel ch-gibt-es-nicht unbekannt', 'from/to nur bei kind: span',
                     'ID doppelt: chr-006'):
            self.assertIn(text, errs)
        self.write([entry(1, date='1944', chapter=self.chapter, source='research/sources.md', date_text='um 1944', estimated=True)])
        self.assertEqual(self.errors(), [])

    def test_text_view(self):
        self.assertIn('Noch keine Chronologie', self.view())
        self.write([entry(1, what='Kriegsende', date='1945-05-08', source='Archiv'),
                    entry(2, what='Kriegsende', date='1946', status='reported'),
                    entry(3, 'span', what='Lehre', place='Wien', status='uncertain', date_text='um 1950', **{'from': '1949', 'to': '1952'}),
                    entry(4, what='Erfunden', status='invented', estimated=True, date='1951')])
        out = self.view()
        self.assertIn('**4 Einträge**', out)
        self.assertIn('Angabe gegen Beleg: „Kriegsende“', out)
        self.assertIn('*1945*', out)
        self.assertIn('- 1945-05-08 ● Kriegsende – Quelle: Archiv `chr-001`', out)
        self.assertIn('um 1950 ◌ Lehre (Wien)', out)
        self.assertIn('~1951 ✎ Erfunden', out)
        overview = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'project', '--text'],
                                  capture_output=True, text=True, check=True).stdout
        self.assertIn('🕰️ Chronologie: 4 Einträge, 1 Hinweis · `Zeitleiste` ansehen', overview)
        only = self.view('--status', 'reported')
        self.assertIn('(nur Angabe)', only)
        self.assertNotIn('`chr-004`', only)
        self.assertIn('`chr-002`', only)


    def test_widget_values(self):
        import json
        values, blocks = chr_.widget_values(self.base, self.config)
        self.assertTrue(values['EMPTY_TEXT'])
        self.write([entry(1, 'span', what='Lehre', place='Wien', chapter=self.chapter, **{'from': '1943', 'to': '1946-06'}),
                    entry(2, what='Kriegsende', date='1945-05-08'),
                    entry(3, what='Kriegsende', date='1946', status='reported'),
                    entry(4, 'span', what='Ehe', estimated=True, **{'from': '1950'}),
                    entry(5, what='Ohne Datum')])
        values, blocks = chr_.widget_values(self.base, self.config)
        data = json.loads(values['TIMELINE_JSON'])
        self.assertEqual(values['COUNT_TEXT'], '5 Einträge · 1 Hinweis')
        self.assertEqual(values['EMPTY_TEXT'], '')
        self.assertEqual([b['F_KIND_TEXT'] for b in blocks['FINDINGS']], ['Angabe gegen Beleg'])
        first = data['entries'][0]
        self.assertEqual((first['lo'], first['hi'], first['end_lo'], first['end_hi'], first['open'], first['chapter'][:2]),
                         ('1943-01-01', '1943-12-31', '1946-06-01', '1946-06-30', False, '1:'))
        self.assertEqual(data['chapters'], [{'label': 'K1', 'lo': '1943-01-01', 'hi': '1946-06-30'}])
        self.assertEqual(data['lanes'], [{'key': '@none', 'label': 'Ohne Figur'}])
        by = {e['id']: e for e in data['entries']}
        self.assertTrue(by['chr-002']['flag'] and by['chr-003']['flag'] and not by['chr-001']['flag'])
        self.assertTrue(by['chr-004']['open'])
        self.assertEqual(by['chr-005']['lo'], '')
        html = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'timeline', '--repo', 'o/r'],
                              capture_output=True, text=True, check=True).stdout
        self.assertIn('GW.render("zeitleiste"', html)


if __name__ == '__main__':
    unittest.main()



class TimelineLinkTest(BookTest):
    """Abgleich Text-Zeitleiste ↔ Chronologie, Ausgabe als Datei, englische Textfassung (#364)."""

    def timeline(self, events):
        (self.base / 'story').mkdir(exist_ok=True)
        (self.base / 'story/timeline.yml').write_text(yaml.safe_dump({'events': events}, allow_unicode=True), encoding='utf-8')

    def test_text_interval(self):
        self.assertEqual([str(d) for d in chr_.text_interval('im Mai 1945')], ['1945-01-01', '1945-12-31'])
        self.assertEqual([str(d) for d in chr_.text_interval('am 8. 5. 1945')], ['1945-05-08', '1945-05-08'])
        self.assertIsNone(chr_.text_interval('drei Tage später'))
        self.assertIsNone(chr_.text_interval('zwischen 1944 und 1946'))

    def test_link_findings_and_validation(self):
        ch2 = self.config['structure']['chapters'][1]['id']
        sec1 = self.config['structure']['chapters'][0]['sections'][0]['id']
        self.write([entry(1, what='Kriegsende', date='1945-05-08', chapter=ch2),
                    entry(2, 'span', what='Lehre', **{'from': '1949', 'to': '1952'})])
        self.timeline([{'id': 'ev-001', 'section': sec1, 'what': 'Kriegsende', 'when': 'im Sommer 1946', 'chronology': 'chr-001'},
                       {'id': 'ev-002', 'section': sec1, 'what': 'Lehre', 'when': '1950', 'chronology': 'chr-002'},
                       {'id': 'ev-003', 'section': sec1, 'what': 'Später', 'when': 'drei Tage später', 'chronology': 'chr-002'}])
        _, config = load(self.base)
        found = chr_.text_findings(self.base, config, chr_.read(self.base))
        texts = [f['text'] for f in found]
        self.assertEqual(len(found), 2, texts)
        self.assertIn('im Text „im Sommer 1946“', texts[0])
        self.assertIn('steht in Kapitel 1, die Chronologie ordnet es Kapitel 2 zu', texts[1])
        self.assertIn('Text gegen Chronologie', self.view())
        self.assertEqual(self.errors(), [])
        self.timeline([{'id': 'ev-001', 'section': sec1, 'what': 'x', 'chronology': 'chr-099'}])
        self.assertIn('Chronologie-Eintrag chr-099 unbekannt', '\n'.join(self.errors()))

    def test_export_html(self):
        self.write([entry(1, what='Kriegsende <Wien>', date='1945-05-08', characters=[]),
                    entry(2, 'span', what='Lehre', status='reported', **{'from': '1949', 'to': '1952'}),
                    entry(3, what='Ohne Datum')])
        subprocess.run([sys.executable, str(ROOT / 'scripts/chronology.py'), str(self.base), 'export'], check=True, capture_output=True)
        page = (self.base / 'story/zeitleiste.html').read_text(encoding='utf-8')
        self.assertTrue(page.startswith('<!DOCTYPE html>'))
        self.assertIn('<svg', page)
        self.assertIn('Kriegsende &lt;Wien&gt;', page)
        self.assertNotIn('<script', page)
        self.assertNotIn('http://', page.replace('http://www.w3.org/2000/svg', ''))
        self.assertNotIn('https://', page)
        en = chr_.export_html(self.base, self.config, 'en')
        self.assertIn('Where the dates do not fit', en)

    def test_english_text_view(self):
        self.write([entry(1, what='War ends', date='1945-05-08'), entry(2, what='War ends', date='1946', status='reported')])
        out = self.view('--language', 'en')
        self.assertIn('### 🕰️ Chronology', out)
        self.assertIn('report against record: “War ends”', out)
        self.assertNotIn('Einträge', out)


class ColumnsTest(BookTest):   # #450: Zeitleiste in Spalten
    def data(self):
        return {'sections': [{'title': 'Vorgeschichte', 'to': '1955'},
                             {'title': '1956 bis zur Flucht', 'from': '1956', 'to': '1957', 'rows': ['4. November, Sonntag', '1956']}],
                'entries': [
                    entry(1, what='Ungarischer Volksaufstand', date='1956-10-23', layer='history'),
                    entry(2, what='Die Familie hört Radio | Freies Europa', date='1956-11-04', status='reported',
                          layer='family', row='4. November, Sonntag'),
                    entry(3, what='Sowjetische Truppen greifen Budapest an', date='1956-11-04', layer='research',
                          row='4. November, Sonntag', sources=[{'title': 'ANNO, Kleine Zeitung 5.11.1956',
                                                                'url': 'https://anno.onb.ac.at/x'}]),
                    entry(4, what='Großvater kommt nach Graz', date='1921', status='uncertain', layer='family'),
                    entry(5, what='Belegt ohne Spalte', date='1938'),
                    entry(6, what='Erzählt ohne Spalte', date='1938', status='reported'),
                    entry(7, what='Später', date='1990', layer='history')]}

    def test_layout_and_markdown(self):
        (self.base / 'story').mkdir(exist_ok=True)
        (self.base / 'story/chronology.yml').write_text(yaml.safe_dump(self.data(), allow_unicode=True), encoding='utf-8')
        self.assertEqual(self.errors(), [])
        lay = chr_.column_layout(chr_.read(self.base))
        self.assertEqual([c for c, _ in lay['columns']], ['history', 'family', 'research'])
        self.assertEqual([s['title'] for s in lay['sections']], ['Vorgeschichte', '1956 bis zur Flucht', 'Weitere Einträge'])
        self.assertEqual(lay['guessed'], 2)
        first = lay['sections'][1]['rows'][0]
        self.assertEqual(first['label'], '4. November, Sonntag')
        self.assertEqual([e['id'] for e in first['cells']['family']], ['chr-002'])
        self.assertEqual([e['id'] for e in first['cells']['research']], ['chr-003'])
        pre = {r['label']: r['cells'] for r in lay['sections'][0]['rows']}
        self.assertEqual([e['id'] for e in pre['1938']['history']], ['chr-005'])
        self.assertEqual([e['id'] for e in pre['1938']['family']], ['chr-006'])
        md = chr_.columns_markdown(self.base, self.config)
        self.assertIn('| Zeit | Zeitgeschichte | Familie (erzählt) | Recherche mit Quellen |', md)
        self.assertIn('## 1956 bis zur Flucht', md)
        self.assertIn('Radio \\| Freies Europa', md)
        self.assertIn('[ANNO, Kleine Zeitung 5.11.1956](https://anno.onb.ac.at/x)', md)
        self.assertIn('Großvater kommt nach Graz (unsicher)', md)
        self.assertIn('2 Einträge ohne Spalte', md)
        self.assertEqual(self.view('--columns').strip(), md.strip())
        self.assertIn('| Time | History | Family (as told) | Research with sources |', chr_.columns_markdown(self.base, self.config, 'en'))
        widget = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'timeline', '--columns',
                                 '--repo', 'o/r'], capture_output=True, text=True, check=True).stdout
        self.assertNotIn('<script', widget)

    def test_export_and_validation(self):
        data = self.data()
        data['columns'] = [{'id': 'history', 'title': 'Welt'}, {'id': 'family'}]
        (self.base / 'story').mkdir(exist_ok=True)
        (self.base / 'story/chronology.yml').write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')
        subprocess.run([sys.executable, str(ROOT / 'scripts/chronology.py'), str(self.base), 'export', '--columns',
                        '--format', 'html'], check=True, capture_output=True)
        page = (self.base / 'story/zeitleiste-spalten.html').read_text(encoding='utf-8')
        self.assertTrue(page.startswith('<!DOCTYPE html>'))
        self.assertIn('<th>Welt</th><th>family</th><th>research</th>', page)   # fehlende Spalte wird angehängt
        self.assertIn('<a href="https://anno.onb.ac.at/x">ANNO, Kleine Zeitung 5.11.1956</a>', page)
        self.assertNotIn('<script', page)
        subprocess.run([sys.executable, str(ROOT / 'scripts/chronology.py'), str(self.base), 'export', '--columns'],
                       check=True, capture_output=True)
        self.assertIn('| Zeit | Welt |', (self.base / 'story/zeitleiste-spalten.md').read_text(encoding='utf-8'))
        data['entries'][0]['layer'] = 'Groß'
        data['entries'][1]['sources'] = [{'title': 'x', 'url': 'ftp://x'}]
        (self.base / 'story/chronology.yml').write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')
        errs = '\n'.join(self.errors())
        self.assertIn('Groß', errs)
        self.assertIn('ftp://x', errs)


class NarrativeTimeTest(BookTest):
    """Erzählzeit ohne Kalenderjahr: epoch, day, time, Import aus story/chronologie.md (#379)."""

    MD = ('# Chronologie\n\n| Abstand zum Fund | Wochentag / Zeit | Ereignis | Abschnitt |\n|---|---|---|---|\n'
          '| −1 Tag | Dienstag, 21:31–21:44 Uhr | Wagen am Hotel | 1.2 |\n'
          '| Tag 0 | Mittwoch, 6:42 Uhr | Notruf nach dem Fund | 1.1 |\n'
          '| Tag 0 | Mittwoch, gegen 16 Uhr | Zettel am Wohnmobil | 2.1 |\n'
          '| +14 Tage | Mittwochfrüh | Name in der Zeitung | 2.1 |\n'
          '| Monate später | April | Urteil | 3.1 |\n')

    def test_labels_validation_and_text(self):
        data = {'epoch': {'label': 'Fundtag', 'weekday': 'wednesday'}, 'entries': [
            entry(1, what='Notruf', day=0, time='06:42', status='invented'),
            entry(2, what='Wagen am Hotel', day=-1, time='21:31', time_to='21:44', status='invented'),
            entry(3, 'span', what='Ermittlung', day=0, day_to=15, status='invented'),
            entry(4, what='Urteil', date_text='Monate später', status='invented')]}
        (self.base / 'story').mkdir(exist_ok=True)
        (self.base / 'story/chronology.yml').write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')
        self.assertEqual(self.errors(), [])
        self.assertEqual(chr_.date_label(data['entries'][1]), 'Tag −1, 21:31–21:44')
        self.assertEqual(chr_.date_label(data['entries'][2]), 'Tag 0–+15')
        self.assertEqual([e['id'] for e in sorted(data['entries'], key=chr_.sort_key)], ['chr-002', 'chr-001', 'chr-003', 'chr-004'])
        out = self.view()
        self.assertIn('Erzählzeit: Tag 0 = Fundtag (Mittwoch)', out)
        self.assertIn('*Tag −1 (Dienstag)*', out)
        self.assertNotIn('2001', out)
        import json as _json
        values, _ = chr_.widget_values(self.base, self.config)
        tl = _json.loads(values['TIMELINE_JSON'])
        self.assertEqual(tl['epoch']['label'], 'Fundtag')
        self.assertEqual(next(e for e in tl['entries'] if e['id'] == 'chr-001')['minutes'], 6 * 60 + 42)
        page = chr_.export_html(self.base, self.config)
        self.assertIn('Tag 0', page)
        self.assertNotIn('>2001<', page)
        del data['epoch']
        data['entries'].append(entry(5, day=1, date='1944'))
        (self.base / 'story/chronology.yml').write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')
        errs = '\n'.join(self.errors())
        self.assertIn('brauchen epoch', errs)
        self.assertIn('day und Kalenderdatum zugleich', errs)

    def test_graph_minutes_follow_list_order(self):
        """Einträge ohne Uhrzeit liegen in der Grafik zwischen ihren Nachbarn (#394), nicht fest auf 12:00."""
        es = [entry(1, day=0, time='08:30'), entry(2, day=0), entry(3, day=0, time='16:00'), entry(4, day=0),
              entry(5, day=0), entry(6, day=1)]
        m = chr_.day_minutes([(e, chr_.bounds(e)) for e in es])
        self.assertEqual(m['chr-001'], 510)
        self.assertTrue(510 < m['chr-002'] < 960)
        self.assertTrue(960 < m['chr-004'] < m['chr-005'] < 1440)
        self.assertEqual(m['chr-006'], 720)

    def test_import_md(self):
        import analyze
        (self.base / 'story').mkdir(exist_ok=True)
        (self.base / 'story/chronologie.md').write_text(self.MD, encoding='utf-8')
        run_id, data = chr_.import_md_run(self.base, self.config)
        draft = self.base / 'analysis/chronology' / f'{run_id}.json'
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'analysis-suggest', '--draft',
                            str(draft), '--text', '--repo', 'o/r'], capture_output=True, text=True, check=True)
        self.assertIn('Import 001 vom', r.stdout)
        self.assertNotIn('Hintergrundlauf', r.stdout)
        self.assertEqual(data['epoch'], {'label': 'Fund', 'weekday': 'wednesday'})
        items = data['items']
        self.assertEqual([it.get('day') for it in items], [-1, 0, 0, 14, None])
        self.assertEqual((items[0]['time'], items[0]['time_to']), ('21:31', '21:44'))
        self.assertEqual(items[2]['time'], '16:00')
        self.assertEqual(items[4]['date_text'], 'Monate später · April')
        self.assertEqual(items[1]['chapter'], self.config['structure']['chapters'][0]['id'])
        analyze.apply(self.base, run_id, 'chronology', [{'index': i} for i in range(len(items))])
        saved = chr_.read(self.base)
        self.assertEqual(saved['epoch']['label'], 'Fund')
        self.assertEqual(len(saved['entries']), 5)
        self.assertEqual(self.errors(), [])



class BeforeChristTest(BookTest):
    """Jahre vor Christus (#1204): Schema, Sortierung, Prüfung, Ansichten; alte Dateien bleiben gültig."""

    BCE = [entry(1, what='Gründung', date='-0058'),
           entry(2, 'span', what='Krieg', **{'from': '-0058', 'to': '-0050'}),
           entry(3, what='Schlacht', date='-0058-05-12'),
           entry(4, what='Später', date='-0049'),
           entry(5, what='Frieden', date='0050')]

    def test_dates_before_christ_and_year_zero(self):
        """Historische Zählung mit Vorzeichen: -0058 = 58 v. Chr.; ein Jahr 0 gibt es nicht."""
        self.assertEqual([str(d) for d in chr_.interval('-0058')], ['-0058-01-01', '-0058-12-31'])
        self.assertEqual([str(d) for d in chr_.interval('-0058-05')], ['-0058-05-01', '-0058-05-31'])
        self.assertEqual([str(d) for d in chr_.interval('-0058-05-12')], ['-0058-05-12', '-0058-05-12'])
        # 58 v. Chr. ist astronomisch Jahr -57, ISO würde -0058 als 59 v. Chr. lesen
        self.assertEqual(chr_.civil(chr_.ordinal(-57, 1, 1)), (-57, 1, 1))
        self.assertEqual(chr_.year_label(-57), '58 v. Chr.')
        self.assertEqual(chr_.year_label(-57, 'en'), '58 BC')
        self.assertEqual(chr_.date_text_label('-0058-05-12'), '12. Mai 58 v. Chr.')
        self.assertEqual(chr_.date_text_label('-0058-05-12', 'en'), '12 May 58 BC')
        self.assertEqual(chr_.date_text_label('-0058-05'), 'Mai 58 v. Chr.')
        self.assertEqual(chr_.date_text_label('-0058'), '58 v. Chr.')
        self.assertEqual(chr_.date_text_label('1944-05-12'), '1944-05-12')   # n. Chr. wie gespeichert
        for bad in ('0000', '-0000', '-0058-13', '-0058-02-30', '-58', '58 v. Chr.', '1944-1'):
            with self.assertRaises(ValueError, msg=bad):
                chr_.interval(bad)
        # Die Zeitenwende hat keine Lücke: 31.12.1 v. Chr. + 1 Tag = 1.1.1 n. Chr.
        self.assertEqual(chr_.ordinal(1, 1, 1) - chr_.ordinal(0, 12, 31), 1)
        import datetime
        for y, m, d in ((1, 1, 1), (1944, 5, 12), (2024, 2, 29), (9999, 12, 31)):
            self.assertEqual(chr_.ordinal(y, m, d), datetime.date(y, m, d).toordinal())

    def test_old_files_stay_valid(self):
        """Dateien ohne v. Chr. verhalten sich unverändert (ISO, Anzeige, Widget)."""
        self.write([entry(1, 'span', what='Lehre', **{'from': '1943', 'to': '1946-06'}),
                    entry(2, what='Kriegsende', date='1945-05-08', status='reported')])
        self.assertEqual(self.errors(), [])
        self.assertEqual([str(d) for d in chr_.interval('1943')], ['1943-01-01', '1943-12-31'])
        self.assertEqual(chr_.date_label(self.BCE[3]), '49 v. Chr.')
        values, _ = chr_.widget_values(self.base, self.config)
        rows = {e['id']: e for e in __import__('json').loads(values['TIMELINE_JSON'])['entries']}
        self.assertEqual((rows['chr-001']['lo'], rows['chr-001']['end_hi']), ('1943-01-01', '1946-06-30'))
        self.assertEqual(chr_.date_label(entry(9, 'span', **{'from': '1943', 'to': '1946-06'})), '1943–1946-06')

    def test_sorting_mixed_with_after_christ(self):
        """v. Chr. vor n. Chr., innerhalb der Jahre aufsteigend, ohne Datum ans Ende."""
        data = {'entries': list(self.BCE) + [entry(9, what='Ohne Datum')]}
        self.assertEqual([e['id'] for e in sorted(data['entries'], key=chr_.sort_key)],
                         ['chr-001', 'chr-002', 'chr-003', 'chr-004', 'chr-005', 'chr-009'])
        self.assertEqual(chr_.date_label(data['entries'][0]), '58 v. Chr.')
        self.assertEqual(chr_.date_label(data['entries'][1]), '58 v. Chr.–50 v. Chr.')
        self.assertEqual(chr_.date_label(data['entries'][2]), '12. Mai 58 v. Chr.')

    def test_check_reports_dated_entries_without_christ(self):
        """`check` meldet datierte v.-Chr.-Einträge nicht mehr als „ohne Datum“."""
        data = {'entries': list(self.BCE)}
        self.assertEqual(chr_.findings(data), [])
        data['entries'].append(entry(9, what='Nirgends datiert'))
        found = chr_.findings(data)
        self.assertEqual([(f['kind'], f['entries']) for f in found], [('undated', ['chr-009'])])
        self.write(data['entries'])
        self.assertEqual(self.errors(), [])
        self.assertNotIn('ohne Datum', self.view().split('**Einträge**')[0])

    def test_gap_and_age_across_the_era(self):
        """Lücken und Alter rechnen über die Zeitenwende richtig."""
        data = {'entries': [
            entry(1, 'birth', what='Geburt', characters=['char-max'], date='-0060'),
            entry(2, 'span', what='Lehre', characters=['char-max'], place='Rom', **{'from': '-0058', 'to': '-0055'}),
            entry(3, 'span', what='Feldzug', characters=['char-max'], place='Gallien', **{'from': '-0050', 'to': '-0048'}),
            entry(4, what='Tod', characters=['char-max'], date='-0048', age=20)]}
        found = chr_.findings(data, {'char-max': 'Max'})
        self.assertEqual(kinds(found), ['age', 'gap'])
        gap = [f for f in found if f['kind'] == 'gap'][0]
        self.assertIn('bis 55 v. Chr.', gap['text'])
        self.assertIn('ab 50 v. Chr.', gap['text'])
        age = [f for f in found if f['kind'] == 'age'][0]
        self.assertIn('11–12', age['text'])   # Geburt 60 v. Chr., Tod 48 v. Chr.

    def test_widget_and_axis_scale(self):
        """Widget-Werte und die Achse im Export tragen v. Chr., ohne Jahr 0 und maßstäblich."""
        self.write(list(self.BCE))
        values, blocks = chr_.widget_values(self.base, self.config)
        rows = {e['id']: e for e in __import__('json').loads(values['TIMELINE_JSON'])['entries']}
        # Die gepinnte Grafik kennt kein v. Chr.: Tagesnummern ja, ISO nein – und der Hinweis nennt die Einträge
        self.assertEqual((rows['chr-001']['lo'], rows['chr-001']['hi'], rows['chr-001']['bce']), ('', '', True))
        self.assertEqual(rows['chr-005']['lo'], '0050-01-01')
        self.assertEqual(rows['chr-001']['hi_day'] - rows['chr-001']['lo_day'], 364)
        self.assertLess(rows['chr-003']['lo_day'], rows['chr-005']['lo_day'])
        self.assertIn('1 Hinweis', values['COUNT_TEXT'])
        self.assertEqual(blocks['FINDINGS'][-1]['F_KIND_TEXT'], 'Achse')
        self.assertIn('58 v. Chr.', blocks['FINDINGS'][-1]['F_TEXT'])
        page = chr_.export_html(self.base, self.config)
        self.assertIn('58 v. Chr.', page)
        self.assertIn('50 v. Chr.', page)
        self.assertNotIn('>0000<', page)
        import re as _re
        xs = [float(x) for x in _re.findall(r'<line x1="([0-9.]+)" y1="22"', page)]
        self.assertGreater(len(xs), 2)
        self.assertEqual(xs, sorted(xs))   # Achse läuft von v. Chr. nach n. Chr. monoton

    def test_validation_names_the_year_zero(self):
        self.write([entry(1, date='0000'), entry(2, date='-0000')])
        errs = '\n'.join(self.errors())
        self.assertIn('hat kein Jahr 0', errs)
        self.assertIn('-0058', errs)
        self.write([entry(1, date='-0000-05')])
        self.assertIn('hat kein Jahr 0', '\n'.join(self.errors()))
        self.write(list(self.BCE))
        self.assertEqual(self.errors(), [])


class GapLabelTest(unittest.TestCase):
    def test_gap_with_narrative_time(self):
        """#409: Lücke bei Erzählzeit nennt „Tag N“, nicht „None“."""
        data = {'epoch': {'label': 'Tag 0'}, 'entries': [
            entry(1, 'span', what='Kur', characters=['char-max'], place='Bad', day=10, day_to=65),
            entry(2, 'span', what='Heimweg', characters=['char-max'], place='Haus', day=71, day_to=80)]}
        gap = [f for f in chr_.findings(data, {'char-max': 'Max'}) if f['kind'] == 'gap'][0]
        self.assertIn('(bis Tag +65)', gap['text'])
        self.assertIn('(ab Tag +71)', gap['text'])
        self.assertNotIn('None', gap['text'])
