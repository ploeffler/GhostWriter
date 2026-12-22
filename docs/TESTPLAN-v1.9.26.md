# Testplan v1.9.26

Prüfstand für den Release 1.9.26. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.26.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Die Handabnahme braucht eine echte Bibliothek mit drei Bänden einer Reihe. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.25](TESTPLAN-v1.9.25.md), [v1.9.24](TESTPLAN-v1.9.24.md), [v1.9.23](TESTPLAN-v1.9.23.md) und [v1.9.22](TESTPLAN-v1.9.22.md) bleiben dort. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Seitentitel der Bibliothek (#1790)

| Prüfung | Ergebnis |
|---|---|
| Reiter „Website“: Feld „Seitentitel“ füllen, speichern, Seite bauen – Überschrift und `site-status.json` nennen den Titel | ⏳ |
| Feld leeren: der Schlüssel `public.site_title` verschwindet, die Seite trägt den Namen des Repositorys | ⏳ |
| `python scripts/library.py site show` und das Chat-Menü „Website“ nennen denselben Titel mit seiner Herkunft | ⏳ |

## 2. Einzelbuch aus einer Reihe (#1792)

| Prüfung | Ergebnis |
|---|---|
| Bibliothek mit drei Bänden einer Reihe, einen in den Bucheinstellungen als „Im Regal als Einzelbuch zeigen“ markieren | ⏳ |
| Gebaute Seite: der Band steht als eigene Kachel, die Reihenkachel zählt nur die übrigen Bände, Pfadleiste und Reihen-Feed führen ihn nicht | ⏳ |
| Suche: Treffer aus dem Band erscheinen unter seinem eigenen Titel, nicht unter der Reihe | ⏳ |
| Bibliothek: der Band bleibt Band der Reihe (Bandnummer, Reihenfolge, Serienwissen) | ⏳ |
| Buch ohne Reihe: der Schalter fehlt, `library.py site set --standalone an` lehnt mit Hinweis ab und ändert nichts | ⏳ |

## 3. Seitenbau und RSS (#1791)

| Prüfung | Ergebnis |
|---|---|
| Feed-Leser finden den Feed über die Startseite und über eine Buchseite (Link je Seite mit richtigem Präfix) | ⏳ |
| Kein `${…}` im gelieferten HTML irgendeiner Seite | ⏳ |
| Ein absichtlich eingebauter Platzhalter im Text bricht den Bau mit Fehler ab, statt eine Seite zu veröffentlichen | ⏳ |

## 4. Web-App: Prüfungen und Hinweise (#1788, #1672, #1622)

| Prüfung | Ergebnis |
|---|---|
| `public.site_repo` mit Leerzeichen am Rand: Web-App und `library.py site show` melden dasselbe | ⏳ |
| Neue Fassung mit gleicher Version: der Hinweis heißt „Neue Fassung (Bau …)“, nicht „Neue Version“ | ⏳ |
| Wirklich neue Version: der Hinweis nennt die Versionsnummer | ⏳ |
| Kopflampe in allen fünf Zuständen (ok, Fehler, Warnung, beschäftigt, untätig) im hellen und im dunklen Design lesbar | ⏳ |

## 5. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Handy (<700 px): Reiter „Website“ mit Seitentitel-Feld und Spalte „Im Regal“ | ⏳ |
| Doku, Bedienglossar de und en, Programmversion 1.9.26 auf der Website | ⏳ |

---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
