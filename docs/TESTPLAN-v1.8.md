# Testplan v1.8

Handabnahme für v1.8. Die automatischen Tests laufen in `validate` (volle Suite am Release-PR, `docs/DOKUMENTATION-PFLEGE.md`, „Release vorbereiten“). Hier stehen nur die Prüfungen, die ein Mensch in einer echten Bibliothek, in GitHub oder in den Chat-Programmen machen muss. Grüne Tests ersetzen sie nicht.

Bibliothek für die Abnahme: `chillyconcane/YAWA` bzw. das öffentliche Testrepo `chillyconcane/portolan`; fremde Bibliotheken nur mit Freigabe des Eigentümers. Ergebnisse als Kommentar ins jeweilige Issue, mit Datum, Client, Programmversion und Beleg. Kosten verursachende Prüfungen sind keine Voraussetzung und als *optional* markiert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Website Stufe 1 (#827, #906)

| Prüfung | Ergebnis |
|---|---|
| Öffentliches Repository, `public.site: true`, Buch mit `public.show: true`, Pages-Quelle „GitHub Actions“: Lauf grün, Seite erreichbar, Suche findet nur abgeschlossene Abschnitte | ⏳ |
| Gleiches Repository ohne Pages-Quelle: Lauf grün, Meldung „nicht veröffentlicht: Pages ist nicht auf GitHub Actions gestellt“, Vorschau als Artefakt | ⏳ |
| Privates Repository: „nicht veröffentlicht: Repo ist privat“, nichts im Netz | ✅ (lokaler Bau mit `--private`, Testrepo) |
| Bibliothek ohne `site.yml` und `public.site: true`: Daten-Seite nennt „Website-Action fehlt“ | ⏳ |

## 2. Modellrecherche (#797)

| Prüfung | Ergebnis |
|---|---|
| Erster Lauf der Action `model-watch`: Bericht ohne KI, keine Preise erfunden | ⏳ |

## 3. Wissensquellen (#709)

| Prüfung | Ergebnis |
|---|---|
| Suchadapter Wikipedia, Wikidata und RIS mit Netz: Treffer, Lizenzhinweis, `checked_at` wird gesetzt | ✅ 12.12.2026, je zwei Treffer (#916) |
| Treffer als Quelle vorschlagen, annehmen und ablehnen im Chat | ⏳ |
| Verknüpftes Buch als Wissen: Treffer aus dem anderen Buch, kein fremder Text im eigenen Manuskript | ⏳ |

## 4. Quellen, Zitate, Literaturverzeichnis (#789)

| Prüfung | Ergebnis |
|---|---|
| Buch mit Zitaten: PDF und DOCX zeigen Fußnoten und Literaturverzeichnis | ⏳ |

## 5. Umzug Figuren und Erinnerung (#812, #645)

| Prüfung | Ergebnis |
|---|---|
| Update eines Buchs mit Figurenbildern, Anekdoten oder Material: nur die genutzten Plugins werden eingeschaltet, Daten unverändert | ⏳ |
| Update eines Buchs ohne diese Funktionen: kein Plugin eingeschaltet | ⏳ |
| Offline bzw. ohne Plugin-Tag: Figurenbild, Anekdote und Material arbeiten wie bisher | ⏳ |
| Projektübersicht nennt die Chronologie („Chronologie: N Einträge“ aus `story/chronology.yml`); leere Zeitleiste erklärt Buch-Branch und offenes Änderungspaket | ✅ automatisierter Test 12.12.2026 (`apps/web/tests/chronologie-buchansicht.test.cjs`, #1127) |

## 6. Sprachfassungen (#845, #904)

| Prüfung | Ergebnis |
|---|---|
| Update an einer Fassung mit `source_edition: 0` läuft durch; Regal zeigt Sprache, Original und „x von N übersetzt“, keine geerbten Freigaben | ⏳ |

## 7. Plugins im Alltag (#813, #815, #816, #791)

| Prüfung | Ergebnis |
|---|---|
| Einstellungen-Ansicht zeigt Vorgaben je Buchtyp mit Herkunft | ⏳ |
| Gruppe „Plugins“ zwischen „Dieses Gerät“ und „Für Fachleute“: Plugins des Buchs mit Beschreibung und Stand, Ein- und Ausschalten nach Rückfrage, Daten unter `plugins/<name>/` bleiben | ✅ automatisierter Test 12.12.2026 (`apps/web/tests/plugins-gruppe.test.cjs`, #1127) |
| Plugin-Prüfung und -Export an einem Testplugin im Buch | ⏳ |
| „Release 1.8.0 freigeben und veröffentlichen“: Tag `v1.8`, Release, Website zeigt 1.8.0 (nach Freigabe durch Peter) | ⏳ |

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
