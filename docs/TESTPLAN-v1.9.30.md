# Testplan v1.9.30

Prüfstand für den Release 1.9.30. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.30.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Die Tests bilden die KI-Dienste nach; ein Lauf mit eigenem Schlüssel gehört in die Handprüfung. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.29](TESTPLAN-v1.9.29.md) bleiben offen.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Schlüsselabfrage und Analyse (#1868, #1869)

| Prüfung | Ergebnis |
|---|---|
| Schlüssel für Claude, OpenAI und Google in den Einstellungen eintragen: „Gleich jetzt“ nennt den Dienst als bereit; Löschen entfernt ihn überall | ⏳ |
| „Analyse starten“ nur mit Claude eingerichtet: keine Anfrage, Klartext nennt den Grund; mit OpenHands unverändert | ⏳ |

## 2. Sofort-Wege, Chat und Kapitel (#1870)

| Prüfung | Ergebnis |
|---|---|
| KI-Entwurf, Recherche ohne Internet, Figuren vorschlagen und Rückfrage der Hinweisdurchsicht mit einem direkten Dienst bis zum Vorschlag | ⏳ |
| Abschnitts-Chat und Figurengespräch mit einem direkten Dienst; ohne Dienst nennt die App Grund und Weg | ⏳ |
| Beschreibung und Klappentext ohne OpenHands-Schlüssel; Kapitelüberarbeitung liefert Vorschläge und schreibt erst nach „Übernehmen“ | ⏳ |

## 3. Prüfungen direkt (#1871)

| Prüfung | Ergebnis |
|---|---|
| Strukturlektorat, Schlusskorrektur, Buchgedächtnis, Qualitätsprüfung und Sprachlektorat je Abschnitt und Kapitel: Bericht, Prüfeintrag, Manuskript unverändert | ⏳ |
| Widersprüche nennen die Grenze; Faktencheck startet die Recherche über GitHub | ⏳ |

## 4. Bibliotheksweite Plugins (#1579, Stufe 1)

| Prüfung | Ergebnis |
|---|---|
| `plugins: {sammelband: {enabled: true}}` in `assistant.yml` einer Bibliothek; `python3 scripts/plugins.py library` zeigt „eingeschaltet“, bei zu alter Kernversion „fehlerhaft“ | ⏳ |

## 5. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Doku, Bedienglossar de und en, Programmversion 1.9.30 auf der Website | ⏳ |

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
