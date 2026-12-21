# Anleitung: vom leeren Repository zur ersten Auflage

Deutsch · [English](USER-GUIDE.en.md)

Diese Anleitung führt einmal durch den ganzen Weg. Du brauchst ein GitHub-Konto und einen KI-Chat-Assistenten, idealerweise mit GitHub-Verbindung und Internetrecherche. Git, die Versionsverwaltung aus der Softwareentwicklung, sichert die gespeicherten Buchstände und macht Änderungen vergleichbar und wiederherstellbar. Die Bedienung läuft im Chat; Git-Kenntnisse sind dafür nicht erforderlich.

Die drei grafischen Übersichten haben eigene Seiten:

- [Buchablauf](BUCHABLAUF.md): von **Neues Buch** über den wiederkehrenden Kapitelkreis zur fertigen Auflage.
- [Erstellungskreislauf](ERSTELLUNGSKREISLAUF.md): einen Abschnitt mit Recherche, Brainstorming, neuen Eingaben und Überarbeitungen entwickeln.
- [Speichern, Übernehmen und Abschließen](SPEICHERN.md): Buchänderungen und Gesprächssicherung, ihre Zustände und getrennten Bestätigungen.

**Für textorientierte Bücher, nicht für Bildbände oder Fotobücher:** Eine Szene entspricht einem Abschnitt; pro Abschnitt höchstens ein Medium. Mit eingeschalteter [Feingliederung](MEDIENPLATZIERUNG.md#feingliederung) gilt ein Medium je Unterabschnitt (#707). Die geplanten Positionen, Textumfluss und Größenwahl erklärt [Medien im Abschnitt](MEDIENPLATZIERUNG.md).

## Einstieg mit OpenHands

OpenHands ist ein agentischer Zugang, der direkt im Repository arbeitet. Der Kurzweg in fünf Schritten: Repository verbinden, Startprompt aus `START.md` schicken, erste Sitzung starten, Buch öffnen, loslegen. OpenHands übernimmt Chat, Dateien, GitHub, Tests und Vorschauen ohne lokale Installation. GhostWriter berechnet nichts zusätzlich; es gilt der Tarif deines OpenHands-Zugangs. Details, Rollen und Grenzen: [Chat-Apps → Einstieg mit OpenHands](CHAT-APPS.md#einstieg-mit-openhands-1373).

## 1. Repository anlegen

1. Öffne das [GhostWriter-Repository](https://github.com/ploeffler/GhostWriter) und wähle **Use this template → Create a new repository**.
2. Wähle einen Namen (z. B. `meine-buecher`) und **Private**: Ein Manuskript soll meist nicht öffentlich sein. (Ein Fork eines öffentlichen Repositorys ist immer öffentlich.)
3. Damit neue GhostWriter-Versionen automatisch ankommen, einmalig die Schritte unter [Updates → Eigenes Buch anlegen](UPDATES.md#eigenes-buch-anlegen) erledigen.

Dein Repository ist eine **Bibliothek**: Der Standard-Branch enthält das Programm, jedes Buch bekommt später einen eigenen Bereich (Branch `buch/<kurztitel>`). Du kannst also mehrere Bücher in einem Repository führen.

## 2. Chat mit GitHub verbinden

Verbinde deinen Chat-Assistenten mit GitHub und gib nur dieses Repository frei. Wie das in den gängigen Apps geht, steht in [Chat-Apps](CHAT-APPS.md) und [Connector einrichten](CONNECTOR-SETUP.md). Ohne GitHub-Verbindung geht es auch: Der Assistent gibt die Dateien dann im Chat aus, und du überträgst sie selbst.

## 3. Ersten Chat starten

Öffne einen neuen Chat und schicke den Link zu deinem Repository, z. B. `https://github.com/<du>/meine-buecher`. Der Assistent liest `START.md`, sagt dir, was er in dieser Umgebung kann (GitHub lesen und schreiben, Internetrecherche), und zeigt das **Bücherregal**. Ohne GitHub-Verbindung hängst du `START.md` an oder kopierst den Startprompt daraus ([Grundsätze → Zum Startprompt](GRUNDSAETZE.md#zum-startprompt)).

## 4. Neues Buch anlegen

Klicke im Bücherregal auf **Neues Buch** (oder schreib `Neues Buch: <Titel>`). Gib den Arbeitstitel ein, optional Kurztitel und Autor; das Formular zeigt dir den Namen des neuen Bereichs und warnt, wenn er schon vergeben ist. Für Reise- und Sachbücher mit mehreren Bildern je Abschnitt setze **Feingliederung** (Unterabschnitte, ein Medium je Unterabschnitt). Nach **Anlegen** hat das Buch seinen eigenen Branch. Bilder dazu: [So sieht es aus](DIALOGE.md).

**Schreibziele und Fortschritt:** Im Bücherregal und in der Projektübersicht steht bei jedem Buch, wie viele Wörter im Manuskript stehen, wie sich der Stand in den letzten Wochen entwickelt hat und – wenn du ein Ziel setzt – wie viele Wörter bis zum Zieltermin noch fehlen und welches Tempo dafür nötig ist. Die Zahlen kommen aus den Commits auf den Manuskriptdateien; du trägst sie nicht von Hand ein. Ein Ziel ist freiwillig und steht in `ghostwriter.yml`:

```yaml
writing_goals:
  words: 80000
  deadline: 2027-03-31
  words_per_day: 500
  label: Rohfassung
```

Ohne `writing_goals` bleibt der Fortschritt ohne Ziel sichtbar. Es gibt keine Erinnerungen; die Anzeige ist nur ein Hinweis. Details: [Datenmodell](DATA-MODEL.md#schreibziele-und-fortschritt-656).

## 5. Einstiegsdialog bis zur Gliederung

Der Assistent führt dich durch die Fragen zu Thema, Ziel, Zielgruppe, Buchtyp, Sprache und Stil. Wo es feste Antwortmöglichkeiten gibt, erscheinen **Auswahlkarten** zum Anklicken; alles andere ist Gespräch. Gemeinsam entsteht die Gliederung: Kapitel, Abschnitte, ihre Ziele und Kurzbeschreibungen.

Bis du die Gliederung ausdrücklich freigibst, werden keine weiteren Buchdateien angelegt. Eine ausdrücklich beauftragte Sitzungssicherung wird getrennt vom Manuskript gespeichert. Danach überträgt der Assistent die Struktur in **einem** Commit; dabei fragt er auch, ob gespeicherte Änderungen künftig sofort übernommen werden sollen (einfacher, wenn du allein schreibst).

## 6. Am Buch arbeiten

Die **Projektübersicht** zeigt alle Kapitel mit Status und Kosten (nur KI-API-Aufrufe; „≈“ heißt geschätzt; eine Aufstellung nach tatsächlich, geschätzt, manuell und unbekannt gibt `python3 scripts/costs.py . summary`, eine Rechnung trägst du mit `costs.py . add` ein; `costs.py . summary --by month|provider|activity|chapter|section` wertet nach Monat, Dienst, Aufgabe, Kapitel oder Abschnitt aus; Schätzungen entstehen automatisch je Aufruf aus der Preistabelle in `providers.yml` und werden mit dem EZB-Referenzkurs des Tages in deine Währung umgerechnet, der Originalbetrag bleibt am Eintrag); ein Klick öffnet die **Kapitelansicht** mit ihren Abschnitten, ein weiterer den **Abschnitt**.

Die Arbeit ist ein [Erstellungskreislauf](ERSTELLUNGSKREISLAUF.md): Du kannst jederzeit neue Ideen, Vorgaben und Material einbringen. Je nach Inhalt geht es zurück zu Recherche, Brainstorming oder Überarbeitung. Sind die Abschnitte abgeschlossen, folgen Prüfung und Abschluss des ganzen Kapitels; für weitere Kapitel wiederholt sich dieser [Kapitelkreis](BUCHABLAUF.md).

- **Recherche:** je Abschnitt („Recherche sofort“) oder für ein ganzes Kapitel (Lupe neben Ziel und Kurzbeschreibung). Ergebnisse kommen mit Quellen und als Vorschlag.
- **Figurengespräch:** Mit `Figurengespräch <Name>` sprichst du im Chat mit einer deiner Figuren. Der Assistent antwortet in ihrer Rolle, mit ihrer Sprechweise, ihren Eigenschaften und Beziehungen aus dem Figurenprofil. Was über Profil und Text hinausgeht, ist erfunden und kein Buchwissen. Während des Gesprächs wird nichts gespeichert. Mit `Gespräch beenden` verlässt der Assistent die Rolle und zeigt, was neu war, etwa eine Eigenschaft oder ein Stück Vorgeschichte; ins Figurenprofil kommt nur, was du auswählst, ins Manuskript nichts. Die Figur kennt standardmäßig den bisherigen Buchstand; mit `Figurengespräch <Name> bis 5.2` (oder `bis Kapitel 5`) weiß sie nur, was bis zu dieser Stelle geschehen ist, mit Quelle je Eintrag („belegt“ aus der Zeitleiste, wenn das Ereignis die Figur nennt, sonst „angenähert“: Ereignisse in Abschnitten, in denen sie vorkommt; #430). Eine eigene Gesprächsansicht für v1.5 (#431). **Steuerkarte (#431):** Wo dein Client Widgets zeigt, steuert eine Karte neben dem Chat das Gespräch: Figur und Stelle im Buch wählen, „Gespräch beginnen“; während des Gesprächs „Gespräch beenden“, „Stelle ändern“ und „Figur wechseln“ (je Klick eine Nachricht). Das Sprechen läuft weiter im Chat, die Karte kann die Antworten der Figur nicht lesen. Danach zeigt die Karte „Erkenntnisse“ als Vorschläge: nichts ist angekreuzt, du wählst einzeln aus und bestätigst; erst dann kommt etwas ins Figurenprofil. Ohne Widgets gilt die Textfassung (`character-talk --text`).
- **Als Figur sprechen:** Mit `Als <Name> sprechen` geht es umgekehrt: Du sprichst als die Figur, und der Assistent antwortet als Gesprächspartner. Bei Biografien und Familienbüchern kann sich auch die Person selbst hinsetzen und erzählen, etwa ein Elternteil, das mit Computern nichts anfangen kann. Vorher legst du fest, woraus der Assistent antwortet: **nur Buchwissen**, **nur Recherche/Hintergrund** (mit Quellen) oder **Buch + Recherche**. Kurz geht das mit `Als Vilmos sprechen: Buch + Recherche`. Spricht die Person selbst, fragt der Assistent dich vorher, ob sie einverstanden ist, dass ihre Aussagen ins Buchprojekt kommen, und ob nach jeder Antwort still gesichert werden soll. Am besten schaltest du den Sprachmodus der Chat-App ein. Die Person sieht dann nur das Gespräch: keine Befehle, keine Fachbegriffe, keine Meldungen. Was nicht zum Buch passt, wird nicht korrigiert; der Assistent fragt höchstens freundlich nach. Nach dem Ende (`Gespräch beenden` oder „danke, das reicht“) bekommst du die Auswertung: das Gespräch sichern, Neues für das Figurenprofil, Einträge für die Chronologie (Belegstand „Angabe“, mit dem Gespräch als Quelle) und die Widersprüche. Gespeichert wird nur, was du auswählst, ins Manuskript nichts.
- **Zeitleiste:** Mit `Zeitleiste` siehst du die Chronologie deines Buchs: was wann geschah, mit Quelle und Belegstand (belegt, Angabe, unsicher, Romanfreiheit), auch bevor Text da ist. Der Assistent schlägt Einträge aus Figuren, Orten, Recherche und gespeicherten Gesprächen vor; gespeichert wird nur, was du auswählst. Oben steht, wo die Daten nicht zusammenpassen, etwa zwei Daten für dasselbe Ereignis oder Lebensabschnitte, die sich überschneiden. Die Grafik zeigt je Figur eine Spur mit Lebensabschnitten und Ereignissen auf einer gemeinsamen Zeitachse, Farbe für den Ort, Form für den Belegstand; mit „von“ und „bis“ oder einem Klick auf eine Jahreszahl siehst du dichte Zeiträume genauer. Den Knopf dafür findest du auch in der Projektübersicht. Verknüpfst du eine Stelle der Text-Zeitleiste mit einem Eintrag, meldet GhostWriter, wenn Jahr oder Kapitel im Text nicht dazu passen. Die Analyse „Chronologie“ liest deine Unterlagen (Figuren, Orte, Quellen, Recherche, deine eigenen Beiträge in gesicherten Gesprächen), nie das Manuskript, und schlägt Einträge mit Zitat vor; ein Datum nur, wenn es dasteht, „belegt“ nur aus Quellen und Recherche. Für einen Roman ohne Kalenderjahr zählt die Chronologie in Tagen ab einem Bezugstag („Tag −3“, „Tag 0, 6:42“), ohne ein Jahr zu erfinden; eine vorhandene Tabelle in `story/chronologie.md` kann GhostWriter als Vorschlag einlesen. Zum Ausdrucken oder Weitergeben gibt es die Action „Zeitleiste ausgeben“: Sie legt die Zeitleiste als HTML, PDF und PNG unter `story/` ab; ins Buch kommt sie nie.
- **Karte der Schauplätze (#648):** Haben deine Orte Koordinaten ([Position](BEDIENGLOSSAR.md#position-ort)), zeigt `Karte` sie auf einer Karte mit Gradnetz und Maßstab: das Zeichen sagt, woher die Koordinate stammt (bestätigt, aus der Vorlage, hergeleitet, geschätzt), ein Kreis zeigt die Genauigkeit. Aus der Chronologie kommt die Zeitachse: Einträge mit Ort sind Stationen, und je Figur verbindet eine Linie ihre Stationen in zeitlicher Reihenfolge. Du kannst auf eine Figur, ein Kapitel oder einen Zeitraum eingrenzen, auch in Erzähltagen. Erfundene Orte ohne Koordinate stehen in einer eigenen Liste; willst du einen erfundenen Ort trotzdem auf der Karte haben, gib ihm einen Ersatzort als geschätzte Position mit Notiz. Die Karte braucht kein Internet und keine Kartendienste. Im Chat kommt sie als Widget (`python3 scripts/render_view.py . map`, Filter `--character`, `--chapter`, `--from`/`--to`) oder als Text, als Datei mit `python3 scripts/places_map.py . export` (`story/karte.html`, mit `--format svg` nur die Karte als `story/karte.svg`). Für eine Abbildung im Vor- oder Nachsatz erzeugt `python3 scripts/places_map.py . export --format png --image mat-… --caption "…"` ein PNG (`story/karte.png`) und legt es als Entwurfsbild in den Teil; den Verweis setzt du in den Text, das Bild gibst du selbst frei. Ohne Freigabe druckt es keine Auflage.
- **Schreiben:** Ein Abschnitt wird erst geschrieben, wenn du **Schreiben erlaubst**. Ein **abgeschlossener** Abschnitt ist gesperrt: Für eine Änderung öffnest du ihn ausdrücklich **wieder** und erlaubst das Schreiben erneut.
- **Vor- und Nachspann:** Widmung, Vorwort, Prolog, Epilog, Nachwort, Glossar und Danksagung legst du bei Bedarf an (`Vor- und Nachspann` bzw. `Widmung`, `Glossar` …). Sie werden abgeschlossen wie Abschnitte; Widmung und Danksagung schreibst du selbst. Ins Glossar kommen Begriffe einzeln (`+ Begriff: Erklärung`), im Buch alphabetisch.
- **KI-Angabe:** In jedem Buch steht als Mindestangabe der Satz „Bei der Entstehung dieses Buchs wurden Funktionen einer KI genutzt, etwa für Rechtschreibung, Grammatik, Zeichensetzung und Quellenrecherche. *Autor* hat alle Inhalte geprüft und trägt die Verantwortung für den Text.“ Er braucht keine Bestätigung; die Aufzählung kannst du anpassen. Dazu gehört verpflichtend das Kennzeichen „KI-unterstützt“ (bei englischen Büchern „AI assisted“) als kleines Logo bei der Angabe, in allen Formaten; es lässt sich nicht abwählen. Ob darüber hinaus etwas im Buch steht, legst du selbst fest (`KI-Angabe`). GhostWriter schlägt dafür einen Satz aus den tatsächlichen Läufen vor. Bestätigst du den angezeigten Wortlaut eindeutig im Chat oder im Formular mit **OK**, speichert der Assistent ihn anschließend unverändert über `scripts/ai_disclosure.py set --text "…"` in `ghostwriter.yml` und committet die Änderung als **KI-Angabe geändert**. Erst dieser erfolgreiche Speicherschritt protokolliert die Bestätigung im Projekt; ein zusätzlicher Eintrag in `approvals.yml` ist nicht nötig. Ändern sich Modus oder Dienste-Nennung, muss der Wortlaut erneut bestätigt werden.
- **Ausgabe:** Wie Auflagen aussehen (Ränder, Schrift, Zeilenabstand, Kolumnentitel, Initialen, Formate, ISBN und Verlag im Impressum), stellst du im Formular `Ausgabe` ein; der nächste Probedruck zeigt es. Für den Druck gibt es dort auch das Profil deines Anbieters (KDP, BoD) und den **Umschlag** mit Rückenbreite, Beschnitt, Klappentext und ISBN-Strichcode; das EPUB bekommt dessen Vorderseite als Cover. Der Probedruck zeigt die Vorderseite als erste Seite, auf Wunsch auch jede Auflage (Einstellung „Vorderseite im PDF“). Wer selbst druckt, wählt das Format **Broschüre**: Das PDF ordnet die Seiten so an, dass du die Blätter beidseitig (Wenden an der kurzen Kante) druckst, aufeinanderlegst und in der Mitte faltest – bei Seitenformat A5 entsteht so aus A4-Blättern ein A5-Heft. Der Druckertreiber braucht dafür keine Broschürenfunktion.
- **Auszug als Teil-Auflage (#713):** Ein Auszug stellt freigegebene Kapitel, Abschnitte oder Unterabschnitte aus einem oder mehreren Büchern als eigenes Heft zusammen; er zählt nie als Auflage des Buchs. Der Auftrag steht unter `jobs/request-NNN.yml` (`type: excerpt`) mit Titel, Quellen (`book`, `units`), Reihenfolge (`given` oder `book`), Formaten und Seitenformat (auch A6). Bauen: `python3 scripts/build_edition.py <bibliothek> --excerpt jobs/request-NNN.yml`; `--check` prüft nur die Auswahl. Nicht freigegebene Teile werden genannt und weggelassen. Pflichtangaben (Herkunft, Stand, KI-Hinweis, kurzes Impressum) stehen im Auszug. Das Ergebnis liegt unter `editions/auszuege/<datum>-<kurzname>/`.
- **Speichern und übernehmen:** Jede Änderung wird zuerst gesammelt; mit **Buchänderungen übernehmen** steht sie im Buch (oder sofort, wenn du das eingeschaltet hast).
- **Befehle** gehen immer: `Start`, `Übersicht`, `Kapitel 3`, `Abschnitt 3.2`, `Neues Kapitel`, `Probedruck`, `Auflage`, `Hilfe`.

### Änderungspakete schnüren und übernehmen

Der [grafische Speicherablauf](SPEICHERN.md) zeigt die zwei Wege und die Zustände **vorbereitet**, **gespeichert**, **übernommen** und **abgeschlossen** (inhaltlich bestätigt). Sie bedeuten jeweils etwas anderes.

Zusammengehörige Änderungen werden zu einem **Änderungspaket** gebündelt. „Schnüren“ heißt, die Ergebnisse zu ordnen und dauerhaft als gemeinsames Paket zu speichern. „Übernehmen“ heißt, das geprüfte Paket in den vorgesehenen Projektstand einzufügen. Technisch heißen diese Schritte Pull Request (PR) und Merge; in Chat-Ausgaben verwenden wir Änderungspaket und übernehmen.

Für Gesprächsarbeit schreibst du **Session sichern**: Recherche, Brainstorming, Entscheidungen, Entwürfe und offene Punkte werden mit einem Änderungsschritt je geändertem Themengebiet in einem gemeinsamen Paket gesichert. Nach Abschluss des Dialogs über offene Punkte eines Abschnitts geschieht diese Sicherung automatisch. **Session laden** liest den gesicherten Gesprächsstand; **Session übernehmen** prüft das Paket, analysiert bei Fehlern die Ursache, versucht eine sichere technische Reparatur und übernimmt nach erneuter erfolgreicher Prüfung. Ein offenes Paket ist bereits gespeichert, aber noch nicht übernommen. Weder Speichern noch Übernehmen erteilen eine Text- oder Kapitelfreigabe.

Mit **Hilfe**, **Hilfe Befehle**, **Hilfe Änderungspakete** und **Hilfe Session** bekommst du passende Befehle und Beispielprompts. [Befehlsübersicht und Begriffe](HILFE.md) · [Bedienglossar](BEDIENGLOSSAR.md) · [Sicherung und Übernahme im Detail](SESSION-SICHERUNG.md).

## 7. Abschließen

- **Abschnitt abschließen** (🔒), wenn der Text steht. Danach ist er gesperrt; für Änderungen **wieder öffnen**. Offene Marker zeigt die Bestätigung als Warnung; in eine Auflage kommt der Abschnitt erst, wenn keine mehr offen sind.
- **Kapitel abschließen**, wenn alle seine Abschnitte abgeschlossen sind und das Kapitel zusammengeführt ist (Status „bereit zum Abschluss“).

Jedes Abschließen und Wiederöffnen ist eine eigene Bestätigung und wird protokolliert. Früher hieß das „freigeben“ bzw. „Freigabe zurücknehmen“; die Kürzel `FA`, `FS`, `FK` gehen weiterhin.

## 8. Probedruck

Im Formular **Neue Auflage** (oder mit `Probedruck`) entsteht ein PDF des aktuellen Stands zum Lesen oder Weitergeben, mit allen Kapiteln, offenen Markern hervorgehoben und dem Vermerk „Probedruck“. Es ist keine Auflage und ändert nichts.

Der Vermerk steht auf jeder Seite in einer eigenen roten Zeile unter der Seitenzahl und auf der Titelseite. Wie er auf der Titelseite aussieht, wählst du in den Ausgabeoptionen unter **Kennzeichnung im Probedruck**: rote Zeile, roter Rahmen mit Datum und Stand, oder zusätzlich ein Wasserzeichen „PROBEDRUCK“ auf der Titelseite bzw. auf allen Seiten. Unter **Gestaltung der Titelseite** gibt es neben „klassisch“ die Varianten „mit Linien“, „modern“, „gesperrt“ und „mit Querband“. Im Formular zeigt ein kleines Vorschaubild unter jeder Auswahl, wie die Titelseite bzw. der Vermerk aussieht; in der Textfassung geht es mit `Gestaltung der Titelseite: mit Linien`. Die Gestaltung gilt für PDF, EPUB und DOCX: Im EPUB übernimmt die Titelseite Ausrichtung, Schrift, Linien bzw. Band; Titel, Untertitel und Autor stehen dort aber immer in dieser Reihenfolge, und das Lesegerät kann einiges davon überschreiben. Im DOCX bekommen Titel, Untertitel und Autor Ausrichtung, Schrift, Linien bzw. Band; eine eigene Titelseite mit Seitenumbruch gibt es dort nicht. Die Kennzeichnung im Probedruck (Rahmen, Wasserzeichen) gibt es nur im PDF.

Enthalten ist der übernommene Buchstand. Noch offene Änderungen zuerst übernehmen, wenn sie im Probedruck erscheinen sollen.

**Vorabfassung:** Ist ein Stand fertig genug, um ihn festzuhalten (etwa für Testleser), aber noch nicht die Auflage, sag `Vorabfassung`. Sie entsteht wie ein Probedruck, trägt aber den Vermerk „Vorabfassung 1“ (2, 3 …) und bleibt dauerhaft als Vorab-Release (Pre-Release) mit eigenem Tag im Repository liegen, statt nach 14 Tagen zu verschwinden. Die Auflagennummer ändert sich nicht. Die Nummern zählen über alle Auflagen weiter. Vor dem Anlegen fragt der Assistent nach, weil ein Tag und ein Release entstehen. Im Formular „Neue Auflage“ gibt es dafür auch den Knopf „Vorabfassung“ neben „Probedruck“: Der erste Klick zeigt, welcher Tag entsteht, erst der zweite legt die Vorabfassung an. Die Projektübersicht zeigt danach die letzte Vorabfassung mit Datum und Link zum Release neben der Auflage.

**Lesefassung:** Beim Öffnen eines Kapitels oder Abschnitts kommt der Text als Markdown-Datei neben die Chatansicht – auch in ChatGPT Work und Codex mit den tatsächlich verfügbaren Dateiwerkzeugen. In Codex wird das Dateipanel verwendet; „zur Anzeige vorgemerkt“ bestätigt noch keine geöffnete Ansicht. Der vollständige Text wird nicht zusätzlich in den Chat kopiert. Nach Änderungen wird dieselbe Datei aktualisiert, auch für noch nicht ins Manuskript gespeicherte Vorschläge; diese sind als solche gekennzeichnet und erteilen keine Freigabe. `Lesefassung aus/an` gilt nur für diesen Chat, unabhängig von „Darstellung: erweitert“. Ohne passende Vorschau erhältst du die Datei oder einen Link mit einem Hinweis auf die Grenze. Ohne Skriptausführung bleibt die Action „Manuskript ausgeben“ (Format `md`) für gespeicherte Arbeitsstände der Ersatzweg. Einzelheiten: [Chat-Apps](CHAT-APPS.md#lesefassung-neben-der-ansicht-289).

**Manuskript ausgeben:** Mit `Manuskript ausgeben` (oder `Manuskript ausgeben Kapitel 3` für ein Kapitel) entsteht ein PDF des Arbeitsstands, das du direkt im Chat herunterladen kannst. Abschnitte mit Text stehen darin wie im Probedruck. Abschnitte ohne Text erscheinen als Kasten „Geplant“: Ziel und Inhalt in Stichworten, was schon erledigt ist (Recherche, Brainstorming) und was noch offen ist. Die Stichworte kommen unverändert aus deinen Angaben; die KI schreibt nichts dazu. Vorn steht eine Übersicht, wie viele Abschnitte Text haben und wie viele noch geplant sind. Kann dein Chat keine Dateien übergeben, bekommst du stattdessen den Link zum Download auf GitHub (14 Tage).

**Emoji im PDF:** Die Satzschriften des PDF haben keine Emoji. Seit 1.8.9 lässt der PDF-Satz Emoji und Symbole in Überschriften und Tabellenzeilen (Inhaltsverzeichnis, Arbeitsstand) aus und nennt sie in einer Meldung, statt leere Kästchen zu setzen. Im Fließtext sowie in EPUB und Word bleiben sie unverändert; wer sie im PDF braucht, schreibt sie als Wort.

**Öffentliche Website, Entwurfsansicht und Lizenz:** Mit `public.content: draft` im Buch zeigt die Website der Bibliothek alle Abschnitte mit Text; nicht abgeschlossene tragen die Kennzeichnung „Entwurf“, es entstehen keine Freigabeeinträge, Downloads und Auflagen bleiben unverändert. Ohne Angabe bleibt es bei `approved` (nur abgeschlossene Abschnitte). Die Lizenz aus `public.license` des Buchs steht in der Fußzeile der Buchseite und der Leseseiten. Löschst du einen Buch-Branch, startet das Bücherregal die Website neu, damit das Buch verschwindet; ob veröffentlicht wird, entscheidet weiter `site.yml`. Details: [Datenmodell](DATA-MODEL.md).

**Private Bibliothek, öffentliche Seite (`public.site_repo`):** Soll nur die Seite öffentlich sein und nicht das Repository, trägst du in `ghostwriter.yml` unter `public` zusätzlich `site_repo: owner/name` ein (das öffentliche Seiten-Repo). `site.yml` baut dann weiter in der privaten Bibliothek und legt nur das fertige `_site` als neuen Stand auf `gh-pages` des Seiten-Repos (`scripts/site_publish.py`); im Seiten-Repo stellst du Pages einmal auf „GitHub Actions“. Schreibrecht nur für dieses eine Repo: entweder ein Deploy-Key (Secret `SITE_DEPLOY_KEY` mit dem privaten Schlüssel; im Seiten-Repo unter Settings → Deploy keys mit „Allow write access“) oder ein fein abgestufter Token (Secret `SITE_TOKEN`, nur „Contents: read and write“ für das Seiten-Repo). Fehlt der Schlüssel, ist er abgelaufen oder fehlt das Repo, sagt der Lauf das im Klartext; der Schlüssel steht nie im Log. Ist die Bibliothek privat, entfallen auf der Seite die Links, die ins Bibliotheks-Repo führen (Auflagen und „Fehler melden“) – Gäste könnten sie nicht öffnen. Nach dem Schieben prüft der Lauf, ob Pages im Seiten-Repo auf „GitHub Actions“ steht, und nennt die Adresse in der Zusammenfassung; eine falsche Quelle macht den Lauf nicht rot. Danach ruft der Lauf die Adresse ab und vergleicht sie mit der veröffentlichten `site-status.json` – so steht in der Zusammenfassung, ob dort wirklich dieser Stand liegt oder Pages noch baut. Trockenlauf: `python scripts/site_publish.py _site --repo owner/name --dry-run`; `library.py check` prüft den Namen und warnt, wenn `site_repo` auf die Bibliothek selbst zeigt.
**Buchtext im öffentlichen Repository:** Eine öffentliche Website macht das Repository nicht privat. Liegt die Bibliothek öffentlich auf GitHub, ist dort jeder Buch-Branch lesbar, mit allen Entwürfen und früheren Fassungen – auch Bücher ohne `public.show`. `python3 scripts/site_exposure.py --repo <owner>/<name>` prüft das und nennt je Buch, wie viele Wörter die Website zeigt und wie viele nur im Repository stehen; Manuskripttext gibt es nie aus. Ohne `--public` oder `--private` fragt das Skript die Sichtbarkeit über die GitHub-API ab; ist sie unbekannt, warnt es nicht. Rückgabewert 1 heißt: Es gibt verborgenen Text. Das Skript prüft nur und ändert nichts. Wer private Bücher und trotzdem eine öffentliche Seite will, hält die Bibliothek privat und trägt `public.site_repo` ein (siehe oben, #925). Ist das Repository öffentlich, zeigt die Web-App unter **Einstellungen › Konto** dieselbe Warnung je Buch-Branch, ohne Manuskripttext zu lesen ([Öffentliches Repository](BEDIENGLOSSAR.md#oeffentliches-repository)).

**RSS-Feed und Änderungsverlauf:** Ist die Seite veröffentlicht, legt `scripts/build_site.py` neben dem Regal `rss.xml` und `aenderungen.html` an und verweist im Kopf jeder Seite per `<link rel="alternate">` auf den Feed. Der Feed meldet Änderungen, keine Bücher: Ein Eintrag entsteht, wenn sich der sichtbare Text eines Buchs gegenüber dem zuletzt veröffentlichten Stand geändert hat; mehrere geänderte Abschnitte eines Laufs stehen in einer Meldung. Ein reiner Wiederaufbau erzeugt keine Meldung, ein fehlgeschlagener Deploy zählt nicht, und verborgene Abschnitte oder Bücher mit `public.show: false` erscheinen nicht. Die Kennung hängt am Inhalt, das Datum bleibt stabil; kehrt ein Buch zu einem früheren Text zurück, entsteht keine neue Meldung. Der Feed hält höchstens 30 Meldungen. Den Stand der letzten Veröffentlichung liest der Bau aus `feed-state.json` der veröffentlichten Seite (`--feed-state-url`); ist er nicht erreichbar, gilt der Erstlauf und meldet die sichtbaren Bände einmal als neu. Lokal: `python3 scripts/build_site.py . -o _site --base-url https://… --feed-state vorher.json`. Ohne `--base-url` bleibt der Feed aus. **Feeds je Reihe (Stufe 2):** Jede Reihe mit einem veröffentlichten Band bekommt einen eigenen Feed unter `reihe/reihe-<kennung>/rss.xml`; die Startseite verlinkt ihn unter dem Regal. Er zeigt nur Meldungen dieser Reihe, mit Bandbezug („Band 2: …“), und stammt aus derselben Historie wie der Bibliotheksfeed. Der Zustand hält je Reihe bis zu 30 passende Ereignisse, damit eine wenig aktive Reihe nicht aus ihrem Feed fällt.


## PDF-Stil wählen

Ein PDF-Stil bündelt Schrift, Ränder, Kopf- und Fußzeile, Farben, Hintergrund und Rahmen. Das Plugin `pdf-gestaltung` liefert zwei Stile: `klassisch` und `modern`.

Im Chat:

```
python3 scripts/pdf_styles.py <buch> --list          # verfügbare Stile und aktuelle Wahl
python3 scripts/pdf_styles.py <buch> --style modern  # Stil im Buch wählen
python3 scripts/pdf_styles.py <buch> --off           # Wahl aufheben, wieder erben
```

In der Web-App steht auf der Projektübersicht die Karte **PDF-Stil** mit der aktuellen Wahl, ihrer Herkunft und einem Knopf zum Wechseln; „Wieder erben“ nimmt nur die Wahl im Buch zurück.

Die Wahl steht in `plugins/pdf-gestaltung/style.yml` im Buch; Bibliothek und Serie können dieselbe Datei als Vorgabe führen, das Buch überstimmt nur, was es ausdrücklich setzt. Eigene Werte in dieser Datei bleiben beim Wechsel erhalten. Der nächste Probedruck zeigt den Stil. Bildschirmhintergründe gehen ohne ausdrückliche Druckvariante nicht ins Druck-PDF.

## 9. Erste Auflage

Sind die gewünschten Kapitel abgeschlossen, öffne **Neue Auflage**: Name, Erscheinungsdatum, Formate (PDF, Word, E-Book) und Release Notes. Mindestens ein Kapitel muss abgeschlossen sein; die enthaltenen Abschnitte müssen ebenfalls abgeschlossen und frei von offenen Markern sein. Offene Buchänderungen zuerst übernehmen. Vor der Auflage prüft der Assistent mit `scripts/rechte.py` die vorhandenen Angaben zu Personen, Zitaten, Liedtexten, Marken und Bildern. Das ist keine Rechtsberatung; Befunde sind Hinweise, der Autor entscheidet. Mit `rights.block: true` sperren hohe Befunde die Auflage ([Rechte-Prüfung](QUALITAETSSICHERUNG.md#rechte-prüfung-650)).

Der Assistent zeigt die Release Notes zur Freigabe und bereitet ein eigenes Änderungspaket für die Auflage vor. Dessen Übernahme bestätigst du ausdrücklich, auch bei eingeschaltetem „sofort übernehmen“. Erst danach baut GitHub die Dateien und veröffentlicht das Release mit Tag. Ein fehlgeschlagener Aufbau ist noch keine fertige Auflage. Veröffentlichte Auflagen bleiben unverändert; Korrekturen kommen in die nächste. Den Gesamtweg zeigt der [Buchablauf](BUCHABLAUF.md).

## 10. Später weiterarbeiten

Den gesamten redaktionellen Kreislauf und die Git-Wege – einschließlich der Arbeit am PC mit oder ohne lokalem Clone – zeigt [Buchworkflow und Git-Wege](BUCH-WORKFLOW.md).

- **Neuer Chat:** In jedem Browser genügt der Link zu deinem Repository; ein Link auf ein Buch (`…/tree/buch/<kurztitel>`) öffnet direkt dessen Übersicht, ein Link auf eine Kapitel- oder Abschnittsdatei direkt diese Stelle. Lange Chats lieber neu beginnen; der gespeicherte Stand liegt im Repository.
- **Client wechseln:** Repository, ausgewähltes Buch und offene Änderungen gegen GitHub neu prüfen lassen. Ein alter Chat oder lokaler Stand ist kein Nachweis für den aktuellen Buchstand. Nicht gespeicherte Eingaben vor dem Wechsel sichern. Ein verbesserter automatischer Abgleich ist [geplant](WORKFLOW-MODEL.md#standabgleich-zwischen-clients-geplant).
- **Weitere Bücher:** jederzeit über **Neues Buch** im Bücherregal.
- **Profil:** Mit dem Befehl `Profil` hältst du fest, mit welchem Git-Benutzer der Assistent committet, welcher Autorenname vorbelegt ist und wie deine Standard-Erzählstimme klingt. Daraus entsteht ein Skill, den Claude beim nächsten Öffnen des Repositorys von selbst lädt; im Repository ändert er nur `assistant.yml` und `.claude/skills/` ([Chat-Apps](CHAT-APPS.md#automatisch-geladene-hinweise-136)).
- **Updates:** kommen automatisch, ändern nur Programmdateien und nie dein Buch ([Updates](UPDATES.md)).
- **Mit anderen am Buch arbeiten (#455):** Lade weitere Personen in GitHub als Collaborators ein (Repository → Settings → Collaborators; Leser mit „Read“, Bearbeiter mit „Write“). Im Buch legst du in `ghostwriter.yml` unter `team` fest, wer Eigentümer, Bearbeiter oder Leser ist und welcher Bearbeiter abschließen darf (`approve: true`); mit `name` und `email` erscheinen die Commits einer Person unter ihrem Namen statt unter deinem. Der Assistent nennt jedem seine Rolle und bietet nur erlaubte Aktionen an. Die GitHub-Rechte bleiben die eigentliche Grenze: Wer „Write“ hat, kann Dateien auch selbst ändern. Wer das ausschließen will, richtet zusätzlich eine Regel mit Pflicht-Review ein (Settings → Rules). Die Prüfung im Änderungspaket lehnt Abschlüsse und Auflagen von Personen ohne Freigaberecht ab, ebenso Änderungen an der Team-Liste durch Nicht-Eigentümer. Maßgeblich ist die Team-Liste vor der Änderung, und geprüft wird, wer den Pull Request angelegt bzw. gepusht hat.
- **Schon ein Buch aus v0.5?** Es läuft unverändert weiter. Wer mehrere Bücher möchte, wandelt das Repository einmal in eine Bibliothek um ([Updates → Von v0.5 auf v0.6](UPDATES.md#von-v05-auf-v06)).

## Repository umbenannt

Benennst du dein Buch- oder Bibliotheks-Repository auf GitHub um, leitet GitHub alte Adressen weiter. GhostWriter merkt sich den Namen aber an mehreren Stellen. Diese erste Stufe erkennt die Umbenennung und meldet sie:

- **Web-App:** Beim nächsten Öffnen fragt sie den aktuellen Namen ab, aktualisiert `gw.repo` und meldet die Umbenennung. Prüfe danach die GitHub-Pages-Adresse; alte Links werden von GitHub nicht weitergeleitet.
- **Einchecken:** QR-Codes auf Ausdrucken von vor der Umbenennung werden angenommen, wenn der alte Name auf das aktuelle Repository zeigt. Die Rückgabe nennt die Umbenennung. Ohne Netz bleibt die bisherige Ablehnung mit klarer Meldung.
- **Profil und Skill:** `python scripts/assistant.py . rename-repo owner/neuer-name` zieht `assistant.yml`, den Skill-Namen und `START.md` nach. Die Kopie des persönlichen Skills im Claude-Konto musst du dort von Hand ersetzen.
- **Tagesbericht:** Das Update meldet, wenn `assistant.yml`, `library.json` oder `origin` noch einen anderen Namen nennen.

Nichts wird dabei automatisch auf den Standard-Branch geschrieben; Profil und Skill änderst du bewusst.

## Grafische Cover gestalten

Sage im Chat beispielsweise: „Übernimm das Cremeweiß oben aus dem Coverbild für Rücken und Rückseite. Setze Titel, Untertitel und Autor in den freien oberen Bereich.“ Der Assistent zeigt den Farbwert, die betroffenen Flächen und einen Einstellungsvorschlag. Prüfe die Vorschau mit den aktuellen Buchtexten; erst nach deinem Speicherauftrag werden die Einstellungen für dieses Buch übernommen. Bildanalyse und Vorschau allein speichern nichts. Ein grafischer Verschiebeeditor ist nicht enthalten; die Textbereiche werden im Chat mit Zahlen eingestellt.

Titel, Untertitel und Autor bleiben mit den Projektdaten verbunden. Je Textteil sind Position, Breite, maximale Höhe, Ausrichtung, Schriftgröße, Serifenschrift/serifenlose Schrift, Fettdruck, Farbe, Umbruch und Sichtbarkeit einstellbar. Maße gelten in Millimetern ab der linken oberen Schnittkante der Vorderseite, Schriftgrößen in Punkt. Der Sicherheitsrand beträgt 10 mm. Nicht angepasste Textteile verwenden weiter die ausgewählte Vorlage. Ohne neue Angaben bleiben `classic`, `modern` und `plain` erhalten.

Die Farbauswahl kann eine Stelle im Originalbild oder Vorschlagsfarben einschließlich der Bildecken verwenden. Koordinaten der Bildstelle liegen zwischen 0 und 1, ab links oben, **vor dem automatischen Bildbeschnitt**. Der sichtbare Hex-Farbwert lässt sich korrigieren. Farben können je Fläche gesetzt werden; vorhandene Farben anderer Flächen bleiben erhalten. Transparente Bildstellen werden für die Farbauswahl auf Weiß dargestellt.

**Bereits fertig beschriftetes Bild:** Wähle `image_mode: finished`. Dann erscheint auf der Vorderseite keine zusätzliche Beschriftung; Rücken und Rückseite bleiben separat gesetzt. `motif` ist die Vorgabe für ein unbeschriftetes Motiv. Das Originalbild wird in beiden Fällen unverändert aufbewahrt. Eine automatische Erkennung vorhandener Schrift findet nicht statt.

**Klappentext auf der Rückseite:** Mit `back_blurb_position` steht der Klappentext oben (`top`, Vorgabe), in der Mitte (`middle`) oder unten (`bottom`). Unten endet er 8 mm über Autorentext und Autorenbild; Strichcode und Preis bleiben unten rechts. Sage zum Beispiel: „Setz den Klappentext auf der Rückseite nach unten.“ Ein sehr langer Klappentext kann unten bis an den oberen Rand reichen; prüfe deshalb die Vorschau.

**Fertige Vorderseite als Datei** (#324): Liegt die Vorderseite schon fertig gestaltet vor, etwa als `cover/vorderseite.pdf`, trägst du sie als `cover.front` ein (PDF, JPG oder PNG, im Buchformat, gern mit Beschnitt). Sie kommt unverändert ins Buch, ohne zusätzlichen Titel: als erste Seite im PDF und als Cover im EPUB. Ohne `cover.front` nimmt GhostWriter die Covervorlage. Im Probedruck steht die Vorderseite vorn, gefolgt von einer Leerseite, damit die Titelseite rechts bleibt („nie“ schaltet das ab); für Auflagen stellst du „Vorderseite im PDF“ auf „im Probedruck und in Auflagen“ (`typesetting.pdf_cover: always`). Der Vermerk „Probedruck – nicht zur Veröffentlichung“ steht weiter auf den Innenseiten, nicht auf der Vorderseite. Passt das Seitenverhältnis nicht zum Buchformat, wird nichts verzerrt: Die Auflage bricht mit einem Hinweis ab, der Probedruck entsteht ohne Vorderseite. Druck-PDF, Broschüre und Umschlag bleiben unverändert.

**Vorschau und Grenzen:** Vorderseitenvorschau, Druckumschlag und EPUB-Cover verwenden denselben Satzweg. Das Bild wird proportional füllend zugeschnitten; prüfe freie Flächen deshalb in der tatsächlichen Vorschau. Zu hohe Textblöcke und nicht passende Wörter stoppen die Ausgabe statt unbemerkt über den Textbereich zu laufen. Ohne eigene Textbereiche brechen Titel, Untertitel und Autor der Vorlagen am Wortende um; ist ein einzelnes Wort breiter als die Vorderseite, wird seine Schrift so weit verkleinert, dass es passt, und die Ausgabe nennt die neue Größe (#326). Verkleinere dann die Schrift oder ändere den Bereich. Kontrast, Motivüberlagerungen und die Eignung des Bildausschnitts prüfst du visuell. Die Vorschau ist ein JPEG mit 150 dpi ohne Beschnitt; Druckausgabe ist ein PDF mit Beschnitt. Die Rückenbreite braucht weiterhin korrekte Buch-/Druckdaten. Vorschau und Hilfslinien ersetzen keine Druckfreigabe. DOCX und das normale Innenteil-PDF erhalten durch diese Einstellungen kein Cover.

### Lokale Werkzeuge für die Covergestaltung

Die allgemeinen Werkzeuge benötigen kein eigenes Buchskript. Farbauswahl benötigt Pillow; Satz benötigt XeLaTeX mit TikZ/TeX Gyre, Rastervorschau außerdem Poppler (`pdftoppm`). Die Coverdaten liegen in `ghostwriter.yml`; `project.title`, `project.subtitle` und `project.author` bleiben die Textquellen.

```sh
# Nur lesen: Farben vorschlagen oder eine Bildstelle abfragen
python scripts/cover_design.py BUCH colors
python scripts/cover_design.py BUCH colors --point 0.5 0.1
python scripts/cover_design.py BUCH show
# Erst nach Speicherauftrag: nur die genannten Flächen ändern
python scripts/cover_design.py BUCH set '{"panel_backgrounds":{"spine":"#EEDDCB","back":"#EEDDCB"}}'
# Ungespeicherten Vorschlag prüfen; Originaleinstellungen bleiben erhalten
python scripts/cover_design.py BUCH preview '{"panel_backgrounds":{"back":"#EEDDCB"}}' --pages 200 --out /tmp/cover-preview.pdf --front-jpg /tmp/cover-preview.jpg
```

Ein vollständiges Beispiel für die drei Textbereiche (A5) steht unten. Der Assistent kann diese Angaben über `cover_design.py BUCH set` als JSON-Patch übernehmen. `preview` prüft einen ungespeicherten JSON-Vorschlag im Speicher; Vorschauausgaben außerhalb des Originalbilds ablegen. Keine Programmdateien für ein einzelnes Buch ändern.

```yaml
cover:
  image: cover/motiv.png
  image_mode: motif
  panel_backgrounds:
    spine: '#EEDDCB'
    back: '#EEDDCB'
  text_boxes:
    title: {x: 12, y: 12, width: 124, height: 24, font_size: 24, color: '#312A24', align: center, bold: true}
    subtitle: {x: 12, y: 39, width: 124, height: 12, font_size: 13, color: '#312A24'}
    author: {x: 12, y: 55, width: 124, height: 12, font_size: 14, color: '#312A24'}
```

`visible: false` blendet einen Textteil aus. `font: serif` oder `sans` wählt die Schriftgruppe. `break_after: [2]` erzwingt nach dem zweiten Wort einen Umbruch; passt die Position nach einer Textänderung nicht mehr, stoppt die Ausgabe mit einem Hinweis. Sonst erfolgt der Umbruch anhand der Breite. `background_targets` begrenzt die Verwendung von `background` auf `front`, `spine` und/oder `back`; ausdrücklich gespeicherte `panel_backgrounds` haben Vorrang. Nicht ausgewählte Flächen ohne eigenen Farbwert verwenden die Standardfarbe. Das Bild überdeckt weiterhin die Vorderseitenfarbe. Ein JSON-Patch ändert nur genannte Felder; Textbereiche und Flächenfarben werden einzeln zusammengeführt. `null` entfernt eine individuelle Angabe, etwa `{"text_boxes":{"title":null}}` für die Rückkehr zur Vorlage.


## Erster Start der Web-App

Öffnest du die Web-App (`https://ploeffler.github.io/GhostWriter/app/`) in einem Browser, in dem noch kein Token, kein früher geöffnetes Repository und keine nicht hochgeladenen Änderungen liegen, führt dich die geführte Einrichtung in sechs Schritten durch den Start:

1. **Willkommen:** was die App kann und was nicht (kein Chat; Speichern legt ein Änderungspaket an, ins Buch kommt es erst nach deiner Bestätigung); Sprache Deutsch oder Englisch. Auf Englisch ist bisher nur die Einrichtung übersetzt, die übrigen Ansichten sind deutsch.
2. **GitHub-Konto:** Ein Token gehört immer dem Konto, das auf github.com gerade angemeldet ist. Prüfe das über den Link. Trägst du das Konto ein, mit dem du arbeiten willst, erkennt die App ein falsches Konto im nächsten Schritt von selbst.
3. **Token anlegen:** Link zum Formular für einen Fine-grained Token, die nötigen Rechte als Liste (Contents und Pull requests mit Lesen und Schreiben, Actions optional für Läufe). Nach dem Einfügen prüft die App den Token und zeigt „Angemeldet als …“ mit Bild. Erst dann wird er gespeichert, nur in diesem Browser. Falsches Konto: Der Token wird nicht gespeichert bzw. wieder gelöscht, und du kommst zurück zu Schritt 2.
4. **Bibliothek wählen:** Die App durchsucht die Repositories, die der Token erreicht (höchstens 60), und bietet nur die mit GhostWriter-Inhalt an (`library.json` oder `ghostwriter-index.json`). Gibt es keinen Treffer, erklärt sie, wie du eine Bibliothek anlegst oder den Zugriff des Tokens erweiterst; du kannst `owner/repo` auch von Hand eintragen.
5. **Prüfen, was geht:** Rechte des Tokens am gewählten Repository und was dieses Gerät kann (ohne Netz schreiben, App installieren, Sprachnotiz, Modell im Browser …), dazu „App installieren“, wenn der Browser das anbietet. Bei „Modell im Browser“ prüft die App den Arbeitsspeicher schon vor dem Download und sagt bei zu wenig Speicher, dass das Modell auf diesem Gerät nicht geht; dann hilft der Chat mit GhostWriter oder ein Rechner. Das Schreibrecht für Änderungspakete zeigt sich erst beim ersten Speichern.
6. **Fertig:** öffnet das Bücherregal.

Jeder Schritt lässt sich überspringen, „Einrichtung beenden“ führt zur bisherigen Startseite. Gespeichert wird nur, was du anklickst (Sprache, geprüfter Token, gewählte Bibliothek). Erneut starten: **Einstellungen › Verbindungen › Einrichtung erneut starten** oder auf der Startseite **Geführte Einrichtung starten**. Noch nicht am echten Gerät abgenommen.

## KI-Standard für die ganze Bibliothek

Öffne **Einstellungen › KI**, ohne ein Buch zu öffnen. Verbindung, Modell und der lokale Server gelten dann für alle Bücher der Bibliothek; die Verbindungen stehen im Register **KI-Verbindungen der Bibliothek**. Gespeichert wird nach der Freigabefrage als Commit in `ai.yml` auf dem Standard-Branch. Die Seite nennt, woher die geltende Angabe kommt („aus Buch“ oder „aus Bibliothek“). Ein Buch mit eigener Angabe unter **KI-Verbindung** behält seine Wahl. Schlüssel bleiben im Browser und stehen nie in der Datei (#1125).

## KI-Verbindungen der Bibliothek

In **Bibliothek-Einstellungen › KI-Verbindungen der Bibliothek** stehen die Verbindungen als Liste: die vier festen Arten OpenHands, Claude (Anthropic), Google und OpenAI je einmal, dazu der eigene Server und beliebig viele weitere **OpenAI-kompatible** Verbindungen – etwa Open WebUI und Ollama nebeneinander (#1709). Je Verbindung wählst du das Modell, trägst den **KEY_NAME** ein und setzt die **Position**: 1 wird zuerst versucht, die weiteren dienen als Rückfall. **OpenAI-kompatible Verbindung hinzufügen** legt eine Zeile an, **Löschen** entfernt sie wieder; gespeichert wird beides erst mit **Verbindungen speichern**. „Modelle holen“ fragt die Modellliste bei der Verbindung ab; ohne Schlüssel oder Verbindung nennt die App den Grund. Eine Bibliothek aus einer früheren Fassung behält alle Einstellungen: die bisherigen fünf Zugänge stehen unverändert da, der bisherige Hauptzugang auf Position 1. Der Schlüsselwert liegt nur im Browser unter **Schlüssel**, nie in `ai.yml` oder `ghostwriter.yml`. Die Statuslampe zeigt je Verbindung „Schlüssel fehlt“, „Schlüssel gesetzt“ oder „aus“. Ein Buch kann nur Modell und Schlüssel überschreiben und der Cloud-Übertragung widersprechen; den Zugang wählt immer die Bibliothek (#1322a).

## Google (Gemini) als arbeitende Verbindung

Google Gemini ist seit 1.9.23 ein **Ausführer** wie Claude: Du trägst deinen Google-Schlüssel unter **Einstellungen › KI** ein, er bleibt in diesem Browser und steht nie im Repository, in keiner Meldung und in keinem Protokoll. Die App schickt das Kontextpaket direkt aus dem Browser an `generativelanguage.googleapis.com` und bekommt die Antwort in der festen Form zurück (Text, Modell, Verbrauch, Grund des Endes). Der Aufruf geht ohne eigenen Server; Google erlaubt ihn über CORS mit dem Kopf `x-goog-api-key` (#1713, geprüft in Q442).

**Kostenlose Prüfung:** „Prüfen“ liest nur die Modellliste (`GET /v1beta/models`) und macht **keinen Modellaufruf** – es entstehen keine Kosten. Die Prüfung sagt im Klartext, ob Google antwortet und wie lange es dauert, welche Schlüsselart vorliegt (API-Schlüssel, OAuth-Zugangstoken oder unbekannt), ob das gesetzte Modell in der Liste steht und wie viele Modelle abfragbar sind. Abkündigungsdaten nennt die Modellliste nicht; die Prüfung sagt das, statt zu raten. **Modelle holen** in der Zeile der Verbindung füllt dieselbe Liste in die Auswahl.

**Was der Anschluss ehrlich kann und was nicht:** zugesagt ist nur **Abbrechen**. Keinen Einheiten-Fortschritt (eine Anfrage, ein Lauf), keine Kostenzeile (Preise fehlen hier), keine Zusammenfassung, keinen Live-Text, keine langen Läufe und keinen Schreibzugriff aufs Repository. Für Umbauten über Dateien hinweg, Prüfläufe und alles, was das Repository verändert, bleibt OpenHands der Weg. Eine Auftragsart außerhalb von Chat, Analyse, Recherche, Kapitel und Figur meldet die Grenze im Klartext, bevor eine Anfrage hinausgeht; ohne Schlüssel startet nichts. Die Antwort ist an der Ausgabegrenze abgeschnitten, wenn der Grund `MAX_TOKENS` lautet – die App zeigt diesen Grund, damit niemand einen halben Text für voll nimmt.

**Hinweis des Anbieters:** Google empfiehlt für den Betrieb **serverseitige Schlüssel über einen Proxy** („Never expose keys client-side in production“). Hier trägt jede Person ihren eigenen Schlüssel ein, er steht nicht im Programm – das ist der Unterschied, den die Empfehlung meint; der Aufruf aus dem Browser bleibt trotzdem eine Abweichung davon. Wer dieser Empfehlung folgen will, arbeitet mit OpenHands oder einem eigenen Proxy. Der Hinweis steht auch in der App an der Zeile der Verbindung.

## OpenAI-kompatible Schnittstelle (Open WebUI)

Der frühere „lokale Server“ heißt jetzt **OpenAI-kompatible Schnittstelle (z. B. Open WebUI)**. Die Basis-URL wird **ohne** `/v1` eingetragen; die App hängt `/v1/models` und `/v1/chat/completions` selbst an. Vorgabe ist `http://127.0.0.1:3000` (Open WebUI); wer LM Studio nutzt, trägt `http://127.0.0.1:1234` selbst ein. Ein Token ist optional und bleibt im Browser (`LOCAL_API_KEY`). **Modelle holen** füllt die Auswahl, Freitext bleibt möglich. **Verbindung testen** schickt nur „Antworte mit OK.“ und nennt Antwortzeit und Modellkennung, keinen Buchinhalt. Der Server muss die Herkunft dieser App per CORS erlauben; die Adresse steht unter **Für Fachleute › Herkunft dieser App**. In `providers.yml` steht der eigene Eintrag `local_openwebui` mit `base_url` und `model` (#1303).

**Denkmodus abschalten (#1391):** Modelle mit Denkmodus, etwa `qwen3`, antworten über diese Schnittstelle mit eingeschaltetem Denken; auf der CPU dauert ein Absatz dann rund 40 s statt 3 s. Über die OpenAI-Schnittstelle lässt sich das Denken nicht abschalten. Lege im Server ein eigenes Modell mit `think: false` an – in Open WebUI unter **Arbeitsbereich › Modelle** – und wähle genau dieses Modell hier; LM Studio und Ollama haben dafür eigene Einstellungen. Die Einstellungen wiederholen den Hinweis am Modellfeld.

## OpenHands-Aufträge aus der Web-App

In **Einstellungen › KI** findest du den Abschnitt **OpenHands (Cloud)**. Trag den Schlüssel ein (er bleibt im Browser), prüfe die Verbindung und öffne das Buch, für das der Auftrag gilt. Den Freigabe-Haken trägst du seit 1.9.21 im geöffneten Buch: **Bucheinstellungen › Cloud-Übertragung (Buch)** schaltet die Zustimmung ein oder widerruft sie; dabei stehen Zeitpunkt und Kennung. Die Zustimmung gilt für die ganze Bibliothek, und ohne geöffnetes Buch gibt es keinen Haken (die Bibliothek-Einstellungen nennen nur den Stand und den Weg dorthin). Ein einzelnes Buch kann mit **Dieses Buch widerspricht der Cloud-Übertragung** strenger sein. Ohne Zustimmung startet nichts. Nach dem Start zeigt der Abschnitt den Status, den Verlauf der letzten 50 Nachrichten und die Kosten der Sitzung, „Neu laden“ holt den neuen Stand, und der Verweis öffnet die Sitzung in der Oberfläche. Ein weiterer Auftrag geht in dieselbe Sitzung des Buchs; Werkzeugschritte erscheinen nur als kurze Zeile, nie mit Rohdaten. Jede Bibliothek hat eine Sandbox; alle Sitzungen teilen ihren Ordner, damit kein Ordnerberg entsteht – im selben Ordner schreibt immer nur ein Gespräch. Eine seit 14 Tagen unbenutzte Sandbox wird beim nächsten Start nach Rückfrage neu aufgebaut; jede Sitzung verbraucht Guthaben (#1126, #1143, #1173, #1509).

**Modell und Anbieter:** Sie kommen aus `ai.yml` auf dem Standard-Branch der Bibliothek (`ai.default_provider`, `ai.default_model`); die App übergibt daraus `llm_model` beim Start. Ein Anbieterschlüssel wird **nicht** aus dem Browser mitgegeben und es gehen keine `secrets` an die Sandbox. Fehlt `ai.yml`, Anbieter oder Modell, nennt die App den Grund und startet nichts. Der OpenHands-Schlüssel für die Verbindung zum Konto bleibt getrennt davon im Browser (`gw.ki.openhands`). Das Guthaben aus `GET /api/billing/credits` steht nur im Abschnitt, nicht im Kopf der App.

**Kontingent:** Ist ein Schlüssel gespeichert, zeigt der Kopf „16 von 20 Sandbox-Starts heute frei“ mit der Zurücksetzzeit als Tooltip; ab drei übrigen Läufen wird die Anzeige rot. Bei 0 ist nur eine neue Sandbox gesperrt; bestehende Sitzungen und Sandboxes bleiben nutzbar, der Hinweis nennt die Zurücksetzzeit sowie die Warteschlange. Die App liest das Kontingent nach jedem Start und beim Zurückkehren in den Tab neu, nicht im Sekundentakt.

## Plugins im Buch ein- und ausschalten

In **Bibliothek-Einstellungen › Plugins im Buch** siehst du die Plugins, die im geöffneten Buch zur Wahl stehen, mit Beschreibung und Stand (eingeschaltet oder nicht). Ein Klick schaltet um; vor dem Speichern fragt die App nach und nennt, was sich ändert. Gespeichert wird als Commit in `ghostwriter.yml`; dafür brauchst du das Recht „Plugins ändern“. Ausgeschaltete Plugins verlieren nur ihren Eintrag samt Einstellungen – die Daten unter `plugins/<name>/` bleiben im Buch. Ein neu eingeschaltetes Plugin holt der nächste Update-Lauf.

Bei einem eingeschalteten Plugin steht **Konfigurieren**. Das Formular kommt aus `settings` in `plugin.yml` (Text, Schalter, Auswahl, Zahl, Pflichtfelder); leere Felder werden nicht geschrieben. Speichern prüft das Schema, fragt nach und schreibt nur die geänderten Felder als ein Änderungspaket in `ghostwriter.yml`, Kommentare bleiben erhalten. Ohne Schreibrecht siehst du das Formular nur lesend.

## Web-App aktualisieren

Unter **Einstellungen › Version** zeigt „Version dieser App“ auch die Baukennung. **Auf Updates prüfen** fragt sofort nach einer neuen Fassung. Beim Start und wenn du zur App zurückkehrst, geschieht das automatisch, höchstens alle 30 Minuten. Ist ein Update bereit, erscheint eine Leiste mit **Jetzt aktualisieren** und **Später**. Die App startet nur nach deinem Klick neu; ein geänderter Abschnitt muss vorher gespeichert werden. Nicht hochgeladene Einträge versucht sie zuerst hochzuladen. Bleiben Einträge offline in der Outbox, fragt die App vor dem Neuladen; sie bleiben auf dem Gerät erhalten.

In **Einstellungen › Speicher** zeigt **App-Hülle neu laden** eine Rückfrage und lädt nur App-Dateien und Service Worker neu. Token, Outbox, Offline-Bestand und heruntergeladene Modelle bleiben erhalten. Beim ersten Wechsel von einer älteren Fassung kann einmalig noch ein zweites Neuladen nötig sein.

### Wartende Änderungen und das GitHub-Konto

Die Outbox ordnet jede neue Änderung dem Konto zu, unter dem sie entstand. Sie lädt nur mit diesem Konto hoch und zeigt fremde Einträge mit „Wechsle zum Konto …, um hochzuladen“ an. Auch die lokale Vorschau eines Buchs verwendet nur die Änderungen des aktiven Kontos. Beim Abmelden bleiben wartende Änderungen auf dem Gerät; die Rückfrage weist darauf hin. Einträge aus älteren Fassungen ohne Kontokennung werden beim ersten erfolgreichen Hochladen dem dann bestätigten Konto zugeordnet. Prüfe deshalb vor diesem ersten Hochladen das angemeldete Konto. Neue Einträge mit noch unbekannter Kennung werden nicht automatisch einem anderen Konto zugeordnet. Ein Kontowechsel während des Hochladens hält den Vorgang an.

### Mehrere Konten auf einem Gerät

Seit 1.8.9 merkt sich die Web-App mehrere GitHub-Konten. Die Kopfzeile zeigt das aktive Konto; ein Klick öffnet **Konten auf diesem Gerät**. Dort steht für jedes Konto der Login, die GitHub-Kennung und, wenn bekannt, der Ablauf des Tokens. **Wechseln** schaltet ohne Abmelden um, **Konto hinzufügen** startet die geführte Einrichtung beim Schritt „Token“, **Entfernen** löscht Token, Repository-Verlauf und Offline-Bestand dieses Kontos von diesem Gerät. Wartende Änderungen bleiben auch dann liegen und werden nur unter ihrem Konto hochgeladen. Während eines Uploads ist der Wechsel gesperrt.

Der Offline-Bestand ist je Konto getrennt; der Bestand der älteren Fassung gehört dem ersten Konto. Jeder weitere Token liegt im Browser dieses Geräts: Wähle eine kurze Ablaufzeit und verwende das Gerät nicht gemeinsam mit anderen. Token werden nie angezeigt. In der Ansicht **Bevollmächtigungen** führt **Zum Eigentümer-Konto wechseln** ohne Abmelden zum Konto des Eigentümers, wenn dieser auf dem Gerät gespeichert ist.

### Bekannte Repositories öffnen

Auf „GhostWriter öffnen“ zeigt **Bekannte Repositories** bis zu zehn Repositories je aktivem GitHub-Konto. Die Liste bleibt in diesem Browser auf diesem Gerät gespeichert und füllt sich beim erfolgreichen Öffnen von selbst. Das zuletzt verwendete Repository ist vorausgewählt. Erst ein Klick auf **Öffnen** lädt es. Über **Anderes Repository …** kannst du weiterhin jeden Namen im Format `owner/repo` eingeben.

Ein Repository, das du noch nie geöffnet hast, trägst du unter **Einstellungen › Konto › Bekannte Repositories** ein: `owner/repo` ins Feld schreiben, **Zur Liste hinzufügen** drücken. Eine vollständige GitHub-Adresse wird zu `owner/repo` gekürzt, Leerzeichen fallen weg. Die App prüft vorher, ob das Repository mit dem angemeldeten Konto lesbar ist; sonst kommt eine Meldung und die Liste bleibt, wie sie ist. Ein schon vorhandener Eintrag rutscht nach oben, statt doppelt zu erscheinen. Bei elf Einträgen fällt der älteste heraus. Eingetragen heißt nicht geöffnet: das Repository wird nicht geladen.

Fehlt der Zugriff, zeigt die App den Fehler an. Wähle **Aus Liste entfernen**, wenn du den Eintrag aus deiner Auswahl löschen möchtest. Das Repository selbst bleibt auf GitHub erhalten. Beim Kontowechsel zeigt die Startansicht nur den Verlauf des neu gewählten Kontos. Die vorhandene geführte Einrichtung erreichst du weiterhin in den Einstellungen.

## Web-App: weitere Ansichten

Die Web-App zeigt vier Ansichten, die nur lesen und nichts am Buch ändern:

- **Zeitleiste:** die Ereignisse aus `story/chronology.yml` nach Datum, mit einer Spur je Figur, dem Kapitelband, der Erzählzeit und den Orten aus `story/places.yml`. Die Projektübersicht nennt vorher, wie viele Einträge erfasst sind („Chronologie: N Einträge“); ist noch keiner da, sagt die Ansicht, dass sie den Buch-Branch liest und ein offenes Änderungspaket zuerst übernommen werden muss. Die Prüfung auf Überschneidungen, Lücken und Widersprüche läuft hier nicht; dafür bittest du im Chat um „Chronologie prüfen“.
- **Bilder eines Abschnitts:** die Bildbeschreibungen im Bildordner des Abschnitts oder Teils, mit Angabe, ob das Bild im Text steht, dazu Figuren und Stil. Die Bilddateien selbst zeigt die Ansicht nicht.
- **Vor- und Nachspann:** die Liste der Teile in Buchreihenfolge. Ein Teil zeigt Ziel, Manuskript, Marker, Freigaben, Verfasser und Ort, die Glossarbegriffe (nach DIN 5007-1 sortiert) und einen Veraltet-Vermerk.
- **Offene Pakete:** In der Projektübersicht steht eine Karte mit allen offenen Änderungspaketen auf den Buchstand: eigene, Gesprächssicherungen, Pakete aus Claude-Threads und sonstige, mit Verfasser, Branch und Link. Eigentümer und Schreibberechtigte sehen alle, Leser nur die Anzahl. Ein Paket aus einem Claude-Thread oder von anderen übernimmst du mit **Übernehmen** und einem zweiten Klick zur Bestätigung, und nur wenn es sauber zusammenführbar ist; sonst steht dort „auf KI warten“. Die App liest und bearbeitet dabei weiter nur den Buchstand und dein eigenes Paket.

**Serien in der Web-App:** In einer Bibliothek legt **Neue Serie** im Bücherregal eine Serie an (Titel, Untertitel, Art, Beschreibung, ISSN, Serienfiguren). **Bearbeiten** auf der Seite einer Serie ändert sie. **Band hinzufügen** wählt aus den Büchern ohne Serie, **Entfernen** nimmt einen Band heraus, **Reihenfolge speichern** ordnet die Bände neu. Jede Aktion ist ein Commit auf dem Standard-Branch (`series/<ser-id>/series.yml`); das Buch selbst bleibt unverändert, und ein Buch gehört zu höchstens einer Serie. Du brauchst Schreibrecht; ein Einzelbuch-Repository hat keine Serien. Im Chat fragt der Assistent vor dem Anlegen einer Serie noch einmal nach; mit `Serien ohne Rückfrage an` (Profil `assistant.yml`) entfällt das, `Serien ohne Rückfrage aus` stellt es wieder her.

**Neues Buch** im Bücherregal der Web-App legt jetzt ebenfalls ein Buch an, auch **Neues Buch in dieser Serie**. Du brauchst Schreibrecht; ein Einzelbuch-Repository lehnt die App ab. Danach steht das Buch im Regal als *im Aufbau*, bis die Action „Bücherregal aktualisieren“ die Bücherliste neu schreibt, und der Einstiegsdialog läuft im Chat. Scheitert nur der Serieneintrag, bleibt das Buch bestehen und die App sagt, dass der Eintrag nachzutragen ist.

Die Karte **Prüfberichte** zeigt die jüngsten fünf Prüfungen zuerst; „Alle Prüfungen“ behält dieselbe Reihenfolge. Datum und Uhrzeit bestimmen die Reihenfolge, bei Gleichstand der spätere Listeneintrag. Einträge ohne Uhrzeit folgen am selben Tag den zeitlich bekannten Prüfungen. Auch ein YAML-Datum ohne Anführungszeichen wird angezeigt. Das ändert keine Berichte oder Freigaben.

Unter **Bevollmächtigungen** können persönliche Bearbeiter-Konten mit GitHub-Schreibrecht eine Anfrage für ausgewählte Bücher an den Eigentümer senden. Eine Anfrage erteilt noch kein Freigaberecht. Eigentümer prüfen offene Anfragen und bestätigen die Bevollmächtigung selbst. Der Zugang benötigt für diesen Weg zusätzlich Issues mit Lesen und Schreiben; siehe [Anfragen zur Bevollmächtigung](SPEICHERN.md#anfragen-zur-bevollmächtigung-in-der-web-app).

## Manuskript-Editor in der Web-App

Auf der Abschnittsseite steht ein Markdown-Editor mit Formatierknöpfen und Vorschau. Bearbeitet wird der Markdown-Quelltext: Überschriften bleiben in normaler Textgröße, Syntaxzeichen sind dezent abgeschwächt und GhostWriter-Marker bleiben lesbar. „Vorschau“ zeigt den formatierten Text. Speichern und Schreibsperren bleiben bei GhostWriter. Die Vorschau zeigt keine Bilder und entspricht nicht dem Buchsatz. Mit `?editor=text` in der App-Adresse bleibt das einfache Textfeld verfügbar. Vor einem Abschnittswechsel speichern. Echte Handy-Tastatur und Speichern in einem echten Buch sind noch nicht praktisch abgenommen.

Im Editor-Modus **Milkdown** (Einstellungen › Gerät › Editor) steht über dem Text eine Leiste für Markdown: **Fett** (Strg+B), *Kursiv* (Strg+I), Durchgestrichen, das Auswahlfeld „Fließtext / Überschrift 1–3“, Aufzählung, Nummerierte Liste, Zitat, Code, **Link** (Strg+K) und Trennlinie. Die Leiste schreibt Markdown-Zeichen in den Text, kein Rich-Text-Modell; ein Knopf ist gedrückt, wenn die Stelle schon so ausgezeichnet ist, und ein zweiter Klick hebt die Auszeichnung wieder auf. Ohne Auswahl setzt sie die Zeichen und stellt den Cursor dazwischen; beim Link ist die Adresse gleich ausgewählt. Rückgängig und Wiederholen bleiben bei den Tasten des Browsers. Im Chat-Widget gibt es keinen Editor und darum auch keine Leiste (#1307).

Markierst du Text, erscheint über dem Editor eine Leiste mit „Marker setzen“ und drei KI-Aufträgen: **KI: Recherche**, **KI: Umformulieren** und **KI: Prüfen**. Eine optionale Anweisung steuert den Auftrag. Kurzes Umformulieren läuft sofort, wenn in der App ein Modell erreichbar ist; sonst und für Recherche und Prüfen geht der Auftrag in die Hintergrund-Warteschlange, die Kosten werden erfasst. Dafür muss im Buch eine KI-Verbindung mit Websuche eingestellt sein; ohne Internet nutzt du den Chat. Das Ergebnis erscheint als Vorschlag mit **Alt** und **Neu** (dazu Befund und Kosten); übernommen wird nur nach deinem Klick, Stelle für Stelle. KI-Änderungen brauchen das Schreibrecht am Abschnitt, abgeschlossene Abschnitte sind gesperrt. Die Fundstelle wird vor dem Übernehmen erneut geprüft; ist sie nicht mehr eindeutig, wird nichts geändert.

Ab 1400 px Breite steht unter dem Abschnittstext und dem Anfang des nächsten Absatzes ein **Chat zum Abschnitt** (OpenHands Cloud); auf schmalen Geräten steht dasselbe Panel unter dem Editor und lädt erst beim Aufklappen. Er kennt nur den geöffneten Abschnitt und seine Nachbarabsätze, nie das ganze Buch; die Zeile darüber nennt den Kontext. Beim Abschnittswechsel bleibt der Verlauf der Sitzung erhalten, der Kontext wechselt sichtbar. Kosten und Guthaben stehen vor dem Absenden; höchstens fünf Sitzungen laufen gleichzeitig. Antworten mit `ALT`/`NEU` oder einer markierten Stelle erscheinen als Vorschlag und werden nur nach deinem Klick übernommen. Ohne Schlüssel, Zustimmung oder erreichbare Sitzung nennt der Chat den Grund und verweist auf Einstellungen bzw. Warteschlange; ohne ausdrückliche Zustimmung geht nichts an OpenHands.


---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
