# Testplan v1.8.11

Prüfstand für den vorbereiteten, noch nicht veröffentlichten Release 1.8.11. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.11.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Sichtprüfungen und echte Buchabnahmen sind als offene Hinweise festgehalten und blockieren die Vorbereitung nicht. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Vor- und Nachspann anlegen und speichern (#951, Q121) | `apps/web/matter-bearbeiten-web.js`; `apps/web/tests/matter-bearbeiten.test.cjs` (Ergebnis gegen `scripts/matter.py add`) |
| Glossar im Browser (#951, Q122) | `apps/web/matter-glossar-web.js`; `apps/web/tests/matter-glossar.test.cjs`, `matter.test.cjs` |
| Sammelband bearbeiten (#951, Q123) | `apps/web/serie-sammelband-web.js`; `apps/web/tests/serie-sammelband.test.cjs` |
| Gesperrte Modelle ausblenden (#944, Q128) | `apps/web/modelle-web.js`; `apps/web/tests/modelle.test.cjs` |
| Kapitel-Untertitel (#911, Q129) | `schemas/ghostwriter.schema.json`, `scripts/assemble.py`, `scripts/build_site.py` und zugehörige Tests |
| Schriftgröße des Abschnittstexts (#998, Q132) | `typesetting.section_font_size`, `section_bold`; Satztests PDF, DOCX, EPUB |
| Serienuntertitel in der Website-Vorlage (#1015, Q133) | `templates/site/series-tile.html`, `scripts/build_site.py`; Website-Tests |
| Sichtbarkeit je Kapitel und Abschnitt (#1005, Q135) | `public` an Kapiteln und Abschnitten; Website- und Suchtests |

## 1. Web-App: Vor- und Nachspann, Glossar, Sammelband

Nur in einer ausdrücklich bereitgestellten Test-Bibliothek prüfen.

| Prüfung | Ergebnis |
|---|---|
| Teil anlegen und speichern: Datei in `matter/`, Eintrag in `front_matter`/`back_matter`, Titeländerung im selben Commit, `approvals` unberührt | ⏳ |
| Glossar: Begriff ändern, aus der Serie übernehmen, in die Serie übernehmen (Standard-Branch der Serie) | ⏳ |
| Sammelband bearbeiten: Bände, Teile, ISBN; Änderung setzt die Freigabe zurück | ⏳ |
| „Modell im Browser“ am Handy: gesperrte Modelle ausgeblendet, Hinweiszeile und Umschalter | ⏳ |

## 2. Buchsatz und Website

| Prüfung | Ergebnis |
|---|---|
| Kapitel-Untertitel erscheint im Satz (PDF, EPUB, DOCX) und auf der Website | ⏳ |
| Größere Schrift und Fettdruck für den Abschnittstext in PDF, DOCX und EPUB | ⏳ |
| Serienkachel mit und ohne Untertitel; eigene Vorlage hat Vorrang | ⏳ |
| `public: false` an Kapitel oder Abschnitt verbirgt, `public: true` zeigt als Entwurf; Suche folgt | ⏳ |

Die Änderungen wurden nur mit Testläufen und Stubs geprüft, nicht an einem Gerät und in einer echten Bibliothek. Automatische Struktur- und Regressionstests ersetzen diese Prüfungen nicht. Aufträge mit Meilenstein v1.8.12 und später sind nicht Teil dieses Plans.

---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
