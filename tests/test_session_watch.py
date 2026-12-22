import unittest
from datetime import datetime, timedelta, timezone

from scripts.session_watch import (
    CODER,
    ROLLEN,
    entscheide,
    haltende_rollen,
    juengste,
    nachricht,
    boss_auftrag,
    verteilung_schief,
    version_aus_manifest,
    rolle_aus_label,
    rolle_aus_titel,
    freigegeben,
    freigegebene_zeilen,
    queue_zeilen,
    queue_offen,
    erledigt_nummern,
    rollen_aus_queue,
    verteil_text,
    wecken,
    wecktext,
)

JETZT = datetime(2026, 12, 18, 9, 0, tzinfo=timezone.utc)


def sitzung(**aenderungen):
    basis = {
        "id": "abc",
        "title": "GW-CODE: v1.9.20 Bereitschaft",
        "execution_status": "paused",
        "sandbox_status": "RUNNING",
        "sandbox_id": "sb1",
        "updated_at": (JETZT - timedelta(hours=2)).isoformat().replace("+00:00", "Z"),
    }
    basis.update(aenderungen)
    return basis


class TitelTests(unittest.TestCase):
    def test_pausierte_sandbox_wird_sofort_geweckt(self):
        s = sitzung(execution_status=None, sandbox_status="PAUSED",
                    updated_at="2026-12-18T14:08:47Z")
        wecken, grund = entscheide(s, [1501], datetime(2026, 12, 18, 14, 11, tzinfo=timezone.utc))
        self.assertTrue(wecken)
        self.assertIn("pausiert", grund)

    def test_fertige_sitzung_wird_sofort_geweckt(self):
        s = sitzung(execution_status="finished", updated_at="2026-12-18T13:34:00Z")
        wecken, grund = entscheide(s, [1501], datetime(2026, 12, 18, 13, 41, tzinfo=timezone.utc))
        self.assertTrue(wecken)
        self.assertIn("fertig", grund)

    def test_rolle_aus_titel(self):
        self.assertEqual(rolle_aus_titel("GW-CODE-2: v1.9.20"), "GW-CODE-2")
        self.assertEqual(rolle_aus_titel("GW-CODEBOSS: Role Assignment"), "GW-CODEBOSS")

    def test_unbekannter_titel(self):
        self.assertIsNone(rolle_aus_titel("Fehlersuche in laufender Autoren-Session"))
        self.assertIsNone(rolle_aus_titel(""))

    def test_rolle_aus_label(self):
        self.assertEqual(rolle_aus_label("in-arbeit:code"), "GW-CODE")
        self.assertEqual(rolle_aus_label("in-arbeit:gw-code-2"), "GW-CODE-2")
        self.assertEqual(rolle_aus_label("in-arbeit:agent"), "GW-AGENT")
        self.assertIsNone(rolle_aus_label("in-arbeit:quatsch"))
        self.assertIsNone(rolle_aus_label("an:GW-CODE"))


class HaltendeTests(unittest.TestCase):
    def test_rollen_mit_zeilen(self):
        issues = [
            {"number": 5, "labels": [{"name": "in-arbeit:gw-code"}]},
            {"number": 6, "labels": [{"name": "in-arbeit:gw-code"}, {"name": "in-arbeit:agent"}]},
            {"number": 7, "labels": [{"name": "bug"}]},
        ]
        self.assertEqual(haltende_rollen(issues), {"GW-CODE": [5, 6], "GW-AGENT": [6]})

    def test_pull_requests_zaehlen_nicht(self):
        issues = [{"number": 9, "pull_request": {}, "labels": [{"name": "in-arbeit:code"}]}]
        self.assertEqual(haltende_rollen(issues), {})


class SitzungsAuswahlTests(unittest.TestCase):
    def test_juengste_je_rolle(self):
        alt = sitzung(id="alt", updated_at="2026-12-17T20:00:00Z")
        neu = sitzung(id="neu", updated_at="2026-12-18T08:00:00Z")
        self.assertEqual(juengste([alt, neu], "GW-CODE")["id"], "neu")
        self.assertIsNone(juengste([alt], "GW-MERGE"))


