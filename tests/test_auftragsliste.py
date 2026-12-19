"""Tests für die Auftragsliste als Daten (#1397, Q405)."""
import io
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

import yaml

from scripts.auftragsliste import (
    QueueError,
    find,
    items,
    load,
    main,
    next_item,
    parse_issue,
    render,
    state_of,
    summary,
    validate,
)

MINIMAL = {
    'version': 1,
    'queue': [{'id': 'Q1', 'title': 'Erster Auftrag', 'state': 'open'}],
}

OLD_TABLE = """| Nr | Auftrag | Hängt ab von | Parallel | Stand | Übergabe |
|---|---|---|---|---|---|
| Q1 | #787 Actions-Budget in USD | – | ja | erledigt (PR #805, Merge `7f93f37`) | [Übergabe](https://example.org/1) |
| Q2 | **#788 Rollen trennen** | Q1 | nein | wartet | – |
"""

NEW_TABLE = """| Q | Issue | Auftrag | Spur | Stufe, Aufwand | Dateien | Hängt ab von | Welle | Abnahme | Stand |
|---|---|---|---|---|---|---|---|---|---|
| Q405 | #1397 | Kette ohne Aufsicht, Schritt 1 | Spur D | mittel, 4–7 h | `scripts/queue.py`, Tests | Q404 | W3 | Schema, Leser, Tests | angelegt, nicht freigegeben |
| Q417 | #1251 | Gesundheitsblock im Reiter KI | Spur C | mittel, 3–5 h | `einstellungen-web.js` | Q396; Frage F1 | W3 | Alle drei Zustände | offen |
"""


def queue(*rows):
    return {'version': 1, 'queue': list(rows)}


def call(argv):
    """CLI-Aufruf ohne Ausgabe im Testlauf."""
    with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
        return main(argv)


def row(qid, state='open', depends=None, title='Auftrag', **extra):
    data = {'id': qid, 'title': title, 'state': state}
    if depends:
        data['depends_on'] = depends
    data.update(extra)
    return data


class SchemaTest(unittest.TestCase):
    def test_minimale_liste_passt(self):
        self.assertEqual(validate(MINIMAL), [])

    def test_unbekanntes_feld_wird_gemeldet(self):
        data = queue(row('Q1', farbe='rot'))
        self.assertTrue(any('farbe' in problem for problem in validate(data)))

    def test_nummer_und_zustand_muessen_passen(self):
        problems = validate(queue(row('405'), row('Q2', state='blockiert')))
        self.assertTrue(any('405' in problem for problem in problems))
        self.assertTrue(any('blockiert' in problem for problem in problems))

    def test_abhaengigkeiten_sind_q_nummern(self):
        problems = validate(queue(row('Q1', depends=['Q2', 'Frage F1'])))
        self.assertTrue(any('Frage F1' in problem for problem in problems))


class ReaderTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / 'queue.yml'

    def tearDown(self):
        self.dir.cleanup()

    def write(self, data):
        self.path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')

    def test_load_liest_und_prueft(self):
        self.write(queue(row('Q1', state='done'), row('Q2', track='D')))
        data = load(self.path)
        self.assertEqual([r['id'] for r in data['queue']], ['Q1', 'Q2'])

    def test_load_meldet_fehlende_datei(self):
        with self.assertRaises(QueueError) as error:
            load(self.path)
        self.assertIn('fehlt', str(error.exception))

    def test_load_meldet_schemafehler_mit_ort(self):
        self.write(queue(row('Q1', state='fertig')))
        with self.assertRaises(QueueError) as error:
            load(self.path)
        self.assertIn('state', str(error.exception))

    def test_filter_nach_zustand_und_spur(self):
        data = queue(row('Q1', state='done', track='D'), row('Q2', track='D'), row('Q3', track='C'))
        self.assertEqual([r['id'] for r in items(data, state='open')], ['Q2', 'Q3'])
        self.assertEqual([r['id'] for r in items(data, state='open', track='d')], ['Q2'])
        self.assertEqual(find(data, 'Q3')['track'], 'C')
        self.assertIsNone(find(data, 'Q9'))

    def test_next_ueberspringt_offene_abhaengigkeit(self):
        data = queue(row('Q1', state='done'), row('Q2', depends=['Q1']), row('Q3'))
        chosen, unknown = next_item(data)
        self.assertEqual(chosen['id'], 'Q2')
        self.assertEqual(unknown, [])

    def test_next_wartet_auf_offene_zeile(self):
        data = queue(row('Q1'), row('Q2', depends=['Q1']))
        chosen, _ = next_item(data)
        self.assertEqual(chosen['id'], 'Q1')

    def test_next_meldet_unbekannte_abhaengigkeit(self):
        data = queue(row('Q1', depends=['Q7']))
        chosen, unknown = next_item(data)
        self.assertEqual(chosen['id'], 'Q1')
        self.assertEqual(unknown, ['Q7'])

    def test_next_ohne_offene_zeile(self):
        chosen, unknown = next_item(queue(row('Q1', state='done')))
        self.assertIsNone(chosen)
        self.assertEqual(unknown, [])

    def test_summary_zaehlt(self):
        data = queue(row('Q1', state='done'), row('Q2'), row('Q3', state='cancelled'))
        self.assertEqual(summary(data), '3 Zeilen (offen 1, erledigt 1, abgebrochen 1)')


