# Testplan v1.9.21

Prüfstand für den Release 1.9.21. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.21.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Peter prüft zuerst am Desktop bei 1920 und 1400 px, danach am Handy. Was nur mit Peters Konto und Schlüssel geht (Anthropic-Schlüssel, Sandbox-Starts), ist „nicht live geprüft“, bis es am Konto bestätigt ist. Der Release läuft nach grünen Prüfungen ohne die Handabnahmen (Peters Wort vom 18.12.2026); die offenen Prüfungen aus [Testplan v1.9.20](TESTPLAN-v1.9.20.md) bleiben dort stehen. Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Ansicht: Kopfzeile, Buchtitel, Gliederung, Editor

| Prüfung | Ergebnis |
|---|---|
| #1572: Konto, Bevollmächtigungen und „Für später merken“ stehen rechts in der Kopfzeile, Reihenfolge wie im Issue (1920 und 1400 px) | ⏳ |
| #1573: Buchtitel in der Buchansicht deutlich größer, ohne Umbruch bei langen Titeln | ⏳ |
| #1577: linke Spalte in Buch, Kapitel und Abschnitt heißt „Gliederung“, die Überschrift bleibt beim Scrollen stehen | ⏳ |
| #1585: Milkdown-Editor zeigt die Formatierungsleiste sofort beim Öffnen | ⏳ |

## 2. Einstellungen in sieben Reitern

| Prüfung | Ergebnis |
|---|---|
| #1582: Reiter Konto, KI, Modelle und Zugänge, Darstellung, App und Gerät, Erweitert, Fehlermeldungen; Ampelpunkt je Reiter; am Handy waagrecht scrollbar; zuletzt offener Reiter wird gemerkt | ⏳ |
| #1582: „Wer arbeitet für mich?“ und „Ausnahmen (n)“ schreiben nach der Freigabefrage `ai.yml`; Fachwörter nur in der Darstellung „erweitert“ | ⏳ |
| #1583: unter Konto `owner/repo` eintragen, „Zur Liste hinzufügen“ prüft die Lesbarkeit, höchstens zehn Einträge | ⏳ |
| #1238: Haken für die OpenHands-Freigabe in den Bucheinstellungen, im Reiter KI nur Hinweis mit Link | ⏳ |
| #1251: Gesundheitsblock zeigt Bereit, Eingeschränkt oder Gestört; Prüfen, Fortsetzen; „Neu aufbauen“ nur bei Fehler (Konto, verbraucht ggf. einen Start) | ⏳ |
| #963: Reiter „Fehlermeldungen“ öffnet einen vorbereiteten Issue-Link ohne Buchinhalte | ⏳ |
| #925: öffentliches Test-Repository zeigt unter Konto die Warnkarte zu lesbarem Buchtext; privates zeigt keine Karte | ⏳ |

## 3. KI: Claude (Anthropic) als zweiter Ausführer

| Prüfung | Ergebnis |
|---|---|
| #1584: Schlüssel im Reiter „Modelle und Zugänge“ eintragen, „Verbindung testen“ meldet das Ergebnis, der Schlüssel steht nur in diesem Browser (Konto) | ⏳ |
| #1584: Chat, Recherche und Analyse eines Abschnitts über Claude; ein zu langer Abschnitt wird mit Klartext abgelehnt (nach #1659) | ⏳ |
| #1584: Kapitelüberarbeitung kommt als Änderungspaket und wird erst nach Bestätigung geschrieben; Figurengespräch bleibt in der Rolle | ⏳ |
| #1584: buchweiter Lauf in Teilen, Abbruch und Kostenhinweis; abgeschnittene Teile werden nicht geschrieben | ⏳ |

## 4. Buch-Anker, Baustein, Hinweise

| Prüfung | Ergebnis |
|---|---|
| #1581: Buch öffnen, erste Nachricht baut den Anker; Buchwechsel verwirft ihn, kein zweiter Checkout in der Sandbox (Konto) | ⏳ |
| #1580: Baustein „Gesprächssicherung und Buch-Gespräch“ auf jeder Buchseite, zugeklappt eine Zeile | ⏳ |
| #1575: Hinweisbox Gesprächssicherung mit Akkordeon, „Verwerfen“ und „Im Chat besprechen“ | ⏳ |
| #1576: Hinweisdurchsicht zählt verschiedene Hinweise, „Durchsichten zusammenführen“ legt den Auftrag in die Zwischenablage | ⏳ |
| #1578: KI-Symbol neben „Beschreibung“ schlägt Beschreibung und Klappentext vor, geschrieben erst nach Bestätigung | ⏳ |

## 5. Modell im Browser

| Prüfung | Ergebnis |
|---|---|
| #1366: Formulierungshilfe im Editor: ein Absatz, Textvergleich, „Übernehmen“ nur nach Klick, „Verwerfen“ lässt den Absatz stehen | ⏳ |
| #1110: Qwen3.5 0.8B als Mini-Stufe wählbar, am schwachen Handy messen (A52s) | ⏳ |

## 6. Handy und Abschluss

| Prüfung | Ergebnis |
|---|---|
| Handy (<700 px): Gesamtdurchgang aller Ansichten, Reiterleiste der Einstellungen | ⏳ |
| Doku, Bedienglossar de und en, Programmversion 1.9.21 auf der Website | ⏳ |


---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
