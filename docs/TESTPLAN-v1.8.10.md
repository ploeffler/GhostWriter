# Testplan v1.8.10

Prüfstand für den vorbereiteten, noch nicht veröffentlichten Release 1.8.10. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.10.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Sichtprüfungen und echte Buchabnahmen sind als offene Hinweise festgehalten und blockieren die Vorbereitung nicht. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Bevollmächtigen über 100 Bücher (#1025, Q143) | `apps/web/bevollmaechtigung-web.js`; `apps/web/tests/bevollmaechtigung-gross.test.cjs`: Gruppen bis 100, serieller Eigentümerlauf, Pause, `Retry-After`, Abbruch bei Kontowechsel |
| Nachweise vollständig lesen (#1026, Q144) | `apps/web/tests/bevollmaechtigung-bestand.test.cjs`: alle Seiten, „unvollständig“ bei Lesefehler, „Historischer Buchbranch“ |
| Review „ungültig“ (#1037, Q157) | `apps/web/tests/bevollmaechtigung-pruefung.test.cjs`: GraphQL zuerst, Zustände gültig/ungültig/nicht prüfbar |
| Bilder-Kontext (#1024, Q145) | `apps/web/bilder-web.js`; `apps/web/tests/bilder.test.cjs`: Abschnitt aus dem Index, anonymisierte Diagnose |
| Übernehmen mit Entwurf und geändertem Kopf (#1038, #1029, Q158) | `apps/shared/s02-dateien.js`, `s15-ki-laeufe.js`, `apps/web/ports-web.js`; `apps/web/tests/merge-entwurf.test.cjs`, `ports-web.test.cjs` |
| Bemerkung und Schlagwörter (#1030, Q159, Q160) | Web-App wie oben; `scripts/merge_notes.py`; `tests/test_merge_notes.py` |
| Update-Zugangsfehler (#1023, Q142) | `scripts/update_from_upstream.py`, `.github/workflows/update.yml`; `tests/test_update_zugang.py`, `tests/test_daily_summary.py` |

## 1. Web-App: Bevollmächtigungen

Nur in einer ausdrücklich bereitgestellten Test-Bibliothek prüfen.

| Prüfung | Ergebnis |
|---|---|
| Auswahl von mehr als 100 Büchern: Aufteilung wird vorher gezeigt und bestätigt, je Gruppe ein Issue | ⏳ |
| Direkter Eigentümerlauf mit großer Auswahl: Fortschritt je Buch, Abbruch bei Kontowechsel nennt „x von n bearbeitet“ | ⏳ |
| Nachweise einer Bibliothek mit vielen Pull Requests: vollständig gelesen, Lesefehler zeigt „unvollständig“ | ⏳ |
| Gültiges Review wird als gültig erkannt; nicht prüfbare Anfragen bleiben offen | ⏳ |

## 2. Web-App: Übernehmen und Bilder

| Prüfung | Ergebnis |
|---|---|
| Entwurfs-Paket: Hinweis und Knopf „als fertig markieren“, danach Übernehmen möglich | ⏳ |
| Paket nach der Bestätigung ändern: neue Änderungen werden genannt, erneute Bestätigung nötig | ⏳ |
| Übernehmen mit Bemerkung und Schlagwörtern: ein Kommentar am Paket mit `gw-merge-note`; Wiederholen ersetzt ihn; im Chat erscheint er beim Wiedereinstieg | ⏳ |
| Bilderansicht eines Abschnitts aus dem Index öffnet ohne Fehler | ⏳ |

## 3. Update-Aktion

| Prüfung | Ergebnis |
|---|---|
| Bibliothek mit abgelaufenem oder schreibgeschütztem Token: genau ein Sammel-Issue, keine Pushes nach dem ersten Zugangsfehler; Lauf mit gültigem Token schließt es | ⏳ |

Die Änderungen wurden nur mit Testläufen und Stubs geprüft, nicht an einem Gerät und in einer echten Bibliothek. Automatische Struktur- und Regressionstests ersetzen diese Prüfungen nicht. Aufträge mit Meilenstein v1.8.11 und später sind nicht Teil dieses Plans.

---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
