# Testplan v1.8.14

Prüfstand für den vorbereiteten, noch nicht veröffentlichten Release 1.8.14. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.14.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Sichtprüfungen und echte Buchabnahmen sind als offene Hinweise festgehalten und blockieren die Vorbereitung nicht. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Figuren in der Abschnittsansicht (#1049, Q159) | `apps/shared/s05-daten-vorlagen.js`, `apps/shared/s09-schreiben.js`, `apps/web/abschnitt-breit-web.js`; `apps/web/tests/figuren-abschnitt.test.cjs` |
| Reiterspalte einklappbar, Spaltenbreiten ziehbar (#1050, Q176) | `apps/web/abschnitt-breit-web.js`, `apps/web/web.css`; `apps/web/tests/abschnitt-breit-flow.html` |
| Gesamtsicherung und Update in den Einstellungen (#1056, Q177) | `apps/web/einstellungen-web.js`, `apps/web/runs-web.js`; `apps/web/tests/runs.test.cjs` |
| Bucheinstellungen und Ausgabeoptionen (#1059, Q175) | `apps/web/projekt-einstellungen-web.js`; `apps/web/tests/projekt-einstellungen.test.cjs` |
| Bevollmächtigen schneller, Bücherbaum nach Serien (#1055, #1058, Q174) | `apps/web/bevollmaechtigung-web.js`; `apps/web/tests/bevollmaechtigung-schnell.test.cjs` |

## 1. Web-App: Abschnittsseite

Nur in einer ausdrücklich bereitgestellten Test-Bibliothek prüfen.

| Prüfung | Ergebnis |
|---|---|
| Figuren eines Abschnitts anzeigen, Auswahl ändern und speichern (`characters:` im Abschnittskopf); Knopf neben der Figur öffnet die Figurenseite | ⏳ |
| Reiterspalte einklappen und wieder öffnen; Zustand bleibt nach Neuladen erhalten | ⏳ |
| Spaltenbreiten mit Maus, Pfeiltasten und Doppelklick ändern (Grenzen 160–360 und 260–520 px) | ⏳ |

## 2. Web-App: Einstellungen und Bevollmächtigen

| Prüfung | Ergebnis |
|---|---|
| Gruppe „Repository“ in den Einstellungen: Gesamtsicherung und „GhostWriter aktualisieren“ starten; „Ausgabe und Läufe“ verweist dorthin | ⏳ |
| Bucheinstellungen und Ausgabeoptionen öffnen, ändern, speichern: nur geänderte Felder in `ghostwriter.yml`, Kommentare bleiben, Rückseitentexte in `cover/rueckseite.md` | ⏳ |
| Bevollmächtigen für viele Bücher: Reviews erst schreiben, dann gesammelt prüfen; Bücherbaum nach Serien mit Ordner-Haken und Filter | ⏳ |

Die Änderungen wurden nur mit Testläufen, Stubs und Browsertests mit Testdaten geprüft, nicht an einem Gerät und in einer echten Bibliothek. Die Handprüfung der Bucheinstellungen an einem echten Buch steht aus. Acht übrige `project.*`-Aktionen stehen auf Zielversion 1.8.15. Bekannt: Der optionale Browsertest `editor-flow.html` ist rot wegen #1048, unabhängig von diesem Release.

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
