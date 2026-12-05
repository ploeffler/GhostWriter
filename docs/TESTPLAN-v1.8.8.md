# Testplan v1.8.8

Prüfstand für den vorbereiteten, nicht veröffentlichten Release 1.8.8. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. Der Haupt-Release-PR sowie die UI-/Skills-Quellversions-PRs bleiben offen; keine Tags und keine Website-Veröffentlichung. [English](TESTPLAN-v1.8.8.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR und im Release-Bericht. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Sichtprüfungen und echte Buchabnahmen sind als offene Hinweise festgehalten und blockieren diese Vorbereitung nicht. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Übernehmen/Abschließen (#994, Q112) | `apps/shared/s15-ki-laeufe.js`, `s10-freigaben.js`; `apps/web/tests/merge-head.test.cjs`: vollständiger Head, veränderter Stand abgewiesen |
| Unlesbarer Abschnitt (#993, Q113) | `apps/shared/s14-rueckgabe.js`; `apps/web/tests/review-missing.test.cjs`: nicht lesbarer Abschnitt gesperrt, lesbare Abschnitte weiterhin geprüft |
| Website-Reihen (#995, Q114) | `scripts/build_site.py`, `templates/site/style.css`; `tests/test_build_site.py`: Kurztitel, Textbandliste und gemischte Umschläge |
| Kontogebundene Outbox (#964, Q116) | `apps/web/outbox-web.js`, `ports-web.js`, `boot-web.js`, `konflikt-web.js`; `apps/web/tests/outbox.test.cjs`, `ports-web.test.cjs` und `outbox-account.test.cjs`: eigenes Konto, Alteinträge, Kontowechsel und lokale Vorschau |
| Prüfberichte (#984, Q108) | `apps/shared/s01-kern.js`, `s07-laden.js`; `apps/web/tests/checks-sortierung.test.cjs`: echtes YAML, Datum/Uhrzeit/Listeneintrag, erste fünf/alle, Datum und Verlauf |
| Bevollmächtigungsanfragen (#924, Q89) | `apps/web/bevollmaechtigung-web.js`; `apps/web/tests/bevollmaechtigung-anfragen.test.cjs`: persönliche Anfragen, Bestätigung, veränderte Anfrage und Teilfehler |
| Kapitel-README (#947, PR 1002) | `scripts/sections.py` (`renumber`), `tests/test_sections.py`: nur Abschnittstabelle ersetzen, folgenden Text erhalten |
| RIS-Treffer (#957, PR 1003) | `scripts/search_ris.py` (`_text`), `tests/test_search_ris.py`: `<br>` zu Leerzeichen, weitere Tags entfernt; kein neuer Live-Quellennachweis |
| Arbeitsbranches beim Website-Bau (#1000, PR 1004) | `scripts/build_site.py` (`library.books` mit Manifest), `tests/test_build_site.py`: Arbeitsbranches ausschließen, Slug-Konflikt nennt Branches |

## 1. Web-App: Übernehmen und Hinweisdurchsicht

| Prüfung | Ergebnis |
|---|---|
| In einer Test-Bibliothek ein sauberes Änderungspaket mit verkürzter angezeigter Kennung bestätigen: keine GitHub-422-Meldung; bei zwischenzeitlichem neuem Head erneut bestätigen | ⏳ |
| Abschließen mit verkürzter Anzeige verwendet den vollständigen aktuellen Commit; unveränderte Freigabegrenzen und eigenes Bestätigen | ⏳ |
| „Umsetzen prüfen“ bei nicht lesbarer Abschnittsdatei: verständlicher Sperrgrund; kein Absturz oder automatischer Textwechsel; nach erneutem Laden wieder prüfen | ⏳ |

## 2. Konten und Prüfberichte

| Prüfung | Ergebnis |
|---|---|
| Änderung unter Konto A offline speichern, zu B abmelden/anmelden: kein Upload und keine lokale Einblendung als B; zurück zu A hochladen | ⏳ |
| Eintrag aus einer alten App ohne Kontokennung: vor dem ersten erfolgreichen Hochladen das aktive Konto kontrollieren; neue Einträge mit unbekanntem Konto bleiben geschützt | ⏳ |
| Kontowechsel während eines Uploads hält den Vorgang an; Rückfrage beim Abmelden nennt die auf dem Gerät verbleibenden Änderungen | ⏳ |
| Prüfberichtskarte: gemischte YAML-Daten mit/ohne Anführungszeichen, gleiche Daten/Uhrzeiten, fehlende Uhrzeit; jüngste zuerst, sichtbares Datum, erste fünf und „Alle“ gleich geordnet | ⏳ |

Die Kontenliste mit Wechsel ohne Abmelden und getrennte Offline-Bestände je Konto sind nicht Teil von 1.8.8.

## 3. Persönliche Anfragen zur Bevollmächtigung

Nur in einer ausdrücklich bereitgestellten Test-Bibliothek prüfen; niemals ungefragt persönliche Reviews für echte Bücher abgeben.

| Prüfung | Ergebnis |
|---|---|
| Persönlicher Bearbeiter mit Schreibrecht stellt eine Anfrage für ausgewählte Bücher; Issue enthält nur Kennungen, keine Buchtexte und noch kein Freigaberecht | ⏳ |
| Eigentümer übernimmt Konto/Bücher und bestätigt die Bevollmächtigung selbst; erst danach persönliche Reviews und geprüfte Ergebnisverweise | ⏳ |
| Vollständig gültige unveränderte Anfrage wird kommentiert/geschlossen; Teilmenge, geänderte Anfrage, fehlendes Issues-Recht oder Kontowechsel lässt sie offen bzw. bricht sicher ab | ⏳ |
| Nachweis während des Lesens oder Schreibens des Ergebniskommentars zurücknehmen: Anfrage bleibt offen; ein schon geschriebener Kommentar kann bestehen bleiben (Nachlauf PR #1013) | ⏳ |

## 4. Öffentliche Website und weitere Korrekturen

| Prüfung | Ergebnis |
|---|---|
| Reihen ohne Umschläge: lesbare Kurztitel, kompakte Bandliste; gemischte Reihen behalten ihre Bilder und Ersatzkarten | ⏳ |
| Geschlossen/geöffnet bei Desktop- und Handybreite, hell/dunkel: gleiche Kachelbreite und kein störender Überlauf | ⏳ |
| Themen-Vorschaubilder für neutral, klassisch, revier, modern und nacht mit funktionsfähigem Browser neu erzeugen und prüfen | ⏳ |
| Neuordnen von Abschnitten erhält eine eigene Notiz nach der Abschnittstabelle im Kapitel-README | ⏳ |
| RIS-Live-Treffer enthält keine sichtbaren HTML-Zeilenumbrüche/Tags; Quelleninhalt und Lizenz getrennt prüfen | ⏳ |
| Website einer Test-Bibliothek mit Arbeitsbranch zählt das Buch einmal; doppelte Kurztitel nennen die tatsächlichen Branches | ⏳ |

Die lokale Browserumgebung konnte für Q114 selbst eine minimale Testseite nicht zuverlässig laden. Vorhandene Themenbilder wurden deshalb erhalten; neue Bilder und eine erfolgreiche Sicht-/Maßprüfung werden nicht behauptet. Keine echte Buchbibliothek wurde für diese Vorbereitung verändert oder abgenommen. Automatische Struktur-/Regressionstests ersetzen diese Prüfungen nicht.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