class EntscheidungsTests(unittest.TestCase):
    def test_ruhende_sitzung_mit_zeile_wird_geweckt(self):
        self.assertEqual(entscheide(sitzung(), True, JETZT), (True, "ruht mit offener Zeile"))

    def test_ohne_zeile_kein_wecken(self):
        self.assertFalse(entscheide(sitzung(), False, JETZT)[0])

    def test_laufende_sitzung_wird_nicht_geweckt(self):
        self.assertEqual(entscheide(sitzung(execution_status="running"), True, JETZT)[1], "läuft")

    def test_frisch_aktive_sitzung_wird_nicht_geweckt(self):
        frisch = sitzung(updated_at=(JETZT - timedelta(seconds=60)).isoformat().replace("+00:00", "Z"))
        wecken_ja, grund = entscheide(frisch, True, JETZT)
        self.assertFalse(wecken_ja)
        self.assertIn("aktiv", grund)

    def test_fehlende_sitzung(self):
        self.assertEqual(entscheide(None, True, JETZT), (False, "keine Sitzung"))


class WecktextTests(unittest.TestCase):
    def test_merge_rolle_bekommt_merge_auftrag(self):
        text = wecktext("GW-MERGE", [1540, 1543])
        self.assertIn("2 grüne PRs", text)
        self.assertIn("#1540", text)
        self.assertIn("mergen", text)

    def test_nennt_zeilen_und_verlangt_schritt(self):
        text = wecktext("GW-CODE", [1505, 1506])
        self.assertIn("#1505", text)
        self.assertIn("nicht berichten", text)
        for rolle in ROLLEN:
            self.assertIn(rolle, wecktext(rolle, []))


class BossTests(unittest.TestCase):
    def test_boss_verteilt_wenn_nichts_verteilt_ist(self):
        text = boss_auftrag({}, 25, "1.9.20")
        self.assertIn("25", text)
        self.assertIn("1.9.20", text)
        self.assertIn("in-arbeit:", text)

    def test_boss_weckt_wenn_zeilen_offen_und_eine_spur_frei(self):
        haelt = {"GW-CODE-3": [1501, 1498]}
        self.assertTrue(verteilung_schief(haelt, 7))
        text = boss_auftrag(haelt, 7, "1.9.20")
        self.assertIn("schief", text)

    def test_boss_schweigt_wenn_alle_spuren_besetzt_und_keine_zeile_offen(self):
        haelt = {"GW-CODE": [1], "GW-CODE-2": [2], "GW-CODE-3": [3]}
        self.assertFalse(verteilung_schief(haelt, 0))
        self.assertIsNone(boss_auftrag(haelt, 0, "1.9.20"))

    def test_boss_bleibt_still_wenn_arbeit_gleichmaessig_verteilt_ist(self):
        haelt = {rolle: [n] for n, rolle in enumerate(CODER, start=1)}
        self.assertFalse(verteilung_schief(haelt))
        self.assertIsNone(boss_auftrag(haelt, 25, "1.9.20"))

    def test_boss_verteilt_um_wenn_eine_spur_alles_haelt(self):
        haelt = {"GW-CODE": [1, 2, 3, 4, 5]}
        self.assertTrue(verteilung_schief(haelt))
        text = boss_auftrag(haelt, 25, "1.9.20")
        self.assertIn("schief", text)
        self.assertIn("GW-CODE 5", text)

    def test_boss_bleibt_still_ohne_offene_zeilen(self):
        self.assertIsNone(boss_auftrag({}, 0, "1.9.20"))

    def test_version_aus_manifest(self):
        self.assertRegex(version_aus_manifest(), r"^\d+\.\d+\.\d+$")