class StateTest(unittest.TestCase):
    def test_leerer_stand_ist_offen(self):
        self.assertEqual(state_of(''), 'open')
        self.assertEqual(state_of('–'), 'open')

    def test_erledigt_und_gemergt_sind_fertig(self):
        self.assertEqual(state_of('erledigt (PR #805, Merge `7f93f37`)'), 'done')
        self.assertEqual(state_of('✅ erledigt (PR #807 gemergt)'), 'done')

    def test_teilweise_erledigt_bleibt_offen(self):
        self.assertEqual(state_of('Stufe 1 erledigt (PR #822); Widget und Buchabbildung offen'), 'open')
        self.assertEqual(state_of('in Arbeit (PR #1629)'), 'open')

    def test_angelegt_wartet_bereit_bleiben_offen(self):
        for text in ('angelegt, nicht freigegeben', 'wartet', 'bereit', 'bei Zeit, Zuordnung prüfen'):
            self.assertEqual(state_of(text), 'open', text)

    def test_abgebrochen_ist_eigener_zustand(self):
        self.assertEqual(state_of('abgebrochen: ersetzt durch Q9'), 'cancelled')


class ImportTest(unittest.TestCase):
    def test_alte_tabelle_mit_sechs_spalten(self):
        rows, problems, skipped = parse_issue(OLD_TABLE)
        self.assertEqual([r['id'] for r in rows], ['Q1', 'Q2'])
        self.assertEqual(problems, [])
        self.assertEqual(skipped, 0)
        first, second = rows
        self.assertEqual(first['issue'], 787)
        self.assertEqual(first['state'], 'done')
        self.assertEqual(first['pr'], 805)
        self.assertEqual(first['handover'], '[Übergabe](https://example.org/1)')
        self.assertEqual(second['issue'], 788)
        self.assertEqual(second['title'], '#788 Rollen trennen')
        self.assertEqual(second['depends_on'], ['Q1'])
        self.assertEqual(second['state'], 'open')

    def test_neue_tabelle_mit_zehn_spalten(self):
        rows, problems, _ = parse_issue(NEW_TABLE)
        self.assertEqual(problems, [])
        first, second = rows
        self.assertEqual(first['track'], 'D')
        self.assertEqual(first['wave'], 'W3')
        self.assertEqual(first['effort'], 'mittel, 4–7 h')
        self.assertEqual(first['depends_on'], ['Q404'])
        self.assertEqual(second['depends_on'], ['Q396'])
        self.assertEqual(second['note'], 'Hängt ab von: Frage F1')

    def test_doppelte_nummer_wird_gemeldet(self):
        text = NEW_TABLE + NEW_TABLE.splitlines()[2] + '\n'
        rows, problems, _ = parse_issue(text)
        self.assertEqual(len(rows), 2)
        self.assertTrue(any('Q405 steht doppelt' in problem for problem in problems))

    def test_mehr_zellen_werden_gemeldet(self):
        broken = NEW_TABLE.splitlines()[0] + '\n' + NEW_TABLE.splitlines()[1] + '\n' + \
            '| Q1 | #1 | Auftrag mit | Pipe | Spur D | gering | – | – | W1 | Abnahme | offen |\n'
        rows, problems, _ = parse_issue(broken)
        self.assertEqual(rows[0]['id'], 'Q1')
        self.assertTrue(any('mehr Zellen' in problem for problem in problems))

    def test_andere_tabellenzeilen_zaehlen_als_uebersprungen(self):
        text = OLD_TABLE + '\n| Nr | Auftrag | Stand |\n|---|---|---|\n| H2 | Q1 → Q2 | – |\n'
        rows, problems, skipped = parse_issue(text)
        self.assertEqual(len(rows), 2)
        self.assertEqual(skipped, 1)
        self.assertEqual(problems, [])

    def test_ohne_queue_tabelle_ist_es_ein_fehler(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'text.md'
            path.write_text('Nur Prosa, keine Tabelle.\n', encoding='utf-8')
            self.assertEqual(call(['import', '--md', str(path)]), 2)

    def test_trockenlauf_schreibt_nichts(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / 'issue.md'
            source.write_text(NEW_TABLE, encoding='utf-8')
            target = Path(folder) / 'queue.yml'
            self.assertEqual(call(['import', '--md', str(source), '--out', str(target)]), 0)
            self.assertFalse(target.exists())

    def test_write_schreibt_und_prueft(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / 'issue.md'
            source.write_text(NEW_TABLE, encoding='utf-8')
            target = Path(folder) / 'queue.yml'
            self.assertEqual(call(['import', '--md', str(source), '--out', str(target), '--write',
                                   '--source', 'Probe', '--updated', '2026-12-19']), 0)
            data = load(target)
            self.assertEqual(data['source'], 'Probe')
            self.assertEqual(data['updated'], '2026-12-19')
            self.assertEqual([r['id'] for r in data['queue']], ['Q405', 'Q417'])

    def test_write_verweigert_bei_problemen(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / 'issue.md'
            source.write_text(NEW_TABLE + NEW_TABLE.splitlines()[2] + '\n', encoding='utf-8')
            target = Path(folder) / 'queue.yml'
            self.assertEqual(call(['import', '--md', str(source), '--out', str(target), '--write']), 2)
            self.assertFalse(target.exists())

    def test_render_ist_stabil_und_gueltig(self):
        rows, _, _ = parse_issue(NEW_TABLE)
        text = render(rows, source='Probe', updated='2026-12-19')
        self.assertEqual(text, render(rows, source='Probe', updated='2026-12-19'))
        self.assertEqual(validate(yaml.safe_load(text)), [])
        self.assertLess(text.index('id: Q405'), text.index('id: Q417'))


if __name__ == '__main__':
    unittest.main()
