# Testplan v1.9.24

Prüfstand für den Release 1.9.24. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.24.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. OpenAI, Google, eigene Server, OpenHands-Tags und Connectoren sind nur mit nachgebildeten Antworten geprüft; echte Läufe macht Peter mit eigenem Schlüssel, Okay und Tageslimit. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.23](TESTPLAN-v1.9.23.md) und [v1.9.22](TESTPLAN-v1.9.22.md) bleiben dort stehen. #1110, #1366, #1584 und #925 haben keine Zielversion und sind keine Blocker. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Schlüssel und Zustimmung

| Prüfung | Ergebnis |
|---|---|
| #1740: in „Wer arbeitet für mich?“ Google und OpenAI wählen, speichern, neu laden: Auswahl bleibt | ⏳ |
| #1732: Google-, Claude- und OpenAI-Schlüssel einmal eintragen: Übersicht und Lauf sehen denselben Schlüssel; löschen, neu laden: er taucht nicht wieder auf | ⏳ |
| #1743: Zustimmung der Bibliothek widerrufen, Analyse starten: klare Meldung, kein Aufruf an einen kostenpflichtigen Dienst; mit Zustimmung läuft der Auftrag | ⏳ |

## 2. OpenHands: Wecken und Tags

| Prüfung | Ergebnis |
|---|---|
| #1746: App starten, nur Git verbinden, kein Buch öffnen: pausierte Sandbox und Anker werden geweckt, der Anker liest das Repository neu ein | ⏳ |
| #1748, #1749: bei Fehler keine Dauerwiederholung (frühestens nach 60 s), die Lampe bleibt nicht auf „startet“ | ⏳ |
| #1751: ohne Buch zeigt der Gesundheitsblock „Buch öffnen“, kein rotes „Gestört“ | ⏳ |
| #1752: Cloud-Zustimmung der Bibliothek ohne geöffnetes Buch erteilen und widerrufen | ⏳ |
| #1734: in OpenHands die Konversationen des ersten echten Laufs ansehen: Tags auftrag, buch, rolle, release, verbindung, webapp stehen dran | ⏳ |

## 3. Dienstlinks und Buch-Baustein

| Prüfung | Ergebnis |
|---|---|
| #1747: im Reiter KI hat jeder Dienst funktionierende Links (Start, Schlüssel, Bedingungen, Datenschutz; OpenHands auch Kosten und Limits), in Übersicht, Verbindungsliste und „Wer arbeitet für mich?“ | ⏳ |
| #1753: Web-App, Buchseiten (Projektübersicht, Kapitel, Abschnitt, Figur): das Akkordeon zeigt keinen Chat; Claude-App unverändert | ⏳ |

## 4. Connectoren (mit Peters Schlüssel)

| Prüfung | Ergebnis |
|---|---|
| #1715: Reiter „Connectoren“: ohne Limit bleibt ein Connector aus, höchstens drei Zuweisungen, Token maskiert, Erlaubnisliste wirkt | ⏳ |
| #1715: „Prüfen“ ohne Modellaufruf; bei Tavily und Apify erscheint „nicht prüfbar“ (CORS), bei ElevenLabs ebenso (OAuth nötig) | ⏳ |
| Echte Läufe mit Connector: nicht Teil von 1.9.24, der Anschluss an Claude und OpenAI (#1716) folgt | — |

## 5. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Handy (<700 px): Reiter KI und Reiter Connectoren | ⏳ |
| Doku, Bedienglossar de und en, Programmversion 1.9.24 auf der Website | ⏳ |

---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
