# Testplan v1.8.19

Prüfstand für den vorbereiteten Release 1.8.19. Dieser Plan erteilt keine Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.19.en.md).

Die automatischen Prüfungen stehen mit ihren Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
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
