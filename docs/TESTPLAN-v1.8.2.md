# Testplan v1.8.2

Handabnahme für das Release 1.8.2 (Fehlerkorrekturen und fal-Umstellung). Die automatischen Tests laufen in `validate`. Hier stehen nur die Prüfungen, die ein Mensch am Gerät oder in einer echten Bibliothek macht. Sie sind **keine Voraussetzung** für die Veröffentlichung; offene Punkte (⏳) werden nachgeholt.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Probemodelle starten (#923)

| Prüfung | Ergebnis |
|---|---|
| Samsung A52s: Qwen3.5 0.8B laden und starten; es erscheint kein Fehler wegen `preprocessor_config.json`, die Messseite lässt sich öffnen | ⏳ |
| Gemma 4 und Qwen3.5 2B laden unverändert wie bisher | ⏳ |

## 2. Leiste „Ungesicherte Änderungen“ (#864)

| Prüfung | Ergebnis |
|---|---|
| Dunkles Design: Leiste ist lesbar und nicht grell hell; helles Design unverändert | ⏳ |

## 3. Website mit leerem Regal (#915)

| Prüfung | Ergebnis |
|---|---|
| Bibliothek Portolan (öffentlich, `public.site: true`, kein Buch mit `public.show: true`): `site.yml` läuft grün und veröffentlicht ein leeres Regal mit „Noch keine Bücher freigegeben.“ | ⏳ |
| Privates Repository oder ohne `public.site`: unverändert, nichts wird veröffentlicht | ⏳ |

## 4. fal-Vorgabemodell (#879)

| Prüfung | Ergebnis |
|---|---|
| Modell-ID `minimax/h3-max-turbo/image-to-video` und Preise (480p 0,025, 768p 0,04, 1080p 0,08 USD je Sekunde) gegen die fal-Modellseite gelesen; war aus der Entwicklungsumgebung nicht erreichbar | ⏳ |
| Medienauftrag mit `params.duration` zeigt Preis je Sekunde mal Dauer; ohne Dauer „unbekannt“ | ⏳ |

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
