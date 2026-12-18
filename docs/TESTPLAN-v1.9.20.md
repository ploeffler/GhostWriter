# Testplan v1.9.20

Prüfstand für den vorbereiteten Release 1.9.20. Dieser Plan erteilt keine Merge- oder Veröffentlichungsfreigabe. [English](TESTPLAN-v1.9.20.en.md).

Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR. Die Tabellen unten sind offene Handprüfungen, keine behaupteten Abnahmen. Peter prüft zuerst am Desktop bei 1920 und 1400 px, danach am Handy. Was nur mit Peters Konto und Schlüssel geht (Sandbox-Starts, Keep-alive, Aufräumen), ist „nicht live geprüft“, bis es am Konto bestätigt ist. Die Veröffentlichung mit offenen Handabnahmen ist von Peter ausdrücklich erlaubt (18.12.2026). Frühere Testpläne bleiben unverändert.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. H0 · Layout und Figurengespräch

| Prüfung | Ergebnis |
|---|---|
| Regal, Abschnitt und Einstellungen sehen aus wie vorher (1400 und 1920 px); #1426: bei Einstellung 15 px steht der Inhalt etwa 15 px vom Rand, in Buch, Kapitel, Abschnitt, Figuren und Einstellungen | ⏳ |
| #1502: Figurenseite „Gisela“ führen, dann die Abschnittsseite öffnen: der Chat „Assistent“ zeigt nichts davon und antwortet nicht in Rolle | ⏳ |
| Konto (nicht durch Coder lösbar): Diagnose #1502 in OpenHands: in welcher Konversation stehen die Gisela-Züge | ⏳ |

## 2. H1 · Kopfzeile, Kapitel, Figurenkopf

| Prüfung | Ergebnis |
|---|---|
| Kopfzeile (1920 und 1400 px): Version zweizeilig, Kontingent „2/20 verbraucht · Reset …“, alles auf einer Linie; **#1492: Pfad (Breadcrumb) steht in einer eigenen Zeile direkt unter dem Kopf, volle Breite, vollständig lesbar** | ⏳ |
| Kopfzeile schmal (<700 px): Pfad einzeilig und waagrecht scrollbar; Kapitel und Figurenkopf am Handy | ⏳ |
| Kapitelansicht hat Seitenspalten (mit „Seitenspalten ausblenden“); Tags erklären sich (Tooltip und Legende) | ⏳ |
| Figurenkopf: Foto größer, „kommt vor in“ als Chips, Chatkopf ohne Foto und Name; Reiter „Figuren“ mit Miniaturen | ⏳ |
| #1487: Wortlaut des Lampen-Tooltips; klappt die erste KI-Aktion ohne Zutun | ⏳ |

## 3. H2 · Figurenseite, Reiter, Chips, Verbindung

| Prüfung | Ergebnis |
|---|---|
| Figurenseite: Orte links, Chronologie der Figur rechts, Beziehungs-Chips (mit „?“ bei Widerspruch) | ⏳ |
| Buchansicht: Reiter Chronologie als Liste, Seitenleisten-Symbol im Eck; Abschnittsseite: keine Leerfläche, Chips mit Suchfeld für Figuren und Orte, Speichern und Neuladen | ⏳ |
| Lampen blinken orange beim Verbinden, kräftiges Grün; Warte-Animation im Figurengespräch | ⏳ |
| Konto, verbraucht einen von 20 Starts, nur mit Peters Wort: #1413 „Neu initialisieren“ aus „Sandbox fehlt“; #1415 Anmeldung auf einem zweiten Gerät legt keine zweite Sandbox an | ⏳ |

## 4. H3 · Sandbox-Lebenszyklus, Prozess, Hinweise

| Prüfung | Ergebnis |
|---|---|
| Einstellungsdarstellung der Frist für alte Gespräche (#1509); Hinweiszeile Denkmodus (#1391); Fortschrittsseite (#1395, nur Peter) | ⏳ |
| Konto, V2: #1507 Keep-alive 20 Minuten und mehr bei aktiver Arbeit, danach Rückkehr nach einer Pause (Vorwärmen) | ⏳ |
| Konto: #1509 „Jetzt aufräumen“ an einem Testgespräch; #1506 Detailseite ohne Nachricht verlassen löscht das Gespräch | ⏳ |
| Handy (<700 px): Gesamtdurchgang aller Ansichten | ⏳ |

## 5. Figurengespräch: Fundstücke (#1508)

| Prüfung | Ergebnis |
|---|---|
| Figurengespräch führen: nach der Rollenantwort erscheint das Fundstück-Formular (Typ, editierbarer Text, Ziel); nichts wird ohne Klick geschrieben | ⏳ |
| Endformular: zwei unabhängige Haken „Gespräch sichern“ und „Erkenntnisse übernehmen“, nichts vorangehakt; „Ausführen“ schreibt erst dann | ⏳ |
| Beenden ohne Sichern löscht nichts sofort (Aufräumfrist #1509) | ⏳ |

## 6. R · Doku, Website, Version

| Prüfung | Ergebnis |
|---|---|
| Doku und Website gelesen (#1373, #1391), Bedienglossar de und en, Programmversion 1.9.20 auf der Website | ⏳ |
| Veröffentlichung nur auf ausdrückliche Freigabe: Release-Branch, Pins ui, skills, plugins, Tag und Release (Tag und Release v1.9.20 fehlen im Hauptrepo, die Tags v1.9.20 in ui und skills existieren) | ⏳ |


---
<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
