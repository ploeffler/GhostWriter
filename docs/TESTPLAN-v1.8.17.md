# Testplan v1.8.17

Prüfstand für den vorbereiteten Release 1.8.17. Dieser Plan erteilt keine Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.17.en.md).

Die automatischen Prüfungen stehen mit ihren Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Stilwerte im PDF anwenden (#1114, Q147) | `scripts/pdf_styles.py` (`apply`, `style_tex`), `scripts/build_edition.py` (Format-Loop, `layout.tex`); `tests/test_pdf_styles.py` inkl. echtem XeLaTeX-Lauf |
| Plugin `pdf-gestaltung` mit zwei Stilen (#1114) | `ghostwriter-plugins` PR #16: `plugin.yml`, `styles/klassisch.yml`, `styles/modern.yml`; `plugins.py check` |
| Stilwahl in Chat und Web (#1115, Q148) | `scripts/pdf_styles.py` (`catalog`, `selection`, `select`, `unselect`), `apps/web/pdfstil-web.js`, `apps/shared/s06-darstellung.js`; `tests/test_pdf_styles.py`, `apps/web/tests/pdfstil.test.cjs` |

## 1. Stil im PDF (⏳)

Nur in einer ausdrücklich bereitgestellten Test-Bibliothek prüfen.

1. `python3 scripts/pdf_styles.py <buch> --list` zeigt `klassisch` und `modern`.
2. `--style modern` wählen, Probedruck erzeugen: Schrift, Ränder, Kopfzeile und Seitenzahlen folgen dem Stil.
3. Druck-PDF prüfen: ein Bildschirmhintergrund erscheint dort nicht, wenn keine Druckvariante gesetzt ist.
4. Eigenen Wert in `plugins/pdf-gestaltung/style.yml` (z. B. `values.font: sans`) eintragen, Stil wechseln: der Wert bleibt.
5. `--off`: die Wahl ist entfernt, die Werte erben wieder von Bibliothek und Serie.

## 2. Wahl in der Web-App (⏳)

1. Projektübersicht: Karte **PDF-Stil** zeigt den Stil und seine Herkunft.
2. Stil wählen: Änderung landet als Änderungspaket (PR) in `plugins/pdf-gestaltung/style.yml`, nicht in `ghostwriter.yml`.
3. „Wieder erben“ entfernt nur den Pin; eigene Werte bleiben in der Datei.
4. Plugin im Chat ausschalten und die Ansicht neu öffnen: klare Meldung statt leerer Auswahl.

## 3. Offen im Meilenstein

- Mini-Stufe für schwache Handys (#1110): erst nach dem Probelauf auf einem schwachen Gerät.
- RSS Stufe 1 und 2 (#1028): für 1.8.18 und 1.8.19 geplant, nicht Teil dieses Releases.

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
