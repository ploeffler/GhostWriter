# Dokumentation pflegen und veröffentlichen

## Gemeinsame Quelle und Verantwortung

`docs/` ist die gemeinsame Inhaltsquelle der Programmdokumentation. Die zentrale Website wird daraus erzeugt. Es gibt keine zweite, unabhängig gepflegte Wiki-Fassung und keinen automatischen Upload in ein Wiki. Falls ein Wiki als Einstieg verwendet wird, verweist es auf dieselbe Dokumentation; eine Einrichtung oder Änderung des GitHub-Wikis ist nicht Teil dieses Auftrags.

Programmdokumentation wird ausschließlich beim Release erstellt oder aktualisiert. Normale Entwicklungsaufträge enthalten keine Dokuüberarbeitung. Im PR kurz festhalten, welche Dokuänderungen für das nächste Release nötig sind; diese Angaben dienen beim Release als Arbeitsliste. Bestehende Doku nicht allein wegen dieser Regel zurücksetzen. Deutsche und englische Fassungen, Beispiele, Grafiken, Navigation und Verweise gemeinsam nachziehen. Neue oder geänderte Seitenpaare in `docs/site.json` eintragen. Geplante Funktionen ausdrücklich kennzeichnen; keine Freigabe oder Unterstützung aus einem grünen Test ableiten.

Beim Release prüft der Änderungsautor die fachliche Übereinstimmung mit dem tatsächlichen Programm: Voraussetzungen, Befehle, Zustände, Freigaben, Schreibwirkungen, Grenzen und Fehlermeldungen anhand von Implementierung und passenden Tests abgleichen. Im PR betroffene Quellen, geprüfte Abläufe, Ergebnis und verbleibende Lücken nennen. Der Review prüft diese Angaben; ungeprüfte Inhalte oder fehlende Übersetzungen verhindern die Dokumentationsabnahme. Automatische Links ersetzen diese fachliche Prüfung nicht.

## Lokal aufbauen und ansehen

Abhängigkeiten einmal in einer lokalen Python-Umgebung installieren:

```sh
python3 -m venv .venv-docs
.venv-docs/bin/pip install -r scripts/docsite/requirements.txt
.venv-docs/bin/python scripts/build_docs_site.py
.venv-docs/bin/python scripts/package_docs_site.py
.venv-docs/bin/python -m http.server 8000 --bind 127.0.0.1 --directory build/pages
```

Die lokale Vorschau liegt unter `http://127.0.0.1:8000/documentation/de/index.html` bzw. `/documentation/en/index.html`. Mit Strg+C beenden. Die Suche lädt ihren Index lokal über HTTP, nicht über `file://`. Die Website benötigt keinen Suchdienst, keine Analysewerkzeuge und keine externen Schriftarten. Ohne JavaScript bleiben alle Anleitungen und die Navigation nutzbar.

`build/documentation/` enthält nur die erzeugte Programmdokumentation. `build/pages/` enthält zusätzlich die bereits freigegebenen öffentlichen Beispielseiten aus `website/`; es kopiert keine privaten Beispielquellen. Die neue Dokumentation verlinkt diese vorhandenen Seiten. Nur im erzeugten Paket erhalten die zwei Übersichtsseiten zusätzlich einen Dokumentationslink. `website/` wird nicht verändert. Die Ausgabe ist kein eigenständig zu pflegender Inhalt und bleibt von Git ausgeschlossen.

## Öffentliche Inhaltsgrenze

Interne Notizen, die nicht ins öffentliche Handbuch gehören, stehen in `docs/` und werden in `docs/site.json` unter `repository_links` geführt. Für die OpenHands-API sind das [`openhands-api-notes.md`](openhands-api-notes.md) und [`openhands-api-notes.en.md`](openhands-api-notes.en.md); sie sind kein Handbuch für fremde Projekte.

`docs/site.json` wählt jede Handbuchquelle und ihr Sprachpaar ausdrücklich aus. Es gibt kein rekursives Kopieren aller `docs/`-Inhalte. Nur tatsächlich referenzierte Abbildungen unter `docs/bilder/` werden übernommen. Technische Repository-Verweise sind gesondert aufgelistet und sichtbar als solche mit Sprache markiert. Interne Planungs-/Prüfverweise werden nicht öffentlich verlinkt; unbekannte relative Ziele brechen den Aufbau ab, bis sie fachlich klassifiziert wurden.

Planungsnotizen, Arbeitsaufträge, Testberichte, Buchtexte und Gesprächssicherungen gehören nicht in den öffentlichen Website-Aufbau oder Suchindex. Die vorhandenen bewusst veröffentlichten „So einfach“-Beispiele werden unverändert wiederverwendet; ihre privaten Quellen werden nicht erneut eingelesen. Beim Ändern der Auswahl öffentliche Eignung jeder Quelle und Abbildung prüfen. Ein erneuter Aufbau entfernt veraltete erzeugte Seiten und Assets.

## Erforderliche Prüfungen vor Upload und Release

```sh
python3 scripts/check_docs.py
python3 scripts/build_docs_site.py
python3 scripts/build_docs_site.py --check
python3 scripts/package_docs_site.py
python3 -m unittest discover -s tests -p 'test_*.py'
git diff --check
```

Mit verfügbarer passender UI-Kopie zusätzlich `python3 scripts/check_docs.py --ui <ordner>` ausführen. Die normale Projektprüfung baut die Website ohne Veröffentlichungsrechte. Die Tests prüfen Inhaltsgrenzen, Sprachpaare, lokale Links und Anker, Fußzeile, Versionsanzeige, Suchindex, echte Suchlogik (mit Node) und die manuelle Veröffentlichungsschranke.

