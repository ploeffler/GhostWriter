# Testplan v1.8.16

Prüfstand für den vorbereiteten Release 1.8.16. Dieser Plan erteilt keine Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.16.en.md).

Die automatischen Prüfungen stehen mit ihren Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Abschnitt speichern führt überschneidungsfreie Änderungen zusammen (#932, Q195) | `apps/shared/s09-schreiben.js`, `apps/shared/s08-aktionen.js`; `apps/web/tests/speichern.test.cjs` |
| Modell bei kleiner GPU-Puffergröße sperren (#937, Q196) | `apps/web/modelle-web.js`, `apps/web/modelle.json`; `apps/web/tests/modelle.test.cjs` |
| Antwortstil vor dem Senden prüfen (#921, Q198) | `AGENTS.md`, `CLAUDE.md`, `scripts/assistant.py`, `apps/web/antworten-web.js`, Skill `ghostwriter-kurz-und-klar`; `tests/test_assistant.py`, `tests/test_app_web.py` |

## 1. Abschnitt speichern (#932)

Nur in einer ausdrücklich bereitgestellten Test-Bibliothek prüfen.

| Prüfung | Stand |
|---|---|
| Zwei Stellen ändern denselben Abschnitt an verschiedenen Stellen; Speichern führt beide Änderungen zusammen. | ⏳ |
| Zwei Stellen ändern dieselbe Zeile; Speichern bricht mit Hinweis ab. | ⏳ |

## 2. Modell im Browser (#937)

| Prüfung | Stand |
|---|---|
| Gerät mit kleiner GPU-Puffergröße (Samsung A52s): Qwen2.5 0.5B wird nicht vorgeschlagen, der Grund nennt die Puffergröße. | ⏳ |
| Rechner mit großer Puffergröße: Qwen2.5 0.5B bleibt herunterladbar. | ⏳ |
| Diagnose zeigt die Puffergröße (`maxBufferSize`). | ⏳ |

## 3. Antwortstil (#921)

| Prüfung | Stand |
|---|---|
| Im Chat kommt die Antwort im Stil „Kurz und klar“: Ergebnis zuerst, höchstens fünf Punkte, eine Frage. | ⏳ |
| Werkzeugausgaben und Sammelaufträge erscheinen als Ergebniszeile, nicht als rohe Ausgabe. | ⏳ |

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
