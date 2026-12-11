# Testplan v1.8.18

Prüfstand für den vorbereiteten Release 1.8.18. Dieser Plan erteilt keine Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.18.en.md).

Die automatischen Prüfungen stehen mit ihren Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Feed meldet Änderungen, nicht Bücher (#1117, Q153) | `scripts/site_feeds.py` (`snapshot`, `events_for`), `scripts/build_site.py` (`build_feed`); `tests/test_site_feeds.py` |
| Höchstens 30 Meldungen, Bündelung, A→B→A (#1117) | `scripts/site_feeds.py` (`MAX`, `event_id`, `load_state`); `tests/test_site_feeds.py` |
| Absolute Links, Autodiscovery, Änderungsverlauf (#1117) | `scripts/site_feeds.py` (`rss`, `history_html`), `templates/site/base.html` (`$feed`); `tests/test_site_feeds.py` |
| Zustandsübernahme nur vom veröffentlichten Stand (#1117) | `scripts/build_site.py` (`--feed-state`, `--feed-state-url`), `.github/workflows/site.yml`; `tests/test_site_feeds.py` |

## 1. Feed an einer veröffentlichten Bibliothek (⏳)

1. Seite mit `public.site: true` veröffentlichen; `rss.xml`, `aenderungen.html` und `feed-state.json` liegen danach in der Seite.
2. Einen Abschnitt ändern und veröffentlichen: genau eine neue Meldung im Feed und im Verlauf.
3. Nichts ändern und erneut veröffentlichen: keine neue Meldung, gleiche Datumswerte.
4. Einen Abschnitt auf `public: false` setzen: er verschwindet aus dem nächsten Stand, ohne eigene Meldung über den verborgenen Text.
5. Änderung zurücknehmen (A→B→A): keine dritte Meldung.
6. Feed-Reader: Einträge erscheinen mit Datum und Link zur Buchseite.

## 2. Offline und ohne Adresse (⏳)

1. `python3 scripts/build_site.py . -o _site --base-url https://… --feed-state vorher.json` schreibt Feed und Verlauf ohne Netz.
2. Ohne `--base-url` entsteht kein Feed und kein Autodiscovery-Eintrag.
3. Nicht erreichbare `--feed-state-url`: der Bau läuft durch und gilt als Erstlauf.

## 3. Offen im Meilenstein

- Serienfeeds mit Bandbezug (Stufe 2, #1028): 1.8.19.

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
