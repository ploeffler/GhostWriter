# Testplan v1.9.22

Prüfstand für den Release 1.9.22. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.22.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Was nur mit Peters Konto geht (Sandbox-Starts), ist „nicht live geprüft“, bis es am Konto bestätigt ist. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.21](TESTPLAN-v1.9.21.md) bleiben dort stehen. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Kopfzeile und Sandbox

| Prüfung | Ergebnis |
|---|---|
| #1492: lange Ebenen im Breadcrumb werden gekürzt, der Tooltip zeigt den vollen Pfad | ⏳ |
| #1493: Rot und Gelb der Statuslampen sind in Hell und Dunkel gut erkennbar | ⏳ |
| #1487: graue Lampe nennt den nächsten Schritt; beim Start zeigt sie den Sandbox-Zustand, Vorwärmen zieht sie mit (Konto) | ⏳ |
| #1677: Buch öffnen legt keine Sandbox an (Konto) | ⏳ |
| #1509: Warnung vor voller Sandbox, Aufräumen beim Zurückkehren in den Tab, geteilter Gesprächsordner (Konto) | ⏳ |

## 2. KI und Seiten-Repo

| Prüfung | Ergebnis |
|---|---|
| #1584: Claude ohne Schlüssel oder Buch nennt die fehlende Voraussetzung im Klartext | ⏳ |
| #1586: Figurenansicht ohne geöffnetes Buch bricht nicht ab | ⏳ |
| #925: Karte „Seiten-Repo einrichten“ in den Einstellungen (Konto) | ⏳ |

## 3. Handy und Abschluss

| Prüfung | Ergebnis |
|---|---|
| Handy (<700 px): Kopfzeile mit Lampe und Breadcrumb | ⏳ |
| Doku, Bedienglossar de und en, Programmversion 1.9.22 auf der Website | ⏳ |


---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
