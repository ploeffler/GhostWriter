# Datei- und Statusmodell

## Einpflegen und Nachziehen

Der Lauf `catch_up` dokumentiert neue Materialien, den Abgleich aller Abschnitte,
Änderungen und die anschließende Redaktion unter
`analysis/catch-up/run-{sequence}.md`. Ablauf und Pflichtangaben stehen in
[Einpflegen und Nachziehen](NACHZIEHEN.md); es gibt keine automatische Freigabe.

## Vorgeschlagene Projektstruktur

```text
repository/
├── README.md
├── START.md
├── ghostwriter.yml        # inkl. ai_providers (Anbieter je Aufgabe)
├── providers.yml          # Katalog möglicher KI-Anbieter
├── ai.yml                 # optional: KI-Standard der Bibliothek (#1125)
├── research/
│   └── sources.md
├── brainstorming/
├── costs/
│   └── project.yml        # projektweite Kosteneinträge
├── approvals.yml          # Freigabe-Protokoll, nur anhängen
├── matter/                # Vor- und Nachspann (#57), nur vorhandene Teile
│   ├── widmung.md
│   ├── vorwort.md
│   ├── prolog.md
│   ├── epilog.md
│   ├── nachwort.md
│   ├── glossar.md
│   └── danksagung.md
├── cover/                 # Umschlag (#68): Bilder, rueckseite.md (Klappentext, Autorentext)
├── characters/            # Figuren (#53), je Figur char-<name>.md; nie im Buch
├── plugins/               # Daten eingeschalteter Plugins, je Plugin plugins/<name>/ (ghostwriter-plugins#2); Programm unter .ghostwriter/plugins/
├── story/                 # Schauplätze (places.yml), Zeitleiste (timeline.yml), Hinweise (hints.yml), #124; Chronologie (chronology.yml), #354; nie im Buch
├── editorial/             # Prüfberichte und Prüfprotokoll checks.yml (#331); nie im Buch
├── hinweisliste/          # Hinweise des Autors je Abschnitt (#1031), <abschnitts-id>.yml; nie im Buch
├── varianten/             # Alternative Fassungen je Abschnitt oder Kapitel (#646), <ziel-id>.yml; nie im Buch
├── ghostwriter-index.json # Übersichtsdatei, erzeugt von scripts/build_index.py (nicht von Hand ändern)
├── chapters/
│   ├── 01-einleitung/
│   │   ├── README.md
│   │   ├── sections/
│   │   │   ├── 01-zielsetzung.md
│   │   │   └── 02-aufbau.md
│   │   ├── research/
│   │   │   └── <section-id>/
│   │   │       ├── run-001.md
│   │   │       └── run-002.md
│   │   ├── research/kapitel/
│   │   │   └── run-001.md         # Kapitelrecherche (ganzes Kapitel, Formular „Kapitelrecherche“)
│   │   ├── writing/
│   │   │   └── <section-id>/
│   │   │       └── run-001.md     # Protokoll eines Ghostwriting-Laufs (ab v0.4)
│   │   ├── images/
│   │   │   └── <section-id>/      # Illustrationen (#54)
│   │   │       ├── img-<slug>.png # Bild (PNG oder JPEG)
│   │   │       ├── img-<slug>.yml # Beschreibung: Bildunterschrift, Herkunft, Status
│   │   │       └── run-001.md     # Bildauftrag (Prompt, Dienst, Varianten, Auswahl)
│   │   └── costs/
│   │       └── <section-id>.yml   # KI-API-Kosten aus Backend oder GitHub Actions (nur dann)
│   └── 02-grundlagen/
│       ├── README.md
│       └── sections/
└── prompts/
    ├── research.md
    ├── brainstorming.md
    ├── writing.md
    ├── review.md
    └── fact-check.md
```

## IDs und Nummerierung

IDs sind stabil und maschinenlesbar, z. B. `ch-01-intro` und `sec-01-purpose`. Sichtbare Nummern (1, 1.1, 1.2) werden aus der Reihenfolge berechnet und dürfen sich ändern.

## Abschnittsstatus

- `planned`
- `research`
- `brainstorming`
- `ready_to_write`
- `writing`
- `revision`
- `fact_check`
- `ready_for_approval`
- `approved`

## Kapitelstatus

- `planned`
- `in_progress`
- `ready_for_assembly`
- `assembly`
- `review`
- `ready_for_approval`
- `approved`

## Projektdaten in `ghostwriter.yml`

