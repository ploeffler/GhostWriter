# Testplan v1.8.4

Handabnahme für das Release 1.8.4 (Bevollmächtigung in Cloud-Sitzungen, Website-Themen). Die automatischen Tests laufen in `validate`. Hier stehen nur die Prüfungen, die ein Mensch macht. Sie sind **keine Voraussetzung** für die Veröffentlichung; offene Punkte (⏳) werden nachgeholt. Die offenen Punkte von [Testplan v1.8.2](TESTPLAN-v1.8.2.md) und [Testplan v1.8.3](TESTPLAN-v1.8.3.md) bleiben dort.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Bevollmächtigung in einer Cloud-Sitzung (#918)

| Prüfung | Ergebnis |
|---|---|
| Cloud-Sitzung mit der Bibliothek YAWA: `python scripts/approval_authority.py BUCH actor` mit dem Konto einer bevollmächtigten Person zeigt entweder die Berechtigung oder einen konkreten Sperrgrund, nie nur „gesperrt“ | ⏳ |
| Liefert GitHubs REST-Review `updated_at`? Wenn nein, bleibt die Freigabe gesperrt, und die Meldung sagt „REST-Review ohne Änderungszeit“; dann Issue für die Action-Variante aus #918 | ⏳ |
| `delegate --delegate-login NAME` findet das Zielkonto ohne `/users/<login>` | ⏳ |

## 2. Website-Themen (#934) – Sichtprüfung, blockiert nie

| Prüfung | Ergebnis |
|---|---|
| `build_site.py --theme <name>` für `neutral`, `klassisch`, `revier`, `modern`, `nacht`: Seite hell und dunkel, am Handy lesbar | ⏳ |
| `public.theme: neutral` sieht aus wie bisher | ⏳ |
| Ein unbekannter Name meldet sich und fällt auf `neutral` zurück | ⏳ |

Mängel an den Themen bitte als eigenes Issue melden.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
