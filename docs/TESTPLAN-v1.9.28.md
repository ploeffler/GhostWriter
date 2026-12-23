# Testplan v1.9.28

Prüfstand für den Release 1.9.28. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.28.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.27](TESTPLAN-v1.9.27.md), [v1.9.26](TESTPLAN-v1.9.26.md), [v1.9.25](TESTPLAN-v1.9.25.md), [v1.9.24](TESTPLAN-v1.9.24.md) und [v1.9.23](TESTPLAN-v1.9.23.md) bleiben dort. #1110, #1366, #1584 und #925 haben keine Zielversion und sind keine Blocker. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. KI-Verbindungen (#1815, #1822)

| Prüfung | Ergebnis |
|---|---|
| Zwei eingeschaltete Verbindungen mit Limit: Übersicht zeigt „an“ und das Limit, „Einstellungen“ führt zur Verbindung, Kopfzeile nennt die gewählte Verbindung; die alte Karte unter „Erweitert“ fehlt | ⏳ |
| Lauf ohne Paar aus Verbindung und Modell: Hinweis mit Weg zu Einstellungen › KI vor dem Start, kein Fehlerbericht; mit Paar unverändert | ⏳ |

## 2. Berichte und Prüfungen (#1817, #1818, #1035)

| Prüfung | Ergebnis |
|---|---|
| Echter Bericht mit Tabelle (Portolan `strukturlektorat-kapitel-5`) am Handy (360 px) und am Rechner: Tabelle mit Kopfzeile, am Handy waagrecht verschiebbar; Leseansicht und Figurengespräch unverändert | ⏳ |
| Kapitel und Abschnitt zeigen das Akkordeon „Prüfungen“ mit denselben Knöpfen wie das Buch; auf/zu wird gemerkt; Text ändern, Bericht öffnen und zurück: Text bleibt | ⏳ |
| Projektübersicht zeigt Handlungsbedarf und offene Hinweise wie die Textfassung | ⏳ |

## 3. Bekannte Repositories (#1816)

| Prüfung | Ergebnis |
|---|---|
| Abmelden und mit demselben Konto anmelden: Liste steht wieder da; anderes Konto sieht sie nicht; „Entfernen“ in der Kontenliste löscht sie | ⏳ |

## 4. Kennzeichnung und Übernehmen (#1828, #1030)

| Prüfung | Ergebnis |
|---|---|
| Korrektur und Neufassung in Chat und Web-App: Commit nennt `KI:` und `KI-Art:`; Handänderung `KI: keine`; ältere Bücher bestehen `validate` | ⏳ |
| Übernehmen mit Bemerkung und Schlagwörtern: am Paket lesbar, der Chat liest sie richtig; ohne Angaben wie bisher | ⏳ |

## 5. Bildmodell (#1363)

| Prüfung | Ergebnis |
|---|---|
| Bildlauf mit Google und eigenem Schlüssel nutzt `gemini-3.1-flash-lite-image` | ⏳ |

## 6. Abschluss

| Prüfung | Ergebnis |
|---|---|
| Doku, Bedienglossar de und en, Programmversion 1.9.28 auf der Website | ⏳ |

---<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
