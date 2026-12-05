# Testplan v1.8.9

Prüfstand für den vorbereiteten, noch nicht veröffentlichten Release 1.8.9. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.8.9.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene manuelle Nachprüfungen, keine behaupteten Abnahmen. Sichtprüfungen und echte Buchabnahmen sind als offene Hinweise festgehalten und blockieren die Vorbereitung nicht. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## Fachlicher Abgleich mit den Quellen

| Änderung | Geprüfte Implementierung und Regression |
|---|---|
| Mehrere Konten (#964, Q117) | `apps/web/konten-web.js`, `snap-web.js`, `outbox-web.js`, `ports-web.js`; Tests unter `apps/web/tests/` mit Stubs: Kontenliste, Wechsel, Offline-Bestand und Outbox je Konto, Entfernen, Altbestand |
| Zum Eigentümer-Konto wechseln (#964, Q118) | `apps/web/bevollmaechtigung-web.js`: Knopf nur bei gespeichertem Eigentümer-Konto |
| Bevollmächtigungen (#983, Q127; #1019, Q139) | `apps/web/bevollmaechtigung-web.js`; `apps/web/tests/`: Schreibweise des Repository-Namens, vorhandene `buch/`-Branches vor „Bücherregal aktualisieren“, Meldung nennt fehlende Branches |
| Serie anlegen und bearbeiten (#951, Q119) | `apps/web/serie-bearbeiten-web.js`, Widget `serie-bearbeiten`; Tests: ID aus Titel, Dubletten, Einzelbuch-Repository |
| Bände der Serie (#951, Q120) | `apps/web/serie-baende-web.js`; Tests: Hinzufügen, Entfernen, Reihenfolge, ein Buch nur in einer Serie |
| Serien ohne Rückfrage (#997, Q124) | `scripts/assistant.py`, `settings_overview.py`, `schemas/assistant.schema.json`; `tests/test_assistant.py`, `tests/test_settings_overview.py` |
| Buchlizenz in der Fußzeile (#1001, Q141) | `scripts/build_site.py`; `tests/test_build_site.py` |
| `public.content: draft` (#1005, Q134) | `scripts/build_site.py`, Schema, Datenmodell; `tests/test_build_site.py` |
| Emoji im PDF (#926, Q130) | `scripts/build_edition.py` (`strip_pdf_emoji`); `tests/test_output_options.py` (`PdfEmojiTest`) |
| `site.yml` nach Löschen (#927, Q131) | `.github/workflows/library.yml`; `tests/test_workflow_triggers.py` |
| Doku-Prüfung Plugins (#1018, Q140) | `scripts/check_docs.py`; `tests/test_check_docs.py` |

## 1. Web-App: Konten

| Prüfung | Ergebnis |
|---|---|
| Mit Token A anmelden, über „Konto hinzufügen“ Token B eintragen: beide stehen unter „Konten auf diesem Gerät“, die Kopfzeile zeigt das aktive Konto, kein Token ist sichtbar | ⏳ |
| „Wechseln“ ohne Abmelden: Regal und Buch laden mit dem neuen Konto; Offline-Bestand und wartende Änderungen des anderen Kontos bleiben erhalten | ⏳ |
| Änderung unter A offline speichern, zu B wechseln: kein Upload und keine Einblendung als B; zurück zu A hochladen | ⏳ |
| Wechsel während eines Uploads wird abgelehnt | ⏳ |
| „Entfernen“ des aktiven und eines inaktiven Kontos: Token und Offline-Bestand weg, wartende Änderungen bleiben | ⏳ |
| Gerät aus einer älteren Fassung mit Offline-Bestand: der Bestand gehört dem ersten Konto, ein zweites Konto sieht ihn nicht | ⏳ |
| Bevollmächtigungen: „Zum Eigentümer-Konto wechseln“ bei gespeichertem Eigentümer-Konto; ohne dieses Konto kein Knopf | ⏳ |

## 2. Web-App: Serien und Bevollmächtigungen

Nur in einer ausdrücklich bereitgestellten Test-Bibliothek prüfen.

| Prüfung | Ergebnis |
|---|---|
| „Neue Serie“ legt `series/<ser-id>/series.yml` auf dem Standard-Branch mit einem Commit an; doppelter Titel wird abgelehnt; im Einzelbuch-Repository erscheint der Umwandlungshinweis | ⏳ |
| „Bearbeiten“ ändert Titel, Untertitel, Art, Beschreibung, ISSN; die ID bleibt | ⏳ |
| „Band hinzufügen“ bietet nur Bücher ohne Serie; „Entfernen“ lässt das Buch unverändert; „Reihenfolge speichern“ ändert nur die Reihenfolge | ⏳ |
| Review mit abweichender Groß-/Kleinschreibung des Repository-Namens wird erkannt; Buch-Branch vor „Bücherregal aktualisieren“ wählbar, fehlende Branches werden genannt | ⏳ |
| Chat: `Serien ohne Rückfrage an` legt eine Serie ohne zweite Rückfrage an, `… aus` stellt sie wieder her | ⏳ |

## 3. Website, PDF und Workflow

| Prüfung | Ergebnis |
|---|---|
| `public.license` im Buch: Text in der Fußzeile von Buchseite und Leseseite; Regal und Suche mit Bibliothekslizenz | ⏳ |
| `public.content: draft`: Abschnitte mit Text erscheinen, unfertige mit „Entwurf“ (Buchseite, Inhaltsverzeichnis, Leseseite); Suche findet sie; Downloads und Auflagen unverändert; ohne Angabe nur abgeschlossene | ⏳ |
| Buch-Branch einer Test-Bibliothek löschen: `library.yml` startet `site.yml`, die Website erscheint ohne das Buch | ⏳ |
| PDF eines Kapitels mit Emoji in der Überschrift (z. B. 🌑): kein leeres Kästchen, Hinweis wird gemeldet; Fließtext, EPUB und Word unverändert (echter xelatex-Lauf) | ⏳ |
| Themen-Vorschaubilder der Website mit funktionsfähigem Browser neu erzeugen und prüfen (offen seit 1.8.8) | ⏳ |

Konten, Serien und Bevollmächtigungen wurden nur mit Testläufen und Stubs geprüft, nicht an einem Gerät und in einer echten Bibliothek; ein echter Satzlauf mit xelatex stand nicht zur Verfügung. Automatische Struktur- und Regressionstests ersetzen diese Prüfungen nicht. Aufträge mit Meilenstein v1.8.10 und später sind nicht Teil dieses Plans.

---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