**Testauswahl im Pull Request (#439):** Die Prüfung `validate` führt bei einem Pull Request nur die Tests aus, die zu den geänderten Dateien passen (`scripts/select_tests.py`). Reine Doku- und Datenänderungen (`docs/`, `assets/`, `*.md` in der Wurzel, `providers.yml`) lösen nur die Doku-Prüfung `test_check_docs` aus, nie die volle Suite (#439): Die Doku prüft `check_docs`, das in `validate` ohnehin immer läuft, dazu der Website-Aufbau. Vorher löste jede Doku-Änderung die Tests aus, die irgendwo `docs/` nennen – das waren fast alle. Ein geändertes Skript löst die Tests aus, die es oder ein Skript, das es importiert, verwenden. Ein geänderter Test läuft selbst. Vorlagen unter `templates/` und einzelne Workflows unter `.github/workflows/` lösen die Tests aus, die den Pfad als Zeichenkette im Code nennen oder den Ordner als Ganzes durchlaufen, dazu die Tests der Skripte, die das tun (#485); eine Erwähnung in Hilfetexten oder Kommentaren zählt nicht. Nennt niemand die Datei, läuft alles. Dateien unter `apps/` (Web-App, gemeinsamer App-Code) lösen die Tests aus, die `apps/` lesen oder bauen (`test_app_build`, `test_app_web` mit allen Node-Tests unter `apps/web/tests/*.test.cjs`, `test_team` u. a.). Ein Abgleich der allgemeinen Skills (`.claude/skills/<name>/SKILL.md`, `ghostwriter-skills.yml`) löst die Tests aus, die Skills oder die Quellenangabe lesen, dazu die Doku-Prüfung (#567); übrige Dateien unter `.claude/` lösen die volle Suite aus. Die Satzpakete (TeX, pandoc) werden nur installiert, wenn ein ausgewählter Test sie braucht. Die volle Suite läuft im Zweifel: bei `workflow.yml`, Manifest, übrigen Dateien unter `.github/`, Schemas, Starter, Testdaten, gelöschten oder umbenannten Dateien, Skripten ohne zugeordneten Test und wenn mehr als 60 % der Tests betroffen wären. **Volle Suite nur gezielt (#833, Entscheidung Peter 29.11.2026):** Sie läuft immer im Pull Request von einem `release/*`-Branch (Pflicht vor dem Veröffentlichen) und bei einem Handstart von `validate` (`workflow_dispatch`); es gibt keinen nächtlichen Lauf. Alle übrigen Pull Requests und die Pushes auf den Standard-Branch laufen mit der Auswahl (`select_tests.py --git-diff <vorher> <nachher>` für den Push); der Rückfall auf die volle Suite im Zweifel bleibt. Ein Fehler außerhalb der Auswahl fällt damit unter Umständen erst im Release-PR auf. Auf dem Standard-Branch läuft bei einem Rückfall `full` die volle Suite nur, wenn der Stand nicht schon im Pull Request vollständig und grün geprüft wurde (#485): Der PR-Lauf hinterlegt dann den geprüften Baum als Artefakt `validate-full-<tree>`, und hat der Merge-Commit genau diesen Baum, prüft der Lauf auf dem Standard-Branch nur Schema, Doku und Website. Hat sich der Standard-Branch zwischen PR-Lauf und Merge bewegt, gilt wieder die Auswahl aus den Dateien des Pushs. Auch auf dem Standard-Branch bricht ein neuer Push den älteren Lauf ab. Änderungspakete deshalb klein und thematisch schneiden: Doku getrennt von Programmänderungen, breite Dateien wie `START.md` nur dort ändern, wo es nötig ist. `validate` startet die Tests über `scripts/run_tests.py`: jedes Testmodul in einem eigenen Prozess, so viele gleichzeitig wie der Runner Kerne hat, Module mit Satz zuerst; am Ende stehen die langsamsten Module (#485). Lokal laufen nur die gezielten Tests der geänderten Bereiche, die volle Suite nur im Notfall (`python3 scripts/run_tests.py` ist dieselbe Suite, parallel; `verify.py --tests`); `python3 scripts/select_tests.py --files <liste>` zeigt die Auswahl. Die Abhängigkeiten der Tests stehen in `requirements-dev.txt` (Python 3.12, Satzpakete wie in `validate.yml`); eine Änderung daran löst die volle Suite aus (#856).

Vor der **öffentlichen Freigabe** beide Sprachen gerendert ansehen: Desktop und schmale Ansicht, Tastatur und Fokus, lange Tabellen, Ablaufgrafiken, Suchtreffer/Leersuche/kein Treffer, Sprachwechsel und Beispiele. Browserprüfung nur mit der im Arbeitskontext erforderlichen ausdrücklichen Freigabe. Fehlt sie, diese Abnahme offen lassen; Strukturprüfungen sind kein Ersatz für die Sichtprüfung.

## Prüfbericht vor dem Pull Request

`scripts/verify.py` (#390) führt die festen Schritte nacheinander aus und bricht beim ersten harten Fehler ab: `check_docs.py` (mit `--ui <ordner>`, wenn angegeben), Website aufbauen und prüfen, `library.py check-program`, Secret-Suche in den hinzugefügten Zeilen gegenüber `origin/main` und `git diff --check`. Die Tests gehören nicht mehr zum Standard: Sie laufen auf GitHub in `validate`, lokal genügen die gezielten Tests der geänderten Bereiche; die volle Suite lokal nur mit `--tests` (ca. 15 Minuten). Mit `--tests` und mit `scripts/run_tests.py` nennt der Bericht am Ende die übersprungenen Tests mit Grund (fehlendes Programm oder Paket); die Pakete stehen in `requirements-dev.txt` (#856). Der Bericht führt „Tests“ dann als ausdrücklich ausgelassen. Die Secret-Suche nennt nur Muster und Fundstelle, nie den Wert. Geprüft wird der committete Stand; vor dem Aufruf also committen.

```sh
python3 scripts/verify.py --ui ../ghostwriter-ui --out /tmp/pruefbericht.md
python3 scripts/verify.py --tests   # nur im Notfall: zusätzlich die volle Suite lokal
python3 scripts/verify.py --abnahme geprüft --abnahme-beleg "chillyconcane/YAWA, 0.7.0, Umschlag gebaut"
```

Der Bericht zeigt je Schritt „bestanden“, „nicht bestanden“, „übersprungen“ oder „nicht ausgeführt“, das Gesamturteil „bereit für PR“ oder „nicht bereit“ und kommt so in die PR-Beschreibung. Eigene Zeile **Abnahme im Buch** (`geprüft`, `fehlgeschlagen`, `nicht durchgeführt`, `entfällt`) mit Bibliothek, Programmversion und Beleg: Grüne Tests, Merge oder Release beweisen nicht, dass eine Änderung in einer Bibliothek funktioniert. Fremde Bibliotheken nur mit Freigabe prüfen. Darunter steht der nächste erlaubte Schritt; Prüfen, Mergen und Veröffentlichen bleiben getrennt.

Vor jedem PR bleibt die Durchsicht des Diffs (ungewollte Änderungen, Fehlerbehandlung, Randfälle) und ein kurzer Hinweis auf nötige Dokuänderungen beim nächsten Release. Bestehende Doku weiterhin automatisch prüfen und die Website lokal bauen; diese Prüfungen verlangen keine neuen Anleitungstexte.

Nur beim Release gilt zusätzlich diese Doku-Checkliste:

- Betroffene Anleitungen in `docs/` auf Deutsch und Englisch nachgezogen
- Alle genannten Pfade existieren, Beispielbefehle laufen
- Links funktionieren, keine veralteten Verweise
- Planungen sind gekennzeichnet

Doku, die nicht zur Wirklichkeit passt, ist schlimmer als keine.

## Regeln für Code-Sitzungen

Ablaufdatum und Rollenregister: Jede Code-Sitzung gilt als flüchtig ([#1410](https://github.com/ploeffler/GhostWriter/issues/1410)). Ablaufgründe, Schwellen, Übergabe mit `Weiter:` und das Rollenregister stehen in [Sitzungsstart](SITZUNGSSTART.md#ablaufdatum-des-gesprächsankers-und-rollenregister-1410), nicht in einer zweiten Vorlage.

Diese Regeln gelten für Programmarbeit im Hauptrepository `ploeffler/GhostWriter`. Sie ergänzen `AGENTS.md` und `CLAUDE.md`; deren Programmausnahme gilt vor dem Buch-Einstieg in `START.md`: keinen Wiedereinstieg, kein Buchprofil und keine Buch-Widgets für eine Programmaufgabe laden. Buchinhalte, Buch-Branches, Auflagen-Tags und `assistant.yml` gehören nicht in diesen Arbeitsbereich.

Die Sitzung handelt als Code-Sitzung (GW-CODE oder GW-AGENT, siehe [Rollen](#planung-umsetzungsvorlagen-und-allgemeine-skills)): klare Aufträge ohne Rückfrage umsetzen, offene Einzelheiten mit einer naheliegenden Lösung entscheiden und diese im PR als „Entscheidung“ nennen. Nur bei teurem, mehrdeutigem Umfang nachfragen. Meilensteine, Roadmap und Umsetzungsvorlagen sind Planung und werden nicht eigenständig geändert; offene Planungsfragen kommen als Kommentar ins Issue.

**Aufwandsstufe (Effort, #1075):** GW-PLAN trägt je Q- bzw. A-Zeile die empfohlene Stufe (gering, mittel, hoch) mit kurzer Begründung ein. Standard ist gering, höchstens mittel; hoch nur auf ausdrückliches Wort von Peter, für diese eine Aufgabe. Die Code-Sitzung arbeitet mit der eingetragenen Stufe und hebt sie nicht selbst an. Zeigt sich eine unklare Ursache oder eine versteckte Wechselwirkung, meldet sie das in der Übergabe und fragt Peter. Die Stufe steht in der Übergabe neben dem Verbrauch.

**Feinplanung vor dem Coden (#1077):** Bevor für ein neues Release gecodet wird, sieht sich die Planung (GW-PLAN, bei Queue-Aufträgen auch GW-AGENT) die Feinplanung nochmals an und prüft, dass offene Fehler und Fixes einem Release zugeordnet sind, so früh wie möglich. Zurückstellen auf ein späteres Release ist nur in Ordnung, wenn Warten inhaltlich Sinn macht; die Begründung steht kurz bei der Zeile bzw. im Issue. Erst danach startet die Umsetzung.

**Gezielter Einstieg (#1079):** Code-Sitzungen lesen nicht das ganze Projekt ein. Sie lesen diese Regeln, ihre Q- bzw. A-Zeile samt Issue und gezielt die betroffenen Dateien und suchen nur, was sie für den Auftrag brauchen. Die Übergabe der Planung nennt dafür die Q-Zeile, die betroffenen Dateien und die Aufwandsstufe; fehlt eines davon, fragt die Sitzung einmal nach, statt das Projekt zu durchsuchen.

**Kurzvorlage für Aufträge und Übergaben (#1081):** Aufträge an Coder-Threads und die Antworten der Threads sind kurz und haben feste Felder, ohne Hintergrund und ohne Wiederholung dessen, was in Q-Zeile und Issue steht.

- **Auftrag** (höchstens 6 Zeilen, rund 600 Zeichen): `Q<Nr> · #<Issue>`, `Ziel:` ein Satz, `Dateien:` betroffene Dateien bzw. Bereich, `Stufe:` gering oder mittel (hoch nur auf Peters Wort), bei Bedarf `Nicht gleichzeitig mit:` Q-Nummern.
- **Übergabe bzw. Antwort** (höchstens 6 Zeilen, rund 500 Zeichen): `Q<Nr>: fertig` oder `blockiert`, `PR:` Link, `Prüfung:` Ergebnis in einem Satz, `Verbrauch/Stufe:` Werte oder „nicht verfügbar“ und verwendete Stufe, `Offen:` nur wenn etwas offen ist. Ausführliche Messwerte und Begründungen stehen im Issue, nicht in der Antwort.
- Was nicht in die Vorlage passt, steht im Issue; der Auftrag verweist darauf. Fehlt ein Pflichtfeld, fragt die Sitzung einmal nach (siehe Gezielter Einstieg).
- **Antworten der Threads an den Koordinator (#1083):** höchstens 3 bis 6 Zeilen mit Ergebnis, PR-Link, Prüfung und, falls nötig, einer offenen Frage. Keine Wiederholung des Auftrags, keine Prozessbeschreibung, keine Fußnoten; Details nur auf Nachfrage. Das spart Ausgabe-Tokens.

### Merge-Wächter (#1205)

`.github/workflows/merge-watch.yml` übernimmt grüne PRs bei Ereignissen: nach jeder abgeschlossenen Prüfung `Projektdateien prüfen` (`workflow_run`), bei Label-Ereignissen (`issues`, weil `pull_request_target` hier mit `startup_failure` endet) und auf Zuruf (`workflow_dispatch`, Eingabe `dry_run`). Zeitpläne werden nicht verwendet, weil sie in diesem Repository nicht zuverlässig feuern (#1205). Er mergt PRs, die kein Entwurf sind, gegen `main` gehen, am aktuellen Kopf `validate` grün haben (`library` nur, wenn sie läuft), weder `braucht-entscheidung` noch einen offenen Änderungswunsch tragen und deren Kopf-Commit mindestens fünf Minuten ruht. Das Label `merge-bereit` setzt er dafür selbst; ausdrücklich gesetzt bleibt es der einzige Weg für `release/*`-PRs, die er nie von selbst übernimmt. Die Dauerfreigabe ist **versionsgebunden** und gehört in den Auftrag von GW-CODEBOSS an GW-MERGE, im Wortlaut „Dauerfreigabe auto-merge bis vX.Y.Z“. Auto-Merge gilt nur, solange die Programmversion die Grenze `AUTO_MERGE_BIS` (derzeit 1.9.20) nicht überschreitet. Nach dem Erreichen dieser Release endet sie: Für weitere Merges braucht es denselben Wortlaut in einem neuen Auftrag, sonst mergt der Wächter nur noch ausdrücklich gelabelte PRs. Je Lauf höchstens ein Merge, immer als Merge-Commit; danach räumt er die `in-arbeit:*`-Labels ab und schreibt eine Zeile ins Queue-Issue [#806](https://github.com/ploeffler/GhostWriter/issues/806). Entwürfe, `release/*` und Releases fasst er nie an; bei Konflikt oder unbekanntem Zustand mergt er nicht, sondern meldet. Das Label setzen GW-CODE, GW-CODE-2 und GW-AGENT nach grüner Prüfung, GW-CODEBOSS nach Freigabe; Peter kann es ebenfalls setzen. Prüfung: `python -m unittest tests.test_merge_watch`.

### Queue-Watch (#1349)

`.github/workflows/queue-watch.yml` stellt neue Ereignisse nur den gemeinten Rollen und Clients zu, mit dem kompakten passenden Abschnitt statt des ganzen Strangs. Auslöser sind `issues` (`opened`, `labeled`, `edited`), `issue_comment` (`created`), `pull_request_review` (`submitted`) und `workflow_run` (`completed`); `workflow_dispatch` mit `dry_run` plant nur. Zeitpläne gibt es auch hier nicht (#1205).

Geroutet wird ausschließlich über `an:`-Labels; ein Rollenname im Text allein löst keine Zustellung an eine andere Rolle aus (Entscheidung Peter, 15.12.2026).

| Labels | Zustellung |
|---|---|
| `an:GW-CODE` + `an:claude` | nur GW-CODE auf Claude |
| nur `an:GW-CODE` | Rolle GW-CODE, alle Clients |
| nur `an:claude` | alle Rollen auf Claude |
| `an:alle` | alle Rollen, je Rolle eine Zustellung |
| kein `an:`-Label | keine Zustellung |

`an:alle` setzt nur GW-CODEBOSS; der erlaubte GitHub-Login steht in der Repository-Variable `CODEBOSS_LOGIN` (Rückfall im Skript). `an:alle` von anderen wird ignoriert und im Lauf protokolliert. Zugestellt wird je Empfänger genau ein Kommentar im Quell-Issue mit dem Marker `<!-- gw-queue-watch: <event-id>:<rolle>:<client> -->` und nur dem Abschnitt `## Auftrag`, `## Übergabe`, `## Prüfbericht` oder `## Blockiert` (ohne Überschrift der erste Absatz, gekürzt). Bot-Kommentare, eigene Marker und bereits zugestellte Ereignisse (je Ereignis-ID und Rolle) lösen nichts aus; `#806`/`#847` bekommen nur einen Verweis, keine Kopie. Kein Merge, kein Release, kein direkter Claude-/GPT-Kanal: GW-CODEBOSS bleibt der Verteiler. Prüfung: `python -m unittest tests.test_queue_watch`.

### Auftrag übernehmen und Branch vorbereiten

- Pro Auftrag einen eigenen Branch und Pull Request anlegen. Vorher offene PRs und Branches zur Issue-Nummer prüfen und den Dateivergleich mit laufenden Arbeiten beachten. `auto-ok`-Issues nicht bearbeiten.
- Vom aktuellen `main` abzweigen; Branch-Namen beginnen mit `fix/`, `feat/`, `chore/` oder `docs/`. Baut der Auftrag auf einem offenen PR auf, von dessen Branch abzweigen und im PR „Baut auf #N auf“ nennen.
- Commits mit dem Git-Benutzer `ploeffler` erstellen. Nach einem Merge den Arbeitsbranch nicht durch ein Zurückziehen von `main` aktualisieren; Branches nicht löschen, sondern die Liste Peter zur Bereinigung nennen.
- Coding-Queue-Aufträge in [#806](https://github.com/ploeffler/GhostWriter/issues/806) mit den Labels `in-arbeit:code` und dem Rollen-Label (`in-arbeit:gw-code`, `in-arbeit:gw-code-2` bzw. `in-arbeit:gw-agent`) und Kommentar „Übernahme Qn“ (Rolle, Branch, Dateien) eintragen. Nach dem Merge beide Labels gemeinsam entfernen und die eigene Tabellenzeile mit PR und Übergabe aktualisieren. Übergaben enthalten Branch, PR, den Prüfbericht, den Arbeitsstand und den nächsten Schritt.
- Neue Programmdateien in `ghostwriter-manifest.yml` unter `managed` eintragen. Bei Schemaänderungen nur optionaler Felder den Fingerabdruck mit `python3 scripts/migrate_project.py --fingerprint` aktualisieren; bei verpflichtenden Änderungen `DATA_VERSION` erhöhen und Migration ergänzen.

### Umsetzung und Prüfung

- Dokumentation, Commit-Nachrichten und PR-Texte auf Deutsch verfassen; deutsche und englische Dokumentation gemeinsam pflegen.
- Bei Web-App-Änderungen `python3 apps/web/build.py`, danach `python3 apps/web/build.py --check` und `node --test "apps/web/tests/*.test.cjs"` ausführen (mit Node 22 funktioniert der Aufruf mit dem Ordner statt des Musters nicht). Gebaute Dateien wie `apps/web/index.html`, `apps/web/sw.js` und `apps/web/version.json` im selben Commit wie die Quelle aufnehmen; nie von Hand bearbeiten.
- Tests gezielt auswählen: `python3 scripts/select_tests.py --files <Dateien>` und die ausgewählten Module mit `python -m unittest tests.test_<modul>` ausführen. Tests nicht überspringen. Vor Doku-Tests `pip install markdown`. Den Browsertest nur mit `GW_TEST_BROWSER` oder `GW_TEST_PLAYWRIGHT` ausführen und im PR angeben, ob er lief.
- `python3 scripts/check_docs.py` ausführen. Nach dem Commit `python3 scripts/verify.py` ausführen; den vollständigen Prüfbericht übernehmen und den Diff von Hand auf unerwünschte Änderungen, Fehlerbehandlung und Randfälle prüfen. GitHub `validate` muss grün sein. Der Check „Workers Builds: ghostwriter-api“ schlägt auf Feature-Branches erwartungsgemäß fehl und zählt nicht als `validate`.
- Neue Bedienbegriffe in derselben Änderung in `docs/BEDIENGLOSSAR.md` und `docs/USER-GLOSSARY.en.md` ergänzen. Beide Glossare alphabetisch pflegen und A–Z-Index sowie Eintragsanker aktualisieren.

### Wirkungsprüfung vor dem Merge (#1432)

Grüne Prüfläufe belegen, dass nichts Bestehendes bricht – nicht, dass der Auftrag wirkt. Vor jedem Merge geht die Sitzung deshalb die zugesagte Wirkung durch:

- **Was sieht der Autor?** Den Schritt aus dem Auftrag einmal selbst gehen (Einstellung ändern, Ansicht öffnen, Knopf drücken) und das Ergebnis benennen. „Die Tests sind grün“ ersetzt das nicht.
- **Messwert statt Zusicherung:** Bei Layout, Abständen und Breiten den tatsächlichen Wert messen oder ein Bildschirmfoto mit Fensterbreite beilegen. Ein Test, der nur eine CSS-Variable prüft, belegt die Wirkung nicht.
- **Neue Schichten erreichbar:** Ein neuer Weg (Anschluss, Umschaltung, Fabrik) braucht einen Test, der ihn einschaltet und benutzt. Toter Code ist kein grüner Code.
- **Zusagen wörtlich nehmen:** Steht im Hilfetext „mindestens 15 px“, wird 15 px nachgemessen. Weicht der sichtbare Wert ab, bleibt der PR offen – unabhängig von den Prüfläufen.
- **Veröffentlichung nicht als Erfolg melden**, solange ein Punkt darin nachweislich nicht wirkt; den offenen Punkt im Release benennen und als Issue festhalten.

Beispiel aus 1.9.17: Der Regler „Abstand zum Fensterrand“ schrieb `--gw-margin` korrekt, `main` behielt aber `max-width:1320px` und einen eigenen Querrand. Bei 15 px Einstellung blieben 362 px bis zum Inhalt (#1426). Die Tests prüften den Variablenwert, keiner den Abstand; der Release ging mit grünem `validate` und `library` durch. Ebenso blieb der OpenHands-Anschluss unerreichbar, weil niemand die Umschaltung einschaltete (#1430).

### Commit, Pull Request und Freigaben

- Der erste Commit-Titel beginnt mit der Issue-Nummer, auf Deutsch und im Format `#<Issue>: <kurze Beschreibung>`, zum Beispiel:

  ```text
  #838: Überschriften im Editor in Textgröße, Markdown-Zeichen abgeschwächt
  ```

- PR-Titel auf Deutsch formulieren. PR-Beschreibungen enthalten genau diese Teile in dieser Reihenfolge; wenn es zu einem Teil nichts gibt, ausdrücklich „keine“ schreiben:

  ````markdown
  ## Worum es geht
  <Auswirkung für Benutzer>

  ## Änderungen
  - <Änderungen>

  ## Belege
  Prüfbericht `python scripts/verify.py`:
  ```
  <vollständige Ausgabe von verify.py>
  ```
  Gezielte Tests: <Befehle und Ergebnis>. Browsertest: <Ergebnis oder nicht gelaufen>.

  ## Doku
  <deutsche und englische Quellen, offene Lücken>

  ## Merge-Risiko
  <niedrig, mittel oder hoch mit Begründung>

  ## Nicht umgesetzt
  <Punkt mit Grund oder „keine“>

  Closes #<Issue>
  ````

- Passendes Issue-Label verwenden: `bug` für Fehlerbehebungen, `enhancement` für neue Funktionen.
- Nie ohne ausdrückliche Freigabe mergen, veröffentlichen oder Tags anlegen. Nach Freigabe als Merge-Commit mergen, nicht squashen oder rebasen. Ein PR, Upload oder grüner Check ist keine Freigabe. Force-Push ist ausgeschlossen.
- Nach dem Merge `in-arbeit:code` und das Rollen-Label vom Ziel-Issue gemeinsam entfernen und die Übergabe aktualisieren. Ist das nicht möglich, das als offenen Schritt nennen.
- Secrets und Buchinhalte gehören nie in Commits, PRs oder Issues. Bereiche `apps/claude/`, allgemeine Skills unter `.claude/skills/` und Widget-Vorlagen aus `ghostwriter-ui` nicht bearbeiten; für Widgets zuerst die UI-Quelle aktualisieren.

## Fester Bestandteil jeder Programmveröffentlichung

1. Funktionsumfang und Programmversion in `ghostwriter-manifest.yml` bestätigen. Die Website liest diese Version beim Aufbau direkt daraus; keine zweite Versionsnummer pflegen. **ghostwriter-ui und ghostwriter-skills tragen dieselbe Versionsnummer** (#837, `VERSION` in beiden Repositories; zwischen zwei Releases `X.Y.Z-dev.N`, nie `-rc.N`): vor dem Release in beiden `VERSION` auf `X.Y.Z` setzen (ui: `python3 build.py`) und die Merge-Commits in `templates/ui/ghostwriter-ui.yml` bzw. mit `scripts/sync_skills.py` in `ghostwriter-skills.yml` eintragen. `release.py check` verweigert sonst die Veröffentlichung, der Bericht von „Release vorbereiten“ meldet „nicht bereit“ (Schritt `release.py pins`); für einen Release-Kandidaten darf `-dev.N` derselben Nummer stehen. `check_docs.py --ui` (in `validate`) prüft, dass die eingetragene UI-Version zur `VERSION` am eingetragenen Commit passt, `sync_skills.py` liest die Skills-Version aus dem Quellcommit. Die Dokuaktualisierung gehört zum Release-Paket.
2. Die in den PRs vorgemerkten Dokuänderungen sammeln, betroffene deutsche und englische Anleitungen im Release-Paket aktualisieren und fachlich abnehmen. Im PR bzw. in den Release Notes festhalten, welche Anleitungen zu welchem Funktionsstand gehören. Bei unveränderten Inhalten begründen, warum kein Nachziehen nötig ist. **Roadmap nachziehen (#877):** [ROADMAP.md](ROADMAP.md) und [ROADMAP.en.md](ROADMAP.en.md) führen die neue Version unter „Veröffentlicht“, nehmen sie aus „In Entwicklung“ bzw. „Geplant“ heraus und stellen den nächsten Schritt aus `workflow.yml` unter „In Entwicklung“; Deutsch und Englisch nennen dieselben Versionen. `check_docs.py` prüft das (Prüfung 9) und läuft in „Release vorbereiten“ nach dem Versionswechsel; eine veraltete Roadmap macht das Urteil dort zu „nicht bereit“. **README und Webseite nachziehen (#1068):** Die Roadmap-Kachel in `README.md` und `README.en.md` und die Hinweisbox auf `website/index.html` und `website/index.en.html` nennen „Veröffentlicht ist Version …“ beziehungsweise „Version … is released“. Beide tragen die Version aus dem Manifest; die Kacheln erzeugt `scripts/build_readme_callouts.py` aus den Hinweisboxen. `check_docs.py` prüft das (Prüfung 10): auf `release/*` als Fehler, sonst als Hinweis – das gilt seit #1109 auch für eine ganz fehlende Versionsangabe (Startseite aus einem älteren Starter), die das Update nachzieht.
3. Obige lokale Prüfungen, gerenderte Abnahme und abschließende Dateiauswahl durchführen. Dokumentationsstand, Quellencommit und Prüfnachweise in der Release-Checkliste festhalten.
3a. **Release vorbereiten** (`.github/workflows/release-prepare.yml`, #488, ohne Freigabe, beliebig oft): von Hand mit `version` starten. Der Ablauf legt den Branch `release/<version>` an, setzt die Version im Manifest, baut die Web-App neu (`apps/web/build.py`; die gebauten Dateien `index.html`, `sw.js` und `version.json` gehören in denselben Release-Branch-Commit, #850) und fügt in `docs/UPDATES.md` und `docs/UPDATES.en.md` einen Entwurf der Release Notes aus den seit dem letzten Tag gemergten PRs ein (`scripts/release.py prepare`; ein vorhandener Entwurf wird nicht überschrieben). Danach prüft er Doku (`check_docs.py`), den Prüfbericht ohne Tests (`verify.py --skip tests`), alle Programmsprachen gegenüber Deutsch (`release.py languages`: fehlende und überzählige Schlüssel, abweichende Platzhalter, Doku-Seiten ohne Fassung; Sprachen werden aus `templates/ui/i18n/`, `templates/i18n/views/` und `docs/site.json` ermittelt) und die offenen Issues im Meilenstein (`v1.0` für 1.0.0); gibt es `docs/TESTPLAN-v<X.Y>.md`, nennt der Bericht die Zahl der offenen Handprüfungen (⏳), ohne dass sie das Urteil ändern. Ergebnis ist ein Bericht (Artefakt `release-report-<version>`, bei offenem Release-PR auch als Kommentar) mit dem Gesamturteil **bereit zum Scharfschalten** oder **nicht bereit**: nicht bereit bei Lücken in de oder en (#74), roter Prüfung oder offenem `bug` im Meilenstein; weitere Sprachen mit Lücken gelten als „teilweise“. Der Entwurf trägt eine Markierung; solange sie in den Notes steht, verweigert „Release veröffentlichen“ den Start. Die Sitzung überarbeitet die Notes im Release-PR, entfernt die Markierung und lässt den PR übernehmen. Den Release-PR legt die Sitzung an (mit dem Bericht in der Beschreibung), weil ein vom Ablauf angelegter PR `validate` nicht auslöst; dort läuft die volle Testsuite, und sie muss vor dem Veröffentlichen grün sein. Der Bericht steht außerdem in der Zusammenfassung des Laufs.
4. Übernahme des PR und öffentliche Bereitstellung **getrennt** ausdrücklich freigeben lassen. Ein Upload oder Merge veröffentlicht keine Dokumentation.
5. Vor dem Veröffentlichen die Tag-Automatik der Quellrepositorys beachten: In ghostwriter-ui und ghostwriter-skills startet eine Änderung von `VERSION` auf `main` den vorhandenen Ablauf „Tag setzen“ und erzeugt bei einer Release-Nummer automatisch den Tag (`v1.8` für 1.8.0, `v1.8.1` für einen Patch-Stand). Deshalb Versions-PRs bei einem reinen Vorbereitungsauftrag ohne Tag-Freigabe offen lassen und nur feste vorbereitete Quellcommit-IDs eintragen; nach der späteren Freigabe die endgültigen Merge-Commits und Tags abgleichen. Der Ablauf kann auch manuell gestartet werden, ein vorhandener Tag wird nicht überschrieben. Tags für Release-Kandidaten (`-rc.N`) gibt es nur im Hauptrepository. Ein Warnschritt am Ende von `release.yml` (`release.py tags`) meldet fehlende oder abweichende Tags, er bricht nichts ab. Erst nach Freigabe auf dem freigegebenen `main`-Commit den ausschließlich manuellen Ablauf **Release veröffentlichen** (`.github/workflows/release.yml`, #488) starten: Eingaben `version` (wie im Manifest) und `confirm` (dieselbe Version noch einmal). Auslöser im Chat ist der ausdrückliche Satz „Release <version> freigeben und veröffentlichen“; ein bloßes „ok“ reicht nicht. Der Ablauf prüft mit `scripts/release.py check` Version, Bestätigung und die Release Notes (ohne Entwurfsmarkierung) in `docs/UPDATES.md` und `docs/UPDATES.en.md`, legt Tag (`v1.0` für 1.0.0, `v1.0.1` für Patch-Stände) und GitHub-Release an, veröffentlicht die Dokumentationswebsite und prüft danach die öffentliche Versionsanzeige je Sprache. Mit `dry_run: true` wird alles geprüft und gebaut, aber nichts angelegt oder veröffentlicht. Ein erneuter Start setzt fort: ein vorhandener Tag am selben Commit und ein vorhandenes Release bleiben unverändert; zeigt der Tag auf einen anderen Commit, bricht der Ablauf ab (im Trockenlauf nur Warnung). Keine Push-, PR- oder Release-Auslösung; nur Hauptrepository und `main`, für Forks und Bücher keine Website. **Vorabversion (Pre-release):** Denselben Ablauf vom Branch `release/<version>` aus starten, mit `prerelease: N`, nach dem ausdrücklichen Satz „Pre-release <version>-rc.N freigeben“. Er prüft wie oben, legt den Tag `v<X.Y>-rc.N` (z. B. `v1.0-rc.1`) und ein GitHub-Release mit Vermerk „Pre-release“ an und veröffentlicht **keine** Website. `main` bleibt unverändert, der tägliche Update-Lauf bringt den Büchern also nichts Neues. Zum Ausprobieren in einem Testbuch bzw. einer Testbibliothek dort einmal in `ghostwriter-manifest.yml` (Standard-Branch) `upstream.ref: release/<version>` setzen und „GhostWriter aktualisieren“ von Hand starten; das Update bringt den Stand des Release-Branchs und setzt `ref` dabei mit der neuen Programmdatei wieder auf `main` zurück. Fremde Bibliotheken nur mit Freigabe ihres Eigentümers. Das endgültige Release vom Release-PR aus wie in diesem Schritt; Pre-release von `main` und endgültiges Release von einem Release-Branch lehnt `release.py check` ab.

Der bisherige Ablauf **Beispielseiten veröffentlichen** (`pages.yml`, `documentation: true`; optional `docs_ref` für einen älteren Dokumentationsstand und `web_app: true` für die eigene Web-App unter `/app/`, siehe `apps/web/README.md`) bleibt für eine Website-Veröffentlichung ohne Release; Standardwert `false` lässt den Beispielseitenweg bestehen.
6. Nach bestätigtem Lauf die öffentliche Versionsanzeige, beide Sprachen, Suche, Grafiken, Sprachwechsel und bisherigen Beispieladressen prüfen. Tatsächlichen Quellencommit, Lauf und öffentlichen Dokumentationsstand in den Release Notes bestätigen. Ist die Veröffentlichung zurückgestellt oder fehlgeschlagen, das ausdrücklich nennen; Release-Abschluss nicht als vollständig dokumentiert melden.

Der vorbereitete Zielpfad ist `/GhostWriter/documentation/de/` bzw. `/en/` im bereits verwendeten Pages-Auftritt. Die Freigabe dieses PR allein aktiviert ihn nicht. Bis zur gesonderten Freigabe keine Pages-Action starten und keine Hosting-Einstellung ändern. Eine Rückkehr zum bisherigen Beispielauftritt wäre ein erneut ausdrücklich freizugebender manueller Lauf mit `documentation: false`.

## Planung, Umsetzungsvorlagen und allgemeine Skills

**Meilensteine und Planung:** Jeder Meilenstein `vX.Y` im Hauptrepository steht auch in `workflow.yml` unter `product_roadmap.v0_5_steps`; `python3 scripts/check_docs.py --milestones <datei>` prüft das (die Meilensteine z. B. aus `gh api repos/ploeffler/GhostWriter/milestones?state=all`), `validate` ebenso. Die Tabelle der Schritte in [WORKFLOW-MODEL.md](WORKFLOW-MODEL.md) wird im selben Änderungspaket nachgezogen und als Planung gekennzeichnet. Ändert sich ein Schritt, ein Meilenstein oder die Reihenfolge in `workflow.yml`, wird auch die öffentliche Roadmap ([ROADMAP.md](ROADMAP.md), [ROADMAP.en.md](ROADMAP.en.md)) im selben Zug angepasst: Geplantes bleibt dort „keine Zusage“ und ohne Termine, „In Entwicklung“ nennt nur, was auf `main` gemergt ist. Verschiebt eine neue Aufteilung einen bestätigten Beschluss (z. B. D17 in [ENTSCHEIDUNGEN-v1.0.md](ENTSCHEIDUNGEN-v1.0.md)), bekommt der Beschluss eine datierte Änderung; der alte Wortlaut bleibt stehen.

**Umsetzungsvorlage im Issue:** Wird eine Funktion im Chat geplant und anderswo umgesetzt (z. B. in einer Claude-Code- oder Codex-Sitzung), enthält das Issue alles, was die Umsetzung braucht, ohne den Chatverlauf: Ziel aus Sicht des Benutzers, Entscheidungen mit Datum (offene ausdrücklich als offen), Datenmodell mit Beispiel, Befehle bzw. Skriptaufrufe, betroffene Stellen (Skripte, `START.md`, `templates/ui/BEFUELLUNG.md`, Widgets, Web-App), Grenzen, Tests, Doku- und Glossarstellen, Abnahme als Checkliste, Abgrenzung („Nicht in diesem Issue“) und Bezüge. Große Vorhaben werden in Teile geschnitten, die je ein eigenes Issue bekommen.

**Rollen (#788, Entscheidung Peter, 28.11.2026; Namen und Threads #882, 01.12.2026):** Planungs- und Code-Sitzungen sind strikt getrennt. Jede Sitzung nennt in ihrer ersten Antwort in einem Satz ihre Rolle („Planungssitzung“ bzw. „Code-Sitzung“; im Betrieb mit Namen, siehe unten). Die Rolle wechselt innerhalb einer Sitzung nie; ein Wechsel geht nur über eine Übergabe und eine neue Sitzung. Ein „hier umsetzen“ im Gespräch macht aus einer Planungssitzung keine Code-Sitzung.

- **Planungssitzung** (Gespräch, z. B. in der Claude-App): plant, entscheidet und beschreibt Aufträge als Umsetzungsvorlage im Issue. Erlaubt sind Lesen, Issues anlegen und kommentieren, Labels, Meilensteine, Account-Skills und Projekt-Dokumente. Nicht erlaubt sind Branch, Commit, Push, Pull Request, Merge (Ausnahme: Mutter-Sitzung, siehe „Koordination und Merge“ unten), das Schließen von Pull Requests und Änderungen in Buch-Repositorys, auch nicht auf ausdrücklichen Zuruf. Das gilt auch für Planungsdateien im Repository (`workflow.yml` mit `product_roadmap`, [WORKFLOW-MODEL.md](WORKFLOW-MODEL.md), Beschlüsse, diese Seite): Änderungen daran schreibt die Planungssitzung als fertigen Auftrag ins Issue, die Code-Sitzung setzt sie um. Auf Prüfläufe von Code-PRs wartet die Planungssitzung nicht.
- **Code-Sitzung** (Claude Code, Codex): setzt um, testet, legt Pull Requests an und mergt nach Freigabe. Code und Doku der Funktion kommen im selben Änderungspaket (Anleitungen, `START.md`, `templates/ui/BEFUELLUNG.md`, Glossar, de/en). Sie trifft keine Planungsentscheidungen: Meilensteine, Roadmap und Umsetzungsvorlagen schreibt sie nicht um. Offene Entscheidungen kommen als Kommentar ins Issue; die naheliegende Lösung steht im Pull Request als „Entscheidung“.
- **Namen im Betrieb (#882):** Die Rollen laufen als Threads eines Claude-Projekts (nicht als Managed Agent in der Claude Console; dieser frühere Betrieb ist überholt). **GW-PLAN** ist die Planungssitzung (Projekt-Chat bzw. Planungs-Thread; Varianten wie GW-PLAN-MOBILE oder eine ChatGPT-Automatisierung, #868, sind dieselbe Rolle). Sie pflegt beide Queues, legt Aufträge an, setzt „bereit“ und gibt nichts selbst frei. **GW-CODE** ist eine Code-Sitzung als Thread in Claude und arbeitet die Coding-Queue [#806](https://github.com/ploeffler/GhostWriter/issues/806) ab. **GW-CODE-2** ist ein zweiter Coding-Thread, der die ihm in #806 zugewiesenen Aufträge abarbeitet (Merge-Regel wie GW-CODE). **GW-AGENT** ist eine Code-Sitzung als Thread in Claude und arbeitet die Agent-Queue [#847](https://github.com/ploeffler/GhostWriter/issues/847) ab, auf ausdrücklichen Auftrag auch Planungspakete (P1–P9, dann ohne Branch und PR). Für GW-CODE, GW-CODE-2 und GW-AGENT gelten dieselben [Regeln für Code-Sitzungen](#regeln-für-code-sitzungen); Codex bleibt als weitere Code-Sitzung möglich.
- **Koordination und Merge (Entscheidung Peter, 01.12.2026):** **GW-CODEBOSS** ist der Koordinationschat des Projekts (die Mutter-Sitzung, die die Threads startet). Er koordiniert GW-CODE, GW-AGENT und GW-MERGE und führt die Merges zentral über GW-MERGE aus; nur nach ausdrücklicher Freigabe von Peter. **GW-MERGE** ist ein Thread im Auftrag von GW-CODEBOSS: Er mergt einen PR automatisch als Merge-Commit, sobald `validate` für den aktuellen Kopf grün und der Merge-Zustand clean ist; `library` zählt am ersten Kopf des PR, bei späteren Pushes genügt `validate`, weil `library.yml` nur bei `opened`, `reopened` und `closed` läuft (nachweisen, nicht annehmen); bei Rot oder Konflikt mergt er nicht, sondern meldet. **GW-CODE, GW-CODE-2 und GW-AGENT mergen nicht selbst:** Sie melden einen offenen PR mit Nummer und Auftrag an GW-MERGE und in einer Zeile an GW-CODEBOSS, warten nicht auf die CI und machen mit dem nächsten Auftrag weiter, der keine gemeinsamen Dateien berührt; bei Rot bessert die Sitzung nach. Die Planungssitzung merget nicht, sofern sie nicht selbst die Mutter-Sitzung ist. **Sandboxes (#1337):** GW-CODEBOSS bleibt als Koordinationssitzung bestehen. Jeder Worker-Thread bekommt eine eigene Sandbox und wird von CODEBOSS entfernt (nicht nur pausiert, nicht vom Worker selbst), sobald alle Aufträge des Workers beendet, die Übergabe gesichert und kein Anschlussauftrag offen ist; nur CODEBOSS bleibt (Näheres: [OpenHands-API-Notizen](openhands-api-notes.md)). **Kurzvorlage (#1081):** GW-CODEBOSS formuliert Aufträge an Coder-Threads in der [Kurzvorlage für Aufträge](#regeln-für-code-sitzungen) (Q-Nummer, Issue, Dateien, Stufe, ein Satz Ziel; Werte aus der Q-Zeile übernehmen, nicht neu erfinden) und erwartet kurze Übergaben in der Übergabe-Vorlage; ist eine Übergabe zu lang oder unvollständig, fordert er sie einmal in der Vorlage nach, statt den Thread zu durchsuchen.
- **Verbrauch messen:** Je Auftrag halten die Code-Sitzungen Start und Ende, Laufzeit (mit Test- und Wartezeiten) und die Zahl der Anläufe fest, dazu Kosten und, soweit die Umgebung sie zeigt, den Verbrauch vom Nutzungslimit (z. B. Anteil am Sitzungs- oder Wochenlimit). Nicht verfügbare Werte stehen als „nicht verfügbar“ in der Übergabe; nichts schätzen. Bei mehreren Aufträgen je Sitzung die Stände an den Auftragsgrenzen und die Sitzungssumme nennen. „Tokens und Kosten laut Console“ entfällt. Die Messung ist automatisiert: `scripts/rechenzeit.py` liest die Ereignis-Zeitstempel einer Sitzung, summiert Abstände bis 5 Minuten als Rechenzeit und weist den Rest als Wartezeit aus ([#1417](https://github.com/ploeffler/GhostWriter/issues/1417)); jede Antwort auf „wie lange dauert v…“ nennt **Rechenzeit als Band**, **Wartezeit getrennt**, **Parallelität als Faktor** und den **Stand der Daten** – ein Kalendertag nur auf ausdrückliche Frage, dann mit der Annahme daneben. Die Handangabe bleibt als Gegenprobe. Welcher Zustand einer Sitzung gilt und was als Nächstes zu tun ist, steht im Bild [Lebenszeit einer Sitzung](SITZUNGSSTART.md#lebenszeit-einer-sitzung) ([#1412](https://github.com/ploeffler/GhostWriter/issues/1412)).
- **Auftrag aus der anderen Rolle:** Verlangt der Benutzer etwas, das zur anderen Rolle gehört, sagt die Sitzung das in einem Satz und hält den Auftrag als Kommentar bzw. Übergabe im Issue fest, statt ihn selbst auszuführen.

**Ein Thread je Auftrag (#799):** Wo die Sitzungen als Threads eines Claude-Projekts laufen, bekommt jeder Auftrag der Coding-Queue ([#806](https://github.com/ploeffler/GhostWriter/issues/806), GW-CODE) und der Agent-Queue ([#847](https://github.com/ploeffler/GhostWriter/issues/847), GW-AGENT) einen eigenen Thread; Aufträge, die laut Spalte „Parallel“ nebeneinander laufen dürfen, laufen in mehreren Threads gleichzeitig. Der Projekt-Chat (Koordinator) verteilt, die Thread-Sitzung nimmt genau einen Auftrag und wird danach abgeschlossen. Das ist dasselbe Muster wie bei der Bucharbeit (`START.md`, „Claude-Projekte mit Threads“), mit den beiden Queues als Sperre statt der Sperre je Abschnitt.

Ablauf je Issue: erst alle Entscheidungen im Issue klären, dann übergeben, danach nur noch kommentieren. Lange Planungsgespräche je Thema neu beginnen und den Stand vorher in einer Übergabe festhalten.

**Parallele Sitzungen:** Eine Code-Sitzung (GW-CODE, GW-CODE-2 wie GW-AGENT) setzt beim Start an ihrem Issue die Labels `in-arbeit:code` und ihr Rollen-Label (`in-arbeit:gw-code`, `in-arbeit:gw-code-2`, `in-arbeit:gw-agent`) und entfernt beide gemeinsam mit dem Merge, der das Issue abschließt (bei Teilumsetzungen bleibt es, solange sie weiterarbeitet). Vor der Übernahme liest sie beide Queues samt neuesten Kommentaren und prüft offene PRs, Branches und reservierte Dateien beider Queues; sie schreibt „Übernahme Qn“ bzw. „Übernahme An“ (Sitzungskennung, Branch, vorgesehene Dateien) und ändert in der Queue-Tabelle nur die eigene Zeile. Zum Abschluss folgt „Übergabe Qn“ bzw. „Übergabe An“ mit Branch, PR, Prüfbericht, Stand, nächstem Schritt und Verbrauch. Bei einer konkurrierenden Übernahme stoppt die Sitzung und informiert GW-PLAN; sie verteilt nichts selbst um. **Aufteilung bei zwei Coding-Threads:** Jeder Thread hat getrennte Dateibereiche (Spalte „Parallel“ und Bearbeiter in der Queue). Gemeinsame Dateien (`build_edition.py`, `assemble.py`, `render_view.py`, `validate_project.py`, `plugins.py`, Schemas und Fingerabdruck, `ghostwriter-manifest.yml`, gebaute Web-Dateien) werden nie gleichzeitig geändert: Der Thread wartet auf den Merge des anderen oder meldet das an GW-CODEBOSS; er verteilt sich nie selbst um. **Konfliktregel (GW-PLAN, GW-CODE, GW-CODE-2, GW-AGENT):** Bei Merge-Konflikten zuerst `main` normal in den eigenen PR-Branch mergen; nie Force-Push, keine fremden Branches. Gebaute Web-Dateien werden nach dem Merge neu gebaut, nie von Hand aufgelöst; bei Schemaänderungen den Fingerabdruck nur mit `python scripts/migrate_project.py --fingerprint` neu erzeugen. Für den neuen Kopf muss die reguläre CI grün sein; eine alte grüne CI zählt nicht. Geht auch das nicht, sichert die Sitzung den Patch samt Basis-SHA und Blocker und übergibt an GW-PLAN. Hat eine andere Sitzung mit der Umsetzung eines Issues begonnen (Label `in-arbeit:code`, Branch oder PR mit der Nummer), wird der Issue-Text nicht mehr umgeschrieben; Ergänzungen kommen als Kommentar. Dateien, die diese Sitzung erkennbar braucht, nicht gleichzeitig ändern; vor einem eigenen Änderungspaket mit `gh api repos/ploeffler/GhostWriter/compare/main...<branch>` nachsehen, welche Dateien ihr Branch berührt.

**Allgemeine Skills ändern:** Die allgemeinen Skills (`ghostwriter`, `ghostwriter-lektorat`, `ghostwriter-buchgedaechtnis` und künftige) werden in [ploeffler/ghostwriter-skills](https://github.com/ploeffler/ghostwriter-skills) geändert, nie in der Kopie unter `.claude/skills/`. Reihenfolge: PR im Skill-Repository (mit Merge-Commit mergen, damit der Quellcommit erhalten bleibt), dann im Hauptrepository `python3 scripts/sync_skills.py --source <klon> --commit <sha>`; das aktualisiert Kopie und Prüfsummen in `ghostwriter-skills.yml`. Ein neuer allgemeiner Skill kommt zusätzlich in `NAMES` (`scripts/sync_skills.py`), in `ghostwriter-manifest.yml` unter `managed` und in die README-Tabelle des Skill-Repositorys; weitere Orte gibt es nicht: `library.py check-program` liest die allgemeinen Skills aus den Schlüsseln von `ghostwriter-skills.yml` (#584), die der Abgleich fortschreibt. Ein solcher Abgleich löst nur die Tests aus, die Skills lesen (#567).

### Aufträge und Releases vorbereiten (Entscheidung Peter, 01.12.2026)

Vorschlag aus dem Rückblick auf 1.8 ([#893](https://github.com/ploeffler/GhostWriter/issues/893)); gilt für die Planungssitzung (GW-PLAN, GW-AGENT beim Anlegen von Aufträgen).

**Vor der Freigabe eines Auftrags muss feststehen:**

1. Alle Entscheidungen, die den Zuschnitt ändern, sind in einer Runde getroffen; Offenes steht im Auftrag als „offen“, nicht als Annahme.
2. Abhängigkeiten und gemeinsame Dateien (Schema, Fingerabdruck, `check_docs.py`, `workflow.yml`, `plugins.py`, `render_view.py`, `build_edition.py`, `apps/web/index.src.html`, `apps/web/web.css`, `apps/shared/*`) sind benannt; serielle Ketten sind als solche markiert. **Erzeugte Dateien sind keine gemeinsamen Dateien** (#1406): `apps/web/index.html`, `apps/web/sw.js`, `apps/web/version.json` und die gebauten Doku-Seiten dürfen in mehreren PRs vorkommen; wer zuletzt mergt, baut sie neu (`python3 apps/web/build.py`), und ein Konflikt dort wird nicht von Hand aufgelöst, sondern durch Neubau. Erkennbar ist die Klasse daran, dass ein Bau-Skript die Datei erzeugt und eine `--check`-Prüfung sie gegen die Quellen vergleicht – was so entsteht, fällt unter diese Ausnahme, auch wenn es hier nicht aufgezählt ist.
3. Die Nummer ist frei (Kollisionsprüfung in der Queue), Doppelbearbeitung ist ausgeschlossen (Labels, Kommentare, offene PRs).
4. Netzzugriff ist geklärt: Steht fest, ob live getestet werden darf oder nur mit Attrappe, und wer live abnimmt. Nicht live Geprüftes (z. B. Wikipedia, Wikidata, RIS) steht im PR als „nicht live geprüft“.
5. Die Abnahme ist beschrieben (Kriterien, wer, im Buch oder im Programm).
6. `Closes #N` nur, wenn nichts mehr zu prüfen ist; folgt eine Abnahme, steht `Refs #N`.
7. Der Aufwand steht als Spanne nach dem Eichmodell (Menge durch Spuren, mindestens die längste Kette; Aufschlag für Rückläufer und gemeinsame Dateien), mit Annahme zu Threads und Merge-Freigabe, nicht als Arbeitstage.
8. Je Q- bzw. A-Zeile stehen in der Zeile selbst das Issue, die betroffenen Dateien (bzw. der Bereich) und die Aufwandsstufe (#1081); ohne diese drei Angaben wird die Zeile nicht auf „bereit“ gesetzt. Die Code-Sitzung muss sie nicht aus dem Projekt zusammensuchen.

**Parallelität beim Planen:** Aufträge werden so zugeschnitten, dass mehrere Coding-Threads gleichzeitig arbeiten können (ein Thread = ein Branch = ein offener PR). Je Auftrag stehen die berührten Dateien und Schemas im Plan; Aufträge ohne gemeinsame Dateien sind als parallel markiert. Teilen zwei Aufträge nur erzeugte Dateien, gelten sie als parallel möglich (#1406). Ketten über gemeinsame Dateien werden gezielt entzerrt (die Änderung an der gemeinsamen Datei zuerst, klein und früh) oder in einen Auftrag gelegt. Die Plan-Übersicht führt Wellen (Aufträge, die gleichzeitig laufen dürfen) und Spuren je Thread.

**Zusätzlich vor der Freigabe eines Releases:**

1. Rechte und Einmalschritte stehen als Liste bei Peter: Release-Branch anlegen und schützen, Pins setzen, Secrets (auch das Update-Secret, ohne das ein Update keine Workflows liefert), Tag und Veröffentlichung nur auf ausdrückliche Freigabe.
2. Die Abnahme-Checkliste aller Aufträge ist gesammelt, nicht live Geprüftes ist ein eigener Punkt mit Zuständigem.
3. Bekannte Grenzen der CI sind im Release-Auftrag genannt (`library` läuft nur bei opened, reopened und closed, ein Neustart ist nicht möglich; später genügt `validate`).
4. Geparkte Punkte, die das Release berühren, werden Peter vor dem Start erneut vorgelegt.
5. Dokumentation und Bedienglossar sind benannt, damit sie beim Release und nicht beim Entwickeln entstehen.

**CI regelmäßig prüfen:** Nach jeder Version und bei Auffälligkeiten (mehr als 20 % rote PR-Läufe, Median der Zeit bis grün über 15 Minuten, mehr als 10 abgebrochene Läufe an einem Tag) macht die Planungssitzung eine kurze Analyse und gibt Vorschläge, ohne etwas umzusetzen: welche Prüfung wann ausgelöst wird (`validate`, `library`, volle Suite, Pfadfilter, Trigger), welche nötig ist, was sie an Zeit kostet (auch je Schritt), wo kleine Aufträge sinnvoll in einen PR gebündelt werden können (nur innerhalb einer Welle und eines Bereichs), Wartezeiten und Rückläufer. Rote und abgebrochene Läufe werden getrennt gezählt. Ergebnis als Kommentar im Kalkulationsissue; die Zeitprognose wird dabei gegen die tatsächliche Dauer geprüft und neu geeicht.

## Wiki-Aufbau

Das veröffentlichte Wiki wird aus denselben Quellen erzeugt. Titel, globale Fußzeile, Sprachwechsel und Prüfungen sind in [Wiki-Gestaltung](WIKI-GESTALTUNG.md) und [Wiki appearance](WIKI-APPEARANCE.en.md) beschrieben. Der Aufbau veröffentlicht nichts automatisch.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
