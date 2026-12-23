# Testplan v1.9.29

Prüfstand für den Release 1.9.29. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.29.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.28](TESTPLAN-v1.9.28.md) bleiben offen.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Chat-Knöpfe (#951)

| Prüfung | Ergebnis |
|---|---|
| Buch, Kapitel und Abschnitt zeigen keine ausgegrauten Chat-Knöpfe; Schalter „Chat-Funktionen anzeigen“ an: sie sind wieder da, ausgegraut mit Grund; Rollen-Sperren unverändert | ⏳ |

## 2. Recherche über Connectoren (#1717)

| Prüfung | Ergebnis |
|---|---|
| Recherche über eine Verbindung mit Connector: Fund als Hinweis, Beleg nur als gespeicherter Volltext mit Herkunft „Connector“; Zitat ohne Fundstelle wird zurückgewiesen; GitHub-Action bleibt als Ersatz | ⏳ |

## 3. Sammelband und Stammbaum (#1579, #645, #1500)

| Prüfung | Ergebnis |
|---|---|
| Sammelband mit zwei Büchern (z. B. YAWA): Korrektur im Quellbuch erscheint, kaputter Verweis wird gemeldet | ⏳ |
| Beispielbuch mit Eltern, Kindern, Ehe und Freundschaft: Stammbaum und Beziehungsnetz als SVG und Abbildung, unsichere Angaben gestrichelt | ⏳ |

## 4. Nachspann-Plugins (#1825, #28, #29, #30)

| Prüfung | Ergebnis |
|---|---|
| Index, Bildnachweis und Autor und Werk am Buchende in PDF, EPUB und DOCX; Index mit Seitenzahlen im PDF, Links im EPUB; bestehende Bücher unverändert gültig | ⏳ |

## 5. Labels und externer KI-Dialog (#1828, #794)

| Prüfung | Ergebnis |
|---|---|
| Pull Request mit zwei Modellen trägt beide `ki:`-Labels und das `ki-art:`-Label | ⏳ |
| Auftrag und Rückgabe des externen KI-Dialogs als Beispiel durchgespielt | ⏳ |

## 6. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Doku, Bedienglossar de und en, Programmversion 1.9.29 auf der Website | ⏳ |

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
