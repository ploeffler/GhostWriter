# Testplan v1.8.20

Prüfstand für den vorbereiteten Release 1.8.20. Dieser Plan erteilt keine Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.20.en.md).

Die automatischen Prüfungen stehen mit ihren Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Verzeichnis ohne Verweise im Fließtext (#946, Q202) | `scripts/citations.py` (`notes_setting`, `text_without_notes`, `nocite` in `pandoc_args`), `scripts/build_edition.py`; `tests/test_citations.py`, `tests/test_citations_build.py` |
| Zitierstil `numeric` mit `[1]`, `[2]` (#1036, Q203) | `scripts/citations.py` (`style_setting`, `style_file`, `styled_copy`), `templates/csl/ieee.csl`; `tests/test_citations.py`, `tests/test_citations_build.py` |
| Gruppe „KI“ in den Einstellungen (#1112, Q199) | `apps/web/einstellungen-web.js`, `apps/web/tests/ki-gruppe.test.cjs`, `apps/web/tests/einstellungen.test.cjs` |

## 1. Quellen ohne Fußnoten (⏳)

1. Buch mit Quellen und Zitaten im Fließtext auf `sources.notes: none` stellen, EPUB, DOCX und PDF bauen.
2. Im Text stehen keine Verweise und keine Fußnoten; das Literaturverzeichnis führt die zitierten Werke.
3. Zurück auf `footnotes`: Der Satz ist wie vor 1.8.20.

## 2. Numerischer Zitierstil (⏳)

1. `sources.style: numeric` setzen, EPUB, DOCX und PDF bauen.
2. Im Text stehen `[1]`, `[2]` in Reihenfolge des ersten Vorkommens; das Verzeichnis ist nummeriert und in derselben Reihenfolge.
3. Interne Kennungen (`src-…`) stehen nicht im Buch, genaue Fundstellen bleiben erhalten.
4. Ohne die Einstellung: Fußnoten wie bisher.

## 3. Gruppe „KI“ in den Einstellungen (⏳)

1. Einstellungen öffnen: Die Gruppe „KI“ steht zwischen „Antworten“ und „Dieses Gerät“ und zeigt den Kurzstatus.
2. Lokaler Server: Adresse und Modellname eintragen, „Verbindung testen“ meldet bei laufendem Server Erfolg und die Zahl der Modelle, bei falscher Adresse nur einen Fehler.
3. KI-Anbieter ändern: Freigabefrage, danach genau ein Commit in `ghostwriter.yml`; ohne Schreibrecht bleibt der Knopf gesperrt.
4. Schlüssel speichern: Der Wert ist nach dem Neuladen der Seite in keinem Feld sichtbar, „Löschen“ entfernt ihn.

## 4. Offen im Meilenstein

- Formular für die Quellen-Einstellungen (Q205): nicht in 1.8.20 enthalten.
- Kapitelcode in der Fußzeile des Druckexports (Q209): nicht in 1.8.20 enthalten.
- Mini-Stufe für schwache Handys (#1110): wartet weiter auf den Probelauf.

---|---|
| Feed je Reihe mit Bandbezug (#1119, Q154) | `scripts/site_feeds.py` (`series_slug`, `series_feeds`, Bandbezug in `rss`), `scripts/build_site.py`; `tests/test_site_feeds.py` |
| Gemeinsame Historie, 30 Ereignisse je Reihe (#1119) | `scripts/site_feeds.py` (`events_for`, `state['series']`); `tests/test_site_feeds.py` |
| Verlinkung auf der Startseite (#1119) | `scripts/build_site.py` (`series_feed_links`); `tests/test_site_feeds.py` |

## 1. Reihenfeed an einer veröffentlichten Bibliothek (⏳)

1. Bibliothek mit mindestens zwei Reihen und je zwei Bänden veröffentlichen.
2. Startseite: unter dem Regal steht je Reihe ein RSS-Link; der Link öffnet den Feed der Reihe.
3. Einen Band der Reihe ändern: nur der Feed dieser Reihe und der Bibliotheksfeed zeigen die neue Meldung.
4. Meldung eines Bands der Reihe prüfen: sie trägt „Band <Nummer>: …“ und dieselbe Kennung wie im Bibliotheksfeed.
5. Eine Reihe ohne Änderung: ihr Feed bleibt gültig und leer.
6. Einzelband ohne Reihe: erscheint nur im Bibliotheksfeed.

## 2. Grenzen (⏳)

1. Ohne `--base-url` entstehen weder Bibliotheks- noch Serienfeeds.
2. Mehr als 30 Meldungen einer Reihe: der Feed zeigt die 30 jüngsten, die ältere Historie bleibt im Zustand.

## 3. Offen im Meilenstein

- Mini-Stufe für schwache Handys (#1110): wartet weiter auf den Probelauf.

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
