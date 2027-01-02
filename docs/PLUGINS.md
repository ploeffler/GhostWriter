# Plugins: Format und Einschalten im Buch

Deutsch · [English](PLUGINS.en.md)

Plugins erweitern GhostWriter um Abläufe für bestimmte Buchtypen oder Aufgaben, etwa einen Revierführer (Guide) oder ein Film-Paket. Sie liegen im eigenen Repository [ploeffler/ghostwriter-plugins](https://github.com/ploeffler/ghostwriter-plugins), jedes Plugin in einem eigenen Ordner mit eigener Version (Tag `<name>-v<version>`). Ein Buch nutzt ein Plugin erst, wenn es eingeschaltet ist.

**Stand:** Format, Prüfung und Hüllen sind umgesetzt (ghostwriter-plugins#2, Stufe 1). Vorhanden sind `film` (Teaser und Kurzfilm, Version 0.1.0), `erinnerung` (Anekdoten und Material, Version 0.2.0), `figuren` (Figurenbild und Figurengespräch, Version 0.1.0), `pdf-gestaltung` (zwei deklarative PDF-Stile, Version 0.1.0, Tag `pdf-gestaltung-v0.1.0`) und `guide` (Revier-, Reise- und Wanderführer, mit Gerüst, Steckbrief, Karten, Prüfungen und seit 0.5.0 zwei [Einklinkstellen](#einklinkstellen-auf-der-website-829) auf der Website); neu mit 2.2.0 sind `hoerbuch` ([Hörbuch](#hörbuch-1007)), `queue` ([Auftrags-Queue](#auftrags-queue-835)) und das bibliotheksweite `publish` ([Veröffentlichen](#veröffentlichen-an-ziele-1329)); seit 2.3.0 gibt es `verlag` ([Verlagspaket](#verlagspaket-651)); mit 2.4.0 kann `film` zusätzlich ein [Paket für animierte Trailer](#film-paket-für-animierte-trailer-523) erzeugen (Version 0.2.0). Alle Plugins mit Version stehen im [Plugin-Repository](https://github.com/ploeffler/ghostwriter-plugins); `hello` ist das Beispiel zum Format. Das **Einspielen per Update-Lauf** ist umgesetzt (#811, Stufe 2; [Update-Lauf](UPDATES.md#plugins-im-update-lauf-811)). **Geplant** sind weitere Plugin-Quellen, die Plugin-Vorgaben je Buchtyp und die Andockstellen der einzelnen Arten (Vorlagen, Prüfungen, Aufträge, Ausgaben, Ansichten); Bausteine im Text folgen mit v1.8 (#791).

## Begriffe

- **Plugin:** Erweiterung aus ghostwriter-plugins mit `plugin.yml`. Nicht zu verwechseln mit einem **Skill** (Anleitung für den Assistenten unter `.claude/skills/`) und einem **Claude-Code-Plugin** (Erweiterung des Programms Claude Code). Ein Plugin bringt seine Skill-Hülle mit, ist aber nicht an ein bestimmtes Chat-Programm gebunden.
- **Hülle:** aus `plugin.yml` und `ANLEITUNG.md` erzeugte Datei, über die ein Assistent das Plugin findet. Nie von Hand ändern.

## Aufbau eines Plugins

```
plugins/<name>/            # im Repository ghostwriter-plugins
  plugin.yml               # Name, Version, Kernversion, Arten, Befehle, Einstellungen
  ANLEITUNG.md             # Anleitung für den Assistenten (Quelle der Hüllen)
  README.md / README.en.md
  scripts/  templates/  tests/   # nach Bedarf
```

Beispiel `plugin.yml` (Schema: `schemas/plugin.schema.json`):

```yaml
name: guide
title: { de: Guide, en: Guide }
description: { de: Revier-, Reise- und Wanderführer, en: Area and travel guides }
version: 0.1.0
ghostwriter: ">=1.7"            # benötigte Kernversion
requires_core: [subsections, place_coordinates]
kinds: [instructions, templates, data, exports, views]
capabilities:
  chat: [scaffold, checklist]
  scripts: [check, gpx]
  network: [geocode]            # nur mit ausdrücklicher Freigabe
commands: [{ de: Guide, en: Guide, short: GD }]
secrets: []                     # Schlüssel, die die Skripte sehen dürfen
data_levels: [book, series, library]
settings:                       # Schema für plugins.guide im Buchprofil
  type: object
  properties:
    region: { type: string }
```

Pflicht sind `name` (gleich dem Ordnernamen), `title` (de, en), `version` (SemVer), `ghostwriter` und `kinds`. Jede Art wird in `kinds` ausdrücklich angemeldet:

| Art | `kinds` | Felder dazu |
|---|---|---|
| 1 Anleitung und Befehle | `instructions` | `commands` |
| 2 Vorlagen und Gerüste | `templates` | – |
| 3 Eigene Daten und Felder | `data` | `data_levels`, `settings` |
| 4 Zusätzliche Prüfungen | `checks` | – |
| 5 Aufträge für die Warteschlange | `jobs` | – |
| 6a Ausgaben neben dem Buch | `exports` | – |
| 6b Bausteine und Satz-Hooks (ab v1.8, #791) | `blocks` | `blocks`, `hooks` |
| 7 Ansichten und Widgets | `views` | – |
| 8 Einklinkstellen der Website (#829) | `site` | `site` |

## Prüfen

```
python scripts/plugins.py check <plugin-ordner> [--core-version 1.7.0]
python scripts/plugins.py skill <plugin-ordner>      # Hülle zur Vorschau
```

`check` meldet fehlende Dateien und Pflichtfelder, eine ungültige Version, einen falschen Namen, nicht angemeldete Arten, ein ungültiges Einstellungs-Schema und eine zu alte Kernversion.

## Im Buch

- **Einschalten** im Buchprofil, ein Ort für Einschalten und Einstellungen:
  ```yaml
  # ghostwriter.yml
  plugins:
    guide:
      use_library: true   # gemeinsamen Bestand der Bibliothek nutzen (nur ausdrücklich)
      region: Adria       # nach plugin.yml → settings
    film: {}
  ```
  Nicht eingetragen heißt ausgeschaltet. Daten bleiben trotzdem erhalten.
- **Einspielen:** Der Update-Lauf holt eingeschaltete Plugins über den Tag `<name>-v<version>` aus ghostwriter-plugins (Kanal wie der Kern), legt sie unter `.ghostwriter/plugins/<name>/` ab und führt den Stand in `ghostwriter-plugins.yml` (Quelle, Tag, Quellcommit, Prüfsumme). `python scripts/plugin_sync.py` startet das auch von Hand; Hüllen entstehen danach neu. Ist die Kernversion zu alt, wartet das Plugin. Neue Version eines Plugins freigeben: Tag setzen (Workflow „Plugin-Tag setzen“ im Plugin-Repository).
- **Ablage:** Programm unter `.ghostwriter/plugins/<name>/` (kommt per Update, nie von Hand ändern), Daten unter `plugins/<name>/`. Serien-Daten liegen unter `series/<ser-id>/plugins/<name>/`, bibliotheksweite Daten unter `plugins/<name>/` auf dem Standard-Branch. Vorrang: Buch vor Serie vor Bibliothek.
- **Hüllen erzeugen:** `python scripts/plugins.py wrappers` schreibt für jedes eingeschaltete, eingespielte Plugin `.claude/skills/plugin-<name>/SKILL.md` (Claude; andere Assistenten lesen den Ordner nach der Regel in `AGENTS.md`) und den Block „Eingeschaltete Plugins“ am Ende von `AGENTS.md` (ChatGPT, Codex). Von Hand geänderte Hüllen werden nicht überschrieben, sondern gemeldet; Hüllen ausgeschalteter Plugins werden entfernt. `--check` prüft nur.
- **Kernhinweis „Plugin aktiv“ (Q76, Q78):** `python scripts/plugins.py hint <funktion> [--language en]` (`figuren`, `anekdoten`, `material`) liefert einen Satz, wenn ein gültiges, eingespieltes Plugin diese Kernfunktion übernommen hat und das Kernkürzel anbietet, sonst nichts (Rückfall auf den Kern). `figurenbild.py`, `anekdoten.py` und `material.py` zeigen ihn auf stderr, `material.py colorize` nicht (Colorieren bleibt im Kern); ein Fehler beim Hinweis verhindert nie den Befehl. Die Kernskills Figurenbild, Anekdoten und Material verweisen dann auf das Plugin.
- **Stand anzeigen:** `python scripts/plugins.py list` (eingespielt, fehlt, fehlerhaft).
- **Buchprüfung:** `validate_project.py` prüft `plugins.<name>` gegen das Einstellungs-Schema des eingespielten Plugins. Hinweise (kein Fehler): eingeschaltet, aber noch nicht eingespielt; Daten eines ausgeschalteten Plugins.
- Im Programm-Repository selbst gibt es weder `plugins/` noch `.ghostwriter/plugins/` (`library.py check-program`).

## Teile im Nachspann (#1825)

Ein Plugin mit der Art `blocks` kann Teile des Nachspanns liefern, etwa ein Verzeichnis oder einen Index. Der Eintrag steht in `structure.back_matter` und braucht keine Datei unter `matter/`:

```yaml
structure:
  back_matter:
  - id: mat-index-psm
    kind: plugin
    plugin: index
    part: psm
    title: PSM-Index
```

- `plugin` ist der Name des eingeschalteten Plugins, `part` die Kennung des Teils, `id` frei wählbar (`mat-…`) und eindeutig. Mehrere Teile desselben Plugins sind erlaubt, etwa mehrere Verzeichnisse.
- Die Stelle in der Liste bestimmt, wo der Teil im Buch steht; Kernteile behalten ihre übliche Reihenfolge, Plugin-Teile bleiben, wo der Autor sie eingetragen hat.
- Dargestellt wird der Teil über den Hook `back_matter` des Plugins: Der Kern ruft ihn je Teil auf und übergibt `part`. Das Plugin muss `part` auswerten, sonst steht derselbe Text mehrfach im Buch. Die Rückgabe ist Markdown (Feld `output: text`), damit die Form in PDF, EPUB, DOCX und Text gleich gilt.
- Plugin-Teile brauchen keinen Abschluss und keine Freigabe; ein Fehler im Hook wird zum Hinweis, die Auflage läuft weiter.
- Meldet ein Plugin seine Teile über `structure.back_matter` an, ruft der Kern seinen allgemeinen Hook `back_matter` nicht zusätzlich auf. Ohne angemeldeten Teil bleibt das bisherige Verhalten: ein Text am Ende des Buchs.
- Anlegen: `python scripts/matter.py <buch> add plugin --plugin index --part psm --title "PSM-Index"`. In der Liste „Vor- und Nachspann“ erscheint der Teil als „vom Plugin“; geändert wird er in den Einstellungen des Plugins (`plugins.index`), nicht wie ein Manuskript.
- Prüfung: `validate_project.py` prüft eindeutige IDs und dass das Plugin eingeschaltet ist und den Hook `back_matter` anmeldet. Die Regel „Glossar nur einmal“ gilt für Plugin-Teile nicht.

## Einklinkstellen auf der Website (#829)

Die öffentliche Bibliothek (#826) bietet Plugins **fünf feste Stellen**. Ein Plugin, das in einem Buch eingeschaltet und eingespielt ist, erscheint dort ohne weitere Einstellung; ist es ausgeschaltet, ändert sich nichts.

| Stelle | Wo sie erscheint | Rückgabe des Skripts |
|---|---|---|
| `register` | Register: eigene Arten, eine Seite je Eintrag mit den Fundstellen im Buch | `kinds` mit `entries` |
| `tiles` | Kacheln auf der Startseite (`where: home`) oder der Buchseite (`where: book`, Vorgabe) | `tiles` |
| `sidebar` | Seitenleiste neben dem Lesetext, je Abschnitt | `items` |
| `downloads` | neben PDF und EPUB auf der Buchseite | `files` |
| `pages` | eigene Seite unter `seiten/<buch>-<plugin>-<slug>.html` mit Menüeintrag | `pages` |

Erklärt wird das in `plugin.yml` unter `site` (Art `site`, `capabilities.scripts` braucht `site`):

```yaml
kinds: [instructions, data, exports, site]
capabilities:
  scripts: [export, site]
site:
  sidebar:
    script: site/sidebar.py
    title: { de: Hafen-Steckbrief, en: Harbour fact sheet }
  downloads:
    script: site/downloads.py
    title: { de: Routen, en: Routes }
```

Jede Stelle braucht `script`, dazu `title` (Überschrift auf der Seite) und wahlweise `description`; nur Kacheln kennen zusätzlich `where`.

**Aufruf:** Der Seitenbau startet das Skript wie andere Plugin-Skripte (eigener Prozess, Zeitgrenze, keine Schlüssel außer den in `secrets` genannten); Arbeitsordner ist der Plugin-Ordner, `GW_BOOK` zeigt auf das Buch. JSON auf stdin:

```json
{"site": "sidebar", "plugin": "guide", "language": "de",
 "book": {"slug": "revier-adria", "title": "Revierführer Adria", "mode": "approved"},
 "root": "/pfad/zum/buch",
 "sections": [{"id": "sec-02-02", "number": "2.2", "file": "2-2.html", "chapter": "Testrevier", "title": "Testhafen"}],
 "chapters": [{"number": 2, "title": "Testrevier"}]}
```

`root` ist die Kopie des Buchs, die der Seitenbau liest: Daten liegen unter `plugins/<plugin>/`, Ausgaben unter `exports/<plugin>/`. `sections[].id` ist die stabile Abschnitts-ID aus `ghostwriter.yml`; nur sie verbindet einen Beitrag mit der richtigen Seite, und nur Abschnitte, die auf der Website stehen, sind in der Liste. Alle Texte kommen in der Sprache der Seite (`language`).

**Rückgabe je Stelle** (JSON auf stdout, alle Texte reiner Text in dieser Sprache):

- `register`: `{"kinds": [{"id": "haefen", "title": "Häfen", "entries": [{"name": "Triest", "kind": "Hafen", "short": "…", "sections": ["sec-02-02"]}]}]}`. `id` klein mit Bindestrich. Ein Eintrag ohne Fundstelle in einem gezeigten Abschnitt erscheint nicht (wie im Kernregister); seine Seite entsteht unter `register/<buch>/<plugin>/<art>/<eintrag>.html`.
- `tiles`: `{"tiles": [{"title": "Heute", "text": "…", "href": "seiten/…"}]}`. `href` ist ein relativer Pfad ab der Wurzel der Seite und darf nicht aus ihr herausführen; ohne `href` ist die Kachel reiner Text.
- `sidebar`: `{"items": [{"sections": ["sec-02-02"], "title": "Steckbrief", "rows": [["Funkkanal", "Kanal 17"]], "text": "…"}]}`. `rows` sind Paare aus Bezeichnung und Wert, `text` ist ein Absatz.
- `downloads`: `{"files": [{"path": "kapitel-02.gpx", "label": "GPX Kapitel 2", "description": "…"}]}`. `path` liegt unter `exports/<plugin>/` und muss dort schon stehen, etwa aus `python scripts/plugins.py export guide/gpx <buch>`; erlaubt sind `.gpx`, `.geojson`, `.json`, `.csv` und `.txt`. Die Datei landet unter `buch/<slug>/downloads/<plugin>/` und behält einen Unterordner aus `path`, damit zwei gleichnamige Dateien aus verschiedenen Unterordnern sich nicht überschreiben.
- `pages`: `{"pages": [{"slug": "karte", "title": "Karte", "text": "## …"}]}`. `slug` klein mit Bindestrich; `text` gilt als Markdown und wird bereinigt (kein Skript, kein Formular, kein eingebettetes Bild). Heißt eine Seite in zwei Büchern gleich, steht der Buchtitel im Menü dahinter.

**Grenzen:** Ein Fehler im Skript, ein unbekannter Abschnitt, ein Pfad aus dem Buch heraus, eine fremde Dateiart oder eine Adresse mit fremdem Schema wird zum Hinweis: Die Stelle fehlt, die Seite entsteht trotzdem, der Grund steht in `site-status.json` und auf stderr. Je Plugin gelten Höchstzahlen: 10 Arten, 200 Register-Einträge, 12 Kacheln, 5 Blöcke je Abschnitt, 12 Zeilen je Block, 10 eigene Seiten, 30 Downloads. Ist ein eingeschaltetes Plugin noch nicht eingespielt oder fehlerhaft, sagt der Bau das als Hinweis.

**Zwei Bücher, ein Plugin:** Die Pfade enthalten den Buch-Slug (`<buch>`). Jedes Buch behält damit eigene Seiten, Register-Einträge und Downloads; gleiche Slugs in zwei Büchern überschreiben sich nicht, und Register wie Menü nennen das Buch.

**Wer beisteuert:** nur eingeschaltete (`ghostwriter.yml` → `plugins.<name>`), eingespielte (`.ghostwriter/plugins/<name>/`) und gültige Plugins mit Art `site`. Programm und Daten liest der Seitenbau aus dem Buch; veröffentlicht wird davon nur, was eine Stelle ausdrücklich nennt — `.ghostwriter/` nie.

**Probe:** `guide` 0.5.0 trägt den Hafen-Steckbrief in die Seitenleiste und die GPX-Dateien als Download ein; Register, Kachel und eigene Seite folgen mit den nächsten Plugins.

## Veröffentlichen an Ziele (#1329)

Das bibliotheksweite Plugin `publish` liefert freigegebene Inhalte an ein oder mehrere Ziele aus. Einschalten in den Bibliothek-Einstellungen, Reiter „Bibliothek“, unter **Plugins der Bibliothek**; das Programm kommt mit dem nächsten Update-Lauf. Danach zeigt die Seite je Ziel eine Karte mit Feldern, Namen des Secrets, Stand, **Probelauf** und **Jetzt veröffentlichen**.

| Ziel | Was ausgeliefert wird | Secret (nur in GitHub hinterlegen) |
|---|---|---|
| `website` | die gebaute Website in ein Seiten-Repo (GitHub Pages) | `SITE_TOKEN` oder `SITE_DEPLOY_KEY` |
| `sftp` | dieselbe Website auf einen Webspace, per SFTP, FTPS oder rsync | `SFTP_KEY` oder `SFTP_PASSWORD` |
| `wordpress` | Kapitel oder Abschnitte als Seiten oder Beiträge | `WP_APP_PASSWORD` (Anwendungspasswort) |

- **Lauf:** Beide Knöpfe starten die Action „Veröffentlichen“ (`publish.yml`) auf dem Standard-Branch, nie von selbst; „Jetzt veröffentlichen“ fragt vorher nach. Der Stand je Ziel steht danach in `plugins/publish/status.yml` und auf der Karte. Ein Ziel, das scheitert, hält die anderen nicht auf.
- **Zuerst der Probelauf:** Er prüft Einstellungen und Zugang und ändert nichts am Ziel.
- **Nur Freigegebenes:** Es gelten dieselben Regeln wie für die Website (`public.show`, `public.content`, abgeschlossene Abschnitte). Wird etwas zurückgezogen, verschwindet es beim nächsten Lauf; WordPress legt es in den Papierkorb. Ist kein Buch mehr freigegeben, wird die Website nicht neu gebaut: Dann die alte Seite am Ziel von Hand entfernen.
- **Eigener Ordner:** Das Ziel `sftp` löscht nur in einem leeren oder von GhostWriter markierten Ordner. WordPress ändert nur Seiten und Beiträge, die GhostWriter selbst angelegt hat.
- **Von Hand:** `python scripts/plugins.py library-run publish . --target website` ist der Probelauf, mit `--apply` wird veröffentlicht.

In `plugin.yml` meldet ein bibliotheksweites Plugin (`level: library`) seine Ziele unter `targets` an: je Ziel `title`, `description`, `script`, `secrets` und `fields` (JSON-Schema der Felder). Die Einstellungen stehen in `assistant.yml` unter `plugins.<name>.config.targets.<ziel>`, Secrets nur mit ihrem Namen.

## Hörbuch (#1007)

Das Plugin `hoerbuch` liest ein Kapitel oder ausgewählte Abschnitte mit der Engine Tontaube vor. Im Buch einschalten, dann unter Actions „Hörbuch mit Tontaube erzeugen“ starten und das Kapitel angeben. Der Lauf arbeitet auf dem Rechner von GitHub, höchstens fünf Stunden je Lauf; reicht das nicht, nimmt ein zweiter Lauf die fertigen Abschnitte wieder auf.

- **Ergebnis:** WAV je Abschnitt, bei einem vollständigen Kapitel auch eine WAV- und eine MP3-Datei, als Anhang einer Veröffentlichung im Buch-Repository. Lesetext und Messwerte liegen unter `exports/hoerbuch/<kapitel>/`. Audio kommt nie ins Repository.
- **Aussprache vorab** (Plugin 0.2.0, mit 2.4.0, #653): Der Assistent nennt Namen, Orte und Begriffe des Kapitels ohne bestätigte Sprechweise. Du legst sie einmal fest; sie stehen in `exports/hoerbuch/aussprache.yml` und gelten für das ganze Buch.
- **Stimmen je Figur** (Plugin 0.3.0): Auf Wunsch spricht wörtliche Rede mit der Stimme der Figur. Die Zuordnung steht in `exports/hoerbuch/stimmen.yml`. Zugeordnet wird nur, was der Text ausdrücklich zuschreibt („sagte Moira“); sonst spricht der Erzähler, und der Lauf meldet die Stelle.
- **Freigabe je Kapitel:** Nach dem Anhören gibst du das Kapitel frei. Ändern sich Text, Aussprache oder Stimme, gilt die Freigabe als veraltet.
- **Geprüft wird der Text,** nicht wie er klingt: Anhören bleibt deine Aufgabe.
- **Lizenz:** Das Sprachmodell TontaubeV1.1-Turbo ist nicht Open Source. Nicht gewerbliche Nutzung ist frei; gewerbliche Nutzung ist frei bis 200.000 EUR Umsatz im Jahr und verlangt den Hinweis „Powered by TontaubeV1“, darüber braucht es eine Lizenz des Anbieters. Viele Plattformen verlangen die Kennzeichnung als KI-Stimme. Einzelheiten: [Lizenz und Quellen](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/hoerbuch/README.md).
- Läufe in einem privaten Repository zählen auf das Minuten-Kontingent von GitHub Actions.

### Anderer Sprachdienst: ElevenLabs (#653)

Vorgabe bleibt die Engine auf dem Rechner von GitHub, ohne Kosten je Aufruf. Wahlweise spricht ElevenLabs über deinen eigenen Schlüssel; der Dienst rechnet je Zeichen ab. Lege dazu im Buch-Repository das Secret `ELEVENLABS_API_KEY` an und trage die Stimmen-ID des Erzählers in `stimmen.yml` ein.

| Feld beim Start der Action | Bedeutung |
|---|---|
| `dienst` | `lokal` (Vorgabe) oder `elevenlabs` |
| `dialoge` | leer = wie im Buch eingestellt, sonst `true` oder `false` |
| `neu` | Abschnittsnummern, die neu gesprochen werden sollen, mit Komma getrennt |
| `kosten_bestaetigt` | Bestätigungsmarke aus dem gezeigten Plan |

1. Der erste Lauf zeigt in der Zusammenfassung Plan, Zeichenzahl und eine **Bestätigungsmarke**. Gesprochen wird nichts.
2. Erst ein zweiter Lauf mit dieser Marke spricht und kostet Geld. Ändert sich etwas am Plan, gilt die Marke nicht mehr.

Den Preis je 1000 Zeichen trägst du mit Quelle und Datum in `exports/hoerbuch/preise.yml` ein. Fehlt er, nennt der Plan nur die Zeichenzahl; das Plugin schätzt keinen Preis. Eine Kostenobergrenze gibt es nicht. Für die neuen Felder braucht das Buch das Plugin ab Version 0.3.0.

## Film: Paket für animierte Trailer (#523)

Das Plugin `film` (ab 0.2.0) stellt aus gewählten Kapiteln oder Abschnitten ein Produktionspaket für das Programm [claude-make-an-anime](https://github.com/makevoid/claude-make-an-anime) zusammen: Manuskriptauszug, Figurenprofile, Schauplätze, Stilvorgaben, ausdrücklich gewählte Referenzbilder und einen Plan mit geschätzten Aufrufen und Wiederholungsgrenze.

- **Erste Stufe:** Der Export schreibt nur Dateien unter `exports/film/`. Er startet keine Produktion, lädt nichts hoch und ändert das Manuskript nicht. Kosten entstehen erst, wenn du das Paket im Zielprogramm verwendest.
- **Nichts erfunden:** Fehlende Angaben, etwa Stimmen, Bildanweisungen oder Lizenzen, stehen sichtbar als offen in `docs/FEHLT.md` des Pakets.
- **Herkunft:** `herkunft.yml` hält Buchstand und Prüfsummen fest. Die Prüfung erkennt damit, ob das Paket noch zum Buch passt.

Voraussetzung ist ein Storyboard im Plugin. Aufruf und Aufbau: [Anleitung im Plugin](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/film/ANLEITUNG.md).

## Auftrags-Queue (#835)

Das Plugin `queue` reiht Buchaufträge als GitHub-Issues ein, zeigt sie als erzeugte Tabelle und hält Übergaben fest. Es ist eine Oberfläche für die vorhandene Warteschlange (`scripts/jobs.py`), keine zweite. **Stufe 1:** Ausgeführt werden die Aufträge von der Sitzung; auf GitHub läuft kein Agent. Einrichten: [Anleitung im Plugin](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/queue/README.md).

## Verlagspaket (#651)

Das Plugin `verlag` (Kürzel VP) entwirft Unterlagen für Verlage und Agenturen aus dem freigegebenen Buchstand: Exposé, Synopsis, Leseprobe, Anschreiben je Empfänger und Autorenvita, auf Wunsch mit einer Liste der Angeschriebenen. Im Buch einschalten, dann im Chat `Verlagspaket` schreiben.

- **Nur Freigegebenes:** Offene Abschnitte kommen in keine Unterlage; der Assistent nennt sie.
- **Nichts erfunden:** Vergleichstitel kommen nur aus den Einstellungen, Angaben zur Person nur von dir. Fehlt etwas, fragt der Assistent.
- **Du gibst frei:** Jeder Entwurf braucht deine ausdrückliche Freigabe. Ändert sich der Text danach, gilt er als veraltet und wird neu vorgelegt.
- **Kein Versand:** Das Plugin hat keinen Netzzugriff; abschicken musst du selbst.
- **Ausgabe:** Entwürfe sind Markdown unter `plugins/verlag/entwuerfe/`, Anschreiben liegen unter `exports/verlag/`. Die Leseprobe setzt der Buchsatz als Auszug (PDF und DOCX).

Einstellungen und Befehle: [Anleitung im Plugin](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/verlag/ANLEITUNG.md).

### Plattformprüfung (#655)

Dasselbe Plugin prüft Buch und gebaute Dateien für den Selbstverlag gegen die Vorgaben von **Amazon KDP, Tolino Media, BoD und epubli**: Seitenformat, Seitenzahl, Beschnitt, Umschlag mit Rücken, eingebettete Schriften, Bildauflösung, EPUB-Aufbau, Metadaten und ISBN. Plattformen und Dateien trägst du in `plugins/verlag/pruefung.yml` ein.

- **Drei Ergebnisse je Plattform:** „passt“, „anpassen“ mit Grund oder „nicht vollständig geprüft“, wenn eine Datei, ein Werkzeug oder eine Vorgabe fehlt.
- **Vorgaben mit Quelle und Prüfdatum:** Sie liegen als Daten im Plugin, Stand 29.12.2026. Was die Plattform nicht öffentlich nennt, steht nicht drin. Nach zwölf Monaten erinnert die Prüfung ans Abgleichen.
- **Maßgeblich bleibt die Plattform.** Die Prüfung lädt nichts hoch und ändert nichts. Die Rückenbreite nennt bei BoD nur der Rechner des Anbieters; trage sie als `print.spine_mm` ein.

Aufruf und Felder: [Plattformprüfung im Plugin](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/verlag/pruefungen/README.md).

## PDF-Stil wählen

`pdf-gestaltung` bringt die Stile `klassisch` und `modern` mit. Die Auswahl steht in `plugins/pdf-gestaltung/style.yml`; Bibliothek und Serie können dieselbe Datei führen, das Buch überstimmt einzelne Werte. Der Vorrang ist Bibliothek → Serie → Buch, ausdrücklich gesetzte `typesetting`-Werte im Buch gewinnen. Prüfen mit `python3 scripts/pdf_styles.py <buch> --format pdf`; der Bericht nennt Wert und Herkunft.

## Grenzen

Plugins lockern keine Kernregeln: Freigaben nur mit ausdrücklicher Bestätigung, Prüfung und Qualitätssicherung wie im Kern, kein ganzes Buch im Chat, Budget und Kosten bleiben beim Kern. Netzzugriff nur, wenn das Plugin ihn unter `capabilities.network` ausweist und das Buch ihn freigibt. Ein Plugin erhält nur die Schlüssel aus `secrets`. Manuskripttext wird nie geteilt.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