class NachrichtTests(unittest.TestCase):
    def test_content_ist_eine_blockliste(self):
        nutzlast = nachricht("hallo")
        self.assertEqual(nutzlast["content"], [{"type": "text", "text": "hallo"}])
        self.assertTrue(nutzlast["run"])
        self.assertNotIn("message", nutzlast)


class TrockenlaufTests(unittest.TestCase):
    def test_trockenlauf_sendet_nichts(self):
        ok, meldung = wecken(sitzung(), "text", "kein-schluessel", dry_run=True)
        self.assertTrue(ok)
        self.assertIn("Trockenlauf", meldung)


if __name__ == "__main__":
    unittest.main()


class QueueTests(unittest.TestCase):
    TABELLE = """| Nr | Issue | Titel | Spur | Aufwand | Dateien | Abhängigkeit | Welle | Stand |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Q393 | #1576 | Knopf | Spur B | 2 h | `a.js` | – | W2 | GW-CODE 1/3 (Spur B) |
| Q397 | #1238 | Freigabe | Spur C | 2 h | `b.js` | – | W2 | GW-CODE-3 1/7 (Spur C) |
| Q409 | #1366 | Modell | Spur E | 2 h | `c.js` | – | W2 | GW-CODE-2 1/7 (Spur E) |
| Q386 | #1572 | Alt | Spur B | 1 h | `d.js` | – | W1 | erledigt (PR #1603) |
| Q416 | #1582 | Alt | Spur C | 2 h | `e.js` | – | W3 | blockiert: Issue #1582 geschlossen |
"""

    def test_rollen_aus_queue(self):
        haelt = rollen_aus_queue(self.TABELLE)
        self.assertEqual(haelt["GW-CODE"], [1576])
        self.assertEqual(haelt["GW-CODE-2"], [1366])
        self.assertEqual(haelt["GW-CODE-3"], [1238])

    def test_erledigte_und_blockierte_zeilen_zaehlen_nicht(self):
        haelt = rollen_aus_queue(self.TABELLE)
        alle = [nummer for nummern in haelt.values() for nummer in nummern]
        self.assertNotIn(1572, alle)
        self.assertNotIn(1582, alle)

    def test_zeile_ohne_rolle_wird_uebergangen(self):
        tabelle = "| Q390 | #1573 | Pin | Spur K | 1 h | `a` | – | W2 | angelegt, nicht freigegeben |\n"
        self.assertEqual(rollen_aus_queue(tabelle), {})

    def test_kurze_tabelle_zaehlt_auch(self):
        tabelle = "| Q409 | #1366 | Spur E | GW-CODE-2 1/7 |\n| Q397 | #1238 | Spur C | GW-CODE-3 1/7 |"
        haelt = rollen_aus_queue(tabelle)
        self.assertEqual(haelt["GW-CODE-2"], [1366])
        self.assertEqual(haelt["GW-CODE-3"], [1238])

    # Wellen-Tabellen aus #806 hängen eine Abnahme-Spalte an; dort stehen Rollennamen, die nichts über die
    # Zuteilung sagen. Gelesen wird die Stand-Spalte laut Kopfzeile (#1609).
    WELLEN_TABELLE = """| Nr | Issue | Meilenstein | Spur | Stand | Abnahme |
| --- | --- | --- | --- | --- | --- |
| Q393 | #1576 | v1.9.20 | B | freigegeben – GW-CODE 1/2 | ja (Worker erlaubt); GW-CODE-2, Welle 1 |
| Q409 | #1366 | v1.9.21 | E | angelegt, nicht freigegeben | ja; GW-CODE-2, Welle 1 |
| Q397 | #1238 | v1.9.20 | C | freigegeben – GW-CODE-3 1/7 | GW-CODE, Welle 2 |
| Q395 | #1509 | v1.9.20 | B | erledigt (PR #1663) | GW-CODE-2 |
"""

    def test_stand_spalte_statt_letzter_zelle(self):
        haelt = rollen_aus_queue(self.WELLEN_TABELLE)
        self.assertEqual(haelt["GW-CODE"], [1576])
        self.assertEqual(haelt["GW-CODE-3"], [1238])
        self.assertNotIn("GW-CODE-2", haelt, "Abnahme-Spalte nennt Rollen, verteilt aber nichts")
        alle = [nummer for nummern in haelt.values() for nummer in nummern]
        self.assertNotIn(1366, alle, "nicht freigegebene Zeile hält niemanden")
        self.assertNotIn(1509, alle, "erledigte Zeile hält niemanden")

    def test_queue_zeilen_nennt_nummer_issue_und_stand(self):
        haelt = queue_zeilen(self.WELLEN_TABELLE)
        self.assertEqual(haelt["GW-CODE"], [("Q393", 1576, "freigegeben – GW-CODE 1/2")])

    def test_wecktext_nennt_zeile_und_stand(self):
        text = wecktext("GW-CODE", [1576], queue_zeilen(self.WELLEN_TABELLE)["GW-CODE"])
        self.assertIn("Q393", text)
        self.assertIn("#1576", text)
        self.assertIn("freigegeben", text)
        self.assertIn("nicht berichten", text)
        self.assertNotIn("Label in-arbeit:…", text, "der Wecker behauptet kein Label, das nicht mehr steht")

    def test_geschlossene_zeilen_fallen_aus_dem_wecktext(self):
        queue = queue_zeilen(self.TABELLE)
        offen = queue_offen(queue, [1238, 1366])
        self.assertEqual(offen["GW-CODE"], [])
        self.assertEqual([nummer for _, nummer, _ in offen["GW-CODE-3"]], [1238])
        text = wecktext("GW-CODE-3", [1238], offen["GW-CODE-3"])
        self.assertIn("#1238", text)
        self.assertNotIn("#1576", text)

    def test_erledigte_rumpfzeile_weckt_nicht(self):
        """Alte Verteilung, neue Nummern: erledigt im Rumpf gilt (#1689)."""
        verteilung = "| Q408 | #1581 | Buch-Anker | offen (GW-CODE-3) |"
        rumpf = (
            "| Q | Issue | Auftrag | Spur | Stufe, Aufwand | Dateien | Hängt ab von | Welle | Abnahme | Stand |\n"
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n"
            "| Q408 | #1110 | Mini-Stufe | Spur E | gering | x | – | W1 | Stufe | erledigt (#1590) |\n"
            "| Q395 | #1581 | Buch-Anker | Spur B | mittel | y | – | W1 | Anker | erledigt (#1658) |\n"
        )
        erledigt = erledigt_nummern(rumpf)
        self.assertEqual(erledigt, {1110, 1581}, "erledigt steht in der Stand-Spalte, auch bei Kopfzeile Q | Issue")
        queue = queue_zeilen(verteilung)
        self.assertEqual([nummer for _, nummer, _ in queue["GW-CODE-3"]], [1581], "die Verteilung nennt die Zeile noch")
        gefiltert = {
            rolle: [z for z in zeilen if z[1] not in erledigt]
            for rolle, zeilen in queue.items()
        }
        self.assertEqual(gefiltert["GW-CODE-3"], [], "erledigte Zeilen wecken nicht")

    def test_leerer_text(self):
        self.assertEqual(rollen_aus_queue(""), {})

    # Die laufende Verteilung aus #806 (22.12.) trägt die Rolle in der Coder-Spalte und den
    # Stand in der letzten (#1609). „gestartet“ ist freigegeben, „angelegt“ nicht.
    VERTEILUNG = """<!-- verteilung -->
| Zeile | Issue | Coder | Stand |
|---|---|---|---|
| Q497 | #1034 | GW-CODE | gestartet (W1) |
| Q502 | #1609, #1465, #1432 | GW-CODE-5 | gestartet (W1) |
| Q503 | #1809 | erster freier Platz | W2, nach Q497–Q502 |
| Q504–Q506 | #1810 | Claude / GW-CODEBOSS | WR |
| GW-MERGE | — | GW-MERGE | gestartet |
"""

    def test_rolle_aus_der_coder_spalte(self):
        haelt = queue_zeilen(self.VERTEILUNG)
        self.assertEqual(haelt["GW-CODE"], [("Q497", 1034, "gestartet (W1)")])
        self.assertEqual([nummer for _, nummer, _ in haelt["GW-CODE-5"]], [1609, 1465, 1432],
                         "die fünfte Spur ist eine eigene Rolle, alle drei Issues zählen")
        self.assertNotIn("GW-CODEBOSS", haelt, "der Boss hat keine Zeile")
        angelegt = queue_zeilen(self.VERTEILUNG.replace("gestartet (W1)", "angelegt, nicht freigegeben"))
        self.assertEqual(len(angelegt["GW-CODE-5"]), 3,
                         "der Parser liest die Zeile, die Freigabe prüft freigegebene_zeilen")

    def test_freigabe_wortlaut(self):
        for stand in ("freigegeben", "freigegeben – GW-CODE 1/2", "gestartet (W1)", "in Arbeit",
                      "GW-CODE 1/4", "GW-CODE-5 2/3 (Spur E)", "läuft seit 10:00"):
            self.assertTrue(freigegeben(stand), stand)
        for stand in ("angelegt, nicht freigegeben", "nicht freigegeben", "reserviert für GW-CODE-2",
                      "wartet auf Peter", "offen (GW-CODE-3)", "W2, nach Q497–Q502", "zurückgestellt", ""):
            self.assertFalse(freigegeben(stand), stand)

    def test_nur_freigegebene_zeilen_wecken(self):
        queue = queue_zeilen(
            "| Zeile | Issue | Coder | Stand |\n"
            "| --- | --- | --- | --- |\n"
            "| Q497 | #1034 | GW-CODE | gestartet (W1) |\n"
            "| Q503 | #1809 | GW-CODE-2 | angelegt, nicht freigegeben |\n"
        )
        frei = freigegebene_zeilen(queue)
        self.assertEqual([nummer for _, nummer, _ in frei["GW-CODE"]], [1034])
        self.assertNotIn("GW-CODE-2", frei, "„angelegt, nicht freigegeben“ hält niemanden")

    def _text_mit_kommentaren(self, kommentare):
        import json, os, stat, tempfile
        from unittest import mock

        with tempfile.TemporaryDirectory() as ordner:
            antwort = os.path.join(ordner, "antwort.json")
            with open(antwort, "w") as datei:
                datei.write(json.dumps([kommentare]))
            skript = os.path.join(ordner, "gh")
            with open(skript, "w") as datei:
                datei.write(
                    "#!/bin/sh\n"
                    "case \"$*\" in\n"
                    "  *comments*) cat " + antwort + " ;;\n"
                    "  *) printf '%s' 'kein Plan' ;;\n"
                    "esac\n"
                )
            os.chmod(skript, os.stat(skript).st_mode | stat.S_IEXEC)
            with mock.patch.dict(os.environ, {"PATH": ordner + os.pathsep + os.environ["PATH"]}):
                return verteil_text("ploeffler/GhostWriter")

    def test_kommentare_zaehlen_mit(self):
        text = self._text_mit_kommentaren([
            {"body": "<!-- verteilung -->\n| Q409 | #1366 | Modell | Spur E | 2 h | `c` | – | W2 | GW-CODE-2 1/7 |"},
            {"body": "| Q397 | #1238 | alt | Spur C | 2 h | `b` | – | W2 | GW-CODE-3 1/7 |"},
        ])
        self.assertIn("GW-CODE-2 1/7", text)
        self.assertNotIn("GW-CODE-3 1/7", text)

    def test_neueste_markierung_ohne_zeilen_zaehlt_nicht(self):
        text = self._text_mit_kommentaren([
            {"body": "<!-- verteilung -->\n| Q409 | #1366 | Modell | Spur E | 2 h | `c` | – | W2 | GW-CODE-2 1/7 |"},
            {"body": "<!-- verteilung --> Stand heute: alles bei Peter, keine Zeile in meiner Hand."},
        ])
        self.assertIn("GW-CODE-2 1/7", text)


