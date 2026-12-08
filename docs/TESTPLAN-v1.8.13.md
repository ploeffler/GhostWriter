# Testplan v1.8.13

Prüfstand für den vorbereiteten, noch nicht veröffentlichten Release 1.8.13 (gemeinsames Release der Schritte 1.8.12 und 1.8.13). Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.13.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Sichtprüfungen und echte Buchabnahmen sind als offene Hinweise festgehalten und blockieren die Vorbereitung nicht. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Bausteine einfügen und bearbeiten (#792, Q162, Q163) | `apps/web/baustein-web.js`; `apps/web/tests/baustein.test.cjs` |
| Breite Abschnittsseite, Nachbarabsätze (#756, Q90, Q91) | `apps/web/abschnitt-breit-web.js`; `apps/web/tests/abschnitt-breit.test.cjs` (Blockfolge gegen die ausgelieferte UI-Laufzeit, 1100/1400/1600 px) |
| Markieren und Marker setzen (#756, Q92) | `apps/web/markieren-web.js`; `apps/web/tests/markieren.test.cjs` |
| Hinweisliste je Abschnitt, Format und Lesen (#1031, Q165) | `schemas/section-notes.schema.json`, `scripts/section_notes.py`; `tests/test_section_notes.py` |
| Hinweisliste in der Web-App (#1031, Q166) | `apps/web/hinweise-web.js`; `apps/web/tests/hinweise.test.cjs` (gegen Schema und `section_notes.resolve`) |
| Erinnerungs-Queue, Format und Wiedereinstieg (#1032, Q168) | `scripts/erinnerungen.py`; `tests/test_erinnerungen.py` |
| „Für später merken“ in der Web-App (#1032, Q167) | `apps/web/merkliste-web.js`; `apps/web/tests/merkliste.test.cjs` (Zeilenformat byte-gleich zu `erinnerungen.py`) |

## 1. Web-App: Bausteine und breite Abschnittsseite

Nur in einer ausdrücklich bereitgestellten Test-Bibliothek prüfen.

| Prüfung | Ergebnis |
|---|---|
| Baustein einfügen und wieder bearbeiten (Plugin mit `kind: blocks` eingeschaltet); Platzhalterkarte statt Vorschau | ⏳ |
| Ab 1400 px drei Spalten (Abschnitte, Text, Reiter); darunter und am Handy einspaltig wie bisher; „Nur Text“ blendet die Seitenspalten aus | ⏳ |
| Nachbarabsätze und Sprung von Marker oder Hinweis zur Stelle | ⏳ |

## 2. Web-App: Markieren, Bemerkungen, Merkliste

| Prüfung | Ergebnis |
|---|---|
| Marker setzen und Bemerkung an einer Textstelle; geänderter Text: Stelle wird als verändert bzw. verloren gezeigt, nie still neu befestigt | ⏳ |
| Bemerkung offline anlegen, später hochladen; zwei Geräte ohne Doppelung nach Kennung | ⏳ |
| „Für später merken“: genau ein Issue „Merkliste / Wiedereinstieg“; Token ohne Recht „Issues“ gibt eine Meldung statt stillem Fehler | ⏳ |

## 3. Chat: Wiedereinstieg

| Prüfung | Ergebnis |
|---|---|
| Wiedereinstieg zeigt offene Hinweise des Abschnitts und die Merkliste (nach Bibliothek, Buch, Abschnitt); ohne Lesezugriff „ungeprüft“ | ⏳ |

Die Änderungen wurden nur mit Testläufen, Stubs und Browsertests mit Testdaten geprüft, nicht an einem Gerät und in einer echten Bibliothek. Automatische Struktur- und Regressionstests ersetzen diese Prüfungen nicht. Bekannt: Der optionale Browsertest `editor-flow.html` schlägt schon auf `main` fehl.

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
