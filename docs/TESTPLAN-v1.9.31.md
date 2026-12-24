# Testplan v1.9.31

Prüfstand für den Release 1.9.31. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.31.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Die Tests bilden die KI-Dienste nach; ein Lauf mit eigenem Schlüssel gehört in die Handprüfung. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.30](TESTPLAN-v1.9.30.md) bleiben offen.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Text-Markierer (#1872)

| Prüfung | Ergebnis |
|---|---|
| Text markieren, „Umformulieren“ und „Prüfen“ mit nur einem Dienst: Vorschlag im Editor ohne Action auf GitHub; übernommen wird nur per Klick | ⏳ |
| „Recherche“ ohne Dienst mit Websuche: Grund genannt, „Über GitHub einreihen“ als eigener Klick; eingereichter Auftrag nach Neuladen wieder auffindbar | ⏳ |

## 2. Aktionen ohne KI (#1873)

| Prüfung | Ergebnis |
|---|---|
| Bild hinzufügen, Lage ändern, in den Text einfügen; Material einbringen (Teil A); Bildfreigabe fehlt bekanntermaßen (#1894) | ⏳ |
| Ansicht „Checkouts“, Beenden und Einchecken, Karte der Schauplätze, neue Auflage über die Karte „Ohne Chat“ (Teil B) | ⏳ |
| Variante anlegen und übernehmen, Sammelband freigeben und zurücknehmen, Kapitel-Ziel ändern, Abschnitte anlegen (Teil C) | ⏳ |

## 3. Hinweise und Ablauf (#1035)

| Prüfung | Ergebnis |
|---|---|
| Hinweis mit geänderter Stelle: Vorschlag mit Befund, „Erledigt“ trägt ihn als Notiz ein; unveränderte Stelle ohne Vorschlag | ⏳ |

## 4. Gesprächsansicht und Serienwissen (#431, #1624)

| Prüfung | Ergebnis |
|---|---|
| Gesprächsansicht in Claude und Textalternative anderswo: Verlauf, Profilbild, nichts vorangehakt, Übernahme nur nach Erlaubnis | ⏳ |
| `series_knowledge` an einer Figur setzen, Gespräch mit `--figure`: gesperrte Abschnitte werden nicht geladen und nicht genannt | ⏳ |

## 5. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Doku, Bedienglossar de und en, Programmversion 1.9.31 auf der Website | ⏳ |

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
