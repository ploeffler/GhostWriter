# Testplan v1.8.1

Handabnahme für das Zwischenrelease 1.8.1 (kleine Handy-Modelle, #878 und #865). Die automatischen Tests laufen in `validate`; sie arbeiten mit festen Beispielausgaben und Attrappen und laden nichts von Hugging Face. Hier stehen nur die Prüfungen, die ein Mensch am Gerät macht. Die Messung macht Peter am Samsung A52s und an einem Rechner.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

Messwerte als Kommentar in [#525](https://github.com/ploeffler/GhostWriter/issues/525) mit Verweis in [#878](https://github.com/ploeffler/GhostWriter/issues/878).

## 1. Vorher: Handprüfung aus #851

| Prüfung | Ergebnis |
|---|---|
| Modellstart mit der Text-Klasse (`Qwen3_5ForCausalLM`) am Handy: startet das Modell nach dem Download? | ⏳ |

## 2. Probemodelle sichtbar und nie vorgeschlagen

| Prüfung | Ergebnis |
|---|---|
| „Modell im Browser“: ohne Schalter erscheinen nur Gemma 4 E2B/E4B und Qwen3.5 2B; kein Probemodell | ⏳ |
| Diagnose › „Probemodelle zeigen: an“: drei Probemodelle mit Kennzeichnung „Probemodell“ und Hinweis „nur einfache Aufgaben“; „(Vorschlag für dieses Gerät)“ steht nie bei einem Probemodell | ⏳ |
| Gerät ohne `shader-f16`: Probemodell zeigt den Grund, kein Rückfall auf q4 | ⏳ |

## 3. Fix #865

| Prüfung | Ergebnis |
|---|---|
| Rechner mit 8 GB oder mehr (`deviceMemory` 8): nach dem Download kommt keine Meldung „zu wenig Arbeitsspeicher“, der Modellstart wird versucht | ⏳ |

## 4. Messseite (Samsung A52s und Rechner)

Je Probemodell (Qwen3.5 0.8B, Qwen2.5 0.5B, LFM2 700M) laden, dann „Messseite öffnen“ › „Messung starten“. Die Größen der Probemodelle sind nicht gegen Hugging Face geprüft (`sizeVerified: false`); weicht die Anzeige der Downloadgröße ab, im Kommentar nennen.

| Prüfung | A52s | Rechner |
|---|---|---|
| Qwen3.5 0.8B: Download und Start gelingen; alle 25 Aufgaben laufen durch; Ergebnistext lässt sich kopieren | ⏳ | ⏳ |
| Qwen2.5 0.5B: dasselbe; „gültiger Werkzeugaufruf“ ist nicht 0 von 25 (sonst Format `hermes` prüfen) | ⏳ | ⏳ |
| LFM2 700M: dasselbe; „gültiger Werkzeugaufruf“ ist nicht 0 von 25 (sonst Format `pythonic` prüfen) | ⏳ | ⏳ |
| Ergebnis enthält Ladezeit, Startbedarf, Zeit bis zum ersten Token, Token pro Sekunde, Zählung gültig / Werkzeug / Parameter; kein Buchtext; es geht nichts ins Netz | ⏳ | ⏳ |
| Startbedarf nach Prüfung bleibt unter 1,3 GB (Grenze aus #851) | ⏳ | — |

## 5. Lizenz

| Prüfung | Ergebnis |
|---|---|
| LFM Open License v1.0 im Originaltext gelesen (Umsatzgrenze, Bedingungen); Ergebnis in #878 festgehalten. Bis dahin bleibt LFM2 700M Probemodell | ⏳ |

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
