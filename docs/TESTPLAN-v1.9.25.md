# Testplan v1.9.25

Prüfstand für den Release 1.9.25. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.25.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Connectoren an Claude und OpenAI sind nur mit nachgebildeten Antworten geprüft; echte Läufe macht Peter mit eigenem Schlüssel, Okay und Tageslimit. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.24](TESTPLAN-v1.9.24.md), [v1.9.23](TESTPLAN-v1.9.23.md) und [v1.9.22](TESTPLAN-v1.9.22.md) bleiben dort. #1110, #1366, #1584 und #925 haben keine Zielversion und sind keine Blocker. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Bibliothek-Einstellungen mit Reitern (#1773)

| Prüfung | Ergebnis |
|---|---|
| Regal → Bibliothek-Einstellungen, ohne geöffnetes Buch: die Reiter Bibliothek, KI, Verbindungen, Connectoren und Website lassen sich durchklicken, der zuletzt offene Reiter bleibt nach dem Neuladen | ⏳ |
| Alle bisherigen KI-Funktionen am neuen Ort: wer arbeitet für mich, Ausnahmen, Kosten, OpenHands, Verbindungsregister, Schlüssel (markiert „nur auf diesem Gerät“), Zustimmung | ⏳ |
| Geräte-Einstellungen: nur Konto, Darstellung, App und Gerät, Erweitert, Fehlermeldungen; KI, Verbindungen und Connectoren sind weg, das Zahnrad springt richtig | ⏳ |
| Ein alter Sprung („Einstellungen › KI“, Rücksprung nach dem Speichern eines Schlüssels) öffnet den passenden Reiter der Bibliothek | ⏳ |
| Ampelpunkt und Warnpunkt zeigen auf den richtigen Reiter | ⏳ |

## 2. Website (#1766, #1768, #972)

| Prüfung | Ergebnis |
|---|---|
| Reiter „Website“: Seiten-Repo, Thema (Kacheln mit Vorschau), Suche und Rückmeldung ändern, Änderungspaket prüfen, Kommentare der Datei bleiben | ⏳ |
| Ungültiges Seiten-Repo (z. B. `seite`, `owner/name.git`) wird abgelehnt; es erscheint nie ein Schlüsselwert, nur „vorhanden“ oder „nicht vorhanden“ | ⏳ |
| Letzter Lauf von `site.yml` und die Fehlerbilder (Schlüssel fehlt, Repo fehlt, letzter Lauf rot) stimmen mit dem Reiter Actions überein | ⏳ |
| Bucheinstellungen › „Website (Buch)“: `public.show`, `content`, `downloads`, `notices`, `license` und je Kapitel und Abschnitt „zeigen“ oder „verbergen“; geändert wird nur, was du änderst | ⏳ |
| Seite bauen: Seitentitel und Regal-Sortierung (Reihe, Titel, neu) erscheinen auf der Website; der 404 auf der Aufgeschrieben-Seite ist bestätigt oder behoben | ⏳ |
| `python scripts/library.py site show` und `site set --site-repo owner/name` ohne `--write`: Anzeige stimmt, ungültiger Wert wird abgelehnt | ⏳ |

## 3. Connectoren im Lauf (#1716, mit Peters Schlüssel)

| Prüfung | Ergebnis |
|---|---|
| Connector mit Limit und einer Zuweisung an Claude: ein Lauf schickt `mcp_servers` mit und zeigt das Werkzeug-Protokoll, ohne Token | ⏳ |
| Derselbe Lauf mit OpenAI | ⏳ |
| Limit 0, nicht erlaubtes Werkzeug oder ausgeschalteter Hauptschalter: der Lauf läuft ohne Werkzeuge weiter, die Anzeige nennt den Grund | ⏳ |
| Claude nimmt den Beta-Kopf `mcp-client-2025-11-20` zusammen mit `anthropic-version 2023-06-01` an (offene Frage aus Q475) | ⏳ |
| Kein Cloud-Start und kein kostenpflichtiger Aufruf ohne Zustimmung | ⏳ |

## 4. Serienwissen (#1627)

| Prüfung | Ergebnis |
|---|---|
| Serie mit Wissensdateien in `series/<ser-id>/wissen/`: `python scripts/series_knowledge.py index --book buch/<kurztitel>` zeigt die Gliederung ohne Volltext | ⏳ |
| Figurengespräch mit Serienwissen: Aussagen nennen Datei und Abschnitt; Abschnitte späterer Bände bleiben gesperrt (Spoilergrenze) | ⏳ |
| `check` meldet eine wörtlich übernommene Passage aus einem fremden Sachbuch | ⏳ |

## 5. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Handy (<700 px): Reiter der Bibliothek-Einstellungen und der Reiter „Website“ | ⏳ |
| Doku, Bedienglossar de und en, Programmversion 1.9.25 auf der Website | ⏳ |

---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
