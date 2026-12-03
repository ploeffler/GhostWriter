# Testplan v1.8.6

Handabnahme für das Release 1.8.6 (Gesprächssicherungen in der Übersicht, Serienansicht, „Neu laden“, Inventar der Web-App). Die automatischen Tests laufen in `validate`. Hier stehen nur die Prüfungen, die ein Mensch macht. Sie sind **keine Voraussetzung** für die Veröffentlichung und blockieren nie; offene Punkte (⏳) werden nachgeholt. Die offenen Punkte von [Testplan v1.8.2](TESTPLAN-v1.8.2.md) bis [Testplan v1.8.5](TESTPLAN-v1.8.5.md) bleiben dort.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Offene Gesprächssicherungen (#968, Q95, Q104)

| Prüfung | Ergebnis |
|---|---|
| Ein Buch mit offenem Branch `ghostwriter/chat/…` und PR auf den Buch-Branch: die Projektübersicht der Web-App zeigt den Hinweis wie bei offenen Änderungen | ⏳ |
| Dasselbe in der Chat-Ansicht (Widget und `--text`, Deutsch und Englisch) | ⏳ |
| Ohne offene Gesprächssicherung erscheint kein Hinweis; bei einem Lesefehler bleibt er verborgen | ⏳ |

## 2. Web-App (#951, #954, #955, #966, #967)

| Prüfung | Ergebnis |
|---|---|
| Serienansicht eines Buchs mit Serie: Widget `serie`, Brotkrumen mit Serie | ⏳ |
| Bücherregal „Neu laden“: Regal aktualisiert, ohne Netz Meldung mit Stand-Zeitpunkt, die Outbox bleibt | ⏳ |
| Karte „Hinweisdurchsicht“ steht oben in der Projektübersicht; beantwortete Einträge lassen sich zurücknehmen | ⏳ |
| Knöpfe Gesamtsicherung, Update und „Auflage öffnen“ verhalten sich wie im Inventar beschrieben | ⏳ |

## 3. Website-Themen (#969)

| Prüfung | Ergebnis |
|---|---|
| Vorschaubild je Thema (neutral, klassisch, revier, modern, nacht) sieht der Seite entsprechend aus | ⏳ |

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
