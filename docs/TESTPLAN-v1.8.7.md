# Testplan v1.8.7

Handabnahme für das Release 1.8.7 (Zeitleiste, Bilder, Vor- und Nachspann, „Buch anlegen“, offene Pakete in der Web-App, Reihenkachel der Website). Die automatischen Tests laufen in `validate`. Hier stehen nur die Prüfungen, die ein Mensch macht. Sie sind **keine Voraussetzung** für die Veröffentlichung und blockieren nie; offene Punkte (⏳) werden nachgeholt. Die offenen Punkte von [Testplan v1.8.2](TESTPLAN-v1.8.2.md) bis [Testplan v1.8.6](TESTPLAN-v1.8.6.md) bleiben dort.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Lesende Ansichten der Web-App (#951, Q99 bis Q101)

| Prüfung | Ergebnis |
|---|---|
| Zeitleiste eines Buchs mit Chronologie (Daten als YAML-Datum und als Text): Reihenfolge, Zeitraum bei ungenauen Angaben, Spur je Figur, Kapitelband, Orte; hell, dunkel, Handy | ⏳ |
| Bilder eines Abschnitts mit `img-*.yml`: Liste, „im Text“, Sprung von der Abschnittsseite | ⏳ |
| Vor- und Nachspann: Liste in Buchreihenfolge, Teil mit Ziel, Manuskript, Markern, Freigaben und Glossarbegriffen | ⏳ |
| Alle drei Ansichten ändern nichts am Buch; die Knöpfe zum Ändern bleiben ausgegraut | ⏳ |

## 2. Buch anlegen (#951, Q102), schreibender Weg

Nur in einer Test-Bibliothek prüfen, danach den Branch löschen.

| Prüfung | Ergebnis |
|---|---|
| „Neues Buch“: Formular mit Vorgaben, Live-Prüfung vergebener Namen; Anlegen erzeugt `buch/<kurztitel>` mit genau einem Commit | ⏳ |
| „Neues Buch in dieser Serie“: zweiter Commit trägt den Band in `series.yml` ein; schlägt er fehl, bleibt das Buch und die Meldung nennt den fehlenden Eintrag | ⏳ |
| Das Buch steht im Regal als „im Aufbau“, nach „Bücherregal aktualisieren“ und „Neu laden“ mit dem Buch in `library.json` | ⏳ |
| Ohne Schreibrecht und im Einzelbuch-Repository lehnt die App ab und zeigt das Formular mit Fehlertext | ⏳ |

## 3. Offene Pakete (#985, Q109, Q110)

| Prüfung | Ergebnis |
|---|---|
| Buch mit mehreren Paketen aus Claude-Threads: Karte zeigt Gruppen mit Verfasser, Branch und Link; Leser sehen nur die Anzahl | ⏳ |
| „Übernehmen“ für ein fremdes Paket: erst nach dem zweiten Klick und nur bei sauberem Zustand, sonst „auf KI warten“ | ⏳ |
| Chat-Ansicht in der Textfassung nennt weitere offene Pakete (`--open-pulls`, Deutsch und Englisch); `library.json` trägt `open_pulls` | ⏳ |

## 4. Website (#971, Q106, Q107)

| Prüfung | Ergebnis |
|---|---|
| Reihenkachel im Regal einer echten Bibliothek: Querformat, Akkordeon zur Reihenkarte, „Mit Band 1 beginnen“, Filter, Anker; hell, dunkel, Handy (360 px) | ⏳ |
| Vorschaubild je Thema (neutral, klassisch, revier, modern, nacht) zeigt die Startseite mit Reihenkachel und Einzelbuch | ⏳ |

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
