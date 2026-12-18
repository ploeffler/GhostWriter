import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import rechenzeit  # noqa: E402


def seiten(*stempel):
    """Antwort einer Seite mit Zeitstempeln."""
    return {'items': [{'timestamp': s} for s in stempel]}


class ZeitenTest(unittest.TestCase):
    def test_abstaende_bis_fuenf_minuten_zaehlen_als_rechenzeit(self):
        stempel = ['2026-12-16T10:00:00Z', '2026-12-16T10:04:00Z', '2026-12-16T10:20:00Z']
        aktiv, wand = rechenzeit.zeiten(stempel)
        self.assertEqual(aktiv, 240)   # 4 Minuten; die 16 Minuten danach sind Warten
        self.assertEqual(wand, 1200)

    def test_fuenf_minuten_sind_noch_rechenzeit(self):
        self.assertEqual(rechenzeit.zeiten(['2026-12-16T10:00:00Z', '2026-12-16T10:05:00Z'])[0], 300)
        self.assertEqual(rechenzeit.zeiten(['2026-12-16T10:00:00Z', '2026-12-16T10:05:01Z'])[0], 0)

    def test_fenster_begrenzt_den_auftrag(self):
        stempel = ['2026-12-16T09:00:00Z', '2026-12-16T10:00:00Z', '2026-12-16T10:02:00Z']
        aktiv, wand = rechenzeit.zeiten(stempel, von=rechenzeit.zeit('2026-12-16T09:30:00Z'))
        self.assertEqual(aktiv, 120)
        self.assertEqual(wand, 1920)   # 09:30 bis 10:02, weil der erste Stempel davor liegt

    def test_ein_stempel_hat_keine_dauer(self):
        self.assertEqual(rechenzeit.zeiten(['2026-12-16T10:00:00Z']), (0.0, 0.0))
        self.assertEqual(rechenzeit.zeiten([]), (0.0, 0.0))

    def test_ohne_zone_gilt_utc(self):
        self.assertEqual(rechenzeit.zeit('2026-12-16T10:00:00'), rechenzeit.zeit('2026-12-16T10:00:00Z'))

    def test_lesbare_zeit_bleibt_lesbar(self):
        self.assertIsNone(rechenzeit.zeit('gestern'))
        self.assertIsNone(rechenzeit.zeit(''))


class SeitenTest(unittest.TestCase):
    def test_seiten_ueber_next_page_id(self):
        aufrufe = []

        def hole(url):
            aufrufe.append(url)
            return seiten('a', 'b') | {'next_page_id': 'p2'} if len(aufrufe) == 1 else seiten('c')

        self.assertEqual(rechenzeit.stempel_aus(rechenzeit.seiten_lesen('conv-1', hole=hole)), ['a', 'b', 'c'])
        self.assertEqual(len(aufrufe), 2)
        self.assertIn('page_id=p2', aufrufe[1])
        self.assertIn('/api/v1/conversation/conv-1/events/search', aufrufe[0])

    def test_ohne_ereignisse_keine_schleife(self):
        self.assertEqual(rechenzeit.seiten_lesen('conv-1', hole=lambda url: {}), [])


class AuftragTest(unittest.TestCase):
    def test_auftrag_trennt_rechenzeit_und_wartezeit(self):
        a = rechenzeit.auftrag('conv-1', stufe='mittel', hole=lambda url: seiten(
            '2026-12-16T10:00:00Z', '2026-12-16T10:30:00Z', '2026-12-16T10:31:00Z'))
        self.assertEqual(a['rechenzeit_s'], 60)
        self.assertEqual(a['wanduhr_s'], 1860)
        self.assertEqual(a['wartezeit_s'], 1800)
        self.assertEqual(a['stufe'], 'mittel')
        self.assertEqual(rechenzeit.zeile(a), 'Rechenzeit 0,0 h · Wartezeit 0,5 h · Stufe mittel')

    def test_unbekannte_stufe_wird_nicht_erfunden(self):
        a = rechenzeit.auftrag('conv-1', stufe='riesig', hole=lambda url: seiten())
        self.assertEqual(a['stufe'], '')
        self.assertNotIn('Stufe', rechenzeit.zeile(a))

    def test_regel_steht_in_der_ausgabe(self):
        self.assertIn('5 Minuten', rechenzeit.REGEL)


class StufenTest(unittest.TestCase):
    def test_median_erst_ab_drei_auftraegen(self):
        zwei = [{'stufe': 'gering', 'rechenzeit_s': 3600}, {'stufe': 'gering', 'rechenzeit_s': 7200}]
        self.assertEqual(rechenzeit.stufen_uebersicht(zwei)['gering']['median'], 'zu wenig Daten')
        drei = zwei + [{'stufe': 'gering', 'rechenzeit_s': 1800}]
        self.assertEqual(rechenzeit.stufen_uebersicht(drei)['gering']['median'], '1,0 h')
        self.assertEqual(rechenzeit.stufen_uebersicht(drei)['gering']['anzahl'], 3)
        self.assertEqual(rechenzeit.stufen_uebersicht(drei)['hoch']['median'], 'zu wenig Daten')

    def test_median_bei_gerader_anzahl(self):
        self.assertEqual(rechenzeit.median([10, 20, 30, 40]), 25)
        self.assertIsNone(rechenzeit.median([]))

    def test_band_bleibt_ein_band(self):
        auftraege = [{'rechenzeit_s': 3600}, {'rechenzeit_s': 7200}]
        text = rechenzeit.band(auftraege, offen=6)
        self.assertIn('offen: 6 Aufträge', text)
        self.assertIn('bis', text)
        self.assertIn('Median', text)


class DateiTest(unittest.TestCase):
    def test_datei_hat_stand_und_regel(self):
        with tempfile.TemporaryDirectory() as tmp:
            pfad = rechenzeit.schreiben([{'conversation': 'c', 'stufe': 'gering', 'rechenzeit_s': 60,
                                          'wanduhr_s': 3600, 'wartezeit_s': 3540}], Path(tmp) / 'daten' / 'rechenzeit.json')
            inhalt = json.loads(pfad.read_text(encoding='utf-8'))
            self.assertRegex(inhalt['stand'], r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$')
            self.assertEqual(inhalt['regel'], rechenzeit.REGEL)
            self.assertEqual(inhalt['auftraege'][0]['wartezeit_s'], 3540)
            self.assertIn('gering', inhalt['stufen'])

    def test_datei_im_repository_ist_erzeugt_und_lesbar(self):
        inhalt = json.loads((ROOT / 'daten' / 'rechenzeit.json').read_text(encoding='utf-8'))
        self.assertIn('stand', inhalt)
        self.assertEqual(inhalt['regel'], rechenzeit.REGEL)
        self.assertEqual(set(inhalt['stufen']), {'gering', 'mittel', 'hoch'})


if __name__ == '__main__':
    unittest.main()
