# Testplan v1.8.15

Prüfstand für den vorbereiteten, noch nicht veröffentlichten Release 1.8.15. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.15.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Sichtprüfungen und echte Buchabnahmen sind als offene Hinweise festgehalten und blockieren die Vorbereitung nicht. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Buchformulare in der Web-App (#1060, Q179) | `apps/web/projekt-einstellungen-web.js`, `apps/web/ports-web.js`, `apps/shared/s06-darstellung.js`, `apps/shared/s09-schreiben.js`; `apps/web/tests/projekt-formulare.test.cjs` |
| Unterabschnitte in der breiten Abschnittsseite (#1086, Q180) | `apps/web/abschnitt-breit-web.js`, `apps/web/web.css`; `apps/web/tests/unterabschnitte.test.cjs` |
| Serie in der Pfadleiste (#1064, Q190) | `apps/shared/s18-ereignisse.js`, `scripts/build_site.py`; `apps/web/tests/pfadleiste.test.cjs`, `tests/test_build_site.py` |
| Befunde entfernter Abschnitte (#1053, Q191) | `scripts/hinweise.py`; `tests/test_hinweise.py` |
| `collect --merge` ohne Wiederholung (#1071, Q193) | `scripts/hinweise.py`, `schemas/notes-review.schema.json`; `tests/test_hinweise.py` |
| Deklarative PDF-Stile, Stufe 1 (#1027, Q146) | `scripts/pdf_styles.py`, `scripts/build_edition.py`, `scripts/plugins.py`, `scripts/settings_overview.py`, `schemas/pdf-style.schema.json`; `tests/test_pdf_styles.py` |
| Funktionsübersicht und Web-App-Einstieg (#1066) | `website/was-ghostwriter-kann.html`, `website/index.html`, `README.md`; `tests/test_check_docs.py` |
| Versionsangaben prüfen (#1068) | `scripts/check_docs.py`, `tests/test_check_docs.py` |

## 1. Web-App: Buchformulare

Nur in einer ausdrücklich bereitgestellten Test-Bibliothek prüfen.

| Prüfung | Ergebnis |
|---|---|
| KI-Angabe öffnen, Mindestangabe und Zusatz aus einem abgeschlossenen Lauf übernehmen, speichern: nur geänderte Felder in `ghostwriter.yml`, Kommentare bleiben | ⏳ |
| Modus oder Dienste wechseln: Zusatz wird geleert und muss erneut bestätigt werden | ⏳ |
| Grundregel lockern: zweiter Klick und persönlicher Freigabenachweis, sonst keine Speicherung | ⏳ |
| Analyse-Einstellungen ändern (einschließlich LanguageTool), bestehende automatische Analysearten bleiben | ⏳ |
| KI-Dienste bearbeiten: exakte Modellnamen, Secret-Namen, Rollen; leeres Preisfeld erhält den vorhandenen Preis | ⏳ |

## 2. Web-App: Unterabschnitte

| Prüfung | Ergebnis |
|---|---|
| Unterabschnitte eines Abschnitts werden in der breiten Abschnittsseite angezeigt und sind aufklappbar | ⏳ |
| Einfügen legt den Unterabschnitt an der gewählten Stelle an; Reihenfolge und Nummerierung stimmen danach | ⏳ |
| Einfügen auf schmalem Bildschirm: Rückfall ohne Fehlermeldung | ⏳ |

## 3. Pfadleiste mit Serie

| Prüfung | Ergebnis |
|---|---|
| Web-App und öffentliche Website zeigen bei einem Buch einer Serie die Serie über dem Buch | ⏳ |
| Buch ohne Serie: Pfadleiste wie bisher, kein leerer Eintrag | ⏳ |

## 4. Befunde entfernter Abschnitte

| Prüfung | Ergebnis |
|---|---|
| Abschnitt entfernen oder zusammenlegen, Befunde sammeln: alte Befunde erscheinen als „entfernt oder zusammengelegt (historisch)“ und nicht als Textbearbeitung | ⏳ |
| Berichte und frühere Entscheidungen bleiben unverändert; die Buchprüfung bleibt grün | ⏳ |
| Zweiter Lauf von `collect --merge` hängt zusammengeführte Befunde nicht erneut an | ⏳ |

## 5. PDF-Stile, Stufe 1

| Prüfung | Ergebnis |
|---|---|
| Eigenen Stil nach `schemas/pdf-style.schema.json` anlegen, Ausgabe bauen: Schrift, Abstände und Fußzeile greifen | ⏳ |
| Unsichere oder fehlende Fußzeilenwerte werden abgewiesen und gemeldet | ⏳ |
| Einstellungsübersicht und Plugin-Hinweise nennen die neuen Felder | ⏳ |

## 6. Website und Doku

| Prüfung | Ergebnis |
|---|---|
| „Was GhostWriter kann“ in beiden Sprachen: acht Funktionsbereiche, Screenshots, Verweise | ⏳ |
| Startseite, README und Startklar-Seite verweisen auf die Web-App als zweiten Einstieg | ⏳ |
| Roadmap zeigt 1.8.15 unter „Veröffentlicht“, 1.8.16 als nächsten Schritt | ⏳ |

Die Web-App-Änderungen wurden nur mit Testläufen, Stubs und Browsertests mit Testdaten geprüft, nicht an einem Gerät und in einer echten Bibliothek. Ein echter Satz- und Website-Lauf mit den neuen PDF-Stilen steht aus. Offen im Meilenstein bleiben #1070 (Repo-Einstellungen, Admin-Schritt) und #1073 (Leser-Feedback aus dem gedruckten Buch, Teil A).

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
