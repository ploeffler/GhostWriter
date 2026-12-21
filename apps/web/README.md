# GhostWriter – eigene Web-App (Stufe 1, ohne Chat)

## In Google AI Studio importieren (#667)

Die App bleibt statisch und ohne Server importierbar; `index.html` ist der fertige Bau. Für eine persönliche Kopie in Google AI Studio stehen die Regeln in [`AGENTS.md`](AGENTS.md), die Ablage für persönliche Dateien in [`personal/`](personal/README.md) und die Anleitung in [`../docs/AI-STUDIO.md`](../docs/AI-STUDIO.md) bzw. [`../docs/AI-STUDIO.en.md`](../docs/AI-STUDIO.en.md). Persönliche Dateien werden von Updates aus dem Hauptrepository nicht überschrieben; Programmdateien wie `ports-web.js`, `outbox-web.js` und die Schemas bleiben unverändert.


## Manuskript bearbeiten mit EasyMDE

EasyMDE 2.21.0 ersetzt das Manuskriptfeld auf der Abschnittsseite. Mit `?editor=text` bleibt das einfache Textfeld verfügbar. Fett, Kursiv, Listen, Vorschau und Vollbild. Die Bearbeitung bleibt ausdrücklich im Markdown-Quelltext: Überschriften haben normale Textgröße, Syntaxzeichen sind abgeschwächt, aber sichtbar; GhostWriter-Marker bleiben lesbar. „Vorschau“ zeigt formatiertes Markdown. Änderungen laufen über das bisherige Textfeld und die bestehende Speicher-/Outbox-Logik. Die eigene EasyMDE-Speicherung und der Wörterbuchdownload sind aus. Vor einem Abschnittswechsel wie bisher speichern.

