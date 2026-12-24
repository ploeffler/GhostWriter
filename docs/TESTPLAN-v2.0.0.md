# Testplan v2.0.0

Prüfstand für den Release 2.0.0. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v2.0.0.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Die Tests bilden die KI-Dienste nach; ein Lauf mit eigenem Schlüssel gehört in die Handprüfung. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.31](TESTPLAN-v1.9.31.md) und den Vorgängern bleiben offen. Die Schritte für Heartbeat, Offline-Geräte, A52s und die Chat-Clients stehen mit Belegfeldern in den [Handprotokollen 2.0.0](abnahme-2.0.md).

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Bildfreigabe (#1894)

| Prüfung | Ergebnis |
|---|---|
| Bild in der Web-App freigeben und zurücknehmen: Status in der Bilddatei und Eintrag im Freigabeprotokoll stimmen zum Chat | ⏳ |

## 2. Aktionen in der Web-App (#1873)

| Prüfung | Ergebnis |
|---|---|
| Anekdote in einen Abschnitt einbauen und Analyse-Ergebnis übernehmen: Änderungspaket entsteht erst nach Klick | ⏳ |
| Assistenten-Fragen im Buch-Einstieg beantworten und überspringen, Glossarvorschlag, Bild-Auftrag | ⏳ |
| `figurenbild.change` meldet ehrlich, dass die Änderung im Chat entsteht | ⏳ |

## 3. Figurengespräch (#431, #1624)

| Prüfung | Ergebnis |
|---|---|
| Gespräch in der Web-App: Figur und Stelle wählen, Ausbeute übernehmen nur per Klick, Sicherung als Änderungspaket, Spoilergrenze bleibt | ⏳ |
| „Wissen einschränken“ in der Steuerkarte speichern und im nächsten Gespräch prüfen | ⏳ |
| Gesprächsansicht in Claude, ChatGPT, Codex und Open WebUI (Protokoll 4 in `abnahme-2.0.md`) | ⏳ |

## 4. Sammelband und Ablauf (#1579, #1035)

| Prüfung | Ergebnis |
|---|---|
| Plugin `sammelband` in den Bibliothek-Einstellungen einschalten, im Bücherregal sehen, Auflage mit `source: edition` bauen | ⏳ |
| Nachprüfungsgruppe im Kapitel: „Für den Chat merken“ füllt nur die Merkliste, nichts wird ohne Klick erledigt | ⏳ |

## 5. Handprotokolle (#1545, #1358, #1110, #1366)

| Prüfung | Ergebnis |
|---|---|
| Heartbeat der Sandbox (Protokoll 1) | ⏳ |
| Offline-Arbeit auf echten Geräten (Protokoll 2) | ⏳ |
| Messung am Samsung A52s (Protokoll 3) | ⏳ |

## 6. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Doku, Bedienglossar de und en, Programmversion 2.0.0 auf der Website | ⏳ |

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
