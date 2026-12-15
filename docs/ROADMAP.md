# Roadmap: Wo GhostWriter steht

**Veröffentlicht ist GhostWriter 1.9.11. Ein eigenes Release 1.8.12 gibt es nicht. Weitere Versionsschritte sind Planung ohne Zusage.**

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
| **1.8** | Wissen: Quellenverzeichnis, Belege, Zitate mit Fußnoten und Literaturverzeichnis, Wissensquellen mit Suchadaptern; Plugins erweitert (Prüfungen, Aufträge, Exporte, Ansichten, Vorgaben je Buchtyp, Bausteine im Text); Umzug von Figuren und Erinnerung in Plugins vorbereitet; Website der Bibliothek, Ortsverweise, Übersetzungsfassungen |
| **1.8.1** | Zwischenrelease für die Web-App: kleine Handy-Modelle als Probemodelle (nur mit Schalter, nie vorgeschlagen), Messseite für Bedienbefehle, Werkzeugformate Hermes und Python-Stil, Fix der Speicherprüfung nach dem Download (#865) |
| **1.8.2** | Fehlerkorrekturen: Leiste „Ungesicherte Änderungen“ im dunklen Design, Probemodelle ohne `preprocessor_config.json`, leeres Regal auf der öffentlichen Website, fal-Vorgabemodell H3 Max Turbo mit Preis je Sekunde |
| **1.8.3** | Fehlerkorrektur für die Probemodelle in der Web-App: Chat-Vorlage im Tokenizer-Weg, volle Fehlermeldung in Messseite und Diagnose, Tab-Absturz von Ausnahme unterscheiden |
| **1.8.4** | Bevollmächtigung in Cloud-Sitzungen prüfbar (nur REST, konkrete Sperrgründe) und auswählbare Themen für die Website der Bibliothek (`public.theme`, fünf Themen) |
| **1.8.5** | Ansicht „Bevollmächtigungen“ in der Web-App (mehrere Bücher in einem Lauf), Freigaberecht über den Team-Eintrag mit Herkunftsprüfung des Eigentümers, Kernhinweis „Plugin aktiv“ |
| **1.8.6** | Web-App: offene Gesprächssicherungen in der Projektübersicht und Chat-Ansicht, Serienansicht, „Neu laden“ im Bücherregal, Inventar der Web-App mit Knöpfen für Sicherung, Update und Auflage öffnen, Vorschaubilder der Website-Themen |
| **1.8.7** | Web-App: Zeitleiste, Bilder eines Abschnitts, Vor- und Nachspann (lesend), „Buch anlegen“ und alle offenen Pakete des Buchs; Reihenkachel im Regal der Website und neue Vorschaubilder der Themen |
| **1.8.8** | Fehlerbehebungen bei Übernehmen, Hinweisdurchsicht, Outbox-Konto und Prüfberichten; persönliche Bevollmächtigungsanfragen; lesbare Website-Reihen; Schutz des Kapitel-README und bereinigte RIS-Treffer |
| **1.8.9** | Web-App: mehrere Konten auf einem Gerät, Serien anlegen und Bände ordnen, Korrekturen bei Bevollmächtigungen; Website: Buchlizenz in der Fußzeile und `public.content: draft`; PDF ohne leere Emoji-Kästchen; Serien ohne Rückfrage im Chat |
| **1.8.10** | Web-App: Bevollmächtigen für große Bibliotheken, vollständig gelesene Nachweise, richtige Prüfzustände, Übernehmen mit Entwurf und geändertem Kopf, Bemerkung und Schlagwörter am Paket; Update-Aktion mit verständlicher Meldung bei fehlendem Zugriff |
| **1.8.11** | Web-App: Vor- und Nachspann anlegen und speichern, Glossar mit Serienabgleich, Sammelband bearbeiten, gesperrte Modelle im Browser ausgeblendet; Kapitel-Untertitel, eigene Schriftgröße für den Abschnittstext, Serienuntertitel in der Website-Vorlage, Sichtbarkeit je Kapitel und Abschnitt |
| **1.8.13** | Gemeinsames Release der Schritte 1.8.12 und 1.8.13. Web-App: Bausteine im Editor einfügen und bearbeiten, breite Abschnittsseite mit drei Spalten, Nachbarabsätze, Markieren und „Marker setzen“, Bemerkungen zu Textstellen (Hinweisliste je Abschnitt), „Für später merken“ (Merkliste); Chat: Hinweisliste je Abschnitt und Erinnerungs-Queue lesen |
| **1.8.14** | Web-App: Figuren in der Abschnittsansicht, einklappbare Reiterspalte und ziehbare Spaltenbreiten, Gesamtsicherung und Update in den Einstellungen, Bucheinstellungen und Ausgabeoptionen, schnelleres Bevollmächtigen mit Bücherbaum nach Serien |
| **1.8.15** | Web-App: die übrigen Buchformulare (KI-Angabe, Grundregeln, Analyse, KI-Dienste), Unterabschnitte in der breiten Abschnittsseite, Serie in der Pfadleiste; Befunde entfernter Abschnitte blockieren kein Update mehr; `collect --merge` ohne Wiederholung; deklarative PDF-Stile Stufe 1; Website mit Funktionsübersicht und Web-App-Einstieg, Roadmap bis 1.9.10 |
| **1.8.16** | Offene Fehlermeldungen: Web-App speichert überschneidungsfreie Abschnittsänderungen zusammen, Qwen2.5 0.5B ist bei kleiner GPU-Puffergröße gesperrt; Antwortstil „Kurz und klar“ prüft jede Antwort vor dem Senden; Roadmap und Wiki-Ausgabe auf 1.8.15 nachgezogen |
| **1.8.17** | PDF-Stile: Stilwerte wirken im PDF, Plugin `pdf-gestaltung` mit zwei Stilen, Stilwahl in Chat und Web; Abschluss von #1027 |
| **1.8.18** | Bibliothekswebsite: RSS-Feed und öffentlicher Änderungsverlauf, höchstens 30 Meldungen, stabile Kennungen, Zustand nur vom veröffentlichten Stand (Stufe 1 von #1028) |
| **1.8.19** | Bibliothekswebsite: je Reihe ein Feed mit Bandbezug und gemeinsamer Historie, bis zu 30 Ereignisse je Reihe (Stufe 2 von #1028) |
| **1.8.20** | Quellen: Zitierstil wählbar (Fußnoten oder `[1]`, `[2]` mit nummeriertem Verzeichnis) und Verzeichnis ohne Verweise im Fließtext; Web-App: eigene Gruppe KI in den Einstellungen (Modell, lokaler Server, KI-Anbieter mit Freigabefrage, Schlüssel im Browser) |
| **1.8.21** | Suchadapter Wikipedia, Wikidata und RIS live abgenommen; KI-Standard der Bibliothek in `ai.yml` (Rangfolge Buch vor Bibliothek vor Programm, Gruppe KI ohne offenes Buch bedienbar); OpenHands Cloud in der Gruppe KI (Schlüssel im Browser, Auftrag starten, Status und letzte Nachrichten, Zustimmung je Buch); Gruppe „Plugins“ in den Einstellungen und Chronologie in der Projektübersicht |
| **1.9.0** | Erzählen und Leser, Teil 1: Sprachnotiz als Skill mit Kürzel SN; Stammbaum der Figuren als SVG (Stufe 1, ohne Beziehungsnetz); Netzfreigaben mit Hosts je Dienst und verständlicher Sperrmeldung; Feuerkennungen in bandweiter Schreibweise im Lektorat; EZB-Kurs je Tag einmal; UI und Skills 1.9.0 |
| **1.9.1** | Prüfungen als gemeinsame Tabelle mit Bereichsauswahl für Buch, Kapitel und Abschnitt; Prüf-Tags öffnen die passende Zeile; „Gleich jetzt“ mit Begründung deaktiviert; Kurzbeschreibungen je Kapitel und fürs ganze Buch in die Warteschlange; Schreibpraxis-Strecke „Mit der Web-App schreiben“ (simuliert); UI und Skills 1.9.1 |
| **1.9.2** | KI-Aktionen in der eigenen Web-App, Teil 1: Analyse (Figuren, Kurzbeschreibungen, Stil, Schauplätze, Zeitleiste, Widersprüche, Sprache, Chronologie, Figurenbilder) für Buch oder Kapitel über die Action; „Gleich jetzt“ in der Prüfungstabelle; Recherche für einen Abschnitt über die Action; Kapitelüberarbeitung prüft die Voraussetzungen und reiht die Rundumprüfung ein; UI und Skills 1.9.2 |
| **1.9.10** | Erzählen und Leser, Teil 2: Varianten für Abschnitt und Kapitel (#646), Spannungs- und Tempokurve je Kapitel (#652), Schreibziele im Bücherregal (#656), Feingliederung beim Anlegen (#707), Karte der Schauplätze als Widget und Buchabbildung (#648), Auszug als Teil-Auflage (#713), Änderungspaket-Action legt den PR selbst an (#599), Feedback aus E-Mails als Offline-Kern (#657), Testleser-Runde als Plugin `leserunde` (#649), Buch-Branch an die Update-Prüfung (#1256); UI und Skills 1.9.10 |
| **1.9.12** | UI-Nachbesserungen: OpenHands im KI-Anbieter-Dropdown (#1237), Bibliothek-Einstellungen als eigene Seite (#1282), Figurenliste kompakt mit größeren Porträts (#1284), Figurengespräch auf der Figuren-Detailseite (#1286); Roadmap bereinigt (#1288) |
| **1.9.11** | Sicher starten und wiederaufnehmen: optionale KI-Konfiguration ohne Fehlalarm (#1259, #1260), Uploads laufen nacheinander (#1261), Rechte-Prüfung vor der Auflage wieder eingespielt (#650); OpenHands-Sandbox: Zustand, Kontingent und Start gehärtet (#1216, #1271) mit Nachbesserung für wartende Starts, Server-Anker und Löschen (#1273); V0-Ressourcenvertrag (#1244), Milkdown-Dateien in der Auslieferung (#1275) |
| **1.9.9** | Quellen, Hinweise, Erinnerung: Quellenverzeichnis je Kapitel (#1113), Formular für die Quellen-Einstellungen (#1145); Kommentare und Hinweisliste ohne KI (#1031), Erinnerungs-Queue je Bibliothek (#1032); OpenHands-Schlüssel je Auftrag (#1173); Fähigkeits-Matrix der Chat-Clients (#555), Google AI Studio (#667); Merge-Wächter über Label-Ereignisse (#1205); UI und Skills 1.9.9 |
| **1.9.8** | Milkdown als optionaler Editor je Gerät (#1154–#1157), Roundtrip-Prüfung und Block-JSON; Prompt-Profiler Stufe 1 mit Core-Plan und Befunden (#204); Leser-Feedback Teil A mit Kapitelkennung GWF1 (#1073) und Kapitelcode in der Fußzeile des Druckexports (#1074); Merge-Wächter (#1205); UI und Skills 1.9.8 |
| **1.9.7** | App-KI Teil 2: Gateway, Modal und kurze Aktionen (#1159), KI-Konfiguration Repository → Serie → Buch (#1162), Lektorat-Fundstellen und Faktencheck (#1161); fal: Kennung je Anbieter (#801), Schnittplan direkt in Medienaufträge (#802), Schlüssel in einer Cloud-Sitzung (#803), Plugin-Erfahrungen (#804), Rechte an Ergebnissen (#832); Plugin Guide Stufe 3 (#1169); Merge-Wächter (#1205); UI und Skills 1.9.7 |
| **1.9.6** | OpenHands-Chat in der eigenen Web-App: Chat weiterführen mit Verlauf, Kosten, Guthaben und Modell-/Profilwahl (#1143); KI-Aufträge auf markierten Textstellen mit Vorschlag alt/neu (#1051); Chat unten in der Abschnittsseite (#1052); Sitzung des geöffneten Buchs, ein Auftrag je Buch (#1186); umbenanntes Repository erkennen und melden (#1072); Plugin Guide Stufe 2 (#1168); kleinere Fehler an Browsertest, PR-Prüfung und Branch-Abruf (#1048, #1085, #950); OpenHands-API-Notizen (#1174); UI und Skills 1.9.6 |
| **1.9.5** | OpenHands Cloud in der eigenen Web-App, zweiter Schritt: eine Sandbox je Bibliothek, Verbindungscheck beim Öffnen eines Buchs, Auftrag nur mit geöffnetem Buch, eigener Ordner je Auftrag; Abschnittsnummerierung gleicht Überschrift und Tabelle an (#1135); UI und Skills 1.9.5 |
| **1.9.4** | KI-Aktionen in der eigenen Web-App, Teil 2: Import (Original ablegen, umwandeln, Gliederung vorschlagen, Vorschlag ändern, Kapitel anlegen), Figurenbilder (Varianten als Idee oder gewählt, Bildstil speichern) und Anekdoten (erfassen, für einen Abschnitt vormerken, offene Platzhalter); Ganze-Buch-Läufe mit Fortschritt, Abbruch und Dauer/Kosten (Q238); Plugin `pdf-gestaltung` mit Tag (Q226) und Plugin `guide` Stufe 1 (Q227); UI und Skills 1.9.4 |

Ein eigenes Release 1.8.12 gibt es nicht; seine Aufträge gehören zu 1.8.13.

## In Entwicklung

An 1.9.13 wird gearbeitet: Web-App offline mit Git im Browser (#61, Stufe A2 nach Freigabe) und die Abnahme F1/F2 in echter Bibliothek und Browser (#1268). 1.9.12 ist veröffentlicht und bringt die UI-Nachbesserungen: Bibliothek-Einstellungen als eigene Seite (#1282), Figurenliste kompakt mit größeren Porträts (#1284) und Figurengespräch auf der Figuren-Detailseite (#1286); dazu OpenHands im KI-Anbieter-Dropdown (#1237). 1.9.11 ist veröffentlicht und bringt Sicherheit beim Starten und Wiederaufnehmen: die optionale KI-Konfiguration wird ohne Fehlalarm gelesen, gleichzeitige Uploads laufen nacheinander, die Rechte-Prüfung vor der Auflage ist wieder eingespielt, und der OpenHands-Teil der Web-App härtet Zustand, Kontingent und Start samt Nachbesserung. 1.9.9 ist veröffentlicht und bringt Quellen je Kapitel und im Formular, Kommentare und Hinweisliste ohne KI, die Erinnerungs-Queue je Bibliothek, den OpenHands-Schlüssel je Auftrag, die Fähigkeits-Matrix der Chat-Clients und die persönliche Web-App in Google AI Studio. 1.9.8 ist veröffentlicht und bringt Milkdown als optionalen Editor mit Roundtrip-Prüfung und Block-JSON, den Prompt-Profiler Stufe 1, Leser-Feedback Teil A mit Kapitelkennung und den Kapitelcode in der Fußzeile des Druckexports. 1.9.7 ist veröffentlicht und bringt den zweiten Teil der App-KI: Gateway und kurze Aktionen, eine KI-Konfiguration für Repository, Serie und Buch, Lektorat-Fundstellen mit Faktencheck; dazu fal mit Kennungen je Anbieter, Schnittplan direkt in Medienaufträge, Plugin-Erfahrungen, Rechten an Ergebnissen und Guide Stufe 3, außerdem der Merge-Wächter. 1.9.6 ist veröffentlicht und bringt den Chat in der eigenen Web-App: eine Sitzung je geöffnetem Buch, Chat weiterführen mit Verlauf und Kosten, KI-Aufträge auf markierten Textstellen, Chat unten in der Abschnittsseite; dazu Umbau-Erkennung (#1072), PR-Prüfung am Buch-Branch (#1085) und Branch-Abruf ohne Bäume (#950). 1.9.5 ist veröffentlicht und bringt den zweiten Schritt von OpenHands Cloud in der eigenen Web-App: eine Sandbox für die ganze Bibliothek, Verbindungscheck beim Öffnen eines Buchs, Auftrag nur mit geöffnetem Buch und ein eigener Ordner je Auftrag; außerdem gleicht die Abschnittsnummerierung Überschrift und Tabelle an (#1135). 1.9.4 übernimmt den Stand der als 1.9.3 vorbereiteten Fassung; 1.9.3 ist nicht als eigenes Release erschienen. Prüfungen-Tabelle und Schreibpraxis-Strecke sind mit 1.9.1 veröffentlicht; Analyse, Recherche und die Vorbereitung der Kapitelüberarbeitung mit 1.9.2; Import, Figurenbilder und Anekdoten in der eigenen Web-App mit 1.9.4. Aus dem Meilenstein v1.9.0 bleiben das Quellenformular (#1145), der Editor-Spike (#1144), der OpenHands-Chat in der PWA (#1143), das Leser-Feedback (#1073, #1074), die Erinnerungs-Queue (#1032), Kommentare ohne KI (#1031) und das Plugin Leserunde offen; die Mini-Stufe für schwache Handys (#1110, erst nach Messwerten) bleibt ebenfalls offen.

## Geplant (Planung, keine Zusage)

Die folgende Folge beruht auf der Feinplanung 1.9.6–1.9.10 vom 14. Dezember 2026 und den Issue-Zuordnungen der Coding-Queue. Ältere Meilensteinbeschreibungen nennen teilweise noch andere Inhalte; für die unten genannten Teilaufträge gilt die neuere Zuordnung. Daraus entstehen keine neuen Freigaben oder Umsetzungsgarantien.

| Version | Vorhaben in der Planung |
|---|---|


| **1.9.13 · Anschluss** | Web-App offline mit Git im Browser (#61, Stufe A2 nach Freigabe), Abnahme F1/F2 (#1268) |
| **Später** | KI-Quelle/Grundgerüst (#525), Website-Register und Karte (#828), Hörbuch-Workflow und Plugin (#1007) |
| **2.0 · Figurengespräch** | Stufe 3 (#431) und zugehörige Gesprächsaktionen |
| **2.1 · Veröffentlichen** | Plugins „Guide“ und „Veröffentlichen“, Trailer-Export im Plugin „Film“ |
| **2.2 · Gestaltung** | Auswahl von Website-Themen in der Web-App (#972, spätestens für diese Version vorgemerkt) |
| **2.5 · Übersetzung** | Übersetzung des Buchs (#75) |

Aus der Planung für 1.9.6 bleibt nichts offen; der Editor-Spike (#1144) wurde als nicht geplant geschlossen. Offen aus der früheren Planung für 1.9.5: Modelle/Preise (#661) und Fehlermeldungen aus Forks (#660). Offen aus der früheren Planung für 1.9.4: Assistenten-Grundsatz (#659) und Self-Publishing-Prüfung (#655). Die Upload-Architektur (#616) ist entschieden: keine eigene API und kein eigener Speicher.

Die groben Schritte aus `workflow.yml` bleiben Planungsrahmen. Die feinere Queue-Zuordnung oben hat bei widersprechenden älteren Zielangaben Vorrang; sie ändert nicht von selbst die Roadmap-Beschlüsse. Verbindlich verfügbar ist nur, was ein veröffentlichter Release ausliefert.

---


<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