Die Vorschau wird mit DOMPurify 3.5.0 bereinigt und lädt keine Bilder; GhostWriter-Bildverweise bleiben im Text erhalten. Sie ist keine Buchsatz-Vorschau. Die Dateien liegen fest unter `vendor/`, samt Lizenzen; der Service Worker nimmt die Laufzeitdateien in die Offline-Hülle auf. Kein CDN-Aufruf. Quellen: [EasyMDE 2.21.0](https://www.npmjs.com/package/easymde/v/2.21.0), [DOMPurify 3.5.0](https://www.npmjs.com/package/dompurify/v/3.5.0); die Paketintegrität wurde gegen die npm-Prüfsummen geprüft. Demo mit erfundenen Daten: `editor-prototype.html?editor=easymde`. „Speichern“ zeigt dort nur den übergebenen Text und schreibt nichts zu GitHub. Die Demo gehört nicht zum Veröffentlichungspaket.

Eine Auswahl im Editor zeigt „Marker setzen“ und die KI-Aufträge Recherche, Umformulieren und Prüfen (#1051). Kurzes Umformulieren läuft sofort, wenn `S.sample` ein Modell liefert; sonst und für Recherche und Prüfen entsteht ein Recherche-Auftrag in der Hintergrund-Warteschlange (nur mit KI-Anbieter und Websuche), dessen Frage die feste Fundstelle und das Format `ALT`/`NEU`/`BEFUND` trägt. Die App liest das Ergebnis aus `run-NNN.md` und zeigt Alt/Neu mit Befund und Kosten; übernommen wird nur nach Klick und nur bei eindeutiger Fundstelle. Schreiben braucht die Freigabe des Abschnitts.

Ab 1400 px steht unter dem Abschnittstext ein Chat zum Abschnitt (#1052); auf schmalen Geräten steht dasselbe Panel unter dem Editor und lädt erst beim Aufklappen. Er nutzt die OpenHands-Sitzung des Buchs (`ohStart`, `ohStatus`, `ohSend`), schickt nur den geöffneten Abschnitt und die Nachbarabsätze als Kontext und zeigt Kosten/Guthaben vor dem Absenden. Antworten mit `ALT`/`NEU` oder einer markierten Stelle öffnen den Vorschlag aus #1051; `ohStart` begrenzt auf fünf gleichzeitig laufende Sitzungen. Ohne Schlüssel, Zustimmung oder erreichbare Sitzung nennt das Panel den Grund und verweist auf Einstellungen und Warteschlange.

Prüfen: `GW_TEST_BROWSER=/pfad/zu/chrome GW_TEST_PLAYWRIGHT=/pfad/zu/playwright-core python3 -m unittest tests.test_editor_prototype`. Die optionale IndexedDB-Prüfung benötigt `playwright-core` und Node. Ohne diese Konfiguration wird sie ausdrücklich übersprungen; die übrigen Browserprüfungen laufen mit Chrome. Die Tests prüfen langen Text und Bildverweise unverändert, Übergabe ans Speicherfeld, externe Textänderung, Sperre/Entsperren, sichere Vorschau, Abschnittswechsel und die einfache Textansicht. Der zusätzliche Integrationstest führt das echte Abschnittsformular durch Online-Speichern und Offline-Ablage in IndexedDB bis zum späteren Hochladen gegen eine nachgestellte GitHub-Schnittstelle; fremde Netzaufrufe sind gesperrt. Echte Handy-Tastatur, lange Schreibsitzung und ein vollständiger GitHub-Durchlauf mit einem echten Buch sind noch nicht abgenommen; automatisierte Prüfungen verwenden ausschließlich erfundene Testdaten.


Erster Wurf der eigenen App aus [#662](https://github.com/ploeffler/GhostWriter/issues/662): dieselben Ansichten wie in der Claude-Web-App
([`apps/claude/`](../claude/README.md)), aber ohne Claude und ohne Konnektor. Sie läuft aus einem einzigen Ordner direkt im Browser und spricht
über die GitHub-REST-Schnittstelle mit einem **Fine-grained Token** mit GitHub.

**Stand:** Entwurf, auf der GitHub Page veröffentlicht (siehe unten). Installierbar als App (PWA), die App-Hülle läuft ohne Netz, und ein Abschnitt lässt sich ohne Netz schreiben und
später hochladen. Konflikte lassen sich lösen. Es gibt noch keine Einstellungen; das folgt in den nächsten Schritten von #662. Sie ist **nicht** Teil dessen, was
Updates in Bibliotheken kopieren.

## Erster Start: geführte Einrichtung (#745)

[`wizard-web.js`](wizard-web.js): Liegt im Browser weder Token (`gw.token`) noch früheres Repository (`gw.repo`), keine Outbox und keine Marke `gw.wizard`, startet die App mit dem Wizard statt der Token-Seite. Sechs Schritte (Willkommen mit Sprache `gw.lang`, Konto, Token mit Prüfung über `GET /user` vor dem Speichern, Bibliothek aus `GET /user/repos?affiliation=owner,collaborator` gefiltert auf `library.json`/`ghostwriter-index.json` im Wurzelverzeichnis, Rechte und Fähigkeiten-Matrix, Fertig). Überspringen und „Einrichtung beenden“ setzen nur `gw.wizard`. Erneut: Einstellungen › Verbindungen oder Startseite. Texte de/en; die übrigen Ansichten bleiben deutsch. Tests: `tests/wizard.test.cjs`. Nicht geprüft: echtes Konto, echte Installation (PWA) und Handy.

## Was sie kann

- Anmelden mit Token, Repository wählen (`owner/repo`), Bücherregal bzw. Buch öffnen, Projektübersicht, Kapitel, Abschnitt, Figuren, Daten.
- **Umbenanntes Repository (#1072):** Beim Öffnen fragt die App `GET /repos/{owner}/{repo}` ab. Nennt GitHub einen anderen `full_name`, zieht sie `gw.repo` nach und meldet die Umbenennung samt Hinweis auf GitHub-Pages-Adresse und persönlichen Skill. Ohne Antwort (offline, kein Token) bleibt der gespeicherte Name; die Weiterleitung von GitHub trägt weiter. Test: `tests/laden.test.cjs`.
- Abschnitt schreiben und speichern: ein Commit je Aufgabe auf den Arbeits-Branch `ghostwriter/<buch-branch>`, das Änderungspaket wird angelegt;
  Freigaben wie in der Claude-Web-App (mit Prüfliste und Eintrag in `approvals.yml`). Ins Buch kommt es erst über „Änderungen übernehmen“ mit Bestätigung.
- Was die App nicht kann, ist vor dem Klick ausgegraut, mit Grund (`apps/claude/aktionen.json`, Knopf-Inventar mit den Zuständen `web`, `spaeter` mit geplanter Version und `chat`; Gesamtsicherung, GhostWriter-Update und Auflage öffnen gehen seit 1.8.6 in `runs-web.js`).
- KI-Aktionen seit 1.9.2 (`ki-web.js`), seit 1.9.4 mit Import, Figurenbildern und Anekdoten (`import-web.js`, `figurenbild-web.js`, `anekdoten-web.js`): „KI-Aktionen“ in der Projektübersicht startet Analysen über `analyse.yml` (Buch oder Kapitel), Recherchen über `research.yml` (Abschnitt, Frage, Anbieter, Modell), bereitet die Kapitelüberarbeitung vor (Prüfung der Voraussetzungen, Rundumprüfung ohne KI), legt ein Manuskriptoriginal ab und startet `import.yml`, wählt Figurenbild-Varianten und speichert den Bildstil, erfasst Anekdoten und merkt sie für einen Abschnitt vor. Die KI läuft in der Action, nicht im Browser; Ergebnisse kommen ins Änderungspaket. **Ganze-Buch-Läufe (Q238):** Ein Analyse-Lauf für das ganze Buch zeigt Fortschritt je Einheit (aus dem Zwischenspeicher geschätzt), Dauer, Kosten aus den Kostendateien und einen Abbruch; die App muss offen bleiben, es gibt keinen dauerhaften Hintergrundlauf. Für große Bücher bleibt die Warteschlange der robuste Weg. Eine Chat-Seitenleiste gibt es weiterhin nicht (`S.sample` ist leer).

## Bevollmächtigungen für den Eigentümer (#924)

[`bevollmaechtigung-web.js`](bevollmaechtigung-web.js): Der Schlüssel-Knopf in der Kopfzeile erscheint nur für den Eigentümer (Benutzerkonto = Eigentümer, bei einer Organisation aktiver Inhaber). Die Ansicht „Bevollmächtigungen“ ersetzt `approval_authority.py delegate` und den Review von Hand je Buch:
Bücher wählen (eins, mehrere, alle), Zielkonto prüfen (Login und Kennung zur Kontrolle; Kennung über `/users/<login>`, sonst über die Berechtigung des Mitarbeiters am Repository), „Bevollmächtigen“ mit Sicherheitsabfrage und Liste der Bücher.
Dann entsteht **ein gemeinsamer Träger-PR je Lauf** (leerer Commit auf `ghostwriter/bevollmaechtigung-<login>-<Zeitstempel>`, Titel „GhostWriter: Bevollmächtigung …“, nichts am Buch; nicht mergen) und daran je Buch ein eingereichter `COMMENT`-Review mit dem JSON von `delegate`, abgegeben mit dem Token des angemeldeten Eigentümers auf ausdrücklichen Klick.
Die Ergebnistabelle prüft jeden Review über REST wie `approval_authority.py` (Verfasser ist Eigentümer, Zustand, genauer Text, `updated_at` nicht nach `submitted_at`) und nennt die Angabe für `attach` (`--delegation-pull-request`, `--delegation-review-id`).
Darunter stehen die bestehenden Bevollmächtigungen, gelesen aus den Träger-PRs des Repositorys; zurückgenommene oder bearbeitete Reviews zeigt die Ansicht als ungültig. Nicht enthalten: offene Anfragen über Issues (Stufe 2, Q89). Tests: `tests/bevollmaechtigung.test.cjs`. Nicht geprüft: echtes Konto und echtes Repository (Handprüfung an YAWA).

## Installieren und ohne Netz (PWA, #35)

`manifest.webmanifest` und der Service Worker `sw.js` machen die Seite installierbar (Browser-Menü „App installieren“; nur über `https` oder `localhost`).
Der Service Worker legt die **App-Hülle** (Seite, Widget-Laufzeit, Symbole, `js-yaml`) im Browser ab; die App startet dann auch ohne Netz. Alles von anderen
Adressen, vor allem `api.github.com` mit dem Token, geht unberührt ans Netz und wird **nie** zwischengespeichert. Die Hülle hat eine Baukennung; Einstellungen ›
Version zeigt Versionsnummer und Baukennung. Seiten lädt die App zuerst frisch aus dem Netz und nutzt den gespeicherten Stand nur als Rückfall. Laufzeitdateien
bleiben „aus dem Speicher, im Hintergrund auffrischen“.

## App aktualisieren

Die App prüft beim Start und beim Zurückkehren in den Vordergrund höchstens alle 30 Minuten auf einen neuen Stand. In Einstellungen › Version kannst du mit
**Auf Updates prüfen** sofort nachsehen. Bei einem neuen Stand erscheint eine Leiste; **Jetzt aktualisieren** aktiviert den vorbereiteten Service Worker und lädt die
Seite einmal neu. **Später** blendet den Hinweis bis zum nächsten Öffnen aus. Ein geänderter, noch nicht gespeicherter Abschnitt muss zuerst gespeichert werden.
**Konten und Serien (1.8.9):** [`konten-web.js`](konten-web.js) hält die Konten als Liste unter `gw.accounts` (der Token des aktiven Kontos bleibt unter `gw.token`; Ansichten sehen nur `accPublic()` ohne Token), Offline-Bestand ([`snap-web.js`](snap-web.js)) und Outbox sind je Konto getrennt, der ältere Bestand gehört dem ersten Konto (`gw.accLegacy`). [`serie-bearbeiten-web.js`](serie-bearbeiten-web.js) (`series.create.open`, `series.create`, `series.edit.open`, `series.update`) und [`serie-baende-web.js`](serie-baende-web.js) (`series.volume.add`, `series.volume.remove`, `series.reorder`) schreiben `series/<ser-id>/series.yml` auf den Standard-Branch, ein Commit je Aktion.

Die App versucht, nicht hochgeladene Einträge vor dem Neuladen hochzuladen; bleiben sie liegen, fragt sie nach und lässt sie in der Outbox auf diesem Gerät.

Die erste Umstellung von der älteren App-Fassung kann noch ein zusätzliches Neuladen erfordern. Danach bringt ein bestätigter Neustart die neue Fassung sofort.

Die Leiste oben zeigt **Offline** („gelesen werden kann, was schon geladen ist; Abschnittstexte werden auf dem Gerät gesichert, alles andere geht erst wieder mit Netz“) oder **Online, aber GitHub nicht erreichbar**.
`navigator.onLine` ist nur ein erster Hinweis; deshalb fragt die App zusätzlich `api.github.com/rate_limit` ab (ohne Token, zählt nicht gegen das Limit, mit
Zeitlimit): beim Start, bei online/offline, beim Zurückkehren in die App und nach einem Netzfehler mit wachsendem Abstand (10 s bis 5 min), kein Dauerabfragen.
## Ohne Netz schreiben: nicht hochgeladene Änderungen (#61)

Wer **einen Abschnitt** speichert, während GitHub nicht erreichbar ist (oder solange ältere Änderungen noch warten), sichert ihn zuerst **auf diesem Gerät**
(IndexedDB, Schlüssel `outbox`; der Browser wird gebeten, den Speicher nicht von selbst zu räumen). Die Ansicht zeigt sofort die lokale Fassung.

- **Dauerhafte Leiste** oben, nicht wegklickbar, solange etwas wartet: „⬆ N Änderungen nur auf diesem Gerät – noch nicht hochgeladen“ mit **Jetzt hochladen**
  (offline: „Hochladen, sobald wieder Netz da ist“), darunter unter „Betroffen“ die Stellen (Abschnitt 2.5 …). Zähler im Tab-Titel „(N) GhostWriter“.
  Liegt etwas länger als 24 Stunden nur lokal, steht eine Erinnerung dabei.
- **Verlassen:** Tab schließen oder neu laden fragt der Browser nach; beim Abmelden fragt die App (die Änderungen bleiben auf dem Gerät).
- **Hochladen von selbst**, sobald GitHub wieder erreichbar ist, der Reihe nach (Branch und Änderungspaket wie beim normalen Speichern). Nur ein Tab lädt hoch
  (Web Locks).
- **Nichts wird überschrieben, Konflikte löst du selbst (#662):** Hat sich dieselbe Datei auf GitHub inzwischen geändert (Blob-Kennung ≠ Stand beim Schreiben),
  vergleicht die App **dreifach, je Absatz** (Ausgangstext ↔ dieses Gerät ↔ GitHub, `merge3.js`): Änderungen an **verschiedenen Absätzen** werden von selbst
  zusammengeführt und hochgeladen (der Commit sagt das); dieselbe Änderung auf beiden Seiten zählt einmal. Nur wo beide Seiten denselben Bereich verschieden
  geändert haben, bleibt die lokale Fassung liegen, die Leiste meldet „⚠ ungelöster Konflikt“ mit **Konflikt lösen**. Die Ansicht zeigt je Stelle beide Fassungen
  nebeneinander: **Meins behalten**, **GitHub übernehmen**, **Beides behalten** (untereinander, mit der Marke `[KONFLIKT PRÜFEN: …]`) oder **Selbst
  zusammenfügen** (Textfeld); ohne Wahl wird nichts gespeichert. **Später – nichts verlieren** legt den lokalen Stand auf einem eigenen Branch
  `ghostwriter/konflikt-<buch>-<datum>-<Nr>` ab; die Leiste zeigt dann „Konflikt später zu lösen“, der Eintrag hält nichts auf und lässt sich jederzeit
  lösen. Ist der Abschnitt auf GitHub inzwischen **abgeschlossen**, warnt die Ansicht: nach dem Zusammenführen weicht der Text von der Freigabe ab und muss neu
  abgeschlossen werden (nie stillschweigend als freigegeben).
- Liegt eine Änderung schon identisch auf GitHub (etwa nach einem unklaren Fehler), wird sie nicht doppelt hochgeladen.

**Grenzen:** Offline lässt sich nur das **Schreiben eines Abschnitts** sichern (Ziel, Kurzbeschreibung, Manuskript, Faktencheck). Alle anderen Aktionen (Freigeben,
Kapitel anlegen, Figuren, Warteschlange …) brauchen Netz und melden das. Ohne IndexedDB (sehr alte Browser, privates Fenster) liegen die
Änderungen nur im Arbeitsspeicher; die Leiste warnt dann.

### Offline starten und lesen (#744, Teil 2)

Jede Datei, die die App erfolgreich von GitHub liest (Buchtext, Konfiguration, `library.json`), legt sie zusätzlich auf dem Gerät ab (IndexedDB `gw-web`, Speicher `files`, Datei [`snap-web.js`](snap-web.js)). Nur bei einem **Netzfehler** liest `getFile` daraus; bei jedem anderen Fehler (403, 404, 422) bleibt der Fehler. Schreibwege (`prepareWork`, Online-Zweig von „Speichern“) lesen mit `fresh` ohne Erlaubnis für alte Stände: Ein abgelegter Stand gilt dort nie als frisch. So geht ein **Neuladen ohne Netz**: Bücherregal und zuletzt geöffnetes Buch sind lesbar, die Leiste nennt den Stand („Angezeigt wird der Stand vom … Uhr“); ein Abschnitt lässt sich weiter schreiben und liegt in der Outbox. Das Buch wird vom zuletzt gelesenen Branch geöffnet (meist der Arbeits-Branch, `meta` je Repository).
- **Grenzen:** Nur Gelesenes ist offline da (kein Vorladen; „Für offline bereithalten“ höchstens später), keine Bilder, nur der Abschnitttext ist schreibbar. Ein nie geöffnetes Repository oder Buch zeigt „… noch nicht auf diesem Gerät. Öffne es einmal mit Netz.“ Ein Token-Widerruf fällt offline nicht auf; beim Hochladen scheitert es sauber, die Outbox bleibt. Höchstens 4000 Dateien je Gerät, die ältesten fallen heraus.
- **Anmeldung:** `login()` hält einen Netzfehler nicht mehr als „chat“ fest; nach Rückkehr des Netzes werden Rolle und Git-Benutzer neu gelesen.
- **Abmelden** löscht den Offline-Bestand (er enthält Buchtext im Klartext); die Outbox bleibt erhalten. Der Abmelde-Dialog nennt das.
- **Nicht geprüft:** Verhalten im echten Browser (Chrome, Netz aus, installierte PWA, Datenbank-Upgrade Version 1 auf 2) und am Handy; getestet sind Ablage, Rückfall, Gegenproben, Start und Buch öffnen, Leistentext und `login()` in `apps/web/tests/snap.test.cjs`.

**Gelesen** wird aus dem Netz; was offline noch angezeigt wird, ist nur, was die Ansicht schon geladen hat.

**Veröffentlichen (freigegeben von Peter am 27.11.2026):** Die App liegt auf der GitHub Page unter `https://ploeffler.github.io/GhostWriter/app/` (nur die
Laufzeitdateien, `scripts/package_web_app.py`; Quellen, Tests und README gehören nicht dazu). Veröffentlichen heißt: Action **Beispielseiten veröffentlichen**
(`pages.yml`) mit `web_app: true` und `documentation: true`; mit `docs_ref: v1.5` (Tag des letzten Release) bleibt die veröffentlichte Dokumentation unverändert und nur
die App kommt dazu. Der Release-Ablauf (`release.yml`) nimmt die App bei jeder Veröffentlichung mit, damit sie nicht verschwindet. Die Seite enthält keine Buchinhalte;
jeder Benutzer meldet sich mit seinem eigenen Token an. Eine neue Fassung wird angezeigt; nach **Jetzt aktualisieren** läuft sie beim ersten Neuladen (Baukennung
unter Einstellungen › Version). Forks können dieselbe App auf ihrer eigenen Page hosten (`https://<besitzer>.github.io/<repo>/app/`), die Herkunft zeigt Einstellungen › Verbindungen.
Lokal ausprobieren: `cd apps/web && python3 -m http.server 8765`, dann `http://localhost:8765/` öffnen.

## Bibliotheksansicht: Serien als Akkordeon (#662)

Im Bücherregal stehen Serien (Reihen) als **Akkordeon**: je Serie ein aufklappbarer Bereich mit Titel, Zahl der Bände, Fortschritt aller Bände („40 von 87 Abschnitten freigegeben“ mit Balken) und
**Serie öffnen ›**; darin liegen die Karten der Bände in Bandreihenfolge. Danach kommt **Einzelne Bücher**. Serien sind zuerst zugeklappt, „Einzelne Bücher“ zuerst offen; der Zustand wird je Serie im Browser
gemerkt. Ohne Serien bleibt das Regal wie bisher. Die Kopfzeile nennt die Zahl der Serien, Serien ohne Band stehen darunter. Die Daten (`library.json` → `series`, je Buch `series` und `volume`) füllt jetzt
auch die Claude-Web-App in die Widget-Felder (vorher blieben sie leer und die Serien erschienen als lose Karten); das Akkordeon selbst gibt es nur in der eigenen Web-App (`regal-web.js`).

**Buchkarten (v1.6):** In der eigenen Web-App stehen auf der Karte weder „eingerichtet“ noch der Branch (ein Buch „im Aufbau“ behält diese Angabe). Am unteren Rand der Karte (ohne eigenen Rahmen, nur durch eine gestrichelte Linie abgesetzt) klappt das Akkordeon
**Auflagen und Vorabfassungen (n)** auf: Links zu den erzeugten Auflagen (Tag aus `library.json`, Release-Seite auf GitHub) und zu den Vorabfassungen dieses Buchs (Pre-Releases des Repositorys,
einmal gelesen, zugeordnet über Tag oder Name). Ohne Einträge fehlt das Akkordeon; ein Klick darauf öffnet das Buch nicht. Umgesetzt in `regal-web.js`; die Karten des Widgets selbst bleiben unverändert.

## Breite Buchansicht (#1300)

Ab 1400 px nutzt die Projektübersicht die Breite wie die Abschnittsseite: links stehen Kapitel und ihre Abschnitte (Status und Wörter), in der Mitte Buchkarte, Schreibziel und Prüfungen, rechts Reiter für Chronologie, Figuren, Quellen, Warteschlange, Rückgaben, Stil und Verlauf. Darunter und am Handy bleibt die Ansicht gestapelt. Die vorhandenen Blöcke werden nur verschoben; Kapitel- und Abschnittsknöpfe behalten ihre Funktion. Spaltenbreiten sind ziehbar (160–360 px links, 260–520 px rechts), die Reiterspalte lässt sich einklappen; „Seitenspalten ausblenden“ aus den Einstellungen gilt auch hier. Umsetzung in `abschnitt-breit-web.js` und `web.css`; die Kapitel-/Abschnittsdaten kommen aus `S.struct` und den gelesenen Abschnittsdateien. Test: `node apps/web/tests/abschnitt-breit.test.cjs`.

## Ausgabe und Läufe: Actions starten, Ergebnisse holen (#662)

Der Drucker oben rechts öffnet **Ausgabe und Läufe**. Die App startet die Actions des Buch-Repositorys per `workflow_dispatch` (Vertrag: `templates/ui/BEFUELLUNG.md`,
Aktionstabelle; `ref` ist der Buch-Branch) und zeigt, was daraus wird. Die Aktionen der Ansichten (`edition.proof`, `edition.preview`, `manuscript.export`, `checkout.start`,
`edition.create.open`) öffnen dieselbe Ansicht und sind in dieser App nicht mehr ausgegraut.

- **Probedruck** (`proof.yml`): Formate (PDF, Druck-PDF, Booklet, Umschlag, DOCX, EPUB) und Kapitel; nichts wird veröffentlicht.
- **Vorabfassung** (`preview.yml`): legt einen Tag `<kurztitel>-vorab-N` und ein im Repository sichtbares Pre-Release an; deshalb erst nach einem **zweiten Klick** („Ja, jetzt starten“).
- **Manuskript ausgeben** (`manuscript.yml`): PDF oder Lesefassung (Lesefassung braucht ein Kapitel oder einen Abschnitt).
- **Auschecken zum Gegenlesen** (`checkout.yml`): Kapitel oder ganzes Buch, Gegenleser (Pflicht), Frist, Probelauf; sperrt den Bereich, deshalb ebenfalls mit zweitem Klick.
- **Letzte Läufe** (Stand läuft / fertig / fehlgeschlagen / abgebrochen, Branch, Zeit, Link). **Im Buch nur die Läufe dieses Buchs** (Buch-Branch und Arbeits-Branch `ghostwriter/<buch-branch>`), ebenso nur dessen Auflagen und Vorabfassungen. Der Knopf „Alle Läufe der Bibliothek“ zeigt die Übersicht über das ganze Repository mit dem Buchnamen je Lauf; ohne geöffnetes Buch (Bücherregal) öffnet der Drucker diese Übersicht, gestartet wird dort nichts (v1.6). Nach dem Start fragt die App alle 6 Sekunden nach, **nur solange ein Lauf läuft, die
  Ansicht offen ist und höchstens 10 Minuten**; sonst gibt es keinen Abruf im Takt. Die Ergebnisse (PDF, DOCX …) stehen auf der Laufseite unter „Artifacts“ (14 Tage).
- **Auflagen und Vorabfassungen:** die letzten Releases mit ihren Dateien als Links (öffnen sich bei GitHub; für private Repositorys musst du dort angemeldet sein).

**Seite „Daten“:** Statt des Links zur Action zeigt sie bei **Erledigte Branches** die Knöpfe **Nur anzeigen** (löscht nichts) und **Aufräumen** (startet die Action „Branches aufräumen“, `cleanup.yml`,
auf dem Standard-Branch). Die Knöpfe erscheinen nur, wenn der Token es darf: Schreibrecht am Repository, Recht „Actions“ und die Action ist im Buch vorhanden; sonst steht der Link mit dem Grund da.
„Aufräumen“ fragt mit einem zweiten Klick nach; gelöscht werden nur erledigte Arbeits-Branches (Änderungspaket übernommen oder vollständig im Buch enthalten), Branches mit offenem Änderungspaket oder eigenen
Commits bleiben (Prüfung in der Action). Nach dem Start steht der Link zum Lauf da, die Seite lädt die Zahl der Branches und **Letzte Läufe** nach (jetzt mit echten Läufen statt „nicht abrufbar“).

Eingaben werden vor dem Start geprüft (Kapitel nur als Zahlen, Frist als `JJJJ-MM-TT`, Pflichtfelder); nie startet etwas ohne Klick. Fehlt die Action im Buch, sagt die App es und verweist auf
„GhostWriter aktualisieren“; fehlt dem Token das Recht „Actions“, sagt sie das ebenfalls. **Nicht in dieser Fassung:** eine neue **Auflage** anlegen (Auflagen-Änderungspaket mit Freigaben,
`edition.create`) und Recherche/Analysen/Warteschlange starten (brauchen KI-Schlüssel des Forks und Kostenabfragen); das geht weiter im Chat mit GhostWriter.

## Sprachnotizen (#644, #662)

Das Mikrofon oben rechts öffnet **Sprachnotizen**. Die App nimmt im Browser auf (MediaRecorder, Opus, höchstens 30 Minuten je Aufnahme) und speichert die Aufnahme **nur auf diesem Gerät**
(IndexedDB `gw-web-voice`, der Browser wird gebeten, den Speicher nicht zu räumen). Beschluss Peter vom 25.11.2026, daran hält sich die App:

- **Audio kommt nie ins Repository und nie in einen Actions-Lauf; Spracherkennung läuft nie als Action.** Es gibt im Code keinen Netzzugriff für Aufnahmen (ein Test prüft das).
- Die App-Aufnahme ist die **einzige Kopie**. Sie bleibt, bis sie im Chat abgeschrieben ist und du sie herunterlädst oder verwirfst; verwerfen fragt immer nach, bei einer noch nicht abgeschriebenen Aufnahme mit deutlichem Hinweis.
- **Ablauf:** aufnehmen → **Herunterladen** → die Datei im Chat mit GhostWriter hochladen („Sprachnotiz“, Abschrift und Zuordnung nach #644) → hier **Im Chat abgeschrieben** wählen.
  Die Leiste oben zeigt solange „🎙 N Sprachnotizen warten auf Abschrift – nur auf diesem Gerät“.
- **Kontext:** Gemerkt wird, wo aufgenommen wurde (ganzes Buch, Kapitel N, Abschnitt N.M); der Name der heruntergeladenen Datei enthält Datum, Uhrzeit und diese Stelle
  (`sprachnotiz-2026-11-27-0940-abschnitt-2-5.webm`) als Vorschlag für die spätere Zuordnung.
- **Diktieren** in Textfelder geht ohne eigenen Code mit dem Mikrofon der Handy-Tastatur (läuft auf dem Gerät).
- Mikrofon wird erst bei „Aufnahme starten“ angefragt und danach freigegeben; fehlt das Recht oder das Mikrofon, sagt die App es. Ist der Speicher knapp, steht eine Warnung da; schlägt das Speichern fehl,
  bietet die App die Aufnahme sofort zum Herunterladen an.

**Nicht in dieser Fassung:** Erkennung auf dem Gerät (der Browser müsste das ohne Netz können; nicht überall verfügbar), das Hochladen eines Stapels vom Diktiergerät (das geschieht im Chat),
die Abschrift selbst (Chat, nach #644) und eine Wiederaufnahme einer unterbrochenen Aufnahme nach einem Absturz der Seite (eine laufende Aufnahme liegt bis zum Beenden im Arbeitsspeicher; beim Schließen der Seite fragt der Browser nach).

## Einstellungen › Konto, Aktualisieren, Darstellung, KI, Gerät, Fachleute, Fehler (#662, #1298)

Das Zahnrad oben rechts öffnet **Einstellungen**. Eine Gruppe erscheint erst, wenn ihre Funktion umgesetzt ist (kein toter Knopf); KI-Anbieter,
Sprachnotizen und E-Mail-Feedback kommen mit ihren Versionen dazu. Schlüssel und Token stehen nur mit Status da, nie mit Wert, und alles lässt sich testen
oder trennen. Sieben Gruppen nach Zweck:

- **Konto und Repository:** angemeldet als, Token vorhanden (mit Ablaufdatum, wenn GitHub es mitschickt), Repository, Rechte am Repository
  (Lesen/Schreiben/Verwalten), übrige Anfragen, **Verbindung testen**, **Abmelden**; dazu die **Gesamtsicherung** als privates Artefakt.
- **Aktualisieren:** Version und **Auf Updates prüfen** für die App; **Bibliothek aktualisieren** startet die Update-Action im Repository (Änderungspaket,
  kein Selbst-Merge). Das ist nicht die App-Aktualisierung.
- **Darstellung und Antworten:** Editor-Auswahl (EasyMDE, Milkdown-Vorschau, einfaches Textfeld), Schalter **Kurz und klar** (#698) mit einem Satz Erklärung
  (Chat-Antworten mit dem Ergebnis zuerst, wenigen Punkten und einer Frage als Auswahl), **Seitenspalten ausblenden** und **Abstand zum Fensterrand** für die
  breite Abschnitts- und Buchansicht. Die App selbst antwortet nicht; die Antwortstil-Einstellung gilt für jeden neuen Chat mit GhostWriter („Kurz und klar
  an/aus“ im Chat geht vor) und schreibt `answer_style` in `assistant.yml` plus die passende Zeile im persönlichen Skill, **ein Commit mit beiden Dateien
  direkt auf den Standard-Branch** (wie „Kurz und klar dauerhaft“ im Chat, `GhostWriter-Aktion: assistant.profile.save`). Ausgegraut mit Grund: ohne Profil
  (im Chat mit „Profil“ anlegen), im Einzelbuch (dort geht die Änderung über den Arbeits-Branch, also im Chat) und bei einem von Hand geschriebenen Skill.
- **KI:** OpenAI-kompatible Schnittstelle (Open WebUI, LM Studio, Ollama), ausführender Dienst und KI-Konfiguration. Die **KI-Verbindungen** stehen in den **Bibliothek-Einstellungen**: die vier festen Arten OpenHands, Claude (Anthropic), Google und OpenAI je einmal, dazu beliebig viele OpenAI-kompatible (eigener Server, Open WebUI, Ollama). Je Verbindung Modell und `KEY_NAME`, bei OpenAI-kompatiblen die Adresse; die Position bestimmt die Reihenfolge (#1709). Die Schlüsselwerte liegen unter **Schlüssel** nur auf diesem Gerät, nie sichtbar, jederzeit löschbar. Die Zustimmung zur Cloud-Übertragung liegt in den Bibliothek-Einstellungen; ein Buch kann widersprechen (`cloud_consent: false`).
- **Dieses Gerät:** **Modell auf diesem Gerät** (Browser-Modell), Gerät und Fähigkeiten mit der Matrix [`faehigkeiten.json`](faehigkeiten.json)
  (wird mit der App ausgeliefert, funktioniert offline): WebGPU (nur Vorhandensein), Arbeitsspeicher und Kerne (grob), Speicherplatz, System und Browser,
  App installiert, eingebaute Browser-KI, Mikrofon, Aufnahme, Spracherkennung, online/GitHub erreichbar. Die Matrix legt je Funktion die Voraussetzungen,
  einen Ersatzweg und Begründungstexte (DE/EN) fest; die Ansicht zeigt „geht“, „unklar“ (Messwert fehlt) oder „geht nicht“ mit Grund. Gleiche Struktur wie
  die geplante Modellliste (#525); der **Probelauf** für Modelle folgt mit #525. Die Messwerte bleiben auf dem Gerät.
- **Für Fachleute:** **Herkunft dieser App** (`location.origin`) zum Kopieren für die CORS-Freigabe der OpenAI-kompatiblen Schnittstelle, **Speicher auf diesem
  Gerät** (belegt von verfügbar, dauerhafter Speicher angefordert, nicht hochgeladene Änderungen, Dateien der App-Hülle) und **Sitzung beobachten**
  (Status, Verlauf, Kosten und Guthaben der OpenHands-Sitzung; „Neu laden“, „Sitzung öffnen“).
- **Fehlermeldungen:** Fehler, die die App zeigt oder die unbehandelt auftreten, merkt sie sich bereinigt (letzte 30, nach Fingerabdruck zusammengefasst, im
  Browser). Unter jeder Fehlermeldung und in einem Hinweis bei unbehandelten Fehlern steht **Fehler melden**; das öffnet ein **vorausgefülltes neues Issue** im
  Hauptrepository (`upstream` der Bibliothek, sonst `ploeffler/GhostWriter`): Fehlerklasse, Programmversion der Web-App, Schritt, Aufruf (ohne Repository und Pfade),
  bereinigte Meldung, grober Browser, Fingerabdruck, Häufigkeit; **keine** Repository-, Buch-, Branch- oder Textnamen, keine Pfade, keine Secrets (Format nach #660).
  Du siehst den Text bei GitHub und schickst ihn selbst ab; die App braucht dafür keinen zusätzlichen Schlüssel. Grobe Gerätewerte („WebGPU ja, 8 GB“) gehen nur mit
  ausdrücklichem Häkchen mit. Die Arbeit geht bei einem Fehler nie verloren (sie liegt als „nur lokal“ in der Outbox).

Die Gruppe **Plugins** gibt es auf der App-Seite nicht mehr. In den **Bibliothek-Einstellungen** steht die Karte **Plugins im Buch**: einschalten, ausschalten und je eingeschaltetem Plugin **Konfigurieren**. Das Formular kommt aus `settings` in `plugin.yml` (Text, Schalter, Auswahl, Zahl, Pflichtfelder); leere Felder werden nicht geschrieben. Speichern prüft das Schema, fragt nach und schreibt nur geänderte Felder als ein Änderungspaket in `ghostwriter.yml`; Kommentare bleiben erhalten. Ohne Schreibrecht nur lesen (#1299).

## Token

Auf GitHub unter *Settings → Developer settings → Fine-grained tokens* einen Token anlegen: **Repository access** nur das eine Repository mit den Büchern,
**Permissions** „Contents“ und „Pull requests“ jeweils *Read and write*; zum Starten von Läufen zusätzlich „Actions“ *Read and write* (ohne dieses Recht gehen alle anderen Funktionen; Läufe lassen sich dann nur ansehen). Der Token bleibt nur in diesem Browser (`localStorage`, Schlüssel `gw.token`),
wird nur an `api.github.com` gesendet und mit „Abmelden“ gelöscht. Er steht nie im Repository, in Commits oder in Fehlermeldungen.

## Aufbau

- `index.src.html`, `ports-web.js` (GitHub-REST, Formen wie `GW_PORTS` in [`apps/claude/ports-claude.js`](../claude/ports-claude.js)), `net-web.js` (online/offline), `merge3.js` (Dreiwege-Vergleich), `outbox-web.js` (lokal sichern, hochladen), `konflikt-web.js` (Konflikt lösen), `fehler-web.js` (Fehler melden), `einstellungen-web.js` (Einstellungen, Gerät), `antworten-web.js` (Antwortstil „Kurz und klar“), `runs-web.js` (Actions starten), `voice-web.js` (Sprachnotizen), `regal-web.js` (Serien als Akkordeon), `bevollmaechtigung-web.js` (Bevollmächtigungen), `faehigkeiten.json`, `boot-web.js`, `web.css`, `manifest.webmanifest`, `sw.src.js` (wird zu `sw.js`), `icons/`.
- Ansichten und Abläufe kommen aus [`apps/shared/`](../shared). `python3 apps/web/build.py` baut `index.html` und kopiert die Widget-Laufzeit
  (`vendor/gw-lite.js`, `vendor/icons.css`) aus `apps/claude/vendor/`; `--check` prüft den Stand. `vendor/js-yaml.min.js` (MIT) liegt fest hier.
- Tests: `tests/test_app_web.py`, `apps/web/tests/ports-web.test.cjs` (Anschluss gegen einen nachgestellten `fetch`) und `apps/web/tests/sw.test.cjs` (Service Worker) `apps/web/tests/outbox.test.cjs` (lokal sichern, hochladen, Konflikt) `apps/web/tests/merge3.test.cjs` (Zusammenführen) und `apps/web/tests/fehler.test.cjs` (Bereinigen, Meldungstext, Matrix) und `apps/web/tests/runs.test.cjs` (Starten, Eingaben, Stand) und `apps/web/tests/voice.test.cjs` (Aufnehmen, Verwalten, kein Netz) und `apps/web/tests/budget.test.cjs` / `apps/web/tests/budget-rueckfall.test.cjs` (Tages- und Kostenlimit je Verbindung, Reservieren und Verbuchen, Rückfall auf die nächste Position, #1711), alle ohne Netz.
  Ausprobieren: `index.html` im Browser öffnen oder einen kleinen Webserver im Ordner starten.

## Grenzen dieser Fassung

- Die Commit-Kennung einer Referenz holt die App mit einer zusätzlichen Anfrage und merkt sie sich wenige Sekunden (Rate-Limit von GitHub).
- Schreiben ist nur mit schnellem Vorrücken des Branchs möglich (`force: false`). Hat sich der Branch inzwischen geändert, meldet die App das und
  überschreibt nichts.
- Der Service Worker und die Installation wurden in Chromium geprüft (Hülle angelegt, Neuladen ohne Netz, Anzeige); Safari/iOS und Firefox sind nicht geprüft.
- Hinweise im Text nennen noch „Claude“ (gemeinsame Ansichten); die Texte werden mit den nächsten Schritten angepasst.
- Nicht gegen ein echtes Repository mit echtem Token geprüft: Die Durchläufe (Anmelden, Buch öffnen, Abschnitt speichern; offline schreiben, hochladen, Konflikt) liefen im Browser gegen eine nachgestellte GitHub-Schnittstelle.
- Läufe starten und ansehen wurde nur gegen die nachgestellte Schnittstelle geprüft (kein echter Lauf, kein echter Token mit Recht „Actions“). Die Namen der Eingaben stammen aus den Workflow-Dateien; ändern sie sich, muss `runs-web.js` nachgezogen werden.
- Das bereinigte Fehlerprotokoll wird noch **nicht** zusätzlich im Arbeits-Branch abgelegt (`.ghostwriter/app-fehler.yml`) und nicht vom täglichen Update-Lauf ausgewertet (#660, v2.0); gemeldet wird nur über das vorausgefüllte Issue. Die Bereinigung ist eine Vorsichtsmaßnahme (Namen, Pfade, Titel in Anführungszeichen, Token, Adressen, E-Mail), keine Garantie: bitte den Text vor dem Absenden ansehen.
- Zusammengeführt wird Text je Absatz (durch eine Leerzeile getrennt). **Änderungen in benachbarten Absätzen zählen als eine Stelle** und werden als Konflikt gezeigt (wie benachbarte Zeilen in git). Für Dateien ohne gespeicherten Ausgangstext (ältere Einträge) und ohne Absätze gilt die Wahl für die ganze Datei. Strukturdateien (`ghostwriter.yml`) werden nicht feldweise zusammengeführt.
- Die Konfliktlösung wurde nur im Browser gegen die nachgestellte Schnittstelle geprüft, nicht mit mehreren echten Geräten.

## Modell im Browser (Gerüst, #525)

Der Knopf mit dem Roboter oben öffnet **Modell im Browser**. Ein Sprachmodell läuft dann auf dem Gerät (WebGPU, Transformers.js 4.3.2); der Text verlässt das Gerät nie.

- **Modellliste:** [`modelle.json`](modelle.json) (Format wie `faehigkeiten.json`): Gemma 4 E2B (Standard, 3,1 GB), Gemma 4 E4B (stark, 4,9 GB), Qwen3.5 2B (Notbehelf, 1,4 GB, schwaches Deutsch) und Qwen3.5 0.8B (Mini, 0,5 GB, nur einfache Aufgaben). Alle Apache 2.0, nicht gesperrt. Die App schlägt je nach Gerät eines vor; was nicht passt, bleibt ausgegraut mit Grund (gleiche Auswertung wie die Matrix in den Einstellungen). Die Modelle laden **ohne Bildteil** (#851): Die Liste nennt die Text-Klassen `Gemma4ForCausalLM` und `Qwen3_5ForCausalLM` und keine `vision_encoder`-Dateien; Transformers.js 4.3.2 lädt dafür nur `embed_tokens` und `decoder_model_merged`, auch keinen Audioteil. Die Größe ist die Summe der Dateien. Für eine spätere Abschrift von Sprachnotizen mit Gemma braucht es die Mehrteil-Klasse und die Audio-Datei.
- **Mini-Stufe (#1110, Q408):** Qwen3.5 0.8B steht als Stufe `mini` in der Liste: geprüfte Dateiliste (q4f16, 489 MB, ohne Bild- und Audioteil), Startbedarf rund 1,2 GB, ohne Schalter sichtbar und damit auch auf schwachen Handys wählbar; gesperrt wird sie nur bei sicher zu wenig Speicher. Vorgeschlagen wird sie noch nicht: Das entscheidet erst die Messung am A52s (#1110), danach genügt ein Eintrag in `mdlPick`. Ihr Deutsch ist ungeprüft, sie eignet sich nur für einfache Aufgaben.
- **Formulierungshilfe im Browser (#1366, Q409):** `formulierung-web.js` ist der Kern für einen Absatz: `frmPruef()` nimmt genau einen Absatz (nicht leer, keine Leerzeile, höchstens 1200 Zeichen), `frmLauf()` schickt ihn mit einer von vier Aufgaben (Umformulieren, Kürzen, Rechtschreibung, Zusammenfassen) an das geladene Modell, `frmSaeubern()` entfernt Blockmarken, Etikett und umschließende Anführungszeichen. `frmVergleich()` liefert den Textvergleich (gleicher Anfang und Schluss bleiben, die Mitte steht als `weg`/`neu`, dazu Zeichen, Wörter und Sätze), den `frmKarte()` als `<del>`/`<ins>` zeigt. Übernommen wird nie von selbst: erst `frmUebernehmen()` gibt den neuen Text zurück, `frmVerwerfen()` räumt den Vorschlag weg, `frmStop()` bricht einen Lauf ab. Die Ansicht „Formulierungshilfe“ hängt am Bereich Diagnose in „Modell im Browser“ (`modelle-web.js` ruft nur `GW_PORTS.views.formulierung`). Test: `tests/formulierung.test.cjs` mit Mock-Modell für Absatz, Vergleich, Übernehmen, Verwerfen und Abbruch.
- **Probemodelle und Messseite (#878, 1.8.1):** Die Liste kennt die Stufe `probe` für sehr kleine Modelle: Qwen2.5 0.5B (`onnx-community/Qwen2.5-0.5B-Instruct`, Apache 2.0) und LFM2 700M (`onnx-community/LFM2-700M-ONNX`, LFM Open License v1.0, `licenseFree: false`, Umsatzgrenze, daher nie in einer späteren Mini-Stufe ohne Prüfung des Lizenztextes). Alle q4f16 und damit nur mit WebGPU und `shader-f16`; es gibt keinen Rückfall auf q4, fehlt `shader-f16`, steht der Grund in der Zeile. Probemodelle erscheinen nur mit dem Schalter „Probemodelle zeigen“ (Bereich Diagnose in „Modell im Browser“), `mdlPick` schlägt sie nie vor, und sie zählen im Hinweis „kein Modell geht“ nicht mit. Ihre Größe ist aus der Recherche übernommen (`sizeVerified: false`), eine Dateiliste fehlt, `from_pretrained` lädt selbst; die Startprüfung nimmt dann die Gesamtgröße. Die **Messseite** (`probelauf-web.js`, Aufgaben in [`probelauf-aufgaben.json`](probelauf-aufgaben.json), Knopf „Messseite öffnen“ im Bereich Diagnose) arbeitet 20 deutsche und 5 englische Bedienbefehle mit sechs kleinen Werkzeugen ab (Kapitel und Abschnitt öffnen, Abschnitt umbenennen, Satz kürzen, Rechtschreibung, Suche) und misst Ladezeit, Startbedarf, Zeit bis zum ersten Token und Token pro Sekunde. Je Befehl zählt: gültiger Werkzeugaufruf, richtiges Werkzeug, richtige Parameter. Das Ergebnis ist ein Text zum Kopieren (für #525/#878), ohne Buchtext und ohne Upload. Die Werkzeugformate `qwen`, `gemma`, `hermes` (Qwen2.5: JSON in `<tool_call>`) und `pythonic` (LFM2: `[name(arg="…")]` zwischen `<|tool_call_start|>` und `<|tool_call_end|>`) liest `mdlParseTools`; kaputte Ausgabe ergibt eine leere Liste. Tests: `tests/modelle.test.cjs`, `tests/probelauf.test.cjs`, mit festen Beispielausgaben, nicht live geprüft.
- **Textabsätze der Messseite (#1366, #1369):** Die Messseite hat zwei Modi, „Werkzeugbefehle“ und „Textabsätze“. Der Textmodus arbeitet 26 eigene deutsche Absätze aus [`probelauf-aufgaben-text.json`](probelauf-aufgaben-text.json) ab (Rechtschreibkorrektur und gezielte Umformulierung) und übergibt dem Modell **kein Werkzeugschema**; die Mini-Stufe wird damit an der Fähigkeit gemessen, für die sie gedacht ist, nicht am Werkzeugaufruf. `plbTextEvaluate()` prüft jede Antwort gegen Referenz und zugelassene Varianten und stuft sie ein: zulässig (Referenz oder Variante), Stilabweichung ohne Inhaltsbruch, Inhaltsbruch (fehlende Schutzangabe wie Name, Ort oder Zahl, stark verkürzt oder aufgebläht), Zusatztext (Überschrift, Vorrede, Aufzählung, mehrere Absätze, Anführungszeichen um den ganzen Absatz, Werkzeugaufruf), abgeschnitten (ohne Satzschluss oder Token-Grenze erreicht) oder Abbruch; dazu Zeichen-Editierdistanz (`plbDist`, Levenshtein) mit Anteil an der Referenz. Zeit bis zum ersten sichtbaren Textstück, Ende-zu-Ende-Zeit, Tokenzahl mit Zählweise und Rate kommen aus derselben Messung wie im Werkzeugmodus (#1368); Kaltlauf, Warmlauf und Schema-Gegenprobe stehen getrennt, die Gegenprobe mit Werkzeugschema dient im Textmodus nur der Zeitdiagnose und zählt nicht in die Textabnahme; der Kopierbericht stellt die Zeit bis zum ersten Textstück mit und ohne Werkzeugschema in einer Zeile gegenüber (`plbSchemaLine`, #1366). Der Kopierbericht (`plbTextSummary`) nennt je Absatz Zustand und Distanz, zählt die Fehlfälle, listet fehlende Schutzangaben und zeigt die Roh-Antworten der ersten drei Absätze. Kein Buchtext, kein Upload. Test: `tests/probelauf.test.cjs` (Korpusregeln, Auswertung, Ergebnistext).
- **Startprüfung schon in der Liste (#851):** `mdlStartCheck` läuft vor dem Download. Ist der gemeldete Arbeitsspeicher bekannt und liegt er unter der Obergrenze des Browsers (`deviceMemory` meldet höchstens 8), zeigt die Zeile den Grund mit Zahlen („Zum Starten werden etwa X GB Arbeitsspeicher gebraucht, auf diesem Gerät sind höchstens etwa Y GB verfügbar“), schlägt das Modell nicht vor und bietet statt des Hauptknopfs „Trotzdem herunterladen“ mit Rückfrage an. Besteht kein Modell die Prüfung, steht oben „Modell im Browser geht auf diesem Gerät nicht (zu wenig Arbeitsspeicher oder zu kleine Puffergröße). Nutze den Chat mit GhostWriter oder einen Rechner.“, ohne dass vorher etwas heruntergeladen wird. Bei 8 (gemeint ist „8 oder mehr“) und bei unbekanntem Speicher gibt es keine Sperre. Modelle, die schon die feste Anforderung (`requires.memoryGB`) verfehlen, bleiben wie bisher „geht auf diesem Gerät nicht“ mit Grund.
- **Puffergröße der GPU (#937):** Ein Modell kann in `modelle.json` zusätzlich `requires.maxStorageBufferMiB` verlangen. Meldet das Gerät eine Puffergröße (`maxStorageBufferBindingSize`) von höchstens diesem Wert, gilt das Modell als „geht auf diesem Gerät nicht“ (Grund mit Zahl und Verweis auf #937), wird nicht vorgeschlagen und in der Liste gesperrt; „Trotzdem herunterladen“ bleibt möglich, die Startprüfung nach dem Download nennt denselben Grund. Unbekannte Puffergröße sperrt nie. `qwen25-05b` trägt 512 MiB: Auf dem A52s stürzt der Start in der Phase `sitzung` ab (Tab-Absturz, kein Fehlertext).
- **Nichts ohne Klick:** Die Laufzeit (von `cdn.jsdelivr.net`) und die Gewichte (von `huggingface.co`) werden erst nach „Herunterladen“ geladen, bei mehr als 1,5 GB nach einer Rückfrage. Sie liegen danach im Cache dieses Browsers und lassen sich dort löschen. Fortschritt, Abbrechen, Probelauf mit Zeitmessung sind eingebaut. Der Balken erscheint sofort nach dem Klick, „Abbrechen“ beendet den Download an der nächsten Fortschrittsmeldung (#758). „Laden“ steht nur bei einem Modell, das einmal ganz heruntergeladen wurde (Marke im Browser-Speicher); liegen nur einzelne Dateien im Cache (abgebrochen oder unterbrochen, auch nach App-Wechsel am Handy), steht dort „Download fortsetzen“, und fertige Dateien werden nicht neu geladen. Während des Downloads hält die App den Bildschirm an (Screen Wake Lock, wo der Browser es kann) und weist darauf hin, die App offen zu lassen.
- **Download und Modellstart (#840):** Sobald alle Modelldateien im Browsercache liegen, zeigt der Download 100 % und bleibt als abgeschlossen markiert. Danach startet das Modell mit eigenem, unbestimmtem Fortschrittsbalken; falls Transformers.js weitere Dateien lädt, nennt die Anzeige deren Dateinamen. Vor `from_pretrained` schätzt die App den Arbeitsspeicherbedarf aus ONNX-Dateien (Dateigröße × 2,5) und vergleicht ihn mit 35 % des gemeldeten Speichers am Handy oder 60 % am Rechner. Bei bekannter Unterdeckung wird der automatische Start übersprungen; „Trotzdem versuchen“ setzt ihn auf ausdrücklichen Klick fort. Unbekannter Speicher blockiert nicht. Ein unterbrochener Start wird einmalig beim Appstart erkannt, appweit mit „Diagnose kopieren“ und „Zum Modell“ angezeigt und getrennt vom Download gezählt. Die Diagnose enthält die App-Version, je Modell Datum und App-Version des letzten Abbruchs (#851), Bedarf, grob verfügbaren Speicher, Startabbrüche, zuletzt betroffene Phase, geladene Cachebytes und beim Start nachgeladene Dateien; Buchinhalte werden nicht erfasst. Die Sichtklassen `Gemma4ForCausalLM` und `Qwen3_5ForCausalLM` in Transformers.js 4.3.2 sind Aliase der jeweiligen `ForConditionalGeneration`-Klassen; im ONNX-Modell liegen Vision-Encoder und Gewichte zusammen mit der Textpipeline. Deshalb werden Visiondateien nicht entfernt: ein solcher Eingriff wäre mit der festgelegten Laufzeit nicht als text-only-Modell abgesichert. **Nicht geprüft:** Verhalten auf einem echten Samsung A52s mit Chrome.
- **Chat:** Lektorat, Zusammenfassen, Übersetzen, freie Frage. Das Modell schlägt nur vor; ein Vorschlag wird erst nach „Vorschlag kopieren“ übernommen. Es wird nichts automatisch gespeichert und kein Text an Actions oder Dritte geschickt.
- **Werkzeugaufrufe** (Recherche) sind nur ergänzend vorbereitet: kleiner Leser für das Gemma-, Qwen-, Hermes- und Python-Format (`mdlParseTools`), noch ohne Suchanbindung.
- **Noch offen:** Abnahme des Modellstarts mit der Text-Klasse am Gerät (Handy und Rechner mit 8 GB, #851); kleines Handy-Modell (#851, Schritt 2); Abnahme auf einem Gerät mit WebGPU und shader-f16 (die Testumgebung hat keines; getestet sind Liste, Passung, Auswahl, Leser und die Ansicht), Übernahme eines Vorschlags direkt in den Abschnitt, Abschrift der Sprachnotizen (Gemma 4 mit Audio), Cache über den Service Worker für Offline-Start der Laufzeit.

## Versionen im Kopf (#735)

Im Kopf steht „App x.y.z“ und, sobald ein Repository offen ist, „Repository x.y.z“ (GhostWriter-Version aus `ghostwriter-manifest.yml`, nur gelesen). Weichen die beiden Stände ab (Haupt- oder Nebenversion), wird die Anzeige gelb und der Tooltip nennt den Grund; ist das Manifest nicht lesbar (offline), steht nur die App-Version da.

## Korrekturen in 1.6.2

- **Speichern ohne Netz (#744, Teil 1):** Merkt die App das Netz erst beim Speichern (WLAN ohne Internet, Funkloch), sichert sie den Abschnitt trotzdem auf dem Gerät und lädt ihn später hoch (vorher kam nur „Keine Verbindung“, nichts war gesichert). Der Offline-Balken sagt jetzt, was geht: Abschnittstexte werden gesichert, Figuren, Gliederung und Freigaben brauchen Netz. **Noch offen (v1.7):** Start ohne Netz und Lesen ohne Netz (Zwischenspeicher für gelesene Dateien), Offline-Speichern auch für andere Aktionen.
- **„Serie öffnen“ (#742):** zeigt die Serie (nur lesend): Bände mit „Band öffnen“, Figuren und Begriffe der Serie, Sammelband. Ändern geht weiter im Chat. Die 55 Knöpfe mit „Kommt mit v1.6.“ zeigen jetzt „Das geht im Chat.“.
- **Kopf am Handy (#743):** unter 600 px Breite stehen in der ersten Zeile Bildmarke und Knöpfe, in der zweiten der Pfad (eine Zeile, scrollbar, letztes Glied sichtbar). Die Version steht unter Einstellungen › Version; eine Abweichung zwischen App und Repository zeigt ein gelber Punkt am Zahnrad.

## Kosten (#754)

Die Buchübersicht liest die Summe aus `ghostwriter-index.json`. Lässt sich der Index nicht lesen, zeigt die App nicht still „–“, sondern rechnet die Summen selbst aus `costs/project.yml` und `chapters/<Kapitel>/costs/<Abschnitt>.yml` (nur Backend- und Action-Kosten, wie `render_view.py`). Gibt es Kosten nur fürs ganze Buch (z. B. Medienaufträge) und keine bei Kapiteln, steht bei Kapitel und Abschnitt `– (nur Buch)` und im Tooltip, dass die Kosten nur fürs ganze Buch erfasst sind (Chat und App gleich). Medienaufträge dem Abschnitt zuordnen ist #755 (v1.7).

## Rollen je Buch (#762)

Beim Öffnen eines Buchs ermittelt die App die Rolle wie der Chat (`scripts/team.py role()`, in JS `apps/shared/s19-rollen.js`): Login aus der Anmeldung, Schreibrecht des Tokens am Repository (`permissions.push`) und `team` aus `ghostwriter.yml`. Ohne `team` ist, wer Schreibrecht hat, Eigentümer; wer nicht im Team steht, ist Leser. Die GitHub-Rechte begrenzen immer, eine Rolle erweitert sie nie.
- **Anzeige:** In der Projektübersicht steht ein Satz („Du arbeitest als Bearbeiter: schreiben, nicht abschließen …“), nur wenn es ein Team gibt oder das Schreibrecht fehlt.
- **Knöpfe:** Leser haben keine Schreibknöpfe (Ansichten und Probedruck bleiben); Bearbeiter ohne `approve` haben keine Freigabe-Aktionen (abschließen, wieder öffnen, Schreiben erlauben, Bildfreigabe, Auflage, Sammelband) und der Grund nennt die Freigabeberechtigten. Betroffene Knöpfe sind ausgegraut; Speichern wird zusätzlich im Code verweigert.
- **Commits** tragen Name und Adresse aus dem Team-Eintrag (`name`, `email`), sonst den Benutzer des Tokens, also nie den des Eigentümers. Eine Nachfrage nach Name und Adresse gibt es in der App nicht.
- **Test:** `tests/data/rollen_faelle.json` prüft die Python- und die JS-Fassung mit denselben Fällen (`tests/test_team.py`, `apps/web/tests/rollen.test.cjs`). Rolle für die ganze Bibliothek (#761) ist nicht Teil davon.


## Anmeldung als Collaborator (#763)

Ein Fine-grained Token gilt nur für Repositories des Kontos, für das er angelegt wurde. Bist du in einem privaten Repository eines anderen Kontos nur Collaborator, lässt es sich damit nicht auswählen. Die Startseite weist darauf hin und verlinkt das Anlegen eines **klassischen Tokens** (Recht `repo`, dazu `workflow` für Läufe; er gilt für alle eigenen Repositories, darum kurze Ablaufzeit). Auch die Meldung „nicht gefunden“ nennt das, wenn das Repository einem anderen Konto gehört als dem angemeldeten. Die App nutzt nur die REST-Schnittstelle, ein klassischer Token verhält sich dort gleich. Der Anmeldeweg selbst bleibt unverändert; Abnahme: als Collaborator mit klassischem Token ein fremdes privates Repository öffnen (steht bei Peter aus).

---

Entwickelt mit Unterstützung von Claude (Anthropic)

Entwickelt mit Unterstützung von Codex (OpenAI)
