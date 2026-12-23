# Testplan v1.9.27

Prüfstand für den Release 1.9.27. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.27.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.26](TESTPLAN-v1.9.26.md), [v1.9.25](TESTPLAN-v1.9.25.md), [v1.9.24](TESTPLAN-v1.9.24.md), [v1.9.23](TESTPLAN-v1.9.23.md) und [v1.9.22](TESTPLAN-v1.9.22.md) bleiben dort. #1110, #1366, #1584 und #925 haben keine Zielversion und sind keine Blocker. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Leseansicht (#1034)

| Prüfung | Ergebnis |
|---|---|
| Kapitel mit mehreren Abschnitten und Bildern: „Kapitel lesen“ zeigt alles in Buchreihenfolge als ein Dokument, Fassung und Commit stehen im Kopf; am Handy und am Rechner | ⏳ |
| „Abschnitt lesen“ zeigt nur diesen Abschnitt; fehlender Abschnitt oder fehlendes Bild wird benannt, der Rest bleibt lesbar | ⏳ |

## 2. Kopfzeile (#1800)

| Prüfung | Ergebnis |
|---|---|
| Kopfzeile im dunklen Standard-Design: die Zustandswörter sind gut lesbar | ⏳ |

## 3. Jahre vor Christus (#1204)

| Prüfung | Ergebnis |
|---|---|
| Buch mit Jahren v. Chr. (orange-penguin): `chronology.py check` meldet datierte Einträge nicht mehr „ohne Datum“, Sortierung und Achse stimmen, kein Jahr 0 | ⏳ |

## 4. Überschriften ohne Nummer (#1400)

| Prüfung | Ergebnis |
|---|---|
| Buch mit `typesetting.number_headings: false`: Website, Inhaltsverzeichnis und PDF-Auflage zeigen keine Nummern; mit Vorgabe unverändert | ⏳ |

## 5. Repository-Abgleich (#1820)

| Prüfung | Ergebnis |
|---|---|
| Neuer Commit von anderer Stelle, dann in OpenHands nach dem aktuellen Stand fragen: der Ordner steht auf diesem Commit; Meldung in Alltagssprache | ⏳ |
| Gespräch direkt in OpenHands und Claude Code: der Abgleich läuft vor der ersten Antwort | ⏳ |

## 6. KI-Anbieter B1/B2 (#1712, #1713)

| Prüfung | Ergebnis |
|---|---|
| Echter Lauf mit OpenAI und mit Google mit eigenem Schlüssel: Antwort, Abbruch, Fehlermeldung ohne Schlüssel | ⏳ |

## 7. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Doku, Bedienglossar de und en, Programmversion 1.9.27 auf der Website | ⏳ |

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
