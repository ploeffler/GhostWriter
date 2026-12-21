# Testplan v1.9.23

Prüfstand für den Release 1.9.23. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.23.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. OpenAI, Google und eigene Server sind nur mit nachgebildeten Antworten geprüft; echte Läufe macht Peter mit eigenem Schlüssel und Tageslimit. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.22](TESTPLAN-v1.9.22.md) bleiben dort stehen. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Begriffe und Verbindungsliste

| Prüfung | Ergebnis |
|---|---|
| #1708: Reiter und Meldungen sagen „Verbindung“; „Ausführer“ nur in der Darstellung „erweitert“ | ⏳ |
| #1709: bestehende Bibliothek öffnen: Einstellungen unverändert, bisheriger Hauptzugang auf Position 1, nichts wird geschrieben | ⏳ |
| #1709: zwei OpenAI-kompatible Verbindungen anlegen, umsortieren, eine löschen, speichern | ⏳ |
| #1710: Übersicht im Reiter KI: ohne Schlüssel „nicht eingerichtet“, falscher Schlüssel „Fehler“ im Klartext, gültiger „ok“; „Alle prüfen“ | ⏳ |

## 2. Neue Ausführer (mit Peters Schlüssel)

| Prüfung | Ergebnis |
|---|---|
| #1712: OpenAI: „Prüfen“ kostenlos, ein Chat-Lauf mit Tageslimit | ⏳ |
| #1713: Google Gemini: „Prüfen“ kostenlos, ein Chat-Lauf mit Tageslimit | ⏳ |
| #1714: eigener Server (Ollama oder Open WebUI): „Prüfen“, ein Lauf; falsche Adresse nennt die Ursache im Klartext | ⏳ |

## 3. Limits und Rückfall

| Prüfung | Ergebnis |
|---|---|
| #1711: kostenpflichtige Verbindung ohne Limit startet nicht und nennt den Weg (Einstellungen › KI); gilt auch für OpenHands | ⏳ |
| #1711: Limit erreicht → Lauf geht an die nächste Position, die Meldung nennt die übernehmende Verbindung | ⏳ |
| #1711: Übersicht zeigt „Nutzung heute“ und am nächsten Tag wieder null | ⏳ |

## 4. Seiten-Repo und Abschluss

| Prüfung | Ergebnis |
|---|---|
| #925: Website-Lauf mit Seiten-Repo: Pages-Hinweis, Abruf der veröffentlichten Seite, keine Links ins private Repo (Konto) | ⏳ |
| Handy (<700 px): Reiter KI mit Übersicht und Verbindungsliste | ⏳ |
| Doku, Bedienglossar de und en, Programmversion 1.9.23 auf der Website | ⏳ |


---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