class LaufTests(unittest.TestCase):
    """Wecken und Nichtwecken im ganzen Lauf, ohne Netz: alles Äußere ersetzt (#1609)."""

    VERTEILUNG = QueueTests.VERTEILUNG

    def _lauf(self, verteilung, labels=(), offen=(1609, 1465, 1432, 1034, 1809)):
        import scripts.session_watch as w
        from unittest import mock

        titel = {rolle: f"{rolle}: v1.9.27" for rolle in ROLLEN}
        sitzungen = [
            sitzung(id=rolle.lower(), title=titel[rolle],
                    updated_at=(JETZT - timedelta(hours=2)).isoformat().replace("+00:00", "Z"))
            for rolle in ROLLEN
        ]
        issues = [{"number": n, "labels": []} for n in offen]
        issues += [{"number": n, "labels": [{"name": f"in-arbeit:{lab}"}]} for n, lab in labels]
        with mock.patch.object(w, "sitzungen_laden", return_value=sitzungen), \
             mock.patch.object(w, "offene_issues", return_value=issues), \
             mock.patch.object(w, "verteil_text", return_value=verteilung), \
             mock.patch.object(w, "rumpf_text", return_value=""), \
             mock.patch.object(w, "gruene_prs", return_value=[]), \
             mock.patch.object(w, "meilenstein_offen", return_value=0), \
             mock.patch.object(w, "wecken", return_value=(True, "geweckt")) as wecken:
            protokoll = w.lauf("ploeffler/GhostWriter", "schluessel", jetzt=JETZT)
        return protokoll, wecken

    def test_freigegebene_zeile_weckt_mit_q_nummer_und_stand(self):
        protokoll, wecken = self._lauf(self.VERTEILUNG)
        gerufen = {aufruf[0][0]["id"]: aufruf[0][1] for aufruf in wecken.call_args_list}
        self.assertIn("gw-code-5", gerufen, protokoll)
        text = gerufen["gw-code-5"]
        self.assertIn("Q502", text)
        self.assertIn("#1609", text)
        self.assertIn("#1465", text)
        self.assertIn("gestartet (W1)", text, "der Wecktext nennt den Stand der Zeile")
        self.assertIn("freigegebene Zeile", text)
        self.assertIn("nicht berichten", text)

    def test_nicht_freigegebene_zeile_weckt_nicht(self):
        verteilung = self.VERTEILUNG.replace("gestartet (W1)", "angelegt, nicht freigegeben")
        protokoll, wecken = self._lauf(verteilung)
        self.assertEqual(wecken.call_count, 0, protokoll)
        self.assertTrue(any("GW-CODE-5: nicht geweckt (keine freigegebene Zeile" in z for z in protokoll),
                        protokoll)

    def test_label_allein_weckt_nicht(self):
        """Der Kern von #1609: zugewiesen (Label) ist nicht freigegeben (Zeile)."""
        protokoll, wecken = self._lauf(self.VERTEILUNG.replace("gestartet (W1)", "angelegt, nicht freigegeben"),
                                       labels=[(1609, "gw-code-5")])
        self.assertEqual(wecken.call_count, 0, protokoll)
        self.assertTrue(any("Label ohne Zeile an #1609" in z for z in protokoll), protokoll)

    def test_erledigte_zeile_weckt_nicht(self):
        verteilung = self.VERTEILUNG.replace("gestartet (W1)", "erledigt (PR #1812)")
        _, wecken = self._lauf(verteilung)
        self.assertEqual(wecken.call_count, 0)
