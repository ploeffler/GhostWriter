# Testplan v1.8.3

Handabnahme für das Release 1.8.3 (Fehlerkorrektur der Probemodelle in der Web-App). Die automatischen Tests laufen in `validate`. Hier stehen nur die Prüfungen, die ein Mensch am Gerät macht. Sie sind **keine Voraussetzung** für die Veröffentlichung; offene Punkte (⏳) werden nachgeholt. Die offenen Punkte von [Testplan v1.8.2](TESTPLAN-v1.8.2.md) (Leiste im dunklen Design, Website mit leerem Regal, fal-Modellseite) bleiben dort.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Probemodelle neu messen (#936, #937, #938)

| Prüfung | Ergebnis |
|---|---|
| Samsung A52s, „Probemodelle zeigen“ an: Qwen3.5 0.8B laden und starten, Messseite öffnen und die 25 Befehle laufen lassen; der Fehler „leere Eingabe“ aus #936 tritt nicht mehr auf | ⏳ |
| Dasselbe mit Qwen2.5 0.5B | ⏳ |
| Dasselbe mit LFM2 700M | ⏳ |
| Scheitert ein Lauf, zeigt die Messseite die volle erste Fehlermeldung samt Aufrufliste („Erste Fehlermeldung (…, vollständig)“) | ⏳ |
| Diagnose: „Letzter Fehler je Modell“ nennt bei einer Ausnahme die Art „Ausnahme“ mit Phase, Zeit und letzter Datei; bei einem Tab-Absturz (Seite wird beendet) nach dem Neustart „Tab-Absturz“ | ⏳ |

Ergebnis der Messung bitte als Text aus der Messseite an die Issues #936 bis #938 anhängen; sie bleiben bis dahin offen.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
