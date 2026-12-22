# Testplan v1.9.26

Prüfstand für den Release 1.9.26. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.26.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.25](TESTPLAN-v1.9.25.md), [v1.9.24](TESTPLAN-v1.9.24.md), [v1.9.23](TESTPLAN-v1.9.23.md) und [v1.9.22](TESTPLAN-v1.9.22.md) bleiben dort. #1110, #1366, #1584 und #925 haben keine Zielversion und sind keine Blocker. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Seitentitel (#1790)

| Prüfung | Ergebnis |
|---|---|
| Bibliothek-Einstellungen › Website: Feld „Seitentitel“ ändern, als Änderungspaket speichern; Kommentare in `ghostwriter.yml` bleiben | ⏳ |
| Leerer Seitentitel: die Seite zeigt den Namen des Repositorys; `python scripts/library.py site show` und `site-status.json` nennen den wirksamen Titel | ⏳ |
| Chat-Menü „Website“ nennt denselben Titel; `site set --site-title` ohne `--write` zeigt nur die Vorschau | ⏳ |
| Echte Seite bauen (Aufgeschrieben-Seite): Titel erscheint im Kopf jeder Seite und im Browser-Tab | ⏳ |

## 2. Einzelbuch im Regal (#1792)

| Prüfung | Ergebnis |
|---|---|
| Bucheinstellungen › „Im Regal als Einzelbuch zeigen“ erscheint nur bei einem Buch in einer Reihe; die Regal-Übersicht zeigt „Einzelbuch“ | ⏳ |
| Reihe mit drei Bänden, einer als Einzelbuch: eigene Kachel im Regal und in der Suche, nicht in Reihenkachel, Pfadleiste und Reihen-Feeds; die übrigen Bände bleiben Reihe | ⏳ |
| Bleibt nur ein Band in der Reihe, zeigt das Regal wie bisher die Reihenkachel | ⏳ |
| `library.py` und Chat-Menü setzen und lesen `public.standalone`; ein Buch ohne Reihe wird mit Hinweis abgelehnt | ⏳ |

## 3. Seitenbau und Prüfer (#1791, #1788)

| Prüfung | Ergebnis |
|---|---|
| Gebaute Seite: der RSS-Link steht auf Startseite, Buchseite und Unterseiten ohne `${` | ⏳ |
| `site_repo` mit Leerzeichen am Rand: Karte im Web und `library.py site show` melden denselben Grund | ⏳ |

## 4. Web-App ohne Buch, Hinweis und Lampen (#1748, #1749, #1751, #1752, #1672, #1622)

| Prüfung | Ergebnis |
|---|---|
| Ohne geöffnetes Buch: Sandbox-Anzeige, Zahnrad-Lampe, Gesundheitsblock zeigt „Buch öffnen“, Cloud-Zustimmung der Bibliothek lässt sich erteilen | ⏳ |
| Fehler beim automatischen Verbinden wiederholen sich nicht bei jedem Zeichnen; nach gescheitertem Fortsetzen springt die Kopfzeile zurück | ⏳ |
| Nach dem Veröffentlichen: „Neue Version verfügbar“ nennt die Version nur, wenn sie abweicht | ⏳ |
| Warn- und Fehlerlampe im Standard-Design in hell und dunkel gut erkennbar | ⏳ |

## 5. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Handy (<700 px): Reiter „Website“ und Bucheinstellungen | ⏳ |
| Doku, Bedienglossar de und en, Programmversion 1.9.26 auf der Website | ⏳ |

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
