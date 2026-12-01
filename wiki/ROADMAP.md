# Roadmap: Wo GhostWriter steht

**Veröffentlicht ist GhostWriter 1.7.2. Die Arbeit läuft an 1.8. Dahinter steht eine Planung ohne Zusage.**

Diese Seite trennt drei Dinge, die sonst leicht vermischt werden: was du heute bekommst, woran gerade gearbeitet wird und was nur geplant ist. Sie nennt keine Termine.

> **So liest du die Seite:** *Veröffentlicht* heißt: Die Version steht als Release bereit und kommt über das tägliche Update in dein Buch. *In Entwicklung* heißt: Die Änderung ist im Hauptzweig, aber noch in keinem Release; sie ist **noch nicht verfügbar**. *Geplant* heißt: Vorhaben aus der Planung. Sie sind weder zugesagt noch terminiert, und Reihenfolge und Umfang können sich ändern.

## Veröffentlicht

Die vollständigen Hinweise je Version stehen bei den [Releases auf GitHub](https://github.com/ploeffler/GhostWriter/releases).

| Version | Schwerpunkt |
|---|---|
| **0.7** | Figuren und Bilder: Figurenprofile, Illustrationen und Grafiken, Referenzbilder, Bildposition und Textumfluss; Bibliothek mit mehreren Büchern als Branches (0.6 hatte kein eigenes Release); Manuskriptimport mit Gliederungsvorschlag |
| **0.8** | Figurengespräch: im Chat mit einer Figur sprechen, in ihrer Rolle; schlankere Prüfung im Pull Request |
| **0.9** | Übersicht aller Einstellungen, Recherche mit Internet, Rundumprüfung eines Kapitels, Zeitleiste in Spalten, Fotos colorieren |
| **1.0** | Hintergrundaufträge gehen nicht mehr verloren: eine Warteschlange je Buch für Recherche, Analyse, Colorieren und Import; Team und Rollen je Buch |
| **1.1** | Hinweisdurchsicht in Stufen, Modelle der KI-Anbieter zentral gepflegt, Abschnitte als „veraltet“ markieren (mit 1.1.1 und 1.1.2) |
| **1.2** | Sicherer und mehr Überblick: Bereiche zum Gegenlesen auschecken, Colorieren über das Material, Referenzbilder, Glossar-Analyse |
| **1.4** | Hintergrund-Warteschlange und Kosten: Startbedingungen für Aufträge, Preistabelle mit Kurs des Tages, lesbare Widget-Antworten |
| **1.5** | Figuren, Hintergrundaufträge und schnellere Ansichten: Figurenbild-Assistent, Korrektur der Hinweisdurchsicht |
| **1.6** | Eigene Web-App (installierbar, offline schreiben), Modell im Browser als Gerüst, Medien über eine Warteschlange (mit 1.6.2 und 1.6.3) |
| **1.7** | Plugins, Feingliederung und Karte der Schauplätze, Verbesserungen der Web-App (mit 1.7.1) |
| **1.7.2** | Recherche ohne KI-Anbieter (Fundliste über Tavily), Web-App am Handy, Update schützt eigene Dateien der Bibliothek |

## In Entwicklung (1.8 „Wissen“, noch nicht veröffentlicht)

Auf dem Hauptzweig liegt bereits, was die Grundlage für 1.8 bildet. Es ist **noch in keinem Release** und deshalb in deinem Buch nicht verfügbar:

- **Gemeinsame Versionierung:** Widgets und allgemeine Skills folgen der GhostWriter-Version.
- **Plugin-Grundlagen:** Registry für Plugins, ihre Befehle und Vorlagen, ein Testplugin für die Schnittstellen, Plugin-Daten auf den Ebenen Buch, Serie und Bibliothek mit Rangfolge und Schutz vor Pfaden außerhalb des Buchs.
- **Quellenverzeichnis und Belege (Grundlage):** Schemas, Import mit Verlustmeldung und Prüffunktionen; Quellen können auf Buch-, Serien- und Bibliotheksebene liegen.
- **Recherche:** Gratiskonto mit Kosten 0, Warten bei erreichtem Kontingent, Hinweis zur Datennutzung.
- **Vorbereitung des Umzugs** von Figuren und Erinnerung (Material, Colorieren, Anekdoten) in Plugins: Testbücher und die Zusicherung, dass ein Update vorhandene Daten unverändert lässt.

Noch offen für 1.8 laut Meilenstein: Zitate mit Fußnoten und Literaturverzeichnis, Sammlungen und Suche in den Quellen, Wissensquellen (eigene Dateien, andere Bücher und Serien, Suchquellen), Rest der Übersetzung, Plugin-Bausteine im Text, der Umzug von Figuren und Erinnerung selbst und danach das Plugin „Guide“.

## Geplant (Planung, keine Zusage)

| Version | Vorhaben in der Planung |
|---|---|
| **1.9 · Erzählen und Leser** | Sprachnotiz, Varianten, Schreibziele, Rechte-Prüfung, Spannungskurve; Plugin „Leserunde“ mit Gegenlesen, Testleser und Feedback aus E-Mails |
| **2.0 · Assistenten und Anbieter** | Grundsatz für Assistenten, Stapelbetrieb der Anbieter, Chat-Anbieter mit Konto oder Schlüssel in der App, Austausch mit KI-Wissensbasen anderer Anbieter |
| **2.1 · Veröffentlichen** | Plugin „Veröffentlichen“ mit Verlagspaket, Self-Publishing und Hörbuch; Trailer-Export im Plugin „Film“ |
| **2.5 · Satz-Bausteine im Editor** | Baustein-Block im App-Editor, wie man ihn aus Blockeditoren kennt |

Welche Funktion in welcher Version erscheint, entscheidet sich bei der Umsetzung. Verbindlich ist nur, was in den Release-Hinweisen einer veröffentlichten Version steht.

---


<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ploeffler/GhostWriter/main/assets/logo-dark.svg"><img src="https://raw.githubusercontent.com/ploeffler/GhostWriter/main/assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