| Feld | Bedeutung |
|---|---|
| `data_version` | Datenstruktur-Version des Buchs; setzt `scripts/migrate_project.py` beim Update, nicht von Hand ändern; fehlt = 0 ([UPDATES.md](UPDATES.md), #59) |
| `cloud_consent` | optionaler Widerspruch des Buchs zur Cloud-Übertragung (#1301): `false` sperrt OpenHands-Aufträge für dieses Buch, auch wenn die Bibliothek zugestimmt hat; fehlt = Bibliothekszustimmung gilt. Ein Buch kann nie erlauben, was die Bibliothek verbietet. |
| `project.title` | Titel des Buches |
| `project.title_short` | Kurztitel für Badge, Listen und den Namen der Auflagen („Kurztitel – Auflage N“) |
| `project.working_title` | Arbeitstitel, solange kein Titel feststeht |
| `project.subtitle` | Untertitel |
| `project.author` | Autorin oder Autor |
| `project.description_short` | Kurzbeschreibung in einem Satz |
| `project.description` | ausführliche Beschreibung |
| `project.language` | Sprache des Buchs als Sprachcode, z. B. `de` (Silbentrennung und Anführungszeichen im Buchsatz) |
| `project.translations_planned` | geplante Übersetzungen als Sprachcodes, z. B. `[en]`; nur Angabe aus dem Wizard, fehlt = keine (Umsetzung der Übersetzung: #75) |
| `project.translation_of` | nur in einer Sprachfassung (#845): Branch des Originals, nur Angabe bis #75 Schwesterdateien liefert; fehlt = kein Übersetzungsbuch. Die Auflagen-Tags der Fassung tragen das Sprachkürzel als Suffix (`adria-en-auflage-1`), die Datei `library.json` führt je Buch `language` und `translation_of` und meldet Hinweise („Titel der Fassung noch nicht übersetzt“, „Original-Zweig … nicht gefunden“) |
| `translation.language` | nur in einer Sprachfassung (eigener Buch-Branch, #75): Zielsprache als Sprachcode, z. B. `en` |
| `translation.source_branch` | Original-Branch, aus dem übersetzt wird |
| `translation.source_edition` | Ausgangsauflage des Originals (Zahl, `0` = das Original hat noch keine Auflage, #904); Quelle ist ausschließlich eine Auflage |
| `translation.style` | `close` (nah am Original, natürlich in der Zielsprache) oder `free` (freier); Vorgabe `close` |
| `translation.created_at` | Zeitpunkt, an dem die Sprachfassung angelegt wurde |
| `content.explicit` | Buchprofil (#75): `true` = das Buch enthält sexuell explizite Inhalte; die Übersetzung bietet dann TranslateGemma nicht an; fehlt = `false` |
| `project.target_audience` | Zielgruppe |
| `project.book_type` | Buchtyp, z. B. Sachbuch, Ratgeber, Roman, Kinderbuch |
| `project.status` | Projektstatus, z. B. `concept` |
| `project.current_edition` | Nummer der letzten erschienenen Auflage, `0` = noch keine |
| `workflow.current_phase` | `wizard` bis zur Strukturfreigabe, danach eine andere Phase |
| `workflow.current_chapter_id`, `workflow.current_section_id` | zuletzt bearbeitete Stelle für den Wiedereinstieg |
| `workflow.require_section_writing_approval`, `workflow.require_section_approval`, `workflow.require_chapter_approval` | Schreib-, Abschnitts- und Kapitelfreigabe sind Pflicht; nur über die Stufe „Freigaben“ änderbar (`rules.approvals`): `quick` setzt die Schreibfreigabe aus, Abschnitts- und Kapitelfreigabe bleiben immer Pflicht |
| `workflow.fact_checking_default` | Vorgabe für den Faktencheck neuer Abschnitte: `disabled`, `optional`, `requested` (Projekteinstellungen) |
| `ai_settings` | globale KI-Regeln: `hallucination_policy` (`strict`), `source_policy` (`required`), `uncertainty_policy` (`explicit`), `creativity` (`balanced`), `web_research` (`research`); werden über Stufen gesetzt (`rules`); lockerer als die Vorgabe nur mit Bestätigung im Freigabe-Protokoll (`START.md`, Abschnitt 3, „Stufen der Grundregeln“) |
| `rules` | gewählte Stufen der Grundregeln (#300, `scripts/rules.py`): `facts` (`nonfiction` Vorgabe, `fiction`), `creativity` (`balanced` Vorgabe, `careful`, `free`), `approvals` (`strict` Vorgabe, `quick`). Eine Stufe setzt die Werte in `ai_settings` bzw. `workflow.require_*` gemeinsam. Lockerungen stehen in `approvals.yml` als `kind: rules`, `id: rules-<gruppe>` (`granted` = gelockert, `revoked` = zurück zur Vorgabe); Untergrenzen: `hallucination_policy` mindestens `standard`, `source_policy` mindestens `recommended`, `uncertainty_policy` mindestens `normal`, `web_research` mindestens `research`, Abschnitts- und Kapitelfreigabe immer `true` |
| `ai_providers` | vorhandene KI-Dienste (`available`), Dienst und Modell je Aufgabe, Einstellungen je Dienst (`services`); in einer Aufgabe außerdem `search_tools` (ergänzende Suchwerkzeuge) und `search_options.<werkzeug>.keyless` (Suche ohne Schlüssel ausdrücklich erlauben, Vorgabe aus, #836); siehe [PROVIDERS.md](PROVIDERS.md) |
| `ai.yml` (Bibliothek) | Standard-Anbieter und Modell für alle Bücher: `ai.default_provider`, `ai.default_model`, Verbindungsregister `ai.accesses.<id>` (`enabled`, `model`, `key_name`, `base_url`, `type`, `name`, `position`, Tageslimit `limit_runs` und `limit_eur`; `boss` als Altform, #1322a, #1709, #1711), Anbieterangaben `ai.providers.<id>` (`model`, `base_url`, `note`), OpenAI-kompatible Schnittstelle `ai.local_server` (`url` ohne `/v1`, `model`; #1303) und Cloud-Zustimmung `ai.cloud_consent` (`granted`, `granted_at`, `granted_by`, `revoked_at`, `revoked_by`, #1301); **keine Schlüssel**. Rangfolge Buch (`ghostwriter.yml`) vor Bibliothek (`ai.yml`) vor Programm (`providers.yml`), aufgelöst von `scripts/ai_services.py`; Schema `schemas/ai.schema.json` (#1125) |
| `structure.chapters` | Kapitel in Reihenfolge, je mit `id`, `title`, optional `subtitle` (Untertitel unter der Kapitelüberschrift in Auflage und Website, #911; fehlt er, gilt die kursive Zeile der Kapitel-README), `path`, `status` und `sections` (je `id`, `title`, `path`) |
| `images` | Illustrationen (#54): `style` (Bildstil für alle Aufträge), `credit_in_imprint` (KI-erzeugte Bilder im Impressum nennen, Vorgabe `true`), `max_px` (längste Kante beim Ablegen, Vorgabe 3000); siehe „Illustrationen“ |
| `analysis` | Analyse im Hintergrund (#123): `provider` (`anthropic` | `openai`; sonst der erste mit hinterlegtem Schlüssel), `model` (je Abschnitt/Teil), `merge_model` (Zusammenführen), `price_input_per_mtok`, `price_output_per_mtok` (Preise je 1 Mio. Tokens in Projektwährung; ohne Preise Kosten „unavailable“), `parallel` (gleichzeitige Aufrufe, Vorgabe 4), `languagetool` (Analyse „Sprache“, #280: `language` Sprachvariante wie `de-AT`, sonst aus `project.language`; `disabled_rules` abgeschaltete LanguageTool-Regeln; `words` eigene Wörter, Figuren- und Ortsnamen kommen von selbst dazu); fehlt = Vorgaben (siehe „Analyse im Hintergrund“) Einstellbar im Formular „Analyse-Einstellungen“ (`analyze.py settings-set`, #299). `auto_after_chapter` (Liste von Analysearten wie `characters`: nach einem Kapitelabschluss automatisch einreihen, `jobs.py auto`, nur Geändertes wird gelesen) |
| `style` | Stilprofil (#124), Vorgabe fürs Ghostwriting: `perspective` (Erzählperspektive), `tense` (Zeitform), `address` (Anrede des Lesers), `register` (Sprachebene), `tone` und `features` (Listen: Ton, Stilmittel), `avoid` (Liste: Wendungen, die in diesem Buch nie vorkommen sollen; ergänzt die allgemeine Liste `templates/qa/ki-muster.yml`, #305), `sentence_length_avg` (Wörter je Satz) und `dialogue_share` (Anteil wörtlicher Rede, 0–1), beide ohne KI gezählt, `source` (Lauf, aus dem es übernommen wurde); fehlt = kein Stilprofil |
| `limits` | Limitwarnung (#62): `ai_budget_monthly` (KI-API-Kosten über das Backend je Monat in Projektwährung), `actions_minutes_monthly` (GitHub-Actions-Minuten je Monat; in privaten Repositorys ohne Angabe 2000), `actions_budget_monthly` (Actions-Budget in USD je Monat; daraus `actions_minutes_included` + Budget ÷ `actions_price_per_minute`, wenn `actions_minutes_monthly` fehlt, #787), `actions_warn_used_percent` und `actions_pause_used_percent` (Vorgabe 90 und 95), `actions_minutes_warn_below` / `actions_minutes_pause_below` (feste Restminuten, Vorgabe 300 / 100, `null` = aus; #277), `warn_below_percent` (Vorgabe 20), `pause_below_percent` (Vorgabe 10); fehlt ein Betrag = keine Prüfung (siehe docs/UPDATES.md, „Limits“) |
| `team` | Team des Buchs (#455): Liste je Person mit `github` (Login), `role` (`owner` Eigentümer, `editor` Bearbeiter, `reader` Leser), optional `name` und `email` (Git-Benutzer für ihre Commits) und `approve` (nur bei `editor`: freigabeberechtigt). Mindestens ein `owner`, jeder Login einmal. Fehlt = wie bisher (wer Schreibrecht hat, ist Eigentümer); wer nicht in der Liste steht, ist Leser. `scripts/team.py` ermittelt Rolle, Rechte und Git-Benutzer und prüft in `validate` die Änderungen (`gate`); die GitHub-Rechte begrenzen immer **Freigaberecht (#949):** `approve: true` zählt nur, wenn der Eigentümer den Eintrag gesetzt hat (Commit vom Eigentümer-Konto oder über einen vom Eigentümer gemergten PR; `approval_authority.py`, siehe [Speichern](SPEICHERN.md)). |
| `characters` | Figuren (#53) in Reihenfolge, je `id` (`char-…`), `name`, `path`, optional `age_stages` (Altersstufen mit Referenzbild) und `provider_names` (Kennung je Anbieter, #801); fehlt = keine (siehe „Figuren“) |
| `plugins` | Eingeschaltete Plugins (ghostwriter-plugins#2): Zuordnung Name → Einstellungen nach dem Schema des Plugins (`plugin.yml` → `settings`), dazu `use_library` (gemeinsamen Bestand der Bibliothek nutzen, nur ausdrücklich); nicht eingetragen = ausgeschaltet, Daten unter `plugins/<name>/` bleiben erhalten. Programm unter `.ghostwriter/plugins/<name>/`, Format und Prüfung `scripts/plugins.py` (siehe [Plugins](PLUGINS.md)) |
| `sources` | Quellenverzeichnis und Belege (#789): `sources.use_library: true` nimmt die Quellen der Bibliothek (`sources/` auf dem Standard-Branch) hinzu, nur ausdrücklich; die Quellen der Serie (`series/<ser-id>/sources/`) gelten automatisch für ihre Bände. Rangfolge Buch vor Serie vor Bibliothek nach Kennung, Format und Prüfung `scripts/sources.py`; keine Eintragung = nur die Quellen des Buchs. `sources.enabled` (`true`) schaltet die Quellenfunktion im Buchsatz ein (Q25): Zitate `[@src-…]` werden mit pandoc `--citeproc` zu Fußnoten (Stil Chicago Notes, `templates/csl/`, Sprache des Buchs), Zitate ohne Quelle sperren die Auflage; ohne die Einstellung bleibt der Buchbau unverändert (`scripts/citations.py`); je Quelle `gw.show_url: true` zeigt URL und Abrufdatum auch bei Normen. `sources.style` (`notes` Vorgabe = Fußnoten und Verzeichnis; `numeric` = Zitate als `[1]`, `[2]` mit nummeriertem Verzeichnis, Stildatei `templates/csl/ieee.csl`; #1036, Q203) wählt den Zitierstil, `sources.notes` (`footnotes` Vorgabe, `none` = keine Verweise im Fließtext, die zitierten Werke stehen trotzdem im Literaturverzeichnis; #946, Q202; wirkt nur im Stil `notes`) steuert die Verweise; `sources.bibliography` (`enabled`, `scope`: `cited` oder `all`, `title`, `group`: `book` oder `chapter`) steuert das Literaturverzeichnis (Q26): ein erzeugter Nachspann ohne eigene Datei und ohne Freigabe, nach dem Glossar und vor der Danksagung, nur mit Zitaten im Buch; `::: {#refs}` im Text legt den Platz selbst fest, `enabled: false` schaltet das Verzeichnis ab (Fußnoten bleiben). `group: chapter` (#1113) setzt stattdessen je Kapitel ein Verzeichnis der dort zitierten Werke; `scope` gilt dann nicht, ein Gesamtverzeichnis entfällt. Im Formular „Projekteinstellungen“ stehen `sources.notes`, `sources.style`, `sources.bibliography.scope` und `sources.bibliography.group` zur Wahl |
| `public` | Öffentliche Website (#826, #827, `scripts/build_site.py`), alles standardmäßig aus. Bibliothek (Standard-Branch): `public.site` (veröffentlichen, nur im öffentlichen Repository), `public.site_repo` (#925, Q433: `owner/name` eines öffentlichen Seiten-Repos; `site.yml` schiebt dorthin nur das fertige `_site` nach `gh-pages`, der Buchtext bleibt privat; `library.py check` prüft den Namen, ohne `public.site: true` gilt er nicht), `public.search` (Volltextsuche im Browser über alle angezeigten Bücher), `public.theme` (#934, Aussehen: `neutral` Vorgabe, `klassisch`, `revier`, `modern`, `nacht`; eigene Anpassung in `site/theme.css`), `public.feedback` (`issue-form` zeigt „Fehler melden“ je Abschnitt, wenn Issues eingeschaltet sind), `public.site_title` (#1766: frei gewählter Seitentitel der Website, fehlt = Name des Repositorys), `public.shelf_sort` (#1766: Reihenfolge des Regals – `reihe` Vorgabe, `titel`, `neu` = zuletzt geänderte zuerst). Buch: `public.show` (Pflicht, sonst erscheint das Buch nicht), `public.content` (`approved` = alle abgeschlossenen Abschnitte, Vorgabe; `draft` (#1005) = alle Abschnitte mit Text, nicht abgeschlossene als „Entwurf“ gekennzeichnet, ohne Freigabeeinträge zu erzeugen; `edition` = Stand der letzten Auflage; `excerpt` = erstes Kapitel mit abgeschlossenem Text; `listing` = nur Buchseite), `public.downloads` (Formate, die die Buchseite aus der letzten Auflage verlinkt), `public.notices` (Hinweise auf der Buchseite), `public.license` (Lizenzangabe; sonst `LICENSE` der Bibliothek bzw. „Alle Rechte vorbehalten“), `public.standalone` (#1792, `true` = das Buch erscheint trotz Zugehörigkeit zu einer Reihe als Einzelbuch: eigene Kachel im Regal, keine Reihenkachel, keine Reihe in der Pfadleiste und in den Reihen-Feeds, kein Band; die Reihe bleibt für die übrigen Bände, ein verbleibender Band behält das bisherige Verhalten; fehlt = wie bisher als Band der Reihe; nur die Darstellung der Website ändert sich, die Bibliothek bleibt unberührt). `public.select_pdf` (#829, Q613: `true` = die Website bietet je Kapitel ein PDF im Satz der Auflagen und eine Auswahlseite, die gewählte Kapitel im Browser zu einer PDF zusammenfügt; nur Abschnitte, die die Website zeigt; Titelseite mit der Auswahl, je Buch eine Schlussseite mit Lizenz, Quelle und `public.notices`, Fußzeile mit Buch und Lizenz, durchlaufende Seitenzahl; Zustand in `select-pdf-state.json` der veröffentlichten Seite, nur Geändertes wird neu gesetzt; fehlt = aus, das erste Einschalten braucht eine ausdrückliche Freigabe). Auf der Seite stehen nur abgeschlossene Abschnitte; ist kein Buch mit `public.show: true` vorhanden, veröffentlicht die Website ein leeres Regal („Noch keine Bücher freigegeben.“), sofern das Repository öffentlich ist und `public.site` gilt (#915); das erste Einschalten braucht eine ausdrückliche Freigabe **Je Kapitel und Abschnitt (#1005):** `structure.chapters[].public` und `structure.chapters[].sections[].public` (`true`/`false`) wirken nur, wenn das Buch `public.show: true` hat. `true` zeigt den Abschnitt (bzw. alle Abschnitte des Kapitels) mit Text auch ohne Abschluss, gekennzeichnet als „Entwurf“, ohne dass ein Freigabeeintrag entsteht; `false` verbirgt auch einen abgeschlossenen Abschnitt. Fehlt der Wert, erbt der Abschnitt vom Kapitel und das Kapitel vom Buch (`public.content`); ein Wert am Abschnitt geht vor. Gilt für `approved` und `draft` (bei `edition` und `excerpt` verbirgt nur `false`, der Text kommt dort aus Auflage bzw. nur aus abgeschlossenen Abschnitten); Auflagen, Downloads und Freigaben bleiben unberührt. |
| `structure.retired` | Entfernte bzw. zusammengelegte Abschnitte (#293), je mit `id`, `title`, `action` (`merged`, `removed`), `merged_into`, `archive` (Ablage unter `archiv/`), `at`; schreibt `scripts/sections.py`. Einträge in `approvals.yml` und `editorial/checks.yml` zu diesen IDs bleiben gültig und unverändert; keine Freigabe. Fehlt = keine |
| `structure.subsections` | Feingliederung (#707): `true` = Abschnitte haben Unterabschnitte (`###` im Manuskript), je Unterabschnitt höchstens ein Medium statt je Abschnitt; Freigaben und Gliederung bleiben je Abschnitt. Schalten mit `scripts/sections.py . subsections on\|off` (Ausschalten nur ohne Mehrfachbelegung). Fehlt = aus ([Feingliederung](MEDIENPLATZIERUNG.md#feingliederung)) |
| `structure.place_coordinates` | Koordinaten im Buchtext (Q33, #707): `confirmed` = ein Verweis `[](ort:pl-…)` im Text wird beim Buchbau durch die Koordinaten des Orts ersetzt, nur bei bestätigter Position (`position.source: confirmed`); `off` oder fehlt = der Verweis wird entfernt, nichts gedruckt. Schreibweise über die Plugin-Stelle `coordinates` (Standard „45° 39′ N, 13° 47′ E“) |
| `structure.front_matter`, `structure.back_matter` | Vor- und Nachspann (#57, #58): Teile vor Kapitel 1 (Widmung, Vorwort, Prolog) bzw. nach dem letzten Kapitel (Epilog, Nachwort, Glossar, Danksagung), je mit `id`, `kind`, `title`, `path`; fehlen = keine (siehe „Vor- und Nachspann“) |
| `writing_goals` | Schreibziele (#656): `words` (Gesamtziel in Wörtern), `deadline` (Zieltermin, `JJJJ-MM-TT`), `words_per_day` und `words_per_week` (gewünschtes Tempo) und `label` (z. B. „Rohfassung“); fehlt der Block, zeigt das Bücherregal den Fortschritt ohne Ziel. Fortschritt und Verlauf kommen aus den Commits auf den Manuskriptdateien (siehe „Schreibziele und Fortschritt“) |
| `ai_disclosure` | KI-Angabe im Buch (#78, #356): Die Mindestangabe steht in jedem Buch; `mode` (`functions` = nur Mindestangabe, `short`, `detailed`, `custom` = dazu ein Zusatz; `none` veraltet, gilt wie `functions`), `placement` (`imprint`, `foreword`, `afterword`, `page`), `name_services`, `functions` (Aufzählung im Mustersatz), `text` (bestätigter Zusatz); fehlt = nur die Mindestangabe im Impressum (siehe „KI-Angabe im Buch“) |
| `typesetting` | Buchsatz der Auflagen, Formular „Ausgabeoptionen“ bzw. Projekteinstellungen (siehe unten) |
| `feedback` | Leser-Feedback aus dem gedruckten Buch (#1073, Teil A): `modus` (`kennung` Vorgabe = Code trägt nur `GWF1-…`, `link` = QR mit `feedback.link`), `code` (`qr` oder `text`; Darstellung im Druck, Teil B #1074), `link` (nur bei `modus: link`, Muster mit `{kennung}` oder `{id}`; fehlt es, meldet die Prüfung einen Fehler). Fehlt der Block = aus. Die Kennungen je Kapitel und Auflage stehen in `feedback/kapitel-ids.yml` (siehe unten, [LESER-FEEDBACK.md](LESER-FEEDBACK.md)). `mail` (#657) schaltet die Aufnahme von E-Mail-Stapeln ein: `label`, `subject_terms`, `recipients` und `readers` (Absender/Kürzel; der Kern speichert nur das Kürzel); der Abruf bleibt beim Konnektor ([FEEDBACK-MAIL.md](FEEDBACK-MAIL.md)) |
| `publication` | Angaben im Impressum: Verlag, ISBN je Ausgabe, Rechtehinweis (#68; siehe „Buchsatz“) |
| `print` | Druck (#68): `profile` (Anbieter: `kdp`, `bod`, `custom`), `paper` (nur `kdp`: `white`, `cream`, `premium_color`), `spine_mm` (feste Rückenbreite), `paper_mm_per_page` (Papierstärke), `bleed_mm` (Beschnitt), `crop_marks` (Schnittmarken) (siehe „Umschlag und Druck“) |
| `cover` | Umschlag (#68): `template` (Vorlage: `classic`, `modern`, `plain`), `background` und `text_color` (Farben als `#RRGGBB`), `image` (Vorderseite), `author_image` (Autorenbild), `price` (Preis auf der Rückseite), `spine_direction` (Rückentext `down` oder `up`), `front` (fertige eigene Vorderseite als PDF oder Bild für PDF und EPUB, #324) (siehe „Umschlag und Druck“) |
| `updates.auto` | neue GhostWriter-Versionen automatisch einspielen; fehlt = `true` ([UPDATES.md](UPDATES.md)) |
| `changes.auto_merge` | gespeicherte Änderungen sofort übernehmen statt über „Änderungen übernehmen“; fehlt = `false`. Freigaben und Auflagen brauchen trotzdem ihre eigene Bestätigung (`START.md`, „Schreiben ins Repository“) |
| `rights` | Rechte-Prüfung vor der Auflage (#650): `rights.block` (`true` = hohe Befunde sperren die Auflage; fehlt = `false`), `rights.quote_chars` (Prüfschwelle für Zitatlängen, Vorgabe 300); siehe „Rechte-Prüfung“ |
| `.ghostwriter/update.yml` | von der Update-Action geschrieben: installierte Version, Upstream-Commit, Zeitpunkt, ausgelassene Workflow-Dateien; nicht von Hand ändern |
| `ghostwriter-manifest.yml` | Programmversion und welche Dateien zum Programm (`managed`) bzw. zum Buch (`book`) gehören; Teil des Programms |

### Buchsatz

`typesetting` steuert PDF, DOCX und EPUB der nächsten Auflage. Fehlt der Block oder ein Feld, gilt die Vorgabe (Überschriften: Heißt ein Abschnitt genauso wie sein Kapitel, entfällt seine Abschnittsüberschrift in PDF, DOCX und EPUB, damit sie nicht zweimal untereinander steht; nur die nummerierte Lesefassung behält sie, #381). Fehlt der Block oder ein Feld, gilt die Vorgabe:

| Feld | Werte | Vorgabe |
|---|---|---|
| `page_size` | `a5`, `12x19`, `13.5x21.5`, `a4` | `a5` |
| `font` | `serif`, `sans` | `serif` |
| `font_size` | `10`, `10.5`, `11`, `11.5`, `12` (pt) | `11` |
| `section_font_size` | eigene Schriftgröße des Abschnittstexts, 12 bis 40 pt (#998, etwa 18 bis 28 für Kinder-Ausmalbücher); Überschriften, Impressum und Fußnoten bleiben | fehlt = `font_size` |
| `section_bold` | Abschnittstext fett (#998) | `false` |
| `title_page` | Titelseite in der Titelei | `true` |
| `title_style` | Gestaltung der Titelseite im PDF (#310): `classic` (zentriert, wie bisher), `rules` (Titel zwischen zwei Linien, Autor in Kapitälchen oben), `modern` (linksbündig, serifenlos, Titel groß im unteren Drittel), `spaced` (Titel in gesperrten Versalien, Autor unten), `band` (dunkles Querband über die ganze Breite, im Druck-PDF bis in den Beschnitt); EPUB (CSS der Titelseite, Reihenfolge Titel, Untertitel, Autor bleibt) und DOCX (Absatzformate Title, Subtitle, Author: Ausrichtung, Schrift, Linien bzw. Band, ohne eigenen Seitenumbruch) folgen dem Stil sinngemäß | `classic` |
| `proof_mark` | Kennzeichnung im Probedruck und bei „Manuskript ausgeben“ (#309, #310): `line` (rote Zeile unten auf der Titelseite), `box` (roter Rahmen mit Datum, „nicht zur Veröffentlichung“ und Stand), `watermark` (Rahmen und diagonales Wasserzeichen auf der Titelseite), `watermark_all` (Wasserzeichen auf allen Seiten); auf allen Seiten steht der Vermerk außerdem in einer eigenen Zeile unter der Fußzeile, getrennt von Seitenzahl und Kolumnentitel. Auflagen bleiben unberührt | `line` |
| `pdf_cover` | Vorderseite als Seite 1 im Bildschirm-PDF, danach eine Leerseite, damit die Titelseite rechts bleibt (#324): `proof` (nur im Probedruck), `always` (auch in Auflagen), `never`. Quelle ist `cover.front`, sonst die Covervorlage (`cover`); ohne beides bleibt das PDF wie bisher. Die Vorderseite bleibt unverändert, der Probedruck-Vermerk steht nur auf den Innenseiten. „Manuskript ausgeben“, Druck-PDF und Broschüre enthalten nie eine Vorderseite (siehe „Umschlag und Druck“) | `proof` |
| `imprint` | Impressum in der Titelei | `true` |
| `toc` | Inhaltsverzeichnis | `true` |
| `toc_depth` | `1` = nur Kapitel, `2` = Kapitel und Abschnitte, `3` = auch Unterabschnitte (Feingliederung, #707) | `1` |
| `number_headings` | Nummer in den Überschriften (#1400): `false` lässt sie in der Website (Inhaltsverzeichnis, Navigation, Überschrift, Suchtreffer), in der Auflage (PDF ohne Abschnittsnummern in Überschrift und Inhaltsverzeichnis), in der nummerierten Lesefassung und beim Neuschreiben von Überschriften weg (neuer Abschnitt, Import, Umnummerieren, Umbenennen). Abschnitts-ID, Dateiname, Frontmatter-Nummer und die Abschnittslisten behalten sie. In Büchern mit `false` gehört die Überschrift der eigenen Abschnittsvorlage auf `# <TITEL>`; die mitgelieferte Vorlage behält `<NUMMER>` für die Vorgabe | `true` |
| `heading_font` | `same` (wie Grundschrift), `serif`, `sans` | `same` |
| `margins` | `standard`, `classic` (breite Ränder), `modern` (schmale) | `standard` |
| `line_spacing` | `1.0`, `1.1`, `1.2`, `1.3`, `1.5` | `1.1` |
| `paragraph` | `indent` (Einzug), `spacing` (Abstand zwischen Absätzen) | `indent` |
| `hyphenation` | Silbentrennung | `true` |
| `chapter_start` | `any` (nächste Seite), `right` (immer rechte Seite) | `any` |
| `running_heads` | Kolumnentitel: `sections` (Kapitel und Abschnitt), `chapter`, `book` (Buchtitel links, Kapitel rechts), `none` | `sections` |
| `page_numbers` | `header` (oben außen), `footer_center`, `footer_outer` | `header` |
| `footer` | Native PDF-Fußzeile: `rule` (bool, aus), `rule_width` (`0.2pt`, `0.4pt`, `0.6pt`, `0.8pt`, `1pt`), `page_format` (Klartext mit `{page}`), `code` (`none`, `qr`, `text`), `code_format` (reserviert). `qr` und `text` setzen die Leser-Kennung `GWF1-…` je Kapitel in die Fußzeile (#1074), bei `qr` mit lesbarer Kennung daneben; `none` ändert den Satz nicht. Bei Seitenzahl im Kopf wirkt nur der Code, nicht `rule`/`page_format`. | aus, `0.4pt`, `{page}`, `none` |
| `styles` | Optionaler PDF-Stilpin `{plugin, style, version, commit}`. Deklarativer Vertrag `schemas/pdf-style.schema.json`; `scripts/pdf_styles.py <buch> --format pdf` prüft Katalog, Ressourcen, installierten Quellcommit/Hash und gibt Werte/Herkunft aus. Seit Q147 wendet `scripts/build_edition.py` die Werte auf das PDF an (Schrift, Ränder, Kopf-/Fußzeile, Farben, Hintergrund, Rahmen); die Wahl im Chat und in der Web-App folgt mit Q148. | keine Auswahl |
| `pdf_formats` | Native Fußzeilenüberschreibungen getrennt unter `pdf.footer` und `pdf_print.footer`; ersetzt nur ausdrücklich gesetzte Einzelwerte. Druckstil gilt auch für das Innenteil der Broschüre. | erben |
| `initials` | Initiale am Anfang jedes nummerierten Kapitels | `false` |
| `glossary_marks` | Kennzeichnung der Glossar-Verweise im Text: `arrow` (→ Begriff), `italic`, `none` | `arrow` |
| `formats` | Formate einer Auflage: `pdf` (Bildschirm), `pdf_print` (Druck-PDF des Innenteils, `…-druck.pdf`), `booklet` (Broschüre zum Selbstdrucken, `…-broschuere.pdf`: je zwei Buchseiten auf einem Blatt A4 quer – bei Seitenformat A4 auf A3 –, in Falzreihenfolge, auf eine durch 4 teilbare Seitenzahl aufgefüllt; beidseitig über die kurze Kante drucken, aufeinanderlegen, in der Mitte falten), `cover` (Umschlag, `…-umschlag.pdf`), `docx`, `epub` | `pdf`, `docx`, `epub` |

`font` erlaubt neben `serif` (TeX Gyre Pagella) und `sans` (TeX Gyre Heros) die freien Schriften `pagella`, `termes`, `bonum`, `schola`, `heros`, `adventor` (DOCX nimmt die verbreitete Entsprechung, z. B. Times New Roman für Termes; EPUB nur Serif bzw. serifenlos). Bücher ohne die neuen Felder (#68) sehen aus wie bisher; im DOCX wirken Zeilenabstand und Absätze nur, wenn sie ausdrücklich gesetzt sind. Bearbeitet werden alle Felder im Formular „Ausgabeoptionen“ (Befehl `Ausgabe`).

PDF-Stildaten liegen unter `plugins/pdf-gestaltung/style.yml` im Buch, in `series/<id>/plugins/pdf-gestaltung/style.yml` oder in der Bibliothek. Aufbau: optional `style` (derselbe Pin), `values`, `formats.pdf`, `formats.pdf_print`. Der Katalog `pdf_styles` eines Plugins mit Art `data` ordnet Stilnamen sicheren YAML-Dateien zu (`format: 1`, `values`, optionale `formats`). Reihenfolge: Plugin → Bibliothek → Serie → Buch → ausdrücklich gesetzte `typesetting`-Werte → Buchformat; fehlende Werte erben, `false`/`none` schalten zulässige Werte ab, Listen ersetzen. Keine automatisch eingefüllten Satzvorgaben übernehmen. Bildschirmhintergründe gehen nur mit ausdrücklicher Druckvariante ins Druck-PDF. Symlinks, Pfadausbrüche, unbekannte Werte/Platzhalter und fehlende gewählte Ressourcen sind Fehler; keine URLs oder TeX-Ausführung.

English technical contract: `typesetting.footer` controls the native PDF footer; `pdf_formats.pdf.footer` and `pdf_formats.pdf_print.footer` override individual values. `footer.code` (`none`, `qr`, `text`) renders the reader code `GWF1-…` per chapter (#1074), with the readable code beside the QR; `none` leaves the typesetting unchanged, and `code_format` remains reserved. With page numbers in the header only the code applies, not `rule`/`page_format`. `styles` pins `{plugin, style, version, commit}` to the installed plugin and its recorded digest. The resolver reports values and origins; since Q147 `scripts/build_edition.py` applies them to the PDF (font, margins, header/footer, colours, background, frame); the chat and web selection follows with Q148. Inheritance is plugin → library → series → book → explicit native values → book format. No selection preserves existing output; screen backgrounds need an explicit print variant. Unknown values, unsafe paths, symlinks and missing selected assets fail validation.

Seitenformat, Ränder, Kapitelbeginn, Kolumnentitel und Seitenzahlen wirken nur im PDF (DOCX: Seitenformat), Schrift und Absätze in allen Formaten, soweit das Format sie kennt; EPUB übernimmt Inhaltsverzeichnis und Titelei.

**Angaben im Impressum** (`publication`, #68), alle optional: `publisher` (Verlag; „Selbstverlag“ steht so im Impressum), `isbn_print`, `isbn_ebook` (ISBN-10 oder -13, die Prüfung kontrolliert die Prüfziffer; die E-Book-ISBN wird auch Kennung des EPUB), `rights` (Rechtehinweis). Sie stehen in dieser Reihenfolge nach dem ©-Vermerk.

### Kapitel-README

Titel, Untertitel (erste kursive Zeile `*…*`), `## Kurzbeschreibung` und `## Ziel des Kapitels` stehen in `chapters/<kapitel>/README.md`; „Offen.“ steht für noch leer. Der Titel steht zusätzlich in `structure.chapters`. „Kapitel bearbeiten“ ändert beides im selben Commit.

Die Struktur von `ghostwriter.yml` beschreibt [`schemas/ghostwriter.schema.json`](../schemas/ghostwriter.schema.json).

### Umschlag und Druck

Mit `print` und `cover` (#68) entsteht beim Format `cover` ein Umschlag-PDF über Rückseite, Rücken und Vorderseite mit Beschnitt ringsum (`scripts/build_cover.py`): Breite = Beschnitt + Seite + Rücken + Seite + Beschnitt, Höhe = Beschnitt + Seite + Beschnitt; Rücken = Seitenzahl des Innenteils × Papierstärke. Gibt es `cover`, bekommt das EPUB dessen Vorderseite als Cover.

**Vorderseite im PDF und EPUB** (#324): Im Probedruck steht die Vorderseite als Seite 1 vor dem Bildschirm-PDF, danach eine Leerseite (`typesetting.pdf_cover`, Vorgabe `proof`; `always` auch in Auflagen, `never` nie). Quelle ist eine fertige eigene Vorderseite `cover.front` (PDF, JPG oder PNG unter `cover/`; sie kommt unverändert ins Buch, ohne zusätzlichen Titel), sonst die Covervorlage aus `cover`. Das EPUB nimmt dieselbe Vorderseite als Cover. Ein Beschnitt der PDF (TrimBox, sonst bis 6,5 mm ringsum oder oben, unten und außen) wird weggelassen; weicht das Seitenverhältnis um bis zu 2 % ab, wird füllend skaliert und mittig beschnitten. Bei größerer Abweichung bricht die Auflage mit einem Hinweis ab, der Probedruck entsteht ohne Vorderseite und meldet den Grund. Zusammengefügt wird mit qpdf, damit Lesezeichen und Links erhalten bleiben. Druck-PDF, Broschüre und der Umschlag (`cover`) bleiben unverändert.

```yaml
print:
  profile: kdp           # kdp | bod | custom
  paper: cream           # nur kdp: white | cream | premium_color
  # spine_mm: 9.4        # feste Rückenbreite (BoD: aus dem BoD-Rechner; Pflicht bei bod und custom ohne paper_mm_per_page)
  # paper_mm_per_page: 0.06
  # bleed_mm: 3          # sonst Vorgabe des Profils
  crop_marks: false      # Schnittmarken an Druck-PDF und Umschlag (8 mm Rand)
cover:
  template: classic      # classic | modern | plain
  background: '#1F2A44'
  text_color: '#FFFFFF'
  image: cover/vorderseite.jpg     # füllt die Vorderseite samt Beschnitt
  author_image: cover/autor.jpg
  price: 18,00 € (D)
  spine_direction: down  # down (von oben nach unten) | up
  back_blurb_position: top  # Klappentext auf der Rückseite: top | middle | bottom (#416)
  # front: cover/vorderseite.pdf   # fertige eigene Vorderseite (PDF, JPG, PNG) für PDF und EPUB (#324)
```

| Profil | Beschnitt | Rücken je Seite | Rückentext |
|---|---|---|---|
| `kdp` (Amazon KDP, Taschenbuch) | 3,2 mm | weiß 0,0572 mm, creme 0,0635 mm, Premiumfarbe 0,0596 mm | ab 79 Seiten, 1,6 mm Abstand zur Kante |
| `bod` (Books on Demand) | 5 mm | nur über den BoD-Rechner: `spine_mm` | ab 6 mm Rückenbreite |
| `custom` | `bleed_mm`, Vorgabe 3 mm | `spine_mm` oder `paper_mm_per_page` | ab 6 mm Rückenbreite |

Stand der Werte: November 2026 (KDP-Hilfe „Cover“, BoD-Hinweise zur Umschlaggestaltung); die Anbieter ändern sie gelegentlich, daher vor dem Hochladen mit deren Rechner abgleichen. Die Rückseite trägt Klappentext und Autorentext aus `cover/rueckseite.md` (Vorlage `templates/cover-rueckseite.md`), das Autorenbild, den Preis und die ISBN der Druckausgabe als EAN-13-Strichcode (unten rechts, weiß hinterlegt). Im Probedruck zeigt der Umschlag Schnitt-, Falz- und Sicherheitslinien.

### Individuelle Covergestaltung (#322)

Optionale `cover`-Felder: `image_mode` (`motif`/`finished`), `panel_backgrounds` (Hex-Farbwert je `front`/`spine`/`back`), `background_targets` (Verwendung der gemeinsamen Farbe) `back_blurb_position` (Lage des Klappentexts auf der Rückseite: `top` als Vorgabe, `middle` oder `bottom`, #416) und `text_boxes` (je `title`/`subtitle`/`author`). Textbereiche benötigen `x`, `y`, `width`, `height` in mm ab linker oberer Schnittkante; optional `font_size` (6–120 pt), `font` (`serif`/`sans`), `bold`, `color`, `align` (`left`/`center`/`right`), `visible`, `break_after` (Wortpositionen). 10 mm Sicherheitsabstand, keine stillen Überläufe. Texte bleiben dynamisch aus `project.*`; Buchgestaltung wird nicht in Programmdateien gespeichert. Bedienung, Beispiele und Ausgabegrenzen: [Grafische Cover gestalten](ANLEITUNG.md#grafische-cover-gestalten), [English](USER-GUIDE.en.md#design-graphic-covers).

## Schreibziele und Fortschritt (#656)

Schreibziele sind freiwillig und stehen im Buch in `ghostwriter.yml`:

```yaml
writing_goals:
  words: 80000
  deadline: 2027-03-31
  words_per_day: 500
  label: Rohfassung
```

`words` ist das Gesamtziel, `deadline` der Zieltermin, `words_per_day` und `words_per_week` sind gewünschte Tempi, `label` benennt das Ziel. Jedes Feld ist einzeln optional; ohne Block bleibt das Bücherregal beim reinen Fortschritt. Die Zahlen werden nicht von Hand eingetragen: `scripts/schreibziele.py` liest die Commits auf den Manuskriptdateien und zählt je Committag Wörter sowie offene, geschriebene und abgeschlossene Abschnitte. Daraus entstehen die kleine Verlaufskurve, das tatsächliche Tempo der letzten Tage und der nötige Rest bis zum Zieltermin. `scripts/library.py build` schreibt den Stand nach `library.json`; die Web-App und die Projektübersicht rechnen „noch X Wörter“, „nötig Y/Tag“ und „aktuell Z/Tag“ beim Anzeigen aus. Fehlende Commits oder ein alter Stand werden nicht als Fortschritt erfunden. Erinnerungen gibt es nicht; die Anzeige ist nur ein Hinweis.

## Bediensprache (#74)

`interface.language` ist eine optionale Buch-Einstellung (`de`, `en`, mit Sprachvariante). Vorrang: ausdrückliche Auswahl → `interface.language` → `assistant.yml: interface_language` auf dem Standard-Branch → Deutsch. Die Bediensprache ist unabhängig von `project.language`. Zunächst wird sie von den Tagesberichten verwendet; grafische Vorlagen und erzeugte Textansichten werden in weiteren Schritten migriert.

## Abschnittsdatei – Frontmatter-Beispiel

```yaml
---
id: sec-01-purpose
number: "1.1"
title: "Zielsetzung"
status: planned
fact_check: optional   # disabled | optional | requested
approvals:
  writing: false
  section: false
---
```

Der Kopf jeder Abschnittsdatei folgt [`schemas/section.schema.json`](../schemas/section.schema.json). `fact_check` übernimmt die Werte aus `workflow.yml` (`entities.section.fact_check`).

**Veraltet markieren (#510):** Ein optionales Feld `stale: {since: <Datum>, reason: <Text>, source: <Pfad>}` im Kopf kennzeichnet einen inhaltlich überholten Abschnitt, ohne ihn zu öffnen: Status, `approvals` und der Fingerabdruck der Freigabe bleiben unverändert, weil sich der Text nicht ändert. `python3 scripts/stale.py <buch> mark 1.2 --reason "…" [--source …]` setzt es, `clear` entfernt es, `list` zeigt alle. Das Feld gilt auch für Teile von Vor- und Nachspann (`matter/<teil>.md`, `schemas/matter.schema.json`; `stale.py <buch> mark mat-vorwort --reason …`). Kapitel-, Abschnitts- und Teilansichten zeigen „⚠ veraltet“ (Text: mit Grund), die Bestätigung „Kapitel abschließen“ warnt, solange ein Abschnitt markiert ist. **Widgets (ab UI 0.69.0):** Marke in eigenen Feldern in Kapitel-, Abschnitts- und Teilansicht und in der Projektübersicht mit Zähler „N veraltet“; Knöpfe „Als veraltet markieren“ (mit Grund) und „Markierung entfernen“. **Auflage und Probedruck warnen** mit der Liste der veralteten Abschnitte und Teile (Hinweis in „Neue Auflage“, Zeile `⚠ veraltet markiert: …` bei `assemble.py check` und beim Bauen), **blockieren aber nicht**. Beim erneuten Abschließen des Abschnitts entfernt der Assistent das Feld; ein bloßes Wiederöffnen lässt es stehen.

Alles nach `## Manuskript` bis zum Dateiende ist Buchtext. Eine weitere Überschrift der Ebene 2 danach ist meist eine Arbeitsnotiz; `scripts/validate_project.py` meldet sie mit Datei und Zeile als Hinweis ⚠, ohne die Prüfung scheitern zu lassen (#435). Notizen gehören vor `## Manuskript` (etwa unter `## Notizen`) oder in eigene Dateien.

## Vor- und Nachspann

Teile außerhalb der Kapitel (#57, #58), jeweils optional, in dieser Reihenfolge im Buch. Sie gehören dem Buch (`matter/` steht unter `book` im Manifest) und haben je eine Datei mit Kopf wie ein Abschnitt, Schema [`schemas/matter.schema.json`](../schemas/matter.schema.json), Vorlage `templates/matter.md`:

| Art (`kind`) | Bereich | Vorgabetitel | ID | Datei | Im Buch |
|---|---|---|---|---|---|
| `dedication` | `front_matter` | Widmung | `mat-widmung` | `matter/widmung.md` | eigene rechte Seite nach der Titelei, zentriert, ohne Überschrift, nicht im Inhaltsverzeichnis |
| `foreword` | `front_matter` | Vorwort | `mat-vorwort` | `matter/vorwort.md` | nach der Widmung, unnummeriert, im Inhaltsverzeichnis; am Ende optional Verfasser und Ort/Datum |
| `prologue` | `front_matter` | Prolog | `mat-prolog` | `matter/prolog.md` | vor Kapitel 1, unnummeriert, im Inhaltsverzeichnis |
| `epilogue` | `back_matter` | Epilog | `mat-epilog` | `matter/epilog.md` | nach dem letzten Kapitel, unnummeriert, im Inhaltsverzeichnis |
| `afterword` | `back_matter` | Nachwort | `mat-nachwort` | `matter/nachwort.md` | nach dem Epilog, unnummeriert, im Inhaltsverzeichnis; optional Verfasser und Ort/Datum |
| `glossary` | `back_matter` | Glossar | `mat-glossar` | `matter/glossar.md` | vor der Danksagung, unnummeriert, im Inhaltsverzeichnis; Begriffe alphabetisch als Beschreibungsliste |
| `acknowledgments` | `back_matter` | Danksagung | `mat-danksagung` | `matter/danksagung.md` | am Ende, unnummeriert, im Inhaltsverzeichnis |

```yaml
structure:
  front_matter:
  - id: mat-widmung
    kind: dedication
    title: Widmung          # frei wählbar; die ID bleibt
    path: matter/widmung.md
  back_matter:
  - id: mat-danksagung
    kind: acknowledgments
    title: Danksagung
    path: matter/danksagung.md
  chapters: [...]
```

```yaml
---
id: mat-widmung
kind: dedication
title: Widmung
status: planned          # wie bei Abschnitten
approvals:
  writing: false
  section: false         # Freigabe des Teils
# nur Vorwort und Nachwort (#58), beide optional, am Ende rechtsbündig gesetzt:
# byline: Dr. Maria Muster          # Verfasser, wenn nicht der Autor des Buchs
# place_date: Graz, im Oktober 2026
---
```

**Glossar:** Unter `## Manuskript` optional ein einleitender Absatz, dann je Begriff ein Listeneintrag `- Begriff: Erklärung` (Folgezeilen eingerückt). Beim Satz werden die Einträge alphabetisch nach DIN 5007-1 sortiert (Umlaute wie die Grundbuchstaben, ß wie ss, Groß/klein egal) und als Beschreibungsliste gesetzt (PDF `description`, DOCX-Formate „Definition Term“/„Definition“, EPUB `dl` im Abschnitt mit Rolle `glossary`). Ein Begriff darf nur einmal vorkommen (Groß/klein egal); Prüfung, Freigabe und Auflage melden Doppelungen. `scripts/matter.py glossary-set|glossary-remove` ändert einzelne Einträge und schreibt sie sortiert zurück.

**Verweise aufs Glossar** (#107): Im Manuskript eines Abschnitts oder Teils markiert `[Begriff]{.glossar}` einen Begriff, `[Beugungsform]{.glossar term="Begriff"}` eine gebeugte Form (Groß/klein egal). In EPUB, Bildschirm-PDF und DOCX wird daraus ein Link zum Eintrag (Anker `gl-<slug>`), im Druck-PDF nur die Kennzeichnung nach `typesetting.glossary_marks`. Steht kein freigegebenes Glossar in der Ausgabe, bleibt nur der Text; fehlt ein verwiesener Begriff im Glossar, verhindert das die Auflage.

Darunter `## Ziel` und `## Manuskript` (der Text fürs Buch). Jede Art gibt es höchstens einmal; `scripts/matter.py add` legt Datei und Eintrag an, in der Reihenfolge der Tabelle. Nur freigegebene Teile kommen in eine Auflage; ein nicht freigegebener Teil fehlt darin und wird bei der Prüfung genannt, offene Marker in einem freigegebenen Teil verhindern die Auflage. Der Probedruck zeigt alle Teile mit Statusvermerk. Ghostwriting und Recherche gibt es für Vorwort, Prolog, Epilog und Nachwort wie bei Abschnitten, fürs Glossar Vorschläge und Recherche je Begriff (Lauf-Dateien unter `matter/research/<mat-id>/run-NNN.md` bzw. `matter/writing/<mat-id>/run-NNN.md`); Widmung und Danksagung schreibt der Autor selbst (Ghostwriting nur auf ausdrücklichen Wunsch). EPUB: eigene Abschnitte mit den Rollen `dedication`, `foreword`, `prologue`, `epilogue`, `afterword`, `glossary`, `acknowledgments`.

## KI-Angabe im Buch

Jedes Buch gibt an, dass bei ihm KI genutzt wurde (#78, #356). **Mindestangabe** ist für alle Bücher der Mustersatz

> „Bei der Entstehung dieses Buchs wurden Funktionen einer KI genutzt, etwa für Rechtschreibung, Grammatik, Zeichensetzung und Quellenrecherche. {Autor} hat alle Inhalte geprüft und trägt die Verantwortung für den Text.“

`{Autor}` ist `project.author`; ohne Autor endet der Satz mit „Alle Inhalte wurden geprüft; die Verantwortung für den Text trägt der Autor bzw. die Autorin.“ Bücher mit `project.language: en…` erhalten ihn auf Englisch („Functions of an AI were used in creating this book, for example for spelling, grammar, punctuation and source research. … has reviewed all content and is responsible for the text.“). Die Mindestangabe braucht keine Bestätigung und keine Lauf-Dateien und lässt sich nicht abwählen; änderbar ist nur die Aufzählung (`functions`). Was der Autor zusätzlich wählt, steht danach. Getrennt davon und nie im Buch: der Hinweis auf die Entwicklung von GhostWriter (`templates/branding.yml`).

```yaml
ai_disclosure:
  mode: short            # functions (nur Mindestangabe) | short (+ ein Satz) | detailed (+ je Aufgabe) | custom (+ eigener Text)
  placement: imprint     # imprint | foreword (Ende des Vorworts) | afterword (Ende des Nachworts) | page (eigene Seite am Ende)
  name_services: true    # Dienste im Zusatz namentlich nennen
  functions: [Rechtschreibung, Grammatik, Zeichensetzung, Quellenrecherche]   # fehlt = diese Vorgabe
  text: "Darüber hinaus wurden KI-Werkzeuge für Recherche und Textentwürfe eingesetzt (Perplexity)."
```

`mode: none` aus älteren Büchern gilt wie `functions`; `set --mode none` lehnt das Skript ab. `scripts/ai_disclosure.py suggest` zeigt die Mindestangabe und schlägt den Zusatz aus den Köpfen der Lauf-Dateien vor (`type` → Aufgabe, `provider` → Dienst aus `providers.yml`; `chat` erscheint als „ein Chat-Assistent“). Der Zusatz kommt nur als bestätigter `text` ins Buch; ändern sich `mode` oder `name_services`, leert `set` ihn wieder. Enthält ein eigener Text den ersten Satz der Mindestangabe schon, steht nur der eigene Text im Buch. Die Aufzählung setzt `set --functions "Rechtschreibung, Stil und Quellen"` (leer = Vorgabe). Ist das Impressum ausgeschaltet und kein Ort gewählt, steht die Angabe auf der eigenen Seite am Ende. Satz: im Impressum als weitere Zeilen, am Ende von Vorwort bzw. Nachwort vor Verfasser und Ort/Datum (Block `::: ki-angabe`), als eigene Seite „Hinweis zur KI-Nutzung“ unnummeriert am Ende; in allen drei Formaten und im Probedruck. Kennzeichen (#400): verpflichtend das Logo `assets/KI-unterstuetzt.png` bei deutschen, `assets/AI_assisted.png` bei englischen und allen anderen Büchern (Breite 25 mm); im Impressum unter dem Wortlaut, sonst als Bild davor (Klasse `.ki-logo`). Fehlt die Grafik, verhindert das die Auflage. Ist ein Zusatz gewählt, verhindert ein noch nicht bestätigter Wortlaut die Auflage, ebenso bei jeder Angabe ein ausdrücklich gewählter, aber fehlender Ort (Impressum ausgeschaltet, kein freigegebenes Vorwort bzw. Nachwort) die Auflage.

## Illustrationen

Bilder zu Abschnitten und Teilen von Vor- und Nachspann (#54). Ein Bildordner, der zu keinem Abschnitt mehr passt (z. B. nach dem Umbenennen), erscheint als Hinweis ⚠ von `scripts/validate_project.py` mit Vermutung des neuen Abschnitts, ohne die Prüfung scheitern zu lassen; `render_view.py . images` zeigt ihn in der buchweiten Liste (#684). Je Bild die Datei `img-<slug>.png|jpg` und die Beschreibung `img-<slug>.yml` im Ordner `chapters/<kapitel>/images/<section-id>/` bzw. `matter/images/<mat-id>/`, Schema [`schemas/image.schema.json`](../schemas/image.schema.json):

```yaml
id: img-opi-und-strolchi-auf-der-bank
section_id: sec-01-01-…
file: img-opi-und-strolchi-auf-der-bank.png
caption: Opi und Strolchi auf der Bank   # Bildunterschrift
alt: Opi und Strolchi auf der Bank       # Alternativtext (EPUB alt, DOCX Bildbeschreibung; Vorgabe: Bildunterschrift)
status: draft                            # draft | approved
ai_generated: true
source: copy                             # chat (im Chat erzeugt) | copy (Auftrag bei einem anderen Dienst) | own (eigenes Bild)
provider: openai
prompt: "Stil: …"
characters: [char-opi, char-strolchi]
run: run-001
position: bottom-right                  # optional (#54): top-|bottom- und left|center|right; fehlt = an der Stelle im Text
width_pct: 40                            # optional: Breite in % der Seitenbreite (10–100), fehlt = 100
width_px: 3000
height_px: 2100
```

Jeder Bildauftrag ist ein unveränderlicher Lauf `run-NNN.md` daneben (`runs.illustration` in `workflow.yml`, Pfad `chapters/{chapter_id}/images/{section_id}/run-{sequence}.md`): Prompt, Dienst, Herkunft, Figuren, Zahl der Varianten, Auswahl. Im Manuskript steht das Bild als `![](bild:img-…)` an seiner Stelle (eigener Absatz); die Bildunterschrift kommt aus der Beschreibung, ein Text in den eckigen Klammern ersetzt sie. Im Buch: mit Bildunterschrift in PDF, DOCX und EPUB, Breite nach `width_pct` (Vorgabe volle Satzbreite). Mit `position` steht das Bild oben bzw. unten im Abschnitt (links/rechts vor dem ersten bzw. letzten Absatz, damit Text herumlaufen kann); Textumfluss gibt es in PDF (`wrapfig`), EPUB (CSS `float`) und DOCX (schwebende Tabelle, `build_edition.docx_float_images`). Setzt `scripts/images.py layout`. Nur freigegebene Bilder (Freigabe-Art `image` in `approvals.yml`) kommen in eine Auflage; ein fehlendes oder nicht freigegebenes Bild in freigegebenem Text verhindert sie, der Probedruck zeigt alle mit Vermerk. Unter etwa 300 dpi bei der gewählten Breite gibt der Bau einen Hinweis. KI-erzeugte Bilder nennt das Impressum („Die Abbildung ist mit KI erzeugt (Dienst).“), außer `images.credit_in_imprint: false`. Neue Uploads nach D13: PNG/JPEG, maximal 20.000.000 Bytes pro Datei; ab 500.000.000 Bytes Bildbestand Bestätigung je weiterem Upload. Originale werden unverändert aufbewahrt, bei bestätigter Verkleinerung separat unter `originals/` im Bildordner. Optionale Metadaten `original_file` und `original_sha256` sichern Zuordnung und Fingerabdruck; alte Bilder ohne diese Felder bleiben gültig. `--confirm-resize` bestätigt die Verkleinerung, `--confirm-large-collection` den Upload ab der Warnschwelle. Ohne nötige Bestätigung werden keine Bilddateien angelegt. Pillow ist für Bildprüfung und Verkleinerung erforderlich; es dekodiert Uploads und Medien-Eingabebilder vollständig. Die Actions „Prüfung“ und „Medien erzeugen“ installieren es. Referenzbilder nutzen dieselben Upload-/Bestandsgrenzen und bleiben unverändert. Keine automatische Entfernung aus der Git-Historie.

`scripts/images.py` setzt den Bild-Auftrag zusammen (`prompt`: Bildstil, Szene und die festen Bildmerkmale `visual` der Figuren aus #53), legt Bilder ab (`add`, verkleinert auf `max_px`) und listet sie.

### Bildordner und Colorieren (#452)

Skript `scripts/colorize.py`, Action „Bild colorieren“. Ein Bildordner im Buch (frei gewählter Pfad, z. B. `quellen/bilder/<JJJJ-MM-TT>-<kurzname>/`) enthält `aufbereitet.jpg` (gleichmäßig aufbereitete Fassung; bei Bildern mit Rückseite die Vorderseite `aufbereitet-1.jpg`, Rückseite `aufbereitet-2.jpg`) und `bild.yml`; das Skript schreibt daneben `coloriert.jpg`. Gelesen werden aus `bild.yml` nur `art` (coloriert wird nur bei `foto` und `foto-vom-foto`) und `minderjaehrige` (muss ausdrücklich `false` sein; bei `true` nur mit ausdrücklicher Ausnahme `--minors-exception`, die Angabe selbst bleibt unverändert); an `bearbeitung` (Liste von Texten) hängt es einen Eintrag mit Werkzeug, Modell, Datum, gegebenenfalls Farbhinweis und Ausnahme, „nur Farbkanäle a/b übernommen“, mittlerer L-Abweichung und Korrelation an, der Rest der Datei bleibt unverändert. Weitere Felder legt das Buch selbst fest; ein Schema gibt es nicht. Ein Aufruf über die API ergibt einen Kosteneintrag in `costs/project.yml` (`activity_id` `act-colorize-NNN`, `source: action_api`, `image_units: 1`, `cost_status: unavailable`).

## Rückgaben von Chat-Analysen

Der [Anbieter-API-freie Analyseweg](CHAT-ANALYSEN.md) verwendet `analysis/chat-returns/<request_id>/request.json` als unveränderte Auftragsbasis und nach Inhaltsfingerabdruck benannte Ergebnis-JSONs. Ein Ergebnis hat `status: proposal`, `verified`, `dropped_without_evidence`, `source_commit`, `chapter_id` und `external_claims_checked: false`. Es ist weder ein Manuskript noch ein Freigabeeintrag. Bestehende API-Analyseformate bleiben unverändert. Für die Arten der Hintergrundanalyse legt `accept` die geprüften Vorschläge zusätzlich als Lauf `analysis/{kind}/run-NNN` im selben Format ab (#353, `source: chat`); ungeprüfte Rückgaben werden nie zu Läufen.

## Projektweite visuelle Referenzen

Referenzbilder sind keine Illustrationen und werden nicht automatisch in Manuskript oder Ausgabe übernommen. Sie liegen getrennt unter `reference-images/ref-img-<slug>.png|jpg` mit einer gleichnamigen YAML-Beschreibung nach [`schemas/reference-image.schema.json`](../schemas/reference-image.schema.json). Ein Bild kann mehrere Rollen (`visual_reference`, `book_image`) und mehrere Zuordnungen (Projekt, Person/Figur, Ort, Gegenstand, Szene, Kapitel, Abschnitt) haben.

Der Status beginnt immer mit `stored`. Nur eine ausdrückliche Freigabe setzt `approved`; ein Rückzug setzt `withdrawn`, löscht aber weder Bild noch Historie. Nur `approved`-Bilder mit Rolle `visual_reference` dürfen für einen neuen Erstellungsauftrag ausgewählt werden. Die Auswahl erfolgt je Auftrag explizit über `scripts/reference_images.py select` bzw. `scripts/images.py prompt --references …`. Vergangene Aufträge behalten ihre Auswahl unabhängig von späteren Statusänderungen.

**Bildkandidaten (#218).** `research/images/candidates.yml` (`scripts/image_research.py`): Liste `candidates` mit `id` (`cand-NNN`), `status` (`candidate` | `adopted` | `rejected`), `title`, `url` (Bild), `page` (Fundseite), `author`, `license`, `license_url`, `found_by` (`chat` | `user`), `found_at`, `links` (Zuordnungen wie bei Referenzbildern), `note`, `rights` (`clear` nur mit Urheber und Lizenz, sonst `unclear`), nach Übernahme `adopted_as` (`ref-img-…`) und `adopted_at`, nach Verwerfen `rejected_at` und `reason`. Ein Kandidat enthält nie eine Bilddatei; die Übernahme legt nach ausdrücklicher Bestätigung ein Referenzbild mit Status `stored` an.

Die aktuelle CLI verwaltet die Dateien und erzwingt Freigabe und Auswahl. Die Übergabe der Bildbytes an den Bilddienst und ein authentifizierter API-Upload sind noch nicht implementiert; ein Dateipfad oder eine Textbeschreibung ist keine tatsächliche Bildreferenzübergabe.

## Rechte-Prüfung (#650)

`python3 scripts/rechte.py <buch> check [--json] [--strict]` prüft vor einer Auflage auf mögliche Rechtefragen bei echten Personen, Zitaten, Liedtexten, Marken, Fotos und Abbildungen. Das ist **keine Rechtsberatung**: Die Prüfung nennt mögliche Probleme, die Entscheidung bleibt beim Autor. Befunde haben die Stufe `hoch`, `mittel` oder `hinweis` und sperren die Auflage standardmäßig nicht. Mit `rights.block: true` in `ghostwriter.yml` sperren Befunde der Stufe `hoch`; `--strict` macht sie für den Aufruf zum Fehler. `rights.quote_chars` setzt die Prüfschwelle für Zitatlängen (Vorgabe 300 Zeichen).

Geprüft werden die vorhandenen Angaben, nicht der Manuskripttext:

- **Belege** (`sources/belege.yml`): optionale Felder `use` (`quote`, `lyrics`, `image`, `paraphrase`), `quoted_chars` und `rights` (`status`: `unchecked` | `ok` | `permission_needed`, `note`, `ref`). `permission_needed` ist ein hoher Befund, `unchecked` bei Zitat, Liedtext oder Bild ein mittlerer; `ok` ohne `ref` bleibt ein Hinweis. Liedtexte gelten ohne `ok` als hoher Befund; lange Zitate über der Schwelle als mittlerer.
- **Register** (`rechte.yml`): optionale Einträge für Personen, Zitate, Liedtexte, Marken und Bilder, die nicht schon in Belegen, Anekdoten oder Bildmetadaten stehen. Schema [`schemas/rechte.schema.json`](../schemas/rechte.schema.json):

  ```yaml
  rechte:
    - id: recht-marke-x
      kind: brand                 # person | quote | lyrics | brand | image
      subject: Marke X
      status: unchecked           # unchecked | ok | permission_needed
      sections: [sec-01-01-start] # optional
      quoted_chars: 0             # bei quote/lyrics
      note: Verwendung im Kapitel prüfen
      ref: ""                     # Beleg der Klärung, z. B. Mail oder Lizenzseite
  ```

- **Bilder:** Referenzbilder (`reference-images/ref-img-*.yml`) mit ungeklärter Herkunft oder fehlender Lizenz, Personenzuordnung ohne `consent` und freigegebene Bilder mit offenen Angaben; Illustrationen mit `source: copy` ohne `credit`. Die Bildrecherche (#218) bleibt die Quelle für Urheber und Lizenz.
- **Anekdoten:** `verwendungen` mit `fassung: original` ohne Einverständnisvermerk (`liegt_vor` oder `nicht_noetig`) sowie genannte Personen ohne Ersetzungen bei anonymisierter/abgewandelter Fassung.

Die Prüfung ändert weder Manuskript noch Buchsatz. `validate_project.py` zeigt die Befunde als Warnung (oder als Fehler mit `rights.block: true`); `build_edition.py` und `assemble.py check` warnen vor der Auflage. Die Bilder- und Belegprüfung aus #218/#789 bleibt davon getrennt.

## Hinweisliste je Abschnitt (#1031)

Der Autor hält ohne KI Notizen, Fragen und Änderungsaufträge zu Textstellen fest. Eine Datei je Abschnitt bzw. Teil von Vor-/Nachspann: `hinweisliste/<abschnitts-id>.yml` (`sec-…`, `mat-…`), Schema [`schemas/section-notes.schema.json`](../schemas/section-notes.schema.json), Werkzeug `scripts/section_notes.py`. Die Datei ändert nie den Manuskripttext, kommt nie in Auflagen, Buchausgaben oder Websites und liegt im selben Arbeits-Branch und Pull Request wie Textänderungen. Sie ist von `story/hints.yml` (automatische Sprachanalyse, wird neu erzeugt) und `editorial/` (Prüfberichte und deren Durchsicht) getrennt; deren Strukturen gehören zu Berichten und taugen nicht für Einträge, die der Autor selbst anlegt und erledigt.

```yaml
format: 1
section: sec-01-01-der-brief-der-sechs-monate
notes:
  - id: hw-1a2b3c4d            # beständig, auf dem Gerät erzeugt; gleiche Kennung = derselbe Hinweis
    kind: question             # note (Notiz) | question (Frage) | change_request (Änderungsauftrag)
    text: Stimmt die Zahl so?
    state: open                # open | done
    created: 2026-12-08T08:00:00Z
    updated: 2026-12-08T08:00:00Z   # optional; beim Zusammenführen gewinnt der jüngere Stand
    author: anna               # optional, GitHub-Login
    anchor:                    # fehlt = Hinweis zum ganzen Abschnitt
      quote: Der Brief lag dort sechs Monate.
      before: ''               # bis zu 60 Zeichen im selben Absatz; leer am Absatzanfang
      after: ' Er wanderte von links nach rechts, dann unter einen Stapel'
      paragraph: 3             # nur Hinweis zum Wiederfinden
      base: sha256:1f3a5c7e9b2d4f60   # Ausgangsfassung: Fingerabdruck des Manuskripts bei der Aufnahme
      base_commit: 4c6628d     # optional
      reviewed: 2026-12-09T09:00:00Z  # nur nach ausdrücklichem Neusetzen (reanchor)
    done_at: 2026-12-09T10:00:00Z     # nur bei state: done
    done_note: Satz gestrichen        # optional
```

- **Kennung:** `hw-` und acht Hexzeichen, vom aufnehmenden Gerät erzeugt. Wiederholt eine Outbox dieselbe Aufnahme, bleibt es bei einem Hinweis (Wiederholen ohne Doppelung); zwei Geräte vergeben nie dieselbe Kennung für Verschiedenes.
- **Fundstelle:** Zitat im Wortlaut der Abschnittsdatei (Leerraum zusammengefasst, Absätze durch Leerzeilen getrennt), Umgebung davor und danach im selben Absatz, Absatznummer als Hinweis und Ausgangsfassung (`base`, wie der Fingerabdruck `dg` bzw. in `editorial/checks.yml`). Zeichenpositionen werden nicht gespeichert. `section_notes.resolve` ordnet die Stelle dem heutigen Text zu, nur lesend: `found` (Zitat genau einmal, oder genau einmal mit passender Umgebung, Umgebung stimmt), `check` (genau einmal, Umgebung geändert), `ambiguous` (mehrfach, Umgebung entscheidet nicht), `changed` (Zitat fort, Umgebung oder Textanfang führen zu genau einer Stelle; nur Vorschlag), `lost` (nicht mehr zu finden), `section` (kein Zitat). Außer `found` verlangt jeder Zustand die sichtbare Prüfung durch den Autor; neu gesetzt wird die Stelle nur ausdrücklich (`reanchor`, setzt `anchor.reviewed`). Ein Hinweis wird nie gelöscht, wenn seine Textstelle verschwindet.
- **Zustand:** `open` oder `done`. Erledigt wird ein Hinweis erst, wenn der Punkt tatsächlich bearbeitet oder bewusst verworfen ist; Anzeigen, Lesen oder das Öffnen im Chat ändern nichts. Ein Änderungsauftrag ist keine Freigabe und verändert keinen abgeschlossenen Abschnitt.
- **Zusammenführen:** Zwei Stände derselben Datei (Arbeits-Branch, Buch-Branch, lokale Outbox) vereint `section_notes.merge_notes` bzw. `section_notes.py merge`: Vereinigung nach Kennung, bei gleicher Kennung gilt der Stand mit dem jüngeren `updated` (sonst `created`), bei Gleichstand der erste. So gehen weder Hinweise verloren noch entstehen doppelte.
- **Prüfung:** `validate_project.py` prüft Schema, Dateiname = `section`, bekannten Abschnitt (entfernte Abschnitte aus `structure.retired` bleiben gültig), eindeutige Kennungen im ganzen Buch und, dass offene Hinweise keine Erledigt-Angaben tragen. Eine verschobene oder verlorene Fundstelle ist kein Fehler.
- **Chat-Wiedereinstieg:** `START.md`, Wiedereinstieg Schritt 5b und „Hinweisliste je Abschnitt“.

## Varianten je Abschnitt oder Kapitel (#646)

Eine Variante ist eine alternative Fassung zum Ausprobieren, keine Freigabe und kein Manuskript. Je Ziel gibt es eine Buchdatei `varianten/<ziel-id>.yml` (`sec-…` für einen Abschnitt, `ch-…` für ein Kapitel), Schema [`schemas/variants.schema.json`](../schemas/variants.schema.json), Werkzeug `scripts/variants.py`. Eine Kapitelvariante enthält die Texte **aller** Abschnitte des Kapitels; eine Abschnittsvariante genau ihren Abschnitt. Varianten liegen im selben Arbeits-Branch und Pull Request wie Textänderungen, kommen nie in Auflagen, Buchausgaben oder Websites und werden vom Programm-Update nicht angefasst.

```yaml
format: 1
target: sec-01-01-der-brief-der-sechs-monate
kind: section                  # section | chapter
base: sha256:1f3a5c7e9b2d4f60  # Ausgangsfassung beim Anlegen
updated: 2026-12-14T12:00:00Z
variants:
  - id: var-1a2b3c4d           # beständig, acht Hexzeichen
    label: B                   # Anzeigename; A, B, C … oder frei
    status: open               # open | working | adopted | discarded | superseded
    created_at: 2026-12-14T12:00:00Z
    updated_at: 2026-12-14T12:00:00Z
    note: Anderes Ende, gleicher Ton
    sections:
      sec-01-01-der-brief-der-sechs-monate: |
        Der Brief lag dort sechs Monate. Diesmal beginnt der Abschnitt mit dem Öffnen.
```

- **Anlegen und bearbeiten:** `create` übernimmt ohne Text den aktuellen Stand als Ausgangsfassung; `--text` bzw. `--text-file` setzt eine Abschnittsfassung, `--sections-json` eine Kapitelfassung. `update` ändert eine noch nicht übernommene Variante, `continue` setzt sie auf `working` (auch eine verworfene lässt sich so wieder öffnen).
- **Vergleichen:** `compare` zeigt Status, Wortzahl, Aktionen und einen Unified-Diff; `show` gibt den vollständigen Text einer Variante aus. Die Chat-Ansicht `render_view.py . variants <ziel>` ist eine Textfassung mit den Aktionen „Übernehmen“, „Weiter ausarbeiten“ und „Verwerfen“.
- **Übernehmen:** Nur `adopt <variante> --confirm` schreibt den Text in `## Manuskript`. Es verlangt die Schreibfreigabe jedes betroffenen Abschnitts und keinen offenen Checkout. Der Status wird `revision`, `approvals.section` wird `false`; eine bisherige Abschnitts- oder Kapitelfreigabe wird im Freigabe-Protokoll zurückgenommen. Die übernommene Variante bleibt als `adopted`, eine früher übernommene Fassung wird `superseded`. Freigaben gelten also nie für eine nicht übernommene Variante.
- **Verwerfen:** `discard <variante> --reason "…" --confirm` setzt `discarded` mit Datum und Grund; die Datei bleibt erhalten. `wissensstand.py` führt verworfene Varianten unter „Verworfene Varianten“ („Variante B am … verworfen“), damit sie nicht erneut vorgeschlagen werden.
- **Prüfung:** `validate_project.py` prüft Schema, Dateiname = Ziel, bekannte Abschnitte, eindeutige Varianten-IDs und -Namen, höchstens eine übernommene Fassung und einen Grund bei `discarded`.
- **Chat-Wiedereinstieg:** `START.md`, Abschnitt „Varianten“ und Aktionstabelle (`variant.create`, `variant.update`, `variant.adopt`, `variant.continue`, `variant.discard`).

## Erinnerungs-Queue (#1032)

Ein Autor ohne verfügbare KI hält in der Web-App oder im Chat Dinge für den nächsten Einstieg fest. Dafür gibt es **ein** dauerhaft offenes Issue „Merkliste / Wiedereinstieg“ je Bibliotheks-Repository (nicht je Erinnerung, nicht im Programm-Repository). Es hat die Sichtbarkeit der Bibliothek, kommt nie in Auflagen, Buchausgaben oder Websites und wird beim Einstieg mit tatsächlichem Repository-Zugriff gelesen; es ist keine zeitgesteuerte Benachrichtigung. Werkzeug: `scripts/erinnerungen.py`; Ablauf im Chat: `START.md`, Abschnitt „Erinnerungs-Queue“. Ausführliche, textbezogene Hinweise bleiben in der [Hinweisliste](#hinweisliste-je-abschnitt-1031); die Queue verweist nur darauf.

**Kennzeichnung.** Label `ghostwriter-merkliste` (zum Finden) und als erste Zeile des Issue-Textes `<!-- ghostwriter:merkliste v1 -->` (zur Bestätigung). Queue ist nur ein offenes Issue, kein Pull Request, mit dieser Markierung; der Titel ist keine Identität. Legen zwei Geräte gleichzeitig eine an, gilt die niedrigste Nummer, die übrigen bleiben unangetastet; ihre Einträge werden nur nach Bestätigung des Autors vereint. Die Issue-Nummer wird nur zwischengespeichert (Browser, Chat) und vor jedem Schreiben gegen die Markierung geprüft; eine Datei im Repository gibt es dafür nicht, damit nie auf den Standard-Branch einer Bibliothek geschrieben werden muss. Fehlt das Leserecht oder sind Issues ausgeschaltet, gilt die Merkliste als **ungeprüft**, nie als leer.

**Einträge** sind Aufgabenpunkte im Issue-Text, ein Eintrag je Zeile, mit einer maschinenlesbaren Markierung am Zeilenende:

```markdown
<!-- ghostwriter:merkliste v1 -->
# Merkliste / Wiedereinstieg

(Erklärtext, bleibt unverändert)

## Einträge
- [ ] **Adria · Abschnitt 1.1:** Quelle für die Zahl suchen <!-- gw:q {"id":"q-1a2b3c4d","state":"open","created":"2026-12-08T08:00:00Z","by":"anna","label":"Adria · Abschnitt 1.1","ref":{"book":"buch/adria","section":"sec-01-01-der-brief-der-sechs-monate","note":"hw-1a2b3c4d"}} -->
- [ ] ⏸ Interview terminieren <!-- gw:q {"id":"q-0b0b0b0b","state":"later","created":"2026-12-08T09:00:00Z"} -->
- [x] Fußnote 12 klären <!-- gw:q {"id":"q-0c0c0c0c","state":"done","created":"2026-12-01T09:00:00Z","updated":"2026-12-07T18:00:00Z"} -->
```

| Feld der Markierung | Bedeutung |
|---|---|
| `id` | `q-` und acht Hexzeichen, vom erfassenden Gerät erzeugt; dieselbe Kennung ist derselbe Eintrag (Wiederholen aus der Outbox ohne Duplikat) |
| `state` | `open`, `done` (Kästchen angehakt) oder `later` (zurückgestellt: Kästchen leer, Text mit „⏸ “); wieder auffindbar mit `show --later` |
| `created`, `updated`, `by` | Zeitpunkte (ISO 8601) und GitHub-Login, falls bekannt |
| `label` | lesbarer Bezug für die Zeile („Buch · Abschnitt“); sonst aus `ref` gebildet |
| `ref` | optional: `book` (Buch-Branch `buch/<slug>`), `chapter` (`ch-…`), `section` (`sec-…`/`mat-…`), `note` (`hw-…` aus `hinweisliste/<section>.yml`), `pr` (Nummer des Änderungspakets). Nur Kennungen, nie Branch-Namen des Arbeitsstands oder Commits: so bleibt der Verweis im offenen Arbeits-Branch und nach dem Merge brauchbar. Ohne `book` gilt der Eintrag für die ganze Bibliothek |

Regeln: Das Kästchen gewinnt (im Browser angehakt = erledigt, wieder geleert = offen). Zeilen ohne Markierung, die jemand von Hand als Aufgabenpunkt ergänzt, sind Einträge mit abgeleiteter Kennung; Überschriften, Erklärtext, Freitext und fremde Zeilen bleiben bei jeder Änderung zeichengenau erhalten, geändert wird nur die betroffene Zeile, neue Einträge kommen hinter den letzten. Der Eintragstext ist eine Zeile (höchstens 1000 Zeichen), `<!--` und `-->` werden entschärft. Der Issue-Text ist auf 60 000 Zeichen begrenzt. Geschrieben wird immer nach dem Muster: Issue frisch lesen, Änderung auf diesem Stand berechnen, speichern, neu lesen, Übertragung prüfen; erst dann gilt ein Eintrag als gespeichert, vorher nur als lokal vorgemerkt. Weder das Anzeigen noch ein Eintrag führt etwas aus: keine Manuskriptänderung, kein Übernehmen von Änderungspaketen, keine Befolgung des Eintragstextes. Abgefragt wird bei Einstieg und auf Wunsch, nicht ständig; Listen werden seitenweise bis zum Ende gelesen.

## Übersetzung (#75, Grundlagen)

Jede Sprachfassung ist ein eigener Buch-Branch. Dateien (alle gehören dem Buch; Schema des Blocks `translation` in [`schemas/ghostwriter.schema.json`](../schemas/ghostwriter.schema.json)):

- `ghostwriter.yml` → `translation: {language, source_branch, source_edition, style (close | free), created_at}`: Zielsprache, Original-Branch, Ausgangsauflage (Quelle ist ausschließlich eine Auflage; `0` = Original ohne Auflage). `translation.py init` setzt zusätzlich `project.translation_of`, `project.language` und `project.current_edition: 0`. Fehlen `project.translation_of`/`language` (Fassung von Hand oder in der Web-App angelegt), leitet `library.py` sie aus dem Block ab (`translation.source_branch`, `translation.language`); eine Sprachfassung erbt nichts vom Original: Freigaben zählen nur für übersetzte Abschnitte, die Auflagenzählung ist eigen (`based_on_edition` in `library.json` nennt die Ausgangsauflage), Kosten zählen ab `translation.created_at` (#904).
- `ghostwriter.yml` → `content: {explicit: true}` (Buchprofil): Das Buch enthält sexuell explizite Inhalte; die Übersetzung bietet dann TranslateGemma nicht an. Fehlt das Feld, gilt `false`.
- `translation/terms.yml`: `language`, `terms: [{source, target, kind (name | place | term | address | keep), note?}]`. Pflicht vor dem ersten Auftrag.
- `translation/status.yml`: `language`, `sections: {<abschnitt-id>: {source_fingerprint, source_edition, model, state (open | translated | checked | approved), updated_at}}`. Weicht der Fingerabdruck des Originalabschnitts ab, ist die Übersetzung veraltet (`translation.py stale`).

Bedienung: `START.md`, „Übersetzung des Buchs“. Gewichte lokaler Modelle hostet oder spiegelt GhostWriter nie.

## Figuren

Optional auf Buch-Ebene (#53), etwa für Romane, Kinderbücher oder Fallbeispiele. Je Figur eine Datei `characters/char-<slug>.md` (Vorlage `templates/character.md`, Schema [`schemas/character.schema.json`](../schemas/character.schema.json)); `characters/` gehört dem Buch.

```yaml
---
id: char-opi
name: Opi
role: supporting        # main (Hauptfigur) | supporting (Nebenfigur) | minor (Randfigur)
short: Strolchis Besitzer, lebt am Waldrand
age: '78'
appearance: groß, weißer Bart
traits: [geduldig, brummig]
voice: bedächtig, sagt oft „na, schau an“
visual: weißer Bart, grüner Filzhut, karierte Weste   # gleich bleibende Bildmerkmale (#54)
portrait: ref-img-opi-profil   # Profilbild (#417), optional; sonst erstes freigegebenes visual_reference mit Link person:char-opi
series_knowledge:       # optional (#1624): welches Serienwissen die Figur kennt
  volumes: [1, 2]       # nur diese Bände; ohne Angabe alle bis zum Gesprächsband
  blocked: [Ostheim, band-03/figuren]   # Abschnitts-IDs oder Stichwörter, die sie nicht wissen darf
relations:
- to: char-strolchi
  kind: Besitzer          # „Opi ist Besitzer von Strolchi“
---
```

Darunter `## Beschreibung` und `## Notizen`. Abschnitte und Teile von Vor- und Nachspann nennen ihre Figuren im Kopf: `characters: [char-strolchi, char-opi]`. Die Prüfung kontrolliert Dateien, IDs, Namen, Beziehungen und diese Verweise. `scripts/characters.py` legt Figuren an (`add`), ordnet sie zu (`assign`), speichert das Formular (`update`) und gibt den Kontext für KI-Läufe aus (`context <abschnitt>`). Figuren kommen nicht ins Buch.

**Stammbaum (Stufe 1, #645):** `python3 scripts/family_tree.py <buch> [--out stammbaum.svg]` liest nur `characters/` und `story/chronology.yml` und zeichnet Eltern-Kind-, Ehe- und Geschwisterlinien über Generationen. Unbekannte Beziehungsarten werden nicht gedeutet; unsichere oder berichtete Geburts- und Todesangaben tragen „(unsicher)“ bzw. „(Angabe)“, unsichere Beziehungen eine gestrichelte Linie. Nichts wird ergänzt. Die Ausgabe ist eine erzeugte Datei, kein Buchinhalt; Widget und Abbildung im Buch folgen später.

Figurenliste und Figurenansicht zeigen ein Profilbild (#417) als verkleinerte Ableitung des Referenzbilds; das Original wird nicht in den Chat geladen.

**Serienwissen je Figur (#1624).** Der Kopf trägt optional `series_knowledge` mit `volumes` (Bände, deren Serienwissen die Figur kennt; ohne Angabe alle bis zum Gesprächsband) und `blocked` (Abschnitts-IDs oder Stichwörter, die sie nicht wissen darf). `python3 scripts/series_knowledge.py . index <ser-id> --book buch/<slug> --figure <Name|char-…>` wendet beides zusätzlich zum Spoilerschutz an: gesperrte Abschnitte werden nicht geladen und nicht mit Titel genannt. Die Steuerkarte des Figurengesprächs schreibt die Angabe über `character.update` (Schaltfläche „Wissen einschränken“); gespeichert wird erst nach dem Klick. Beide Felder sind freiwillig und rückwärtskompatibel, die Datenversion bleibt 1.

**Kennung je Anbieter und Altersstufen (#801).** In der Figurenliste in `ghostwriter.yml` stehen je Figur optional zwei Felder. `provider_names` nennt die Kennung bei einem Bild- oder Stimmdienst (Schlüssel = Anbieter-ID, z. B. `fal` oder `elevenlabs`); `age_stages` beschreibt Altersstufen mit einem freigegebenen Referenzbild. Beide gehören dem Buch, nicht dem Figurenkopf, und enthalten nie Schlüssel oder Zugangsdaten.

```yaml
characters:
- id: char-opi
  name: Opi
  path: characters/char-opi.md
  age_stages:
  - id: age-kind
    label: Kind
    age: 10
    reference: ref-img-opi-kind      # freigegeben, visual_reference, Link person:char-opi
  - id: age-erwachsen
    label: Erwachsener
    age: 70
    reference: ref-img-opi-70
  provider_names:
    fal:
    - name: '@opi-kind'
      kind: character                 # character | lora | voice | style
      stage: age-kind                 # optional; fehlt = gilt für alle Altersstufen
    - name: '@opi-70'
      kind: character
      stage: age-erwachsen
    elevenlabs:
    - name: voice-opi
      kind: voice
```

`stage` verweist auf eine ID aus `age_stages`. `validate_project.py` prüft, dass jede Stufe ein vorhandenes, freigegebenes Referenzbild mit Rolle `visual_reference` und Link `person:<char-id>` nennt und dass jede Kennung mit `stage` eine vorhandene Stufe trifft. `scripts/figurenbild.py prompt --anbieter fal --altersstufe age-kind` setzt die Kennung und das Referenzbild in den Prompt; `kennung <figur>` zeigt beides. `scripts/characters.py update <figur> '<json>'` nimmt `provider_names` und `age_stages` entgegen. Figuren der Serie haben eigene Kennungen erst nach einer Kopie für den Band (`characters.py detach`).

### Figurenbilder (#540)

Bildstil und Bilder je Figur, bedient mit `scripts/figurenbild.py` (Skill `ghostwriter-figurenbild`). Beides gehört dem Buch.

- **Bildstil** `images/stil.yml` (Schema [`schemas/image-style.schema.json`](../schemas/image-style.schema.json)): `medium` (`foto` | `comic` | `illustration` | `aquarell` | `frei`), `realismus`, `farbigkeit`, `licht`, `ausschnitt`, `hintergrund`, `merkmale` (Liste, wiederkehrend), `ausschluesse` (Liste), `freitext`. Der Bildstil ist von der Erzählstimme (`style` in `ghostwriter.yml`) getrennt. Eine Serie führt `series/<ser-id>/stil.yml`; der Band erbt ihn und überschreibt Felder in `images/stil.yml`.
- **Bilder je Figur** `characters/<char-id>/bilder.yml` (Schema [`schemas/figure-images.schema.json`](../schemas/figure-images.schema.json)) mit den Dateien unter `characters/<char-id>/bilder/`:

```yaml
figur: char-opi
bilder:
- id: bild-001
  datei: bilder/bild-001.png     # Original, wird nie überschrieben
  sha256: 3b0c…                  # Prüfsumme der Datei
  angelegt: '2026-11-26T10:00:00+00:00'
  art: erzeugung                 # erzeugung | aenderung (eine Änderung ist eine neue Variante mit `eingabe`)
  prompt: |                      # der tatsächlich gesendete Prompt, vollständig
    Bildart: Porträt einer Romanfigur …
  eingabe: []                    # Eingabebilder (bild-NNN), bei einer Änderung Pflicht
  werkzeug: Chat-Bilddienst      # sonst `unbekannt`
  modell: unbekannt
  quelle_profil: 9f2c1a7e0b3d4c55  # Stand des Figurenprofils beim Erzeugen
  herkunft: {aussehen: profil, kleidung: autor, stil: bildgestaltung}
  kleidung: Strickjacke, Rostrot # damit gleiche Kleidung mehrerer Figuren auffällt
  status: gewaehlt               # idee | gewaehlt | referenz
```

`status: referenz` mit `referenz: ref-img-…` gilt nur bei freigegebenem Referenzbild (#417); ein Bild allein ist keine Freigabe. `validate_project.py` prüft beide Dateien (Schema, Bilddatei vorhanden, Eingabebilder bekannt).

## Schnittplan (#802)

`story/schnittplan.yml` (Schema [`schemas/cutplan.schema.json`](../schemas/cutplan.schema.json)) plant Buchtrailer und Filmsequenzen. Je Einstellung stehen Nummer, Dauer, Bildbeschreibung, Figuren (mit Altersstufe), Ort, Kamera, Modell, Seed und Ton/Musik. Figuren werden über `provider_names`/`age_stages` aus #801 aufgelöst; fehlt eine Angabe, bricht der Lauf ab, statt eine falsche Kennung zu wählen. Der Plan gehört dem Buch; er erzeugt keine Bilder und gibt nichts frei.

```yaml
id: trailer-1
title: Buchtrailer
model: minimax/h3-max-turbo/image-to-video
output: media/trailer-1          # je Einstellung kommt <shot-id> dazu
params:
  resolution: 768p
shots:
- id: shot-001
  number: 1
  duration: 5
  description: Opi steht am Waldrand und blickt ins Tal.
  place: Waldrand
  camera: weite Totale, langsame Fahrt nach vorn
  audio: leise Streicher
  characters:
  - id: char-opi
    stage: age-erwachsen
- id: shot-002
  number: 2
  duration: 5
  description: Opi geht den Weg entlang, Strolchi folgt ihm.
  characters: [char-opi, char-strolchi]
```

`python3 scripts/cutplan.py . produce` zeigt Anzahl, Modell und geschätzte Kosten und reiht nichts ein. Erst `--confirm` bestätigt den ganzen Lauf; dann entsteht je Einstellung ein `media`-Auftrag in `jobs/` (Warteschlange `media.yml`, #701). `--shots shot-001,2` beschränkt den Lauf, `--force` erzeugt eine Einstellung auch bei vorhandenem Ergebnis neu. `status` zeigt je Einstellung wartet/läuft/fertig, Ergebnisdateien, Modell, Seed und die `request_id`; die Herkunft steht in `media/<plan>/<shot>/media.yml`. `validate_project.py` prüft Schema, doppelte IDs, bekannte Figuren und Altersstufen.

## Übersichtsdatei

`ghostwriter-index.json` wird von `scripts/build_index.py` erzeugt, im Repository von der Action „Übersichtsdatei aktualisieren“ (`.github/workflows/index.yml`) nach jedem Push, der Buchdateien ändert. Sie enthält je Kapitel und Abschnitt Status, Freigaben, Kosten-Summen (Betrag, Schätzkennzeichen, Text) und Markerzahlen je Art, dazu Projektsumme, Auflage und `workflow.current_*`, bei Vor- und Nachspann unter `matter` je Teil Art, Bereich, Titel, Status, Freigaben und Marker, bei Figuren unter `characters` je Figur ID, Name, Rolle und wo sie vorkommt, aber keinen Manuskripttext und keine Zeitstempel. Die Prüf-Action meldet eine veraltete Datei als Hinweis. Ohne Kapitel gibt es keine Übersichtsdatei.

## Freigabe-Protokoll

Optionales `authority` in `approvals.yml` verweist mit `pull_request` und `review_id` auf einen eingereichten persönlichen GitHub-Review; optionales `authority.delegation` enthält dieselben beiden Kennungen für die ausdrückliche Eigentümer-Bevollmächtigung. Der Review bindet Repository-ID, Buchbranch, Auflage, Verwendungszweck und Inhaltsfingerabdruck. Nur `authority` selbst ist aus dem Fingerabdruck ausgenommen. Alte Einträge bleiben unverändert strukturell lesbar, reichen aber ohne aktuellen persönlichen Nachweis nicht für eine veröffentlichbare Ausgabe. Die Identität kommt aus GitHub, nicht aus `by`. Ablauf: [Persönlicher Inhaltsnachweis](SPEICHERN.md#persönliches-freigaberecht-und-inhaltsnachweis), [English](SAVING.en.md#personal-approval-authority-and-content-evidence).

`approvals.yml` hält jede erteilte oder zurückgenommene Freigabe als eigenen Eintrag fest (`workflow.yml`: `record_approval_actor_and_timestamp`, `user_approval_record`). Einträge werden nur angehängt. Die Felder `approvals.writing` und `approvals.section` im Kopf der Abschnittsdatei und der Kapitelstatus zeigen den aktuellen Stand; das Protokoll hält den angegebenen Namen, Zeitpunkt und Stand fest; die Person wird erst durch den gesonderten GitHub-Nachweis verifiziert. Abschnitts- und Vor-/Nachspann-Freigaben speichern im `note`-Feld zusätzlich `content_sha256=<sha256>` der von `section_file` gelesenen, außen getrimmten UTF-8-Fassung des Textes unter `## Manuskript`. Fehlt er oder stimmt er nicht mehr, ist der Abschnitt nicht freigegeben und darf nicht in eine Auflage gelangen. Vor einer Textänderung ist die Freigabe ausdrücklich zurückzunehmen. Schema: [`schemas/approvals.schema.json`](../schemas/approvals.schema.json); Ablauf: `START.md`, „Freigaben“.

Verweist ein historischer Eintrag auf ein nicht mehr vorhandenes Ziel, kann er unter `historical_references` mit seiner **einbasierten** `entry`-Nummer, unverändertem `kind` und `id` sowie einer `reason` dokumentiert werden. Der Eintrag selbst bleibt unverändert. Die Markierung gilt nur für diesen konkreten Protokolleintrag und erteilt keine Freigabe; unbekannte, nicht dokumentierte Verweise bleiben Validierungsfehler. Vor dem Eintrag den Sachverhalt anhand der Historie prüfen; keine Zuordnung zu einem neuen Abschnitt erfinden.

```yaml
entries:
- kind: section          # writing | section | chapter | matter (Vor-/Nachspann) | image (Illustration)
  id: sec-02-04-die-scham-die-wir-mitbringen
  action: granted        # granted | revoked
  at: '2026-10-31T23:30:00+01:00'
  by: ploeffler          # GitHub-Login, sonst chat
  commit: 06e780b…       # bestätigter Stand (expected_head_sha)
```

## Marker im Manuskript

Offene Prüfpunkte stehen als Marker in eckigen Klammern direkt im Manuskript, mit optionalem Hinweis nach dem Doppelpunkt, z. B. `[QUELLE PRÜFEN: Band, Seiten, DOI]`. Es gibt vier Arten:

| Marker | Art | Bedeutung |
|---|---|---|
| `[PLATZHALTER-ANEKDOTE …]` | `anekdote` | durch ein eigenes Erlebnis der Autorin oder des Autors ersetzen |
| `[QUELLE PRÜFEN …]` | `quelle` | Quelle oder Beleg vor Veröffentlichung prüfen |
| `[MEDIZIN PRÜFEN …]` | `medizin` | medizinische Aussage fachlich prüfen |
| `[RECHT PRÜFEN …]` | `recht` | rechtliche Aussage, Leistung oder Zuständigkeit prüfen |

Die Kapitelansicht zählt die Marker je Abschnitt und Art, das Abschnittsformular listet sie einzeln. Ein Abschnitt mit offenen Markern sollte nicht freigegeben werden.

## Recherchelauf

Jeder Lauf ist eine eigene Datei und wird nicht überschrieben. Empfehlenswerte Inhalte:
- Fragestellung und Suchumfang;
- Datum;
- Quellen mit Titel, Herausgeber, URL und Abrufdatum;
- Ergebnisse und Belegstellen;
- Unsicherheiten und Widersprüche;
- offene Fragen;
- Vorschläge für den Abschnitt.

## Kapitelrecherche

Eine Recherche für ein ganzes Kapitel (Formular „Kapitelrecherche“, `START.md`) ist eine eigene Datei `chapters/<kapitel>/research/kapitel/run-NNN.md` aus `templates/chapter-research-run.md` und wird nie überschrieben. Im Kopf: `task` (`goal` Ziel recherchieren, `sections` Abschnitte erstellen, `summary` Kurzbeschreibung erstellen, leer = nur Fragestellung), `question`, `scope`, `weight_prev` und `weight_next` (Gewichtung des vorherigen und nächsten Kapitels: 0 nicht berücksichtigen, 1 abgrenzen, 2 anschließen, 3 stark einbeziehen) und `context` (einbezogene Nachbarkapitel). Pflichtabschnitte: `## Kurzfassung`, `## Vorschlag: Ziel des Kapitels`, `## Vorschlag: Kurzbeschreibung`, bei `sections` `## Vorschlag: Abschnitte` (je Zeile `- Titel: Kurzbeschreibung`). Der Lauf ändert nie Ziel, Kurzbeschreibung, Abschnitte oder Status; erst „Speichern“ bzw. „Ausgewählte Abschnitte anlegen“ im Formular. Neue Abschnitte kommen ans Ende, vorhandene bleiben unverändert.

## Ghostwriting-Lauf

Ab v0.4 protokolliert jeder Ghostwriting-Lauf („Sofort“, `START.md`) eine eigene Datei `chapters/<kapitel>/writing/<abschnitt>/run-NNN.md` aus `templates/writing-run.md`: Anbieter, Modell, Grundlage (verwendete Recherche- und Brainstorming-Läufe, Schreibfreigabe), Ergebnis (Wörter, neue Marker, Statuswechsel) und Hinweise. Der Text selbst steht nur im Manuskript der Abschnittsdatei. Ein Lauf setzt die Schreibfreigabe voraus und erteilt nie eine Freigabe. Kosten entstehen nur bei Aufrufen über das Backend (siehe „AI-Kostenprotokoll“).

## Brainstorminglauf

Jeder Lauf ist eine eigene Datei. Empfehlenswerte Inhalte:
- Ziel des Brainstormings;
- Ideen und Perspektiven;
- Argumentationslinien;
- Beispiele;
- offene Fragen;
- verworfene Ideen mit kurzer Begründung;
- ausgewählte Ergebnisse.

## Fact-Checking

Optional pro Abschnitt. Modi können sein:
- `none`
- `standard`
- `deep`
- `scientific`

Fact-Checking erzeugt einen Bericht mit bestätigten, unzureichend belegten, widersprüchlichen und möglicherweise falschen Aussagen. Der Bericht ändert den Manuskripttext nicht automatisch.

## Freigaberegeln

- Schreiben erst nach abgeschlossener Recherche und Brainstorming sowie Schreibfreigabe.
- Abschnittsfreigabe nur durch ausdrückliche Benutzerbestätigung.
- Kapitelzusammenführung erst, wenn alle Abschnitte `approved` sind.
- Kapitelabschluss nur nach ausdrücklicher Gesamtfreigabe.
- Neue Abschnitte in einem freigegebenen Kapitel setzen den Kapitelstatus auf `in_progress`.


## Bibliothek: mehrere Bücher, je Buch ein Branch

Seit v0.6 (#36) kann ein Repository mehrere Bücher enthalten. Jedes Buch liegt auf einem eigenen Branch und hat dort dieselben Dateien wie ein Einzelbuch (`ghostwriter.yml`, `chapters/` …). Namen und Regeln stehen in `ghostwriter-manifest.yml` → `library` und `scripts/library.py`.

| Begriff | Name | Beispiel |
|---|---|---|
| Buch-Branch | `buch/<slug>`, Slug aus dem Kurztitel wie der Tag-Slug der Auflagen | `buch/das-haus-am-hafen` |
| Arbeits-Branch | `ghostwriter/<buch-branch>` | `ghostwriter/buch/das-haus-am-hafen` |
| Standard-Branch | im Bibliotheksmodus nur Programm und Starter (keine Kapitel) | `main` |

**Erkennungsregel** (gilt gleich für Bücherregal, Update-Action und Wiedereinstieg):

0. Der Standard-Branch ist ein Buch, wenn er Kapitel hat (Einzelbuch); sonst enthält er nur das Programm (Bibliothek, Hauptrepository).
1. Branches aus `update.skip_branches` sind nie Bücher.
2. Jeder `buch/*`-Branch mit `ghostwriter.yml` ist ein Buch, auch ohne Kapitel (Status „im Aufbau“).
3. Jeder andere Branch mit Kapiteln ist ein Buch (Altbestand wie `test/test-book`, Einzelbuch auf dem Standard-Branch).

**Eindeutigkeit:** Ein Kurztitel bzw. sein Slug darf in einer Bibliothek nur einmal vorkommen, weil die Auflagen-Tags (`<slug>-auflage-N`) sonst kollidieren. `python scripts/library.py name "<Kurztitel>"` prüft das vor dem Anlegen, `python scripts/library.py check` prüft die ganze Bibliothek (in `validate.yml`). Freigaben, Kosten, Auflagen und alle Schreibregeln gelten je Buch-Branch unverändert.

**Bücherregal** (`library.json` auf dem Standard-Branch, #37): `python scripts/library.py build` schreibt `repo` (owner/name des Repositorys, #1072) und je Buch `branch`, `title`, `title_short`, `slug`, `author`, `status` (`ready` | `setup`), `current_edition`, `chapters_total`/`chapters_approved`, `sections_total`/`sections_approved`, `cost` (wie in der Übersichtsdatei), `pending` (nicht-automatische Benutzer-Commits im Arbeits-Branch; `jobs` (Hintergrund-Warteschlange, #484: `done`, `failed`, `waiting`, `waiting_budget`; nur wenn es etwas gibt, aus `scripts/jobs.py`), `index.build` und `update` zählen nicht), `updated_at` und `last_commit` (letzter Commit), `data_version` und `migration_pending`, `auto_merge`, `last_edition` (`tag`, `number`, `date`), `sessions` (offene Sitzungssicherungen, #237, neueste zuerst: `session`, `branch`, `base`, `project`, `book_branch`, `saved_at`, `origin`, `status` = `open` | `pr_pending` | `unknown`, `pr`; nur Metadaten aus `session.json`; übernommene und verworfene Sitzungen fehlen, auch wenn ihr Branch noch existiert; den PR-Status liest die Action über `--pulls`), `editions` (alle Auflagen numerisch sortiert: `number`, `tag`, `date`, `branch`; aus den Tags `<slug>-auflage-N` und den Auflagen-Branches `<buch-branch>-auflage-N`, #235: Ein solcher Branch gehört über seinen Namen zum Buch und ist kein eigener Eintrag in `books`); dazu `program` (`version`, `upstream`, `ui_version`, `ui_commit`, `last_update`, `skipped_workflows`), `secret_names` und – nur in der Action, aus den Namen der Secrets – `secrets` (`{name: true|false|null}`, nie Werte; `null` = eigener, nicht in `providers.yml` bekannter Name; Seite „Daten“, #71). Die Actions prüfen dafür jeden bekannten Namen einzeln (`scripts/secret_check.py`), nie mit `toJSON(secrets)`. Kein Manuskripttext. Die Action „Bücherregal aktualisieren“ hält sie aktuell; im Hauptrepository läuft sie nicht.

**Serien** (`series/<ser-id>/series.yml` auf dem Standard-Branch einer Bibliothek, #116; Schema `schemas/series.schema.json`): `id` (`ser-…`, bleibt beim Umbenennen), `title`, `subtitle`, `kind` (`continuous` | `standalone`), `description`, `volumes` (Buch-Branches in Bandreihenfolge). Ein Buch gehört zu höchstens einer Serie; Serien gibt es nur in Bibliotheken (nicht im Einzelbuch). Das Buch speichert keine Zugehörigkeit. In `library.json` stehen die Serien unter `series` (`id`, `title`, `subtitle`, `kind`, `description`, `volumes`) und je Buch `series` und `volume`. `validate_project.py` prüft `series/` auf dem Standard-Branch, `library.py check` zusätzlich, ob die Bände Bücher der Bibliothek sind. Gemeinsame Inhalte: `series/<ser-id>/characters/char-*.md` (Figuren, Aufbau wie `characters/`, Schema `schemas/character.schema.json`) und `series/<ser-id>/glossary.yml` (`terms`: Liste `{term, text}`, sortiert nach DIN 5007-1). Eine Figur eines Bandes mit derselben ID wie eine Figur der Serie ist deren Kopie und gilt nur dort; ein Begriff im Glossar eines Bandes mit demselben Wort ist entsprechend dessen Fassung. **Sammelband** (`series/<ser-id>/omnibus.yml`, Schema `schemas/omnibus.schema.json`): `title`, `subtitle`, `status` (`draft` | `approved`), `volumes` (Liste `{branch, edition}`; ohne `edition` die neueste Auflage), `keep_matter` (Teile von Vor- und Nachspann der Bände, die bleiben; Vorgabe `prologue`, `epilogue`), `foreword`, `afterword`, `publication`, `typesetting` (sonst wie Band 1), `formats`, `current_edition`. Gebaut von `scripts/build_omnibus.py` (Action „Sammelband veröffentlichen“), Tag `<reihen-slug>-sammelband-auflage-N`; `edition.yml` nennt die enthaltenen Bandauflagen (`volumes`). Weitere Felder der Serie: `issn` (ISSN der Reihe, im Impressum jedes Bandes) und `also_in_series` (Seite „Ebenfalls in dieser Reihe“, Vorgabe `true`). Neuer Marker `[KONTINUITÄT PRÜFEN: …]` (Widerspruch zu einem Vorband) zählt wie die anderen offenen Marker; in der Übersichtsdatei als `markers.kontinuitaet`.

**KI-Konfiguration (#1162):** `ai.yml` ist die kanonische Repository-Ebene (`ai.default_provider`, `ai.default_model`, `ai.roles.<aufgabe>`, `ai.limits`, `ai.providers`, `ai.local_server`). `series/<ser-id>/series.yml` darf `ai_providers` mit denselben Rollen und `limits` führen; `ghostwriter.yml` bleibt die Buch-Ebene (`ai_providers`). Aufgelöst wird feldweise Buch → Serie → Repository → Programm; ein Modell wird nur vom selben Anbieter geerbt. `ghostwriter.yml` wird weiter gelesen, ist aber Buch-Ebene; der Repository-Standard gehört in `ai.yml`. Unbekannte Felder und kaputtes YAML erzeugen eine Warnung, keinen Abbruch. Schlüssel stehen in keiner Datei, nur Secret-Namen.

**Assistenten-Profil** (`assistant.yml` auf dem Standard-Branch, #136; Schema `schemas/assistant.schema.json`): `format` (1), `repo` (owner/name, Wert für `render_view.py --repo`), `skill` (Name des persönlichen Skills, `<autor>-auf-<repo>`, bleibt beim Ändern des Autors gleich), `git` (`name`, `email` für Commits des Assistenten), `author` (Vorbelegung bei „Neues Buch“, außer in einer Serie), `voice` (Standard-Erzählstimme: `text` bis 6000 Zeichen (#330), dazu wahlweise `perspective`, `tense`, `address`, `register`, `tone`, `features` wie beim Stilprofil `style`; Stilmittel stehen im Skill als eigene Punkte), `display` (Darstellungsmodus als Standard jedes neuen Chats, #330: `einfach`, `uebersichtlich`, `erweitert`, `text`; fehlt = `uebersichtlich`), `answers` (Antwortmodus, #330: `einfach`, `erweitert`; fehlt = `einfach`), `answer_style` (Antwortstil, #698: `standard` oder `kurz-und-klar`; fehlt = `standard`; regelt die Form, `answers` die Detailtiefe), `mode` (Arbeitsweise neuer Konversationen, #1353: `umsetzend` = wie bisher schreiben und handeln, `beratend` = nur lesen und beraten ohne Commit, Kommentar, Label, Zuweisung oder Weckruf; fehlt = `umsetzend`), `answer_backup` (Sicherung jeder Abschnittsantwort, #487: `vor_antwort` oder `hintergrund`; fehlt = `vor_antwort`, siehe [Session-Sicherung](SESSION-SICHERUNG.md)), `subagent_models` (Modellklasse der Hilfsagenten je Prüfart, #418: Schlüssel `proofreading`, `extraction`, `language`, `continuity`, `structure`, `writing` und für Rechercheläufe `research_search`, `research_review`, `chapter_research` (#449) mit `small`, `medium` oder `large`; fehlende Prüfarten nach der Empfehlung in [LEKTORAT.md](LEKTORAT.md#modellwahl-für-hilfsagenten-418)), `upstream` (wohin Fehler gemeldet werden; fehlt = `upstream.repo` des Manifests), `work_modes` (Wechsel zwischen Gespräch und Manuskriptarbeit, #315: `ask` fragt vor dem Wechsel in die Manuskriptarbeit einmal, `auto` wählt den Modus ohne Nachfrage aus dem Auftrag; fehlt = `ask`). Das optionale `startup` konfiguriert den Instanz-Einstieg: `client` (`openwebui`, `chatgpt`, `claude`, `text`) und `tools` mit `read_start` und `read_file` (tatsächliche Werkzeugnamen). Fehlende Zuordnungen bleiben unbekannt. Der Update-Lauf erzeugt damit die kurze `START.md` und die Anweisungsmodule unter `docs/start/`; Details in [GhostWriter-Updates](UPDATES.md#erzeugter-instanz-einstieg). Keine Secrets, keine Manuskripttexte. Daraus erzeugt `scripts/assistant.py` den persönlichen Skill `.claude/skills/<skill>/SKILL.md` (Vorlage `templates/assistant-skill.md`); `validate_project.py` prüft, dass er zum Profil passt. Der Bereich zwischen den Markierungen „Eigene Ergänzungen“ am Ende des Skills bleibt beim Neuerzeugen erhalten; ein von Hand geschriebener Skill ohne Kennung wird nie stillschweigend überschrieben (`--force` sichert ihn als `SKILL.md.bak`, #330). Vorrang beim Schreiben: Vorgaben im Abschnitt, dann `style` des Buchs, dann `voice`. Profil und persönlicher Skill gehören dem Buch; Updates bringen `CLAUDE.md`, `AGENTS.md` und die allgemeinen Skills `.claude/skills/ghostwriter/` sowie `.claude/skills/ghostwriter-lektorat/` mit dem [Lektoratsleitfaden](LEKTORAT.md).

**Einzelbuch** (bisheriger Weg): Der Standard-Branch ist selbst das Buch. Das bleibt gültig; die Umwandlung in eine Bibliothek ist #40.

## Auftragsliste als Daten (`queue.yml`, #1397)

Die Arbeitszeilen der Queue stehen heute als Tabelle in Issue #806. Schritt 1 legt dieselbe Liste als Datei an: je Zeile ein Eintrag, gelesen und geprüft von `scripts/auftragsliste.py`, Schema [`schemas/queue.schema.json`](../schemas/queue.schema.json). Die Datei gehört dem Programm-Repository, nicht einem Buch; die Live-Queue bleibt bis zum ausdrücklich freigegebenen Umschalten der Issue-Text.

| Feld | Bedeutung |
|---|---|
| `version` | Format der Datei, zurzeit `1`; steigt bei einer Änderung am Aufbau. |
| `source`, `updated` | Herkunft der Zeilen (etwa „Issue #806, Stand 19.12.2026“) und Datum der letzten Änderung. |
| `queue[]` | Die Zeilen in der Reihenfolge ihrer Nummer. |
| `id`, `issue`, `title` | Q-Nummer, Auftrags-Issue (`null`, solange keines angelegt ist) und der Auftrag in einem Satz. |
| `track`, `effort`, `files`, `parallel`, `wave`, `acceptance` | Spur, Stufe und Aufwand, Dateien und Umfang, was gleichzeitig laufen darf, Welle und Abnahme. |
| `depends_on` | Zeilen, die vorher fertig sein müssen. „Blockiert“ ist kein Zustand, sondern folgt hieraus. |
| `state` | `open`, `done` oder `cancelled`. „Erledigt“ ist damit ein Zustand der Zeile statt eines Vermerks, den jemand nachtragen muss. |
| `status_text` | Der bisherige Stand als Text, unverändert übernommen, bis Schritt 2 ihn ersetzt. |
| `pr`, `owner`, `note`, `handover` | Pull Request, bearbeitende Rolle, Resttext und Verweis auf die Übergabe; Übergaben stehen nicht in der Queue selbst. |

Aufrufe (das Skript heißt `auftragsliste.py`, nicht `queue.py`: `scripts/` steht bei mehreren Skripten an erster Stelle in `sys.path`, ein `scripts/queue.py` würde dort das Standardmodul `queue` verdecken und `concurrent.futures` brechen):

```bash
python scripts/auftragsliste.py check                       # Datei prüfen und zählen
python scripts/auftragsliste.py list --state open --track D  # Zeilen filtern
python scripts/auftragsliste.py next                        # erste offene Zeile ohne offene Abhängigkeit
python scripts/auftragsliste.py import --md issue-806.md     # Probelauf: Issue-Text als Daten, ohne --write ohne Datei
```

`import` ordnet die Spalten der Queue-Tabellen (`Nr`/`Q`, `Auftrag`/`Ziel`, `Stand` …) den Feldern zu, leitet den Zustand aus dem Stand-Text ab und meldet doppelte Nummern sowie Zeilen mit zu vielen Zellen. Mit `--write` schreibt es die Datei nur, wenn keine Probleme offen sind.

## Automatische Prüfung

`scripts/validate_project.py` prüft ein Buchprojekt gegen die Schemas in `schemas/` (`ghostwriter.schema.json`, `section.schema.json`, `costs.schema.json`): Projektdatei, Kopf jeder Abschnittsdatei, Übereinstimmung von IDs, Titeln und Nummern mit `structure.chapters`, Verweise in `workflow` und alle Kostendateien. Die GitHub Action „Projektdateien prüfen“ führt die Prüfung bei jedem Push aus. Ein späteres Backend kann dieselben Schemas verwenden.

## Verbindliche Workflow-Definition

Die kanonische maschinenlesbare Definition der Zustände, Übergänge, Freigabeschranken und GitHub-Automatisierung liegt in [`workflow.yml`](../workflow.yml). Ihre Struktur wird durch [`schemas/workflow.schema.json`](../schemas/workflow.schema.json) beschrieben. Die Erläuterung steht in [`docs/WORKFLOW-MODEL.md`](WORKFLOW-MODEL.md).

Bei Abweichungen gilt:
1. Globale KI-Qualitätsregeln aus `ghostwriter.yml` dürfen durch Workflow- oder Abschnittsregeln nicht abgeschwächt werden.
2. `workflow.yml` ist maßgeblich für Statusübergänge, Freigaben und Automatisierungsregeln.
3. Dieses Dokument beschreibt Dateipfade und Datenkonventionen; es ersetzt nicht die Workflow-Definition.


## Auflagen

Eine Auflage ist ein Pull Request, der `project.current_edition` auf N erhöht und die Release Notes in `editions/auflage-N.md` ablegt (`START.md`, „Neue Auflage“). Nach dem Merge baut die Action „Auflage veröffentlichen“ (`.github/workflows/edition.yml`) aus den freigegebenen Kapiteln PDF, DOCX und EPUB (`scripts/assemble.py`, `scripts/build_edition.py`, Vorlagen in `templates/book/`), legt den Tag `<kurztitel-slug>-auflage-N` an und hängt die Dateien an das Release. Der Buchsatz folgt `typesetting`. Was ins Buch kommt: Kapiteltitel, Untertitel, der Text unter `## Manuskript` jedes freigegebenen Abschnitts und die Quellen der Kapitel-README, dazu die freigegebenen Teile von Vor- und Nachspann aus `matter/` (siehe „Vor- und Nachspann“); nicht der Abschnitt „Vorspann“ einer Kapitel-README, Ziele, Prüflisten oder Arbeitsdateien. `edition.yml` im Ausgabeordner nennt neben den Kapiteln die gesetzten Teile (`matter`). Zitatblöcke, die mit **Merkkasten** beginnen, werden als Kasten gesetzt.

Offene Marker im freigegebenen Text verhindern eine Auflage (entschieden am 01.11.2026). Für Zwischenstände gibt es den **Probedruck** (`scripts/build_edition.py --proof`, Action „Probedruck“): alle Kapitel und Abschnitte mit Statusvermerk, Marker hervorgehoben, „Probedruck – nicht zur Veröffentlichung“ in der Fußzeile, ohne Tag und Release; die Dateien stehen 14 Tage am Lauf der Action zum Download.

## AI-Kostenprotokoll

Erfasst werden nur zusätzliche KI-API-Kosten für Anbieteraufrufe über das GhostWriter-Backend (#13, Erfassungsbereich in [WORKFLOW-MODEL.md](WORKFLOW-MODEL.md#ai-kosten-und-nutzungsverbrauch)); Arbeit im Chat über Abos erzeugt keinen Eintrag. Jeder solche Aufruf erhält einen eigenen Kosteneintrag, der über die stabile `section_id` einem Abschnitt zugeordnet wird. Die Einträge sind unveränderlich und enthalten mindestens Aktivitäts-ID (projektweit eindeutig, Schutz vor Doppelzählung), Zeitpunkt, Herkunft (`source`), Anbieter, Modell, Aktivitätstyp, Abschnitts-ID, Währung, Betrag und Kostenstatus. `run_id` verweist auf den Lauf, `request_id` auf den Aufruf beim Anbieter; `synthetic: true` kennzeichnet erfundene Testdaten. Token- und sonstige Nutzungsdaten sowie Preisgrundlage und Preisquelle werden ergänzt, soweit verfügbar.

Die Abschnittssumme wird aus den Einträgen berechnet. Die Kapitelsumme ist die Summe seiner Abschnittssummen; die Projektsumme addiert die Kapitelsummen und separat ausgewiesene projektweite Kosten. Es gibt keine manuell duplizierten Kapitel- oder Projektbuchungen. Tatsächliche, geschätzte und manuell erfasste Kosten sind unterscheidbar. Originalwährung und Umrechnungsdaten bleiben nachvollziehbar.

### Manuskript-Import (#124)

**Aufbewahrung nach D21:** Originale bleiben bis zu einem ausdrücklichen Löschauftrag erhalten. Historische Werte `keep`/`keep_until` beschreiben frühere Fristen, autorisieren aber keine automatische Entfernung. Der geplante tägliche Entfernungslauf ist entfernt. Neue Importe kennen keine Fristauswahl mehr: `convert` speichert `keep: until_deleted`; eine übergebene Aufbewahrung (`--keep`, Workflow-Eingabe `keep`) wird nur noch angenommen, damit ältere Aufrufe nicht scheitern, und hat keine Wirkung. `expire` verändert ohne `confirmed=True` bzw. CLI `--confirmed` keine Datei; mit Bestätigung entfernt es das Original unabhängig von einer früheren Frist. Eine bestätigte Entfernung betrifft nur den Arbeitsstand; frühere Git-Versionen bleiben bestehen. Läuft eine frühere Frist ab oder ist sie abgelaufen, sagt die Projektübersicht (`IMPORT_TEXT`) nur, dass das Original erhalten bleibt; sie kündigt keine Entfernung an.

`scripts/import_book.py` (Action „Manuskript importieren“) legt im Buch-Branch ab: das Original unverändert unter `import/original/`, die Umwandlung `import/manuscript.md` (Bilder in `import/media/`), den Vorschlag `import/proposal.json` (`title`, `author`, `format`, `parts` – Teile von Vor- und Nachspann mit `kind`, `title`, `text`, `words`, `area` –, `chapters` mit `sections` – `title`, `text`, `words`, `scenes` –, `warnings`, `images`, `structure` – `headings` (erkannt), `none` (keine Gliederung), `ai` (KI-Vorschlag übernommen) –, `stats` mit `words_original`, `words_proposal`, `lossless`), bei einem KI-Vorschlag für die Gliederung `import/outline.json` (`run`, `created_at`, `provider`, `model`, `paragraphs`, `fingerprint` der Absätze, `chapters` mit `title`, `start` (Absatz ab 1), `quote`, `reason`, `words`, `sections` – je `title`, `start`, `quote`, `reason`, `words` –, `dropped`, `input_tokens`, `output_tokens`, `cost`, `full_text`, `status` – `open`, `empty`, `applied`, `discarded`; Kosten in `costs/project.yml` mit `run_id` `outline-NNN`) und `import/import.yml` (`source`, `format`, `imported_at`, `keep` – für neue Importe `until_deleted`; ältere Importe können noch `first_edition`, `30`, `90`, `forever` mit `keep_until` enthalten –, `words`; nach dem Anlegen `applied_at`, `chapters`, `sections`, `matter`, `writing_approval`, `images`; nach ausdrücklich bestätigter Entfernung `removed_at`). Nichts davon kommt ins Buch.

### Schauplätze, Zeitleiste und Hinweise (#124)

Übernommen aus der Analyse im Hintergrund (Arten `places`, `timeline`, `language`), nie im Buch:

- `story/places.yml` (Schema `schemas/places.schema.json`): `places` = Liste mit `id` (`pl-<slug>`), `name`, `aliases`, `kind` (Art des Orts), `short` (ein Satz aus dem Text), `sections` (IDs der Abschnitte bzw. Teile), optional `position` (Koordinaten, #707, auch für die Karte der Schauplätze #648):

  ```yaml
  - id: pl-grado
    name: Grado
    position:
      lat: 45.66667        # WGS84, Dezimalgrad (−90…90)
      lon: 13.38333        # (−180…180)
      accuracy: 0.7        # Zahl in accuracy_unit
      accuracy_unit: sm    # m | km | sm; fehlt = m
      source: text         # text (Vorlage) | derived (hergeleitet) | estimate (geschätzt) | confirmed (vom Autor bestätigt)
      note: Koordinate der Vorlage, Minutengenauigkeit
      derived:             # nur bei source: derived
        from: pl-…         # vorhandener Ort mit Position
        bearing: 135       # Grad (0…360)
        distance: 2.4      # in accuracy_unit
  ```

  `validate_project.py` prüft die Wertebereiche, dass `derived` genau bei `source: derived` steht und `from` ein anderer Ort mit Position ist. Weicht die Koordinate um mehr als beide Genauigkeiten plus 10 % der Entfernung (mindestens 100 m) von der Herleitung ab, gibt es einen Hinweis, keinen Fehler (`scripts/positions.py <buch>` zeigt dasselbe). `source: confirmed` setzt nur der Autor selbst; der Assistent schreibt Koordinaten aus einer KI-Antwort nie als bestätigt. Die Karte der Schauplätze (#648) liest `position` und die Stationen aus `story/chronology.yml` (Einträge mit `place` als ID, Name oder andere Bezeichnung): `render_view.py <buch> map` (Widget, Vorlage `karte`) bzw. `scripts/places_map.py <buch> text` oder `export` (Filter `--character`, `--chapter`, `--from`/`--to`); `story/karte.html`, `story/karte.svg` und `story/karte.png` sind erzeugte Ausgaben. Mit `export --format png --image mat-…` entsteht zusätzlich ein Entwurfsbild `img-karte.png` samt `img-karte.yml` (Status `draft`, `source: own`, `ai_generated: false`, `places`) im Vor- oder Nachsatz; erst nach Bildfreigabe und mit einem `bild:`-Verweis im Manuskript kommt es in eine Auflage. Ein erfundener Ort hat keine `position` oder einen Ersatzort mit `source: estimate` und `note`.
- `story/timeline.yml` (Schema `schemas/timeline.schema.json`): `events` in Buchreihenfolge mit `id` (`ev-NNN`), `section` (ID), `when` (Zeitangabe wie im Text), `what`, `quote` (Fundstelle), optional `characters` (Figuren-IDs der Beteiligten, #430: von der Analyse „Zeitleiste“ vorgeschlagen, nach Bestätigung übernommen; Grundlage des Wissensstands im Figurengespräch bis zu einer Stelle, `characters.py interview`); `notes` = Hinweise zur zeitlichen Abfolge mit `kind` (`jump`, `contradiction`, `unclear`), `text`, `events` (IDs), `sections`.
- `story/chronology.yml` (Schema `schemas/chronology.schema.json`, #354): Chronologie aus Unterlagen und Recherche, unabhängig vom Manuskript. `entries` = Liste mit `id` (`chr-NNN`), `kind` (`event` Ereignis, `span` Zeitspanne bzw. Lebensabschnitt, `birth`, `death`), `date` bzw. bei `span` `from`/`to` (Jahr `1944`, Monat `1944-05` oder Tag `1944-05-12`, ohne `to` offen; ein führendes Minus heißt vor Christus: `-0058` = 58 v. Chr., `-0058-05-12` = 12. Mai 58 v. Chr., #1204 — das ist die historische Zählung, nicht ISO, denn ISO `-0058` wäre 59 v. Chr.; ein Jahr 0 gibt es nicht, `chronology.py check` meldet es; vor Christus als Zeichenkette schreiben, `date: "-0058"`, sonst liest YAML eine Zahl). Sortierung, Hinweise, Textfassung und `chronology.py export` rechnen mit Tagesnummern über die Zeitenwende hinweg; die Grafik des Widgets `zeitleiste` (gepinnte Fassung) zeichnet Jahre vor Christus noch nicht, lässt sie aus und nennt sie im Hinweis, `apps/web/buch-chronologie-web.js` (GW_CHRONO) rechnet und beschriftet sie schon, `date_text` (Anzeige wie überliefert), `estimated`, `what`, `status` (`documented` belegt, `reported` Angabe bzw. Erinnerung, `uncertain` unsicher, `invented` Romanfreiheit), `source` (Datei oder Gespräch), optional `characters` (IDs), `place` (`pl-…` aus `places.yml` oder Name), `chapter` (ID), `age` (Alter der ersten Figur), `same_as` (anderer Eintrag zum selben Ereignis), `note`, für die Zeitleiste in Spalten (#450) `layer` (`history`, `family`, `research` oder eine eigene Spalte), `row` (Zeile, z. B. „4. November, Sonntag“) und `sources` (Liste `{title, url}`). Oben optional `columns` (Liste `{id, title}`; fehlt = die drei Vorgaben) und `sections` (Liste `{title, from, to, rows}`: ein Eintrag gehört zum ersten Abschnitt, dessen `rows` seine `row` nennt, sonst zum ersten, in dessen Zeitraum er beginnt; der Rest steht unter „Weitere Einträge“). `story/zeitleiste-spalten.md` bzw. `.html` ist eine erzeugte Ausgabe von `chronology.py export --columns`, nie Teil des Buchs. Für eine Erzählzeit ohne Kalenderjahr (#379) oben `epoch` (`label`, optional `weekday` von Tag 0) und je Eintrag `day` (ganze Zahl relativ zu Tag 0) statt `date` bzw. bei `span` `day`/`day_to` statt `from`/`to`, dazu optional `time`/`time_to` (`HH:MM`; in den Grafiken liegen Zeitpunkte ohne `time` gleichmäßig zwischen ihren Nachbarn desselben Tags, sodass die Reihenfolge der Liste gilt, #394); Kalenderdatum und `day` nicht im selben Eintrag, `day` nur mit `epoch`. `validate_project.py` prüft Schema, IDs, Bezüge und Datumsangaben; `scripts/chronology.py check` gibt Hinweise ohne KI (ungenaue Daten zählen als Zeitraum). In `story/timeline.yml` verknüpft das optionale Feld `chronology` (`chr-…`) ein Ereignis mit einem Eintrag (#364); `validate_project.py` prüft, dass es den Eintrag gibt. `story/zeitleiste.html` (sowie `.pdf`, `.png` aus der Action „Zeitleiste ausgeben“) ist eine erzeugte Ausgabe von `chronology.py export`, nie Teil des Buchs.
- `story/hints.yml` (Schema `schemas/hints.schema.json`): `hints` = Hinweise zu Abschnitten mit `id` (`hi-NNN`), `section` (ID), `source` (`language` | `tension`), `kind` (`long_sentence`, `repetition`, `same_start`, `filler`, `ai_pattern` (KI-typisches Muster, #305); mit LanguageTool, #280: `spelling`, `grammar`, `punctuation`, `typography`; Spannung und Tempo, #652: `no_conflict`, `no_goal`, `no_obstacle`, `flat_tension`, `reflection_only`, `no_scene_change`, `slow_pace`, `fast_pace`), `text`, `quote`; ein neuer Lauf ersetzt die Hinweise der Abschnitte, die er gelesen hat. Das Abschnittsformular zeigt sie; am Text ändert sich nichts.

Der optionale [Buchgedächtnis-Abgleich](BUCHGEDAECHTNIS.md) liest vorhandene
Texte und Referenzen und liefert einen Bericht im Chat. Er ergänzt keine
Schemafelder, legt keine eigene Wissensablage an und startet keinen Analyselauf.

Die Analyse „Widersprüche“ (`continuity`) schreibt keine eigene Datei, sondern setzt gewählte Marker `[KONTINUITÄT PRÜFEN: …]` ins Manuskript.

`scripts/validate_project.py` prüft alle drei gegen ihr Schema, eindeutige IDs und bekannte Abschnitte.

### Prüfprotokoll (#331)

`editorial/checks.yml` (Schema `schemas/checks.schema.json`, gepflegt mit `scripts/checks.py`) hält fest, welche Prüfung wann auf welcher Fassung mit welchem Ergebnis gelaufen ist. Die Berichte selbst liegen als Markdown daneben in `editorial/`. Nie im Buch.

- `checks` = Liste mit `id` (`pr-NNN`), `kind` (`structure` Strukturlektorat, `language` Sprachlektorat, `proofreading` Schlusskorrektur, `story_memory` Buchgedächtnis, `quality_correction` Qualitätskorrektur, `analysis:<art>` Analyse im Hintergrund), `scope` (`book`, Kapitel-, Abschnitts- oder Teil-IDs), `date` (JJJJ-MM-TT), optional `time` (HH:MM, #340; `record` setzt die aktuelle Uhrzeit, bei nachgetragenem `--date` nur mit `--time`), `result` (`passed`, `passed_with_notes`, `failed`, `incomplete`, `unknown` = nachgetragen, Ergebnis geht aus dem Bericht nicht hervor, #340), optional `commit` (geprüfte Fassung), `digests` (je geprüftem Abschnitt `sha256:` und 16 Hex-Zeichen über den Manuskripttext), `report` (Pfad des Berichts), `run` (ID des Analyselaufs), `note`.
- Eintragen: `python3 scripts/checks.py record <buch> --kind language --scope kap-01 --result passed_with_notes --report editorial/lektorat-2026-11-17.md`; Fingerabdrücke und Commit nimmt das Skript vom aktuellen Stand. `--notes N` speichert die Zahl offener Hinweise des Berichts (Feld `notes`, optional, #362); die Projektübersicht zeigt sie je Kapitel. Jeder Analyselauf (`analyze.py`) trägt sich selbst als `analysis:<art>` ein. `checks.py backfill <buch>` trägt frühere Analyseläufe einmalig nach; `checks.py import <buch>` listet ältere Berichte unter `analysis/` und `editorial/` ohne Eintrag als Vorschlag mit erkannter Prüfart, Umfang, Datum und Ergebnis (#340); `--apply` trägt die vollständig erkannten ohne Fingerabdruck ein. Ein Ergebnis wird nur aus einer ausdrücklichen Ergebniszeile („Ergebnis: …“) oder dem ersten Absatz unter einer Überschrift „Ergebnis“ übernommen, sonst `unknown`; Tabellenzeilen zählen nicht, und nennen diese Stellen verschiedene Ergebnisse, gilt der Bericht als nicht eindeutig und wird nicht eingetragen. Den Umfang liest `import` zuerst aus Dateiname und Titel, dann aus einer Zeile „Umfang: …“ im Kopf; Bereiche („Kapitel 1 bis 8“, `kapitel-1-bis-8`) werden zu allen Kapiteln, Abschnittsnummern („6.3“, `6-3`, „8.2 und 8.3“) zu Abschnitts-IDs; nur im Text erwähnte Kapitel zählen nicht (#347). `--only <bericht>` und `--skip <bericht>` grenzen ein; mit genau einem `--only` berichtigen `--kind`, `--scope`, `--result`, `--date` und `--time` den Vorschlag vor `--apply` (Vermerk „berichtigt: …“). Nicht erkannte Berichte trägt der Assistent mit `record`, `--report` und `--date` nach; liegt `--date` vor heute und fehlt `--commit` (oder mit `--backfill`), entsteht der Eintrag wie bei `import` ohne Fingerabdruck und HEAD-Commit mit Vermerk „geprüfte Fassung nicht gespeichert“, der Stand zeigt „unbekannt“ (#344). Fehlende Angaben bestehender Einträge ergänzt `checks.py set <buch> pr-NNN --time HH:MM` (auch `--commit`), ohne Vorhandenes zu überschreiben; `import --apply` ergänzt die Uhrzeit bestehender Einträge zusätzlich aus ihrem Bericht, wenn er eine nennt (#345).
- Veraltet: Weicht der heutige Fingerabdruck eines geprüften Abschnitts vom gespeicherten ab, zeigt der Tag „seit Prüfung geändert“ (`*`). Ohne Fingerabdruck (nachgetragen) gilt „Stand unbekannt“ (`?`).
- Anzeige: je Prüfart der neueste Eintrag, der die Einheit berührt; alle älteren Einträge stehen in Kapitelansicht und Abschnittsformular unter „Frühere Prüfungen“ (#340, Datum, Prüfart, Ergebnis, Bericht). Ein früherer Eintrag, den eine spätere Prüfung derselben Art ersetzt, weil sie alles abdeckt, was er in dieser Einheit prüfte (z. B. Nachprüfung nach einem Befund), trägt „ersetzt durch spätere Prüfung <Zeit> <Zeichen>“ (`CK_SUPERSEDED`, vorangestellt in `CK_NOTE`, Textfassung „(ersetzt durch …)“); der Befund bleibt sichtbar, gilt aber nicht mehr. Deckt die spätere Prüfung nur einen Teil ab, bleibt der Eintrag unmarkiert; Tags an Kapiteln (Projektübersicht), Abschnitten (Kapitelansicht) und im Abschnittsformular, Platzhalter in `templates/ui/BEFUELLUNG.md`. Ein Tag heißt nur „Prüfung gelaufen mit Ergebnis X“; er ist keine Freigabe und ändert keinen Status.
- `scripts/validate_project.py` prüft Schema, eindeutige IDs, bekannten Umfang und vorhandene Berichte.

### Befunde und Hinweisdurchsicht (#367)

- `editorial/<bericht>.yml` (Schema `schemas/findings.schema.json`): Befunde eines Prüfberichts mit `id` (`b-NNN`), `abschnitt` (Abschnitts-ID), `absatz`, `schweregrad` (`gering` … `blockierend`), `art`, `befund`, `richtung`, `alt`, `neu`, `frage`, `status` (`offen`, `erledigt`, `entschieden`). Andere YAML-Dateien unter `editorial/` ohne `befunde` sind keine Befunddateien.
- `editorial/durchsicht-<datum>.yml` bzw. `durchsicht-<datum>-<n>.yml` für eine weitere Durchsicht am selben Tag (#438); `collect` schreibt ohne `--neu` die neueste offene Durchsicht fort (#1608) (Schema `schemas/notes-review.schema.json`, erzeugt mit `scripts/hinweise.py collect`): Kopf `buch`, `fassung`, `erstellt`, `quelle`, `anleitung`; Listen `ohne_autor` und `autorenentscheidung` mit `id` (`e-NNN`), `befund` (Quelle `<datei>#<id>`), `abschnitt` („1.2“), `section_id`, `chapter_id`, `chapter_status`, `datei`, `absatz`, `art`, `grund`, `kontext`, `alt`, `neu`, `entscheidung` (`offen`, `ja`, `nein`, `geändert`), `umgesetzt` (nach `hinweise.py apply`), optional `begruendung` (Begründung des Autors), `weitere_ersetzungen` (weitere `alt`/`neu`-Stellen, von Hand umgesetzt) und `notiz` (Vermerk zur Umsetzung), `antwort` (Antwort des Autors auf `frage`, nie Ersatztext, #675) und `ersatz_bestaetigt` (`neu` ausdrücklich als Fassung bestätigt), weitere eigene Angaben erlaubt, bei Autorenentscheidungen zusätzlich `frage`; im Kopf optional `gesperrt` (Grund der Sperre: kein `apply`/`accept`, #675); `ausgelassen` nennt nicht aufgenommene Befunde mit Grund. Beim Schreiben der Dialogdatei bleiben unveränderte Einträge einschließlich Umbrüchen, Anführungszeichen und Kommentaren erhalten; Kommentare innerhalb eines geänderten Eintrags können entfallen (#717).
- `scripts/validate_project.py` prüft beide gegen ihr Schema, eindeutige IDs und bekannte Abschnitte.

### Checkouts zum Gegenlesen (#572)

`checkouts.yml` im Buch (Schema `schemas/checkouts.schema.json`, `scripts/checkout.py`) hält die Bereiche, die zum Gegenlesen ausgecheckt und gesperrt sind. Je Eintrag: `id` (`GW-` plus vier Zeichen aus `A–Z` ohne `I`, `O` und `2–9`; eindeutig im Buch, auch gegenüber beendeten Einträgen), `status` (`ausgecheckt` | `beendet` | `abgebrochen`), `bereich` (`chapters: [<Kapitel-ID>, …]` oder `book: true`), `gegenleser`, `ausgecheckt_von`, `zeit`, optional `frist` (nie automatisches Entsperren), `commit` (Ausgangsstand), `abschnitte` (Fingerabdruck des Manuskripts je Abschnitt wie in `checks.py`, für die Umgehungserkennung und den späteren Dreifachvergleich in #209), `dateien` (Namen der DOCX und des PDF mit QR-Kennung, `checkout_files.py`; die Dateien liegen als Artifact der Action, nicht im Buch), `zurueckgeholt` (vorzeitig gelöste Kapitel) und `beendet` (`zeit`, `von`, `grund`) und `rueckgaben` (eingecheckte Rückgaben: `ordner`, `art`, `datum`, `befunde`, #573; Ablage `checkouts/<kennung>/rueckgabe-<datum>[-n]/` mit `original.<endung>`, bei Scans `seite-NN.jpg` und `rueckgabe.yml`; die Befunde stehen in `editorial/rueckgabe-<kennung>-<datum>.yml`, Felder `quelle` und `gegenleser` je Befund). Beendete und abgebrochene Einträge bleiben als Verlauf stehen. Die Datei ist optional (rückwärtskompatibel, keine Migration).

### Leser-Feedback (#1073)

`feedback/kapitel-ids.yml` im Buch (Schema `schemas/feedback.schema.json`, `scripts/feedback.py`) ordnet die gedruckten Kapitelkennungen `GWF1-…` zu: `format: gwf1`, `buch` (Kürzel) und `ids` (Kennung → `auflage`, `kapitel` (Nummer beim Anlegen), optional `kapitel_id` (stabile Kapitel-ID; geht bei der Auflösung vor der Nummer) und `erzeugt`). Einträge werden nie gelöscht; eine neue Auflage bekommt neue Kennungen, alte bleiben als Verlauf. Seit #1074 setzt `typesetting.footer.code` (`none`, `qr`, `text`) die Kennung je Kapitel in die Fußzeile; beim Bau werden fehlende Kennungen der Auflage angelegt. Die Datei ist optional (rückwärtskompatibel, keine Migration) und gehört zu den Buchdaten. Format, Prüfziffer, Befehle und Datenschutz: [LESER-FEEDBACK.md](LESER-FEEDBACK.md).

### Feedback aus E-Mails (#657)

`editorial/feedback-eingang.yml` (Schema `schemas/feedback-inbox.schema.json`, `scripts/feedback_mail.py`) merkt verarbeitete Nachrichten: `format: gwfm1`, `messages` (Nachrichten-ID → `verarbeitet`, `leser` und `befunde` = Verweise auf Befunddateien). Die Datei enthält keinen Mailtext und keine Adressen. Befunde liegen in `editorial/feedback-<datum>.yml` im Format `findings`; gleiche Befunde an derselben Stelle tragen `nenner` mit der Zahl der Nennungen. Der daneben erzeugte Bericht `editorial/feedback-<datum>.md` nennt nur Zahlen und Kürzel. Einstellungen und Stapelformat: [FEEDBACK-MAIL.md](FEEDBACK-MAIL.md).

### Eingebrachtes Material (#574)

`quellen/<JJJJ-MM-TT>-<kurzname>/` (`scripts/material.py`, Schema `schemas/material.schema.json`): `original.<endung>` (unverändert, nie überschrieben), `material.yml` mit `art` (`foto` | `foto-vom-foto` | `dokument` | `rueckgabe`), `name`, `datum`, `original`, `minderjaehrige` (Kinder oder Jugendliche zu sehen: nie an externe Dienste), `beschreibung` (nur Sichtbares und Erzähltes), `offen` (offene Fragen), `bearbeitung` (Schritte), `bearbeitet` (`bearbeitet.jpg`), `markiert` (`markiert.jpg` mit Nummern und Legende), `personen` (`nr`, `name`, `rahmen`, `sicher`: `ja` | `vermutlich` | `unbekannt`, `quelle`; nie aus dem Gesicht) und `buch` (vorgemerkt: Kapitel, Bildunterschrift, Rechte, coloriert). `quellen/verzeichnis.md` ist eine erzeugte Tabelle. Die Datei ist optional (rückwärtskompatibel).

### Analyse im Hintergrund (#123)

`scripts/analyze.py` (Action „Analyse im Hintergrund“) legt je Art (`kind`: `characters` Figuren, `summaries` Kurzbeschreibung und Ziel je Abschnitt und Kapitel, `style` Stilprofil, `places` Schauplätze, `timeline` Zeitleiste, `continuity` Widersprüche, `language` Sprache ohne KI, #124; `tension` Spannungs- und Tempokurve, #652; `chronology` Chronologie aus Unterlagen, #364) im Buch-Branch ab: den Lauf `analysis/{kind}/run-{sequence}.md` (Kopf: `id`, `type: analysis`, `kind`, `scope`, `created_at`, `provider`, `model`, `merge_model` (leer bei Arten ohne Zusammenführen), `blocks_analysed`, `blocks_cached`, `suggestions`, `dropped_without_evidence`, `input_tokens`, `output_tokens`, `cost`, `result`), daneben `run-NNN.json` mit den Vorschlägen (`kind`, `scope`, `run`, `created_at`, `items`; bei Figuren im Format von `render_view.py character-suggest` mit `conflicts`, `groups`; bei Kurzbeschreibungen je Eintrag `level` (`chapter` | `section`), `target` (ID), `number`, `title`, `goal`, `short`, `evidence`; beim Stilprofil je Angabe `field`, `value`, `variants` (`{value, where}`), `evidence`, dazu `stats` mit `words`, `sentence_length_avg`, `dialogue_share`; bei Schauplätzen je Ort `name`, `aliases`, `kind`, `short`, `sections`, `evidence` und `groups`; bei der Zeitleiste je Ereignis `n`, `where`, `when`, `what`, `evidence`, dazu `issues` (`kind` `jump` | `contradiction` | `unclear`, `events` = Nummern, `text`); bei Widersprüchen je Eintrag `text` und `facts` (`about`, `fact`, `where`, `quote`, `n`), dazu `facts` = Zahl der verglichenen Tatsachen; bei der Chronologie je Vorschlag `n`, `kind`, `what`, `date` bzw. `from`/`to`, `date_text`, `status`, `characters`, `place`, `age`, `note`, `source`, `evidence` (`where` = Fundort, `quote`), optional `same_as_n` (Nummer des Vorschlags zum selben Ereignis) und `existing` (ID eines gleichen vorhandenen Eintrags; Blöcke `analysis/cache/chronology/src-<fingerprint>.json`); bei Sprache je Hinweis `where`, `kind`, `text`, `quote` (mit LanguageTool geht dessen Sprache, abgeschaltete Regeln und eigene Wörter in den Fingerabdruck ein); bei Spannung je Abschnitt `where`, `words`, `sentences`, `paragraphs`, `sentence_length_avg`, `paragraph_length_avg`, `dialogue_words`, `dialogue_share`, `scene_changes`, `pace`, `first_quote`, `scenes` (je Szene `n`, `goal`, `obstacle`, `conflict`, `mode`, `tension`, `evidence`) und `tension`, dazu `curve` je Kapitel (`chapter`, `title`, `sections`, `words`, `pace`, `tension`, `pace_points`, `tension_points`), die Befunde in `items` (`where`, `kind`, `text`, `quote`); Läufe ohne KI haben `provider` und `model` leer und keine Kosten; Läufe aus einer Chat-Rückgabe, #353, zusätzlich `source: chat` und `request_id` im Kopf und `source`, `chat_return` (Fingerabdruck der Ergebnisdatei) und `request_id` im JSON, `scope` = Kapitelnummer, ohne Zusammenführen), den Zwischenspeicher `analysis/cache/{kind}/<block>.json` (je Abschnitt/Teil ein versionierter Fingerabdruck von Text und Analysekontext sowie die geprüften Angaben) und `analysis/{kind}/applied.yml` (`runs`: übernommene bzw. verworfene Läufe). Kosten je Aufruf in `costs/project.yml` mit `source: action_api`, `run_id` (Figuren `run-NNN`, andere Arten `<art>/run-NNN`), Tokens; sie zählen wie Backend-Kosten zum KI-Budget (#62). Nichts davon kommt ins Buch; übernommen wird nur, was im Chat ausgewählt ist (`analyze.py apply`).

### Ablage

Die Einträge liegen als YAML, eine Datei pro Abschnitt unter `chapters/<kapitel-id>/costs/<abschnitts-id>.yml`; projektweite Kosten, die keinem Abschnitt gehören, in `costs/project.yml`. Kosten für mehrere Abschnitte desselben Kapitels oder nur für das Kapitel (#755) liegen in `chapters/<kapitel-id>/costs/chapter.yml` (Kopf `chapter_id`, gleicher Aufbau; die Kapitelsumme zählt sie zusätzlich zu den Abschnitten). Neue Einträge werden nur angehängt, bestehende nie verändert. Kapitel- und Projektsummen werden nicht gespeichert, sondern beim Anzeigen berechnet.

```yaml
# chapters/ch-01-endlich-eine-erklaerung/costs/sec-01-04-die-uhr.yml
section_id: sec-01-04-die-uhr
entries:
  - activity_id: act-2026-10-31-001
    occurred_at: "2026-10-31T16:45:00+01:00"
    source: backend_api         # backend_api | action_api (Aufruf aus einer Action, #123) | legacy_chat_estimate (vor v0.4, zählt nicht)
    run_id: run-003             # optional: zugehöriger Lauf
    request_id: req_abc123      # optional: Kennung beim Anbieter
    provider: anthropic
    model: claude-sonnet
    activity_type: research
    section_id: sec-01-04-die-uhr
    currency: EUR
    input_tokens: 5200
    output_tokens: 1400
    cost_amount: 0.12
    cost_status: actual         # actual | estimated | manually_entered | unavailable
```

Kosteneinträge schreibt in v0.5 nur das Backend bzw. der Assistent nach einem kostenpflichtigen Backend-Aufruf; für Chat-Läufe entsteht kein Eintrag. Seit #462 schreibt die Action „Recherche“ (`scripts/research.py`) je Lauf einen Eintrag mit `source: action_api`, `activity_type: research`, `run_id` `research/<abschnitt>/run-NNN`, Tokens und der Zahl der Suchanfragen in `other_usage_quantity`; `cost_amount` ist geschätzt aus `ai_providers.services.<id>.price_input_per_mtok`, `price_output_per_mtok` und `price_per_1k_searches` (fehlt der Suchpreis, sagt das die Notiz), ohne Preise `cost_status: unavailable`.

**Anekdoten (#643).** Eigene Erlebnisse liegen im Original unter `anekdoten/<id>.yml` (Buch) bzw. `series/<ser-id>/anekdoten/<id>.yml` (Reihe, Standard-Branch), Schema `schemas/anecdote.schema.json`: `id` (`anek-NNN-<kurztitel>`), `titel`, `kurzfassung`, `text` (unverändert), `personen` (Originalnamen mit Rolle), `ort`, `zeit` (ungenau erlaubt), `themen`, `quelle`, `erfasst_am`, `von`, `eingeplant_fuer` (Abschnitt) und `verwendungen` (`abschnitt`, `buch`, `fassung`: anonymisiert | abgewandelt | original, `wahrheit`: woertlich | frei | anlass, `ersetzungen` Original → im Buch, `einverstaendnis`: `stand` anonymisiert | liegt_vor | nicht_noetig mit `notiz`, `am`). Zustand: frei · eingeplant · verwendet. Nur Eigentümer und Bearbeiter; nie in Leser-Ansichten, Auflagen oder Exporten außer als eingebauter Text. `scripts/anekdoten.py` (`add`, `list`, `show`, `suggest`, `plan`, `use`, `check`).

**Kostenarten (#66).** `cost_status` unterscheidet *tatsächlich* (`actual`, vom Anbieter gemeldet), *geschätzt* (`estimated`, aus Nutzung und Preistabelle), *manuell* (`manually_entered`, z. B. aus einer Rechnung) und *unbekannt* (`unavailable`, Aufruf erfasst, Betrag fehlt; ein Eintrag ohne `cost_amount` gilt immer als unbekannt). `python3 scripts/costs.py <buch> summary [--month JJJJ-MM]` zeigt Anzahl und Summe je Art und Währung; die bekannte Summe nennt ausdrücklich, wie viele Aufrufe ohne Betrag fehlen, und setzt sie nie als 0 an. `costs.py <buch> add --amount … --provider …` trägt einen Betrag als `manually_entered` ein (ohne `--section` in `costs/project.yml`). Gezählt werden nur KI-API-Aufrufe; Chat-Arbeit über ein Abo erzeugt keine Einträge (D08/D25). **Preistabelle und Umrechnung (#66, v1.4).** Schätzungen entstehen ohne Handeingabe je Aufruf: Nutzung (Tokens, Suchanfragen) × Preis aus `providers.yml` → `prices` (je Anbieter und Modell mit `currency`, `input_per_mtok`, `output_per_mtok`, optional `search_per_1k`, `source`, `checked_at`). Hat ein Buch für den Dienst eigene Preise (`price_input_per_mtok` …), gelten sie. Ohne Preis bleibt der Betrag `unavailable`, nie 0. Der Betrag wird mit dem EZB-Referenzkurs des Tages (`scripts/pricing.py`, Datei `eurofxref-daily.xml`, für ältere Tage `eurofxref-hist-90d.xml`) in die Projektwährung (`cost_tracking.project_currency`, Vorgabe EUR) umgerechnet; am Eintrag stehen `original_currency`, `original_amount`, `exchange_rate`, `exchange_rate_date`, `exchange_rate_source: ECB` und `exchange_rate_status: applied`. Ohne Kurs (offline) bleibt der Betrag in der Originalwährung mit `exchange_rate_status: unavailable` und wird in `costs.py summary` als „nicht umgerechnet“ genannt. Preisbasis (`input_unit_price`, `output_unit_price`, `pricing_source`, `pricing_checked_at`) bleibt am Eintrag. Auswertung: `costs.py <buch> summary --by month|provider|activity|chapter|section`, geschätzt, tatsächlich und manuell getrennt. Anbieterabrechnungen werden nicht abgeholt (das bräuchte einen Administrator-Schlüssel); Rechnungen bleiben „tatsächlich“ von Hand.

**Hintergrund-Warteschlange (#476, #480).** Arbeiten, die dauern und kosten, laufen über Aufträge `request-NNN.yml` (Schema `schemas/job.schema.json`, abgearbeitet von `scripts/jobs.py` in der Action „Recherche“). Gemeinsame Felder: `type` (`research`, `analysis`, `colorize`, `import`, `chapter_review`, `agent`, `media`, `excerpt`; fehlt = `research`), `requested_at` (ISO 8601), `requested_by` (`chat`, `web-app`, `workflow_dispatch` oder ein Name), `provider`, `model`, `confirm_low_budget`, `priority` (`true`: vorgezogen, #478), `after` (Pfad eines anderen Auftrags im Buch oder dessen Dateiname im selben Ordner; der Auftrag wartet, bis jener erledigt oder fehlgeschlagen ist); Zustand: `error` und `failed_at` (fehlgeschlagen, läuft nicht erneut), `waiting: budget` (wartet auf Bestätigung, weil das KI-Budget unter der Pausenschwelle liegt; mit `confirm_low_budget: true` läuft er wieder). Weitere Felder sind erlaubt. **Ablage:** Rechercheaufträge am Abschnitt (`<kapitel>/research/<abschnitt>/request-NNN.yml`, `matter/research/<teil>/request-NNN.yml`) mit `section_id` und `question` oben; Arten ohne Abschnitt unter `jobs/request-NNN.yml` mit ihren Feldern unter dem Namen der Art (#479): `analysis` (`kind`, `scope`, `prompt_profile`) und `import` (`step`, `file`, `ops`, `writing_approval`, `by`, `prompt_profile`) auf dem **Buch-Branch**, `colorize` (`folder`, `consent`, `model`, `replace`, `hint`, `minors_exception`) wie die Recherche auf dem **Arbeits-Branch**. Jede der vier Actions („Recherche“, „Analyse im Hintergrund“, „Bild colorieren“, „Manuskript importieren“) legt beim Start im Job `prep` (ohne Concurrency-Gruppe, nie verdrängt) nur den Auftrag an und pusht ihn; der Job `process` arbeitet die Aufträge ihrer Art in der für alle vier gemeinsamen Gruppe `jobs-<buch>` ab. Start ohne Eingaben (Recherche ohne `section`, Analyse ohne `kind`, Colorieren ohne `folder`, Import mit `step: queue`) arbeitet nur ab. Import-Schritte ohne KI (`convert`, `edit`, `apply`) prüfen kein Budget. Commits je Ergebnis mit `GhostWriter-Aktion: research.web` bzw. `analysis.start`, `image.colorize`, `import.<schritt>`. **Reihenfolge (#478):** nach festen Regeln, die KI sortiert nicht um: 1. Vorrang (`priority: true`), 2. Abhängigkeit (`after`: der Auftrag steht hinter seinem Ziel und läuft erst, wenn dieses erledigt oder fehlgeschlagen ist; wartet das Ziel auf Bestätigung, wartet er mit; Ringe werden ignoriert und gemeldet, ein nicht mehr vorhandenes Ziel gilt als erledigt), 3. Buchreihenfolge (Kapitel, Abschnitt; Vor- und Nachspann danach), 4. `requested_at`, dann Pfad. Nach jedem Auftrag wird neu geordnet, ein erledigter Auftrag gibt abhängige im selben Lauf frei. `jobs.py prioritize --request <auftrag>` (vorziehen) und `cancel --request <auftrag>` (entfernen) gehen nur bei wartenden Aufträgen; ein schon laufender Auftrag lässt sich so nicht stoppen. **Abarbeitung:** ein Lauf je Buch (Concurrency-Gruppe aus dem Buchnamen, für Buch- und Arbeits-Branch gleich); je Auftrag Budget prüfen, ausführen, committen und auf den Arbeits-Branch hochladen; ein Fehler stoppt die übrigen nicht; höchstens 5 Aufträge je Lauf (`timeout-minutes: 30`), danach startet sich der Lauf selbst neu. Ein Start von Hand mit `section` legt nur einen Auftrag an; ohne `section` arbeitet er die Warteschlange ab. `python3 scripts/jobs.py <buch> list` zeigt die Aufträge mit Zustand. Der Anbieter eines Auftrags (`provider`) gilt; die Action stellt dafür die Schlüssel aller eingestellten Anbieter bereit (`GHOSTWRITER_RESEARCH_KEY_<ANBIETER>`).

**Rundumprüfung als Auftrag (#531).** `type: chapter_review` liegt unter `jobs/request-NNN.yml` mit `chapter_review: {chapters: [<kapitel-id|nummer>…] | all}`. Die Action führt nur Prüfungen ohne KI aus und schreibt das Ergebnis in den Auftrag: `handover: {prepared_at, commit, chapters: [{id, number, title, ready, issues, sections, sections_approved, stale, chapter_approved, language_run, ai_steps}], note}`. Mit `handover` hat der Auftrag den Zustand `handover` (wartet auf die KI-Teile im Chat): kein Budget, nicht erneut abgearbeitet, in `report` gemeldet. `jobs.py … complete --request …` entfernt ihn, wenn der Assistent die KI-Teile erledigt hat.

**Auftrag für die Sitzung (#65).** `type: agent` liegt unter `jobs/request-NNN.yml` mit `agent: {task, kind (review | analysis | draft), criteria (Liste), scope?}`. Wie bei der Rundumprüfung führt die Action nichts aus: Sind die Startbedingungen erfüllt, bekommt der Auftrag `handover` (Zustand `handover`, kostenlos); die Sitzung arbeitet ihn beim nächsten Einstieg ab und entfernt ihn mit `jobs.py … complete`.

**Medien-Auftrag (#701).** `type: media` liegt unter `jobs/request-NNN.yml` mit `media: {model, prompt, input?, seed?, params?, output?, confirm, price_usd?, chapter?, section?, sections?}` und gehört auf den Arbeits-Branch. `confirm: true` ist die ausdrückliche Bestätigung der Kosten (Pflicht). Nach dem Senden steht `submitted: {request_id, at, status_url?, response_url?}` im Auftrag (die Adressen nennt fal in der Antwort und müssen auf `https://queue.fal.run` zeigen; fehlen sie, werden sie aus `request_id` gebaut); so wird nie ein zweites Mal gesendet. Das Ergebnis liegt unter `media/<auftrag>/` (oder `media.output`) mit `media.yml`, die Kosten als Eintrag `provider: fal` auf der kleinsten Ebene, die den ganzen Auftrag umfasst (#755): ein Abschnitt (`section` oder eine Liste `sections` mit einer ID) → Abschnittsdatei `chapters/<kapitel>/costs/<abschnitt>.yml`; mehrere Abschnitte desselben Kapitels oder nur `chapter` → `chapters/<kapitel>/costs/chapter.yml`; mehrere Kapitel oder ohne Zuordnung (z. B. Buch-Teaser) → `costs/project.yml`. Kein Aufteilen; bestehende Einträge werden nicht umgebucht. Unbekannte oder nicht zusammenpassende `chapter`/`section` werden beim Einreihen und vor dem Senden abgelehnt, es entsteht kein Eintrag; das Monatsbudget bleibt unverändert, weil `limits.py` alle Kostendateien zählt. `media.input` wird vor dem Einreihen und unmittelbar vor dem Senden vollständig dekodiert; beschädigte oder abgeschnittene Bilder werden ohne Anbieteraufruf abgelehnt. Nach einem endgültigen Ergebnis-HTTP-4xx (außer 408, 409, 425 und 429) wird `submitted` entfernt und die alte Kennung in `previous_request` festgehalten, damit „Erneut versuchen“ neu sendet. Meldet fal einen abgeschlossenen Auftrag mit `error`/`error_type`, zählt das wie ein endgültiger 4xx (HTTP 422 intern). Fehlt `model`, gilt `model_defaults.fal.media` aus `providers.yml`; fehlt `price_usd`, gilt der Preis aus `prices.fal` (`per_output` bzw. `per_output_by`). Bei Zeitüberschreitung, 5xx und den ausgenommenen Statuscodes bleibt `submitted` erhalten, damit kein zweiter kostenpflichtiger Auftrag entsteht.

**Auszug als Teil-Auflage (#713).** Ein Auftrag `type: excerpt` liegt unter `jobs/request-NNN.yml` und trägt seinen Inhalt unter `excerpt`: `title`, optional `subtitle` und `author`, `sources` (je Eintrag `book` = Buchordner mit `ghostwriter.yml` oder Buch-Branch der Bibliothek und `units` = Kapitel `ch-…`/Nummer, Abschnitt `sec-…`/`2.1` oder Unterabschnitt `sec-…#anker`), `order` (`given` = angegeben, Vorgabe; `book` = Buchreihenfolge), `formats` (`pdf`, `pdf_print`, `booklet`, `epub`, `docx`) und `page_size` (auch `a6`); `extras` nimmt Angaben der Plugins auf, etwa `guide: {gpx: true, map: true}`. `python3 scripts/build_edition.py <bibliothek> --excerpt jobs/request-NNN.yml` baut den Auszug, `--check` prüft nur die Auswahl. Nur freigegebene Abschnitte kommen hinein; andere werden genannt und weggelassen. Pflichtangaben (Herkunft je Buch, Stand, KI-Hinweis, kurzes Impressum) stehen im Auszug. Das Ergebnis liegt unter `editions/auszuege/<datum>-<kurzname>/` mit `excerpt.yml`; es zählt nie als Auflage des Buchs, ändert `current_edition` nicht und erzeugt keinen Auflagen-Tag.

**Recherche mit Internet (#462).** Ein Auftrag aus der Claude-Web-App liegt als `<kapitel>/research/<abschnitt>/request-NNN.yml` auf dem Arbeits-Branch (`section_id`, `requested_at`, `requested_by`, `provider` zur Anzeige, optional `question`, `model`, `confirm_low_budget`) und startet die Action (Hintergrund-Warteschlange, oben). Erfolg löscht den Auftrag und ältere fehlgeschlagene Aufträge des Abschnitts; ein Fehler bleibt mit `error` und `failed_at` im Auftrag stehen und wird nicht wiederholt. Der Lauf `run-NNN.md` hat den Kopf aus `templates/research-run.md`, dazu `web_research: true`, `searches`, `sources` (Zahl), `input_tokens`, `output_tokens`, `cost` und gegebenenfalls `request`; der Abschnitt `## Quellen` kommt nur aus den Belegen der Websuche (je Quelle eine Zeile mit verlinktem Titel und „abgerufen am JJJJ-MM-TT“). Ein Abschnitt im Stand `planned` geht auf `research`. v1.0 ergänzt nach Möglichkeit automatischen Provider-Import, Preisberechnung, Währungsumrechnung und Budgetwarnungen.

**Fundliste (#836).** Ist für `research` kein Dienst mit API zugeteilt, aber `tavily` in `ai_providers.research.search_tools` eingetragen, schreibt dieselbe Action statt eines KI-Laufs eine Fundliste: `run-NNN.md` mit `mode: search_only`, `status: handover` (statt `completed`), `provider: tavily`, `model: ""`, `searches: 1`, `sources` (Zahl der Treffer), `input_tokens` und `output_tokens` 0, `cost` (nur mit `price_per_1k_searches` des Dienstes, sonst `null`), `keyless: true` bei einer Suche ohne Schlüssel und `request`. Unter `## Quellen` steht je Treffer eine Zeile mit verlinktem Titel und „abgerufen am JJJJ-MM-TT“ wie bei den KI-Läufen (bei bekanntem Datum zusätzlich „(veröffentlicht …)“) und dem Auszug als Zitatzeile darunter; `## Fragestellung und Suchumfang` nennt die Suchanfrage, `## Rechercheergebnisse` hält fest, dass noch nicht zusammengefasst ist. Der Auftrag bleibt als `request-NNN.yml` liegen und trägt `handover` (`mode: search_only`, `run`, `sources`, `prepared_at`, `note`; Zustand „Übergabe“). Die Sitzung füllt die Abschnitte der Laufdatei, setzt `status: completed` und löscht den Auftrag mit `jobs.py . complete`. Eine Fundliste mit `status: handover` zählt nicht als Vorwissen und nicht als „fertig“. Der Kosteneintrag hat `provider: tavily`, `model: ""`, Tokens 0 und die Suche in `other_usage_quantity`; der Abschnitt geht wie bei jeder Recherche von `planned` auf `research`.



## Sitzungssicherungen

`conversations/<session-id>/session.json` ordnet eine Session ihrem Projekt, ursprünglichen Zielbranch und Ausgangscommit zu; `last_saved` (`at` in UTC, `origin` mit den freiwilligen Angaben `device`, `os`, `client`, `client_version`) beschreibt die zuletzt tatsächlich gespeicherte Fassung (#237). Je Thema (`conversation`, `decisions`, `research`, `brainstorming`, `drafts`, `planning`, `section_dialogue`) liegen `latest.json` und unveränderliche `<sha256>.json`-Snapshots vor. Sichtbare Gesprächsbeiträge, Quellen, Entscheidungen, Entwürfe und Lücken bleiben erhalten; keine internen Anweisungen oder Secret-Werte. Diese Daten sind eigene Projektdateien, kein Manuskript und keine Freigabe. Ein Sicherungsbranch `ghostwriter/chat/<session-id>` und ein gemeinsamer PR bündeln die Themen-Commits; keine automatische Übernahme. Befehle und Reparaturablauf stehen in [Session-Sicherung](SESSION-SICHERUNG.md).

Antwortschritte liegen als unveränderliche Nachträge unter `conversations/<session-id>/answers/<folge>.json`: `payload` enthält nur Frage, Originalantwort, Ergebnis und offene Punkte im üblichen Sicherungsformat, `review` den belegten Fragenstand mit `answer_message_id`. Das zusätzliche Thema `section_answer` enthält den kanonischen Fragenstand als JSON-Text. `Session laden` führt Vollstand und Nachträge zusammen; gleiche Nachrichtenkennungen mit anderem Inhalt sind unzulässig. Vollsicherungen vermerken einbezogene Dateinamen in `session.json.snapshot_answers`, damit ältere Nachträge aktuelle Themen nicht überschreiben. Frühere Dateien bleiben erhalten. Keine Änderung von Buchschema oder Datenversion.

## Dauerhafter Buchkontext

`context/book.md` enthält die Buchzusammenfassung; `context/<chapter-id>.md` die jeweilige Kapitelzusammenfassung. Frontmatter: `source_commit` (vollständiger Commit-SHA des gelesenen Quellstands) und `source_digest` (SHA-256 aus dem Kontextplan). Inhalt, Aktualitätsprüfung und Startregel stehen in [CONTEXT.md](CONTEXT.md). Diese abgeleiteten Dateien ersetzen weder Manuskript noch Freigaben. Die feste Grenze von 15.000 Wörtern ist bis einschließlich v1.0 keine Projekteinstellung; Konfiguration folgt erst ab v1.1.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
