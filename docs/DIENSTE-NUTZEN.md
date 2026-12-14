# KI-Dienste mit GhostWriter nutzen

Diese Anleitung zeigt, wie du einen KI-Dienst, den du schon hast, für eine Aufgabe in GhostWriter einsetzt. Welche Dienste du hast und wer welche Aufgabe übernimmt, legst du im Formular **KI-Dienste** fest (Projektübersicht, Roboter-Symbol; in der Textfassung `D`).

> **Grundsatz:** Fang mit dem an, was du schon hast. Für GhostWriter brauchst du kein neues Abo. Weitere Dienste kannst du jederzeit später ergänzen.

**Stand:** 01.11.2026. Menüs und Funktionen der Anbieter ändern sich oft. Diese Anleitung beschreibt deshalb den Ablauf, nicht jeden Knopf beim Anbieter.

## Welcher Weg passt zu deinem Dienst?

| Dein Dienst | Weg | Aufwand |
|---|---|---|
| Der Chat, in dem du mit GhostWriter arbeitest | [Weg 1](#weg-1-der-chat-in-dem-du-arbeitest) | keiner |
| Ein anderer Chat-Dienst mit App oder Website (z. B. ChatGPT, Gemini, Perplexity, Le Chat, Copilot, Grok) | [Weg 2](#weg-2-ein-anderer-chat-dienst-auftrag-kopieren) | pro Auftrag einmal kopieren und einfügen |
| Ein Modell auf deinem eigenen Rechner (Ollama, LM Studio) | [Weg 3](#weg-3-lokale-modelle-auf-deinem-rechner) | wie Weg 2, aber ohne Internetrecherche |
| Ein Dienst nur mit API-Schlüssel (z. B. Cohere, OpenRouter, Amazon Bedrock, Azure, Vertex AI) | [Weg 4](#weg-4-dienste-nur-mit-api-schlüssel) | technisch; Schlüssel als [GitHub-Secret](#api-schlüssel-als-github-secret), vorerst nicht direkt aus dem Chat |
| Eine Recherchequelle (z. B. Semantic Scholar, OpenAlex, Brave Search) | [Recherchequellen](#recherchequellen) | je nach Quelle |
| Ein Agent für Aufgaben (z. B. GitHub Copilot, Claude Code, Codex, Jules) | [Agenten](#agent-für-aufgaben) | Einrichtung in GitHub |

## Weg 1: Der Chat, in dem du arbeitest

Steht bei einer Aufgabe **Aktueller Chat** (oder **wie Standard**, und der Standard ist der aktuelle Chat), erledigt GhostWriter sie direkt im Gespräch. Du klickst zum Beispiel im Abschnitt auf **Recherche · Sofort**, und das Ergebnis wird gespeichert.

Damit GhostWriter speichern kann, braucht der Chat Schreibzugriff auf GitHub; siehe [CONNECTOR-SETUP.md](CONNECTOR-SETUP.md).

## Weg 2: Ein anderer Chat-Dienst: Auftrag kopieren

Beispiel: Du schreibst mit Claude, hast aber auch Perplexity und möchtest die Recherche dort machen. Dann trägst du im Formular **KI-Dienste** Perplexity als deinen Dienst ein und wählst ihn bei **Recherche** aus.

So läuft eine Aufgabe dann ab:

1. **Starten:** Im GhostWriter-Chat öffnest du den Abschnitt und klickst auf **Recherche · Sofort** (Textfassung `RS`).
2. **Auftrag bekommen:** GhostWriter sagt, dass die Recherche bei Perplexity läuft, und gibt einen fertigen **Auftrag** in einem grauen Kasten aus. Er enthält alles Nötige: Thema des Abschnitts, die Regeln (nichts erfinden, Quellen mit Link, Unsicherheiten kennzeichnen) und das gewünschte Antwortformat.
3. **Kopieren:** Klick auf das Kopier-Symbol am Kasten (oder markieren und kopieren).
4. **Beim anderen Dienst einfügen:** Öffne beim anderen Dienst einen **neuen** Chat, füge den Auftrag ein und schick ihn ab. Bietet der Dienst eine Websuche an, schalte sie für Recherche und Faktencheck ein.
5. **Antwort zurückgeben:** Kopier die **ganze** Antwort und füge sie im GhostWriter-Chat ein. Schreib darüber eine Zeile wie „Ergebnis von Perplexity“ und, wenn du es weißt, das Modell.
6. **Prüfen und speichern:** GhostWriter prüft das Ergebnis (Format, Quellen mit Link, Stichproben der Links), zeigt dir kurz, was drinsteht, und speichert es wie gewohnt in den Arbeits-Branch. Im Lauf steht der Dienst, den du benutzt hast.

Was je Aufgabe zurückkommt:

| Aufgabe | Was der andere Dienst liefert | Was GhostWriter daraus macht |
|---|---|---|
| Recherche | Ergebnisse mit Quellen | Recherchelauf (`research/…/run-NNN.md`) |
| Brainstorming | Ideen, Gliederungsvorschläge | Brainstorminglauf |
| Schreiben | Manuskripttext für **einen** Abschnitt | Text im Abschnittsformular; gespeichert erst nach deiner Prüfung (Schreibfreigabe nötig) |
| Überarbeiten | überarbeiteter Text eines Abschnitts | wie Schreiben; Änderungen werden dir gezeigt |
| Faktencheck | Prüfbericht | Prüfbericht; das Manuskript wird nicht automatisch geändert |

Gut zu wissen:

- **Ein Auftrag, ein Abschnitt.** Mische keine Abschnitte in einem Auftrag.
- **Kosten:** Arbeit in Chat-Diensten über dein Abo erzeugt in GhostWriter keinen Kosteneintrag; GhostWriter erfasst nur zusätzliche KI-API-Kosten, die über das eigene Backend entstehen (ab Weg B). Was dich dein Abo kostet, kannst du im Formular **KI-Dienste** unter „Kosten pro Monat“ notieren.
- **Keine stille Vertretung:** Ist Perplexity für die Recherche gewählt, recherchiert GhostWriter nicht heimlich selbst. Willst du es ausnahmsweise im aktuellen Chat machen, sag das ausdrücklich.
- **Datenschutz:** Der Auftrag enthält Teile deines Buchs. Prüf bei Diensten mit unklarer Datenverarbeitung (Hinweis im Formular), ob du das möchtest.

## Weg 3: Lokale Modelle auf deinem Rechner

Ollama und LM Studio laufen auf deinem eigenen Computer: ohne laufende Kosten, ohne dass Text das Haus verlässt, aber **ohne Internetrecherche**. Der Ablauf ist derselbe wie bei [Weg 2](#weg-2-ein-anderer-chat-dienst-auftrag-kopieren): Auftrag kopieren, im lokalen Programm einfügen, Antwort zurückgeben.

Geeignet für Brainstorming, Schreiben und Überarbeiten. Für Recherche und Faktencheck nicht, weil Quellen nicht im Netz geprüft werden können; Aussagen daraus würden als „ungeprüft“ markiert.

## Weg 4: Dienste nur mit API-Schlüssel

Manche Dienste haben keine Chat-Oberfläche, sondern nur eine Programmierschnittstelle (API) mit Schlüssel, oder sie sind Plattformen für viele Modelle. Der Chat kann sie in dieser Version nicht selbst aufrufen, und einen API-Schlüssel solltest du nie in einen Chat einfügen.

Möglichkeiten:

- Viele dieser Anbieter haben zusätzlich eine Test- oder Chat-Seite („Playground“). Dort kannst du wie bei [Weg 2](#weg-2-ein-anderer-chat-dienst-auftrag-kopieren) einen Auftrag einfügen.
- Den Schlüssel kannst du schon jetzt sicher als [GitHub-Secret](#api-schlüssel-als-github-secret) hinterlegen. Die direkte Anbindung aus dem Chat ist für eine spätere Version mit eigener GhostWriter-Schnittstelle vorgesehen (Issue #19).

Für den Einstieg empfehlen wir diese Dienste nicht.

## API-Schlüssel als GitHub-Secret

Für die Arbeit im Chat brauchst du **keinen** API-Schlüssel: ChatGPT und Claude laufen über dein Konto bzw. Abo in der App. Ein Schlüssel ist nur nötig, wenn ein Dienst **ohne dich** arbeiten soll, etwa ein Agent in GitHub Actions, der Aufgaben aus der Warteschlange abarbeitet, oder eine Such-API.

**Grundregel:** Ein API-Schlüssel gehört **nie** in einen Chat, in ein Formular, in eine Datei oder in einen Commit. Chats werden gespeichert, Repositorys geteilt. Der Schlüssel liegt ausschließlich als verschlüsseltes **Secret** in deinem GitHub-Repository. GhostWriter speichert nur den **Namen** des Secrets (`api_key_secret`), nie den Wert.

So legst du ihn an:

1. **Zugang wählen:** Im Formular **KI-Dienste** beim Dienst auf **Einstellungen** (direkt neben dem Namen) und als Zugang **API-Schlüssel** wählen. Darunter steht der Name des Secrets, z. B. `OPENAI_API_KEY`; meist passt der Vorschlag.
2. **Schlüssel erstellen:** Link **„1. Schlüssel beim Anbieter erstellen“** öffnen, dort einen neuen Schlüssel anlegen und kopieren. Viele Anbieter zeigen ihn nur einmal an. Lege nach Möglichkeit ein Ausgabenlimit fest.
3. **In GitHub hinterlegen:** Link **„2. In GitHub als Secret hinterlegen“** öffnen (Repository → *Settings → Secrets and variables → Actions → New repository secret*). Als **Name** genau den Namen aus dem Formular eintragen, als **Secret** den Schlüssel einfügen, **Add secret**. Dafür brauchst du Admin-Rechte am Repository.
4. **Speichern:** Im Formular **Speichern**. Die Action „Übersichtsdatei aktualisieren“ prüft danach, ob das Secret vorhanden ist; das Formular zeigt **hinterlegt** oder **fehlt in GitHub**. Sie liest dafür nur die Namen der Secrets, nie die Werte. Hast du das Secret erst nach dem Speichern angelegt, startest du die Prüfung unter *Actions → Übersichtsdatei aktualisieren → Run workflow* oder speicherst das Formular erneut.

Gut zu wissen:

- **Versehentlich in den Chat kopiert?** Den Schlüssel beim Anbieter sofort löschen und einen neuen erstellen. GhostWriter speichert ihn nicht, aber er steht im Verlauf.
- **Wer nutzt das Secret?** Nur GitHub Actions bzw. Agenten in deinem Repository. Der Chat kann Secrets weder lesen noch anlegen.
- **Abo statt Schlüssel bei Claude Code:** Mit einem Claude-Pro- oder -Max-Abo kannst du statt `ANTHROPIC_API_KEY` ein Token anlegen: auf deinem Rechner `claude setup-token` ausführen und das Ergebnis als Secret `CLAUDE_CODE_OAUTH_TOKEN` hinterlegen. Eines der beiden genügt.
- **OpenAI Codex:** Die Codex-Action in GitHub braucht einen API-Schlüssel (`OPENAI_API_KEY`). Codex in ChatGPT (Cloud) arbeitet dagegen über dein ChatGPT-Abo und die Verbindung zu GitHub, ohne Schlüssel.
- **Plattformen** wie Amazon Bedrock, Azure oder Vertex AI brauchen oft mehrere Zugangsdaten (z. B. Endpunkt und Region); trag den Hauptschlüssel ein und notiere den Rest in der **Notiz** (ohne geheime Werte).

## Recherchequellen

Recherchequellen liefern Treffer und Belege, schreiben aber keine Texte. Sie ergänzen den Dienst, der die Recherche macht.

- **Kostenlose Kataloge wissenschaftlicher Literatur** (Semantic Scholar, OpenAlex): Hakst du sie an, nennt GhostWriter sie im Rechercheauftrag, und der Recherche-Dienst durchsucht sie über seine Websuche. Kein Konto nötig.
- **Such-APIs mit Schlüssel** (Brave Search, Exa, Parallel, Perplexity Sonar, SerpAPI): brauchen einen API-Schlüssel und lassen sich erst mit der eigenen Schnittstelle nutzen ([Weg 4](#weg-4-dienste-nur-mit-api-schlüssel)). Du kannst sie schon eintragen und den Schlüssel als [GitHub-Secret](#api-schlüssel-als-github-secret) hinterlegen, damit sie später verwendet werden.
- **Tavily** ist seit #836 angebunden: Die Action „Recherche“ sucht damit und schreibt eine Fundliste, auch ohne KI-Anbieter mit API ([Recherche nur mit Suchdienst](#recherche-nur-mit-suchdienst-die-fundliste-836)).

## Recherche mit Internet über die API (#462)

Hast du für **Recherche** einen Dienst mit API-Schlüssel eingestellt, recherchiert die Action „Recherche“ (`.github/workflows/research.yml`) mit dessen Websuche im Internet. Möglich sind derzeit **Anthropic**, **OpenAI**, **Google Gemini**, **Perplexity** (Agent API; die Sonar-Schnittstelle über Chat Completions ist abgekündigt), **xAI (Grok)** (Responses API mit `web_search`) und **OpenRouter** (Responses API mit `openrouter:web_search`, Standard-Engine Exa; `:online` und das Plugin `web` sind abgekündigt). Standardmodelle und Preise stehen in `providers.yml` (`model_defaults`, `prices`) und wurden am 26.11.2026 auf den Anbieterseiten geprüft; Perplexity berechnet je Suchaufruf 0,0025 $, xAI 5 $ je 1.000 `web_search`-Aufrufe, OpenRouter über Exa 0,007 $ je Anfrage, jeweils plus Tokens. Such-APIs (Brave, Exa …) für Dienste ohne eigene Websuche sind noch nicht angebunden; angebunden ist Tavily als Standard-Suchdienst (Entscheidung Peter 26.11.2026), allerdings nur für den Weg ohne KI-Anbieter, die [Fundliste](#recherche-nur-mit-suchdienst-die-fundliste-836).

- **Welcher Dienst:** der bei **Recherche** zugeteilte. Ist dort keiner gewählt, der erste angehakte Dienst mit Zugang **API-Schlüssel**, der recherchieren kann. Steht im Buch gar nichts, gelten in einer Bibliothek die Einstellungen des Standard-Branchs.
- **Schlüssel:** das Secret, dessen Namen du unter **Einstellungen** eingetragen hast (z. B. `GEMINI_API_KEY`). Die Action liest nur dieses Secret. Erlaubt sind nur Namen, die auf `_API_KEY` enden.
- **Starten:** in der [Claude-Web-App](https://github.com/ploeffler/GhostWriter/blob/main/apps/claude/README.md) beim Abschnitt „Recherche“ → **Mit Internet über …**, im Chat in der Abschnittsansicht mit **Recherche → Warteschlange · mit Internet über …** oder mit dem Wunsch „mit Internet recherchieren“, oder unter *Actions → Recherche → Run workflow* auf dem Buch-Branch mit der Abschnitts-ID.
- **Hintergrund-Warteschlange (#476):** Jeder Start legt einen Auftrag an. Du kannst also mehrere Recherchen kurz hintereinander einreihen, auch für verschiedene Abschnitte, und später die Ergebnisse ansehen. Je Buch läuft immer nur ein Lauf; er arbeitet die Aufträge in Buchreihenfolge ab und speichert jedes Ergebnis sofort. Ein Fehler hält die übrigen nicht auf. Bleibt etwas liegen, holt es der tägliche Lauf „GhostWriter aktualisieren“ ab.
- **Vorschlag beim Einreihen (#478):** Wartet für denselben Abschnitt oder dasselbe Kapitel schon eine Recherche, schlägt der Assistent vor dem Einreihen vor: „Zusammenlegen“ (deine Frage kommt in den wartenden Auftrag, es entsteht kein zweiter), „Danach einreihen“ (der neue Auftrag wartet auf den anderen und bekommt dessen Ergebnis als Vorwissen) oder „Unabhängig“ (wie bisher). Geändert wird erst nach deiner Wahl. Aufträge in Prüfung oder mit Fehler stehen nicht zur Wahl. Mit Shell: `python3 scripts/jobs.py . suggest --section <id>`.
- **Startbedingungen (#65):** Ein Auftrag kann erst später starten: `jobs.py … enqueue --not-before 2026-11-27T02:00:00+01:00` (feste Zeit, z. B. nachts), `--when budget_free` (nur wenn das KI-Budget des Monats nicht unter der Pausenschwelle liegt) und `--after-event chapter_approved[:<kapitel>]|edition_created|material_added` (nach einem Ereignis, gemessen am Stand beim Einreihen). Mehrere Bedingungen gelten zusammen: Der Auftrag startet, wenn **alle** erfüllt sind. Bis dahin bleibt er liegen und steht in der Warteschlange mit seiner offenen Bedingung; gestartet wird er vom nächsten Lauf bzw. vom täglichen Kontrolllauf im Update, eine eigene zeitgesteuerte Action gibt es nicht. Ohne Bedingung läuft alles wie bisher sofort.
- **Analysen nach einem Kapitelabschluss (#123):** Mit `analysis.auto_after_chapter: [characters]` in `ghostwriter.yml` reiht der Assistent nach jeder Kapitelfreigabe die Figurenanalyse (oder andere Analysearten) als Auftrag der Hintergrund-Warteschlange ein (`python3 scripts/jobs.py . auto`). Gelesen wird nur, was sich seit dem letzten Lauf geändert hat. Kosten, Budgetprüfung und Pause wie bei der Recherche; das Ergebnis ist ein Vorschlag, übernommen wird nur nach deiner Auswahl. Standard: aus.
- **Warteschlange ansehen und ordnen (#478):** Mit „Warteschlange ansehen“ siehst du wartende, auf Bestätigung wartende, fehlgeschlagene und fertige Aufträge. Wartende Aufträge kannst du **vorziehen** (laufen vor allen anderen) oder **abbrechen**; ein schon laufender Auftrag lässt sich nicht stoppen. Die Reihenfolge folgt festen Regeln, die KI sortiert nicht um: Vorrang, dann Abhängigkeit (ein Auftrag kann auf einen anderen warten), dann Buchreihenfolge, dann Zeit. Die Zeiten („eingereicht“, „fehlgeschlagen“) erscheinen mit `--timezone <IANA-Name>` (z. B. `Europe/Vienna`) in Ortszeit, ohne Angabe in UTC (#718). **Erneut versuchen (#554):** Ein fehlgeschlagener Auftrag läuft nicht von selbst erneut. Hat der Anbieter gemeldet, dass das Modell nicht mehr verfügbar ist, steht in der Fehlerzeile, was zu tun ist (Modell im Formular „KI-Dienste“ ändern oder GhostWriter aktualisieren; GhostWriter schaltet nie von selbst auf ein anderes Modell um). Danach „Erneut versuchen“: Der Assistent entfernt Fehler und Zeitpunkt aus derselben Auftragsdatei (`python3 scripts/jobs.py . retry --request <pfad>`), es entsteht kein zweiter Auftrag; Frage, Anbieter und Modell des Auftrags bleiben. Bei Medien-Aufträgen wird nach einem endgültigen Ergebnis-HTTP-4xx (außer 408, 409, 425 und 429) die alte `request_id` als `previous_request` notiert und `submitted` entfernt; der nächste Versuch sendet neu. Bei Zeitüberschreitung und 5xx bleibt die Kennung erhalten, damit keine doppelte Berechnung entsteht.
- **Vorwissen (#478):** Jeder Auftrag bekommt die schon erledigten Recherchen desselben Abschnitts mit (Ergebnisse, Widersprüche, offene Fragen, ohne Quellenliste), gekürzt auch die anderen Abschnitte des Kapitels, höchstens etwa 6000 Zeichen, die neuesten zuerst. Der Anbieter soll Bekanntes nicht wiederholen, Widersprüche dazu ausdrücklich nennen und offene Fragen aufgreifen. Später gestellte Aufträge bauen so auf früheren auf, auch wenn sie in derselben Warteschlange hintereinander laufen.
- **Ergebnis:** ein Rechercheeintrag mit Quellen und ein Kosteneintrag im Änderungspaket. Die Quellenliste stammt nur aus den Belegen der Websuche (Titel, Link, Abrufdatum), nicht aus dem Text des Modells. Gemini liefert befristete Weiterleitungslinks mit der Domain als Titel; die Action löst sie zur echten Adresse mit Seitentitel auf (gelingt das nicht, bleibt der Weiterleitungslink stehen). Übernommen wird erst mit deiner Bestätigung.
- **Kosten:** Tokens und Suchanfragen werden bei jedem Lauf erfasst und zählen zum KI-Budget. Damit auch ein Betrag geschätzt wird, trägst du unter **Einstellungen** des Dienstes die Preise ein: je 1 Mio. Eingabe- und Ausgabe-Tokens und je 1000 Suchanfragen, in der Projektwährung. Ohne Preise steht der Betrag auf „unbekannt“. Sind weniger als 10 % des Budgets übrig, wartet ein Auftrag auf deine Bestätigung („Trotzdem starten“); das Budget wird vor jedem Auftrag geprüft.

## Recherche nur mit Suchdienst: die Fundliste (#836)

Auch ohne KI-Anbieter mit API kann die Action „Recherche“ suchen. Trage dafür in `ghostwriter.yml` bei `ai_providers.available` `tavily` ein und bei `ai_providers.research.search_tools` `[tavily]` (im Formular „KI-Dienste“ unter den ergänzenden Recherchequellen). Ist bei **Recherche** kein Dienst mit API-Schlüssel zugeteilt, sucht die Action nur und schreibt eine **Fundliste**. Es läuft keine KI in der Action und es entstehen keine KI-Kosten. Ist ein KI-Anbieter mit API zugeteilt, recherchiert wie bisher dieser; Tavily wird dann nicht benutzt.

- **Was entsteht:** die Laufdatei `run-NNN.md` mit `mode: search_only` und `status: handover`. Unter „Quellen“ stehen die Treffer (Titel, Link, Abrufdatum, Datum der Veröffentlichung, wenn Tavily es nennt, und ein Auszug); „Rechercheergebnisse“ sagt, dass noch nicht zusammengefasst ist. Der Abschnitt geht von „Geplant“ auf „Recherche“, die Kosten der Suche stehen im Kosteneintrag.
- **Zusammenfassen:** Das macht der Assistent beim nächsten Einstieg. Der Auftrag bleibt dafür in der Warteschlange und erscheint als „Fundliste bereit“ (wie die Rundumprüfung). Der Assistent fasst die Treffer zusammen, nennt nur Quellen der Fundliste, erfindet keine, füllt die Abschnitte der Laufdatei, setzt im Kopf `status: completed` und schließt den Auftrag mit `python3 scripts/jobs.py . complete --request <auftrag>` ab. Eine noch nicht zusammengefasste Fundliste zählt nicht als Vorwissen für spätere Recherchen.
- **Was an Tavily geht:** nur eine kurze Suchanfrage (höchstens 400 Zeichen): deine Fragestellung, sonst Titel und Ziel des Abschnitts. Nie Manuskripttext, Buchbeschreibung oder Vorwissen.
- **Schlüssel:** das Secret `TAVILY_API_KEY` (oder der Name unter `ai_providers.services.tavily.api_key_secret`). Der Schlüssel eines anderen Anbieters geht nie an Tavily, und der Schlüssel erscheint in keiner Ausgabe und keiner Datei. Die Action „Recherche“ (`.github/workflows/research.yml`) gibt das Secret als `GHOSTWRITER_RESEARCH_KEY_TAVILY` an die Warteschlange weiter.
- **Ohne Schlüssel:** Tavily läuft nur nach ausdrücklichem Einschalten: `ai_providers.research.search_options.tavily.keyless: true` in `ghostwriter.yml` (das Formular „KI-Dienste“ lässt diese Angabe unverändert). Ohne Secret und ohne Schalter bricht der Auftrag mit einer verständlichen Meldung ab. Tavily nennt diesen Betrieb „Keyless“: Die Suche geht ohne Konto an dieselbe Adresse, mit dem Kopf `X-Tavily-Access-Mode: keyless` statt des Schlüssels. Die Antworten sind laut Tavily dieselben wie mit Schlüssel, die Nutzung ist kostenlos, aber begrenzt („fair-use rate limit“; eine Zahl nennt die Doku nicht). Bei Erreichen des Limits antwortet Tavily in einem anderen Fehlerformat als mit Schlüssel; die Meldung erscheint dann unverändert am Auftrag. In Gratistarifen dürfen Anbieter Eingaben unter Umständen für eigene Zwecke nutzen; lies vor dem Einschalten die Bedingungen von Tavily.
- **Stand der Prüfung:** Anfrageformat (`POST https://api.tavily.com/search`, Schlüssel als `Authorization: Bearer`, `query`, `max_results`, `search_depth: basic`, `include_published_date`) und Antwortfelder (`results[].title`, `url`, `content`, `published_date`) sind am 29.11.2026 gegen die Dokumentation von Tavily (docs.tavily.com: Search, Headers & Authentication, Keyless, Credits, Rate Limits) abgeglichen; das Datum steht als `checked_at` in `providers.yml`. Das Veröffentlichungsdatum liefert Tavily nur mit `include_published_date` (Beta) und im Format „Tue, 11 Mar 2025 17:00:00 GMT“; die Fundliste schreibt es als JJJJ-MM-TT. **Noch offen:** die Datennutzung (Gratis- und Keyless-Betrieb; die Datenschutzseite von Tavily war bei der Prüfung nicht erreichbar) und der echte Probelauf mit Schlüssel.
- **Kosten:** Jede Suche wird erfasst (eine Suchanfrage je Lauf). Ein Betrag entsteht nur, wenn bei den Einstellungen des Dienstes `price_per_1k_searches` eingetragen ist; sonst steht er auf „unbekannt“. Laut Tavily (Stand 29.11.2026) kostet eine Suche mit `basic` einen Credit; das Konto „Researcher“ enthält 1.000 Credits im Monat ohne Kreditkarte, danach (Pay as you go) kostet ein Credit 0,008 US-Dollar, also 8 US-Dollar je 1000 Suchen. Wer das Gratiskontingent nutzt, trägt 0 ein; eine automatische Kostenbuchung 0 für Gratiskonten folgt mit Stufe 2.
- **Geplant (#836, Stufen 2 und 3, noch nicht umgesetzt):** Gratiskonto mit Kosten 0, Warten statt Fehlschlag bei erreichtem Limit, Hinweis zur Datennutzung im Formular und der Schalter im Formular „KI-Dienste“.

## Bilder colorieren mit eigenem Gemini-Zugang

Ist Google Gemini mit dem Secret `GEMINI_API_KEY` eingetragen, färbt die Action „Bild colorieren“ Schwarz-Weiß-Fotos ein und übernimmt davon nur die Farbe ([Fotos colorieren](BILDER-UND-REFERENZBILDER.md#fotos-colorieren-452)). Ein eigenes Bildmodell kannst du unter **Einstellungen** des Dienstes als **Modell** eintragen (ein Name mit `image`, z. B. `gemini-2.5-flash-image`); sonst gilt diese Vorgabe. Andere Bilddienste mit eigenem Secret laufen noch nicht über die Action.

## Medien erzeugen mit fal.ai (#701)

Für Bild, Video oder Ton gibt es die Auftragsart `media` der Hintergrund-Warteschlange. Die Action „Medien erzeugen (fal.ai)“ (`.github/workflows/media.yml`) arbeitet die Aufträge ab und braucht das Secret **`FAL_KEY`** ([API-Schlüssel als GitHub-Secret](#api-schlüssel-als-github-secret)). Ein Runner hat freien Internetzugang; Hosts müssen nicht freigegeben werden (anders als in einer Cloud-Sitzung, siehe [fal in einer Cloud-Sitzung](#fal-in-einer-cloud-sitzung-einrichten-803)). Das kostet Geld bei fal.ai, deshalb legt der Assistent einen Auftrag nur nach deiner ausdrücklichen Bestätigung an (Modell, Zahl der Aufrufe, geschätzter Preis). Jeder Auftrag wird zunächst genau einmal gesendet; Abbruch oder Zeitüberschreitung führen nie zu einem zweiten, bezahlten Aufruf, ein späterer Lauf holt das Ergebnis nur ab. Nach einem endgültigen 4xx-Fehler beim Abholen kann „Erneut versuchen“ einen neuen bezahlten Auftrag senden; die alte Kennung bleibt als `previous_request` dokumentiert. Es lassen sich Video, Bild und Ton erzeugen, je nach Modell. Den Schlüssel `FAL_KEY` und das Monatsbudget (`limits.ai_budget_monthly`) legt der Eigentümer des Repositorys fest; ist das Budget knapp, wartet der Auftrag auf Bestätigung. Ergebnisse sind Entwürfe im Arbeits-Branch (`media/<auftrag>/`), keine Freigabe. Geprüft (28.11.2026, auf den fal-Seiten gelesen): Der Kopf `Authorization: Key <FAL_KEY>` und die Queue-Adressen stimmen mit der fal-Dokumentation überein; GhostWriter nutzt die in der Antwort genannten Adressen für Status und Ergebnis und schickt den Schlüssel nur an `queue.fal.run`. Meldet fal einen abgeschlossenen Auftrag mit Fehler (zum Beispiel `content_policy_violation`), gilt er als endgültig fehlgeschlagen und wird nie automatisch neu gesendet. Preis und Vorgabemodell stehen in `providers.yml` (`prices.fal`, `model_defaults.fal.media`, Dienst unter `media_services`): Das Standardmodell `minimax/h3-max-turbo/image-to-video` (seit #879 Ersatz für das zum 4. Januar 2027 abgeschaltete `fal-ai/wan/v2.2-a14b/image-to-video/turbo`) kostet je Sekunde der angefragten Dauer (`params.duration`), je nach Auflösung (`params.resolution`, Vorgabe 768p): 0,025 USD (480p), 0,04 USD (768p) oder 0,08 USD (1080p), also etwa 0,20 USD für ein Video von 5 Sekunden in 768p; fehlt die Dauer im Auftrag, bleibt der Betrag „unbekannt“. Ohne `price_usd` im Auftrag rechnet GhostWriter mit diesem Preis (Preisseite und Testaufruf vom 1. Dezember 2026); für andere Modelle bleibt der Betrag „unbekannt“ (nie 0), bis `price_usd` angegeben oder ein Preis eingetragen ist. Credits bei fal werden vorab gekauft und verfallen nach 365 Tagen. Zu den Rechten am Ergebnis siehe [Rechte an fal-Ergebnissen](#rechte-an-fal-ergebnissen-832); die Modellseite trägt das Label „Commercial use“. Nutzungsbedingungen und Preise anderer Modelle liest du vorher auf der fal-Seite; GhostWriter trägt keine Preise aus dem Gedächtnis ein. Offen bleibt der Probelauf mit echtem Schlüssel (ein Clip, etwa 0,10 USD). **Kosten dem Abschnitt zuordnen (#755):** Im Auftrag kannst du mit `section`, `sections` oder `chapter` angeben, wofür das Medium entsteht. Die Kosten landen dann beim Abschnitt (ein Abschnitt), beim Kapitel (mehrere Abschnitte desselben Kapitels oder nur das Kapitel) oder, wie bisher, beim ganzen Buch (mehrere Kapitel oder ohne Angabe, etwa beim Buch-Teaser). Es wird nichts aufgeteilt und nichts umgebucht; die Summen in Abschnitt, Kapitel, Buch und Bibliothek stimmen, das Monatsbudget bleibt gleich.

**Figuren-Kennungen (#801):** fal-Characters aus Trainingsdatensätzen, LoRAs und Stimmen trägst du in `ghostwriter.yml` bei der Figur ein (`provider_names`, `age_stages`); das sind Kennungen, keine Schlüssel. Der Medienauftrag löst sie über `fal_media.figure_payload`/`figure_prompt` auf; `figurenbild.py prompt --anbieter fal --altersstufe …` zeigt den Prompt mit Kennung und Referenzbild. Fehlt eine Angabe oder ist sie mehrdeutig, bricht der Auftrag mit Klartext ab. Aufbau und Beispiel: [Bilder und visuelle Referenzen](BILDER-UND-REFERENZBILDER.md#kennung-je-anbieter-und-altersstufen-801).

**Schnittplan (#802):** Liegt `story/schnittplan.yml` vor, macht `python3 scripts/cutplan.py . produce` daraus je Einstellung einen `media`-Auftrag. Zuerst kommen Anzahl, Modell und geschätzte Kosten; erst `--confirm` bestätigt den ganzen Lauf, dann arbeitet die bestehende Warteschlange `media.yml` die Aufträge ab. Jeder Auftrag wird genau einmal gesendet; `status` zeigt wartet/läuft/fertig mit Ergebnisdatei und `request_id`. Aufbau: [Schnittplan](DATA-MODEL.md#schnittplan-802).

### fal in einer Cloud-Sitzung einrichten (#803)

In einer Cloud-Sitzung (Claude, Codex, Open WebUI) liegt der fal-Schlüssel nicht
im Repository, sondern als **Netzwerk-Secret** an der Cloud-Umgebung. Der Proxy
hängt ihn an Anfragen zu den Hosts, die du beim Secret einträgst. Ein Schlüssel
genügt; du brauchst nicht drei.

**Schlüssel anlegen:** fal-Dashboard → [Keys](https://fal.ai/dashboard/keys) →
**Create Key** → Preset **`API`**. Das Preset deckt Modellaufträge und die
Platform-API für Assets und Characters ab (`assets:read`, `assets:write`).
`SERVERLESS` brauchst du nur für eigene Deployments, `BILLING` nur für die
Abrechnung. Ein älterer `ADMIN`-Schlüssel hat mehr Rechte als nötig; lege besser
einen neuen `API`-Schlüssel an.

**Secret eintragen:** Cloud-Umgebung → **Network secrets** → **Add secret**.
Secret-Typ **Bearer** lassen, dann unter **Custom headers**: Header
`Authorization`, Prefix `Key`, Wert der fal-Schlüssel. Unter **Allowed websites**
alle Hosts eintragen:

| Host | Wofür |
|---|---|
| `queue.fal.run` | Modellaufträge: senden, Status, Ergebnis |
| `api.fal.ai` | Platform-API: Modelle, Nutzung, Assets, Characters |
| `fal.run` | synchrone Modellaufrufe und SDK-/CLI-Wege |
| `rest.alpha.fal.ai` | ältere Verwaltungsschnittstelle; nur eintragen, wenn ein Werkzeug sie noch aufruft |
| `*.fal.media` | Ergebnisdateien (signierte Adressen, ohne Schlüssel) |

`*.fal.ai` deckt `api.fal.ai` und `rest.alpha.fal.ai` mit ab; `*.fal.run` deckt
`queue.fal.run` mit ab. Für Ergebnis-Downloads zusätzlich `*.fal.media` in der
Netzwerkfreigabe der Umgebung lassen; die signierten Adressen tragen keinen
Schlüssel.

**Warum mehrere Hosts, aber ein Schlüssel?** fal nutzt für verschiedene Aufgaben
verschiedene Adressen, aber überall denselben Schlüssel im selben Header
(`Authorization: Key <schlüssel>`). Der Proxy schickt ein Secret nur an die
eingetragenen Hosts; deshalb steht die Hostliste am Secret, nicht am Schlüssel.

**Nach der Änderung:** Eine neue Sitzung starten; bestehende Sitzungen übernehmen
ein geändertes Secret nicht zuverlässig. Selbsttest ohne Kosten (die Antwort kommt
nur mit gültigem Secret):

```bash
curl -sS "https://api.fal.ai/v1/models?limit=1"
```

Kommt JSON, sitzt der Schlüssel. Ein Modellaufruf kostet; teste ihn erst nach
deiner ausdrücklichen Bestätigung.

**Action und Cloud-Sitzung unterscheiden sich:**

| | Action „Medien erzeugen“ | Cloud-Sitzung |
|---|---|---|
| Wo der Schlüssel liegt | GitHub-Secret `FAL_KEY` | Netzwerk-Secret der Cloud-Umgebung, außerhalb der Sitzung |
| Hosts | Runner hat offenes Netz, keine Hostliste | Proxy schickt das Secret nur an die eingetragenen Hosts |
| Änderung | neuer Workflow-Lauf liest das Secret | neue Sitzung nötig |
| Sichtbarkeit | im Workflow als Umgebungsvariable | nicht in den Umgebungsvariablen der Sitzung |

Ein Secret mit mehreren Hosts geht im Formular des Eigentümers. Hat dein Konto nur
die Rolle **Admin** oder **User**, nimmt das Formular **einen Host je Secret** und
kein Wildcard; lege dann mehrere Secrets mit demselben Schlüssel an (je Host
eines). Das ist der Grund, warum in manchen Konten drei Secrets erscheinen.

Keine Schlüsselwerte in Repository, Chat oder Beispielen. Gelesen am 14.12.2026
in der fal-Dokumentation (Keys, Queue, Platform-API) und der Claude-Dokumentation
zu Cloud-Umgebungen und Netzwerk-Secrets.

### Rechte an fal-Ergebnissen (#832)

**Keine Rechtsberatung.** Stand 28.11.2026, gelesen in den fal-Bedingungen
(ToS 8.9.2026, API Services, Acceptable Use Policy). Für einen Verkauf prüfe den
Einzelfall mit deiner Rechtsberatung.

- **Ergebnis:** Die [Terms of Service](https://fal.ai/legal/terms-of-service)
  (Stand 8.9.2026) weisen das Ergebnis weder dir zu noch beanspruchen sie es
  (4(c)). fal sichert nicht zu, dass es original ist oder keine Rechte Dritter
  verletzt. Die Nutzung erfolgt auf eigenes Risiko (16); die Haftung ist auf den
  größeren Betrag aus 50 USD oder dem in zwölf Monaten gezahlten Betrag begrenzt
  (17(b)).
- **Gleichheit:** Die [API Services](https://fal.ai/legal/api-services) sagen,
  dass Ergebnisse für andere Nutzer gleich oder ähnlich sein können.
- **Kommerzielle Nutzung:** 4(a) erlaubt die Nutzung für eigene persönliche oder
  interne geschäftliche Zwecke. Für Modelle Dritter können zusätzliche
  Bedingungen gelten (14(b)); eine Rangfolge ist nicht geregelt. Die Modellseite
  des Vorgabemodells trägt „Commercial use“ ohne Lizenztext. Die offenen
  Wan-Gewichte stehen unter Apache 2.0; ob fals Turbo-Variante dasselbe trägt,
  ist offen.
- **Auflagen:** Die [Acceptable Use Policy](https://fal.ai/legal/acceptable-use-policy)
  verbietet unter anderem Inhalte mit Minderjährigen, sexuelle Darstellungen
  realer Personen ohne Einwilligung, Deepfakes und Rechteverletzungen. Eine
  Kennzeichnungspflicht steht in den gelesenen Bedingungen nicht. Eingaben
  (Startbilder) müssen dir gehören (6(d)). Ein- und Ausgaben bleiben
  standardmäßig 90 Tage gespeichert; die Verarbeitung läuft in den USA.
- **Nicht gelesen:** DPA, fal.ai/verify und die MiniMax-Bedingungen; die
  KI-Kennzeichnung in der EU wurde nicht geprüft.

Für ein Buch, das du verkaufen willst: Lies die Bedingungen des eingesetzten
Modells selbst und frage bei fal nach (support@fal.ai). GhostWriter ersetzt diese
Prüfung nicht.

## Agent für Aufgaben

Es gibt nur **eine** Warteschlange, die Hintergrund-Warteschlange (siehe oben). Der „Agent für Aufgaben“ ist der Agent, der Aufgaben als Issues in GitHub (z. B. „Quelle in Abschnitt 2.3 prüfen“). Ein Agent kann ein Issue übernehmen, die Dateien bearbeiten und einen Pull Request anlegen. Standard ist **manuell**: Du arbeitest die Aufgaben im Chat ab.

Wenn du einen Agenten schon nutzt (zum Beispiel über ein GitHub-Copilot-Abo):

1. Trag ihn im Formular **KI-Dienste** ein und wähl ihn bei **Agent für Aufgaben** aus.
2. Die Einrichtung passiert beim Anbieter und in GitHub; folge dem Link **Website** im Formular. Meist weist man dem Agenten danach ein Issue in GitHub zu. Läuft der Agent als GitHub Action (z. B. Claude Code, Codex-Action, Gemini CLI), wähl unter **Einstellungen** den Zugang **API-Schlüssel** und hinterleg den Schlüssel als [GitHub-Secret](#api-schlüssel-als-github-secret). Agenten, die du in GitHub direkt zuweist (Copilot, Partner-Agenten), brauchen keinen eigenen Schlüssel.
3. Was der Agent ändert, kommt als Pull Request. **Freigaben bleiben immer bei dir im Chat**; ein Agent kann nichts freigeben, und ein geschlossenes Issue ist keine Freigabe.

## Einen Dienst später hinzufügen

1. Projektübersicht → Roboter-Symbol **KI-Dienste**.
2. **Weitere Dienste hinzufügen** aufklappen und den Dienst abhaken. Daneben führt **Anleitung** hierher (oder zur passenden Einrichtung) und **Website** zum Anbieter.
3. Unter **Einstellungen** (neben dem Namen des Dienstes) festhalten, wie du ihn nutzt: **Zugang** (Chat-App oder Website, API-Schlüssel, auf meinem Rechner …; bei API-Schlüssel der Name des [GitHub-Secrets](#api-schlüssel-als-github-secret)), **Modell** (leer = Standard), **Mit GitHub verbunden** (nur wenn du für diese App die [Verbindung](CONNECTOR-SETUP.md) eingerichtet hast), **Tarif**, **Kosten pro Monat** und eine **Notiz**. Aus dem Zugang ergibt sich, welcher Weg oben gilt.
4. Bei den Aufgaben auswählen, was der neue Dienst übernehmen soll.
5. **Speichern.** Die Änderung kommt wie jede andere in den Arbeits-Branch und gilt nach „Änderungen übernehmen“.

Einen Dienst nicht mehr nutzen: Haken entfernen und speichern. Aufgaben, die er hatte, fallen auf **wie Standard** zurück.

## Netzfreigaben (Allowed domains, #958)

Arbeitest du in einer Sitzung mit eingeschränktem Netz (Claude-Cloud-Umgebung, Code-Sitzung, Agent), gib die Hosts des Dienstes frei. Ein Eintrag ohne `*.` gilt nur für genau diese Adresse; Unteradressen brauchen das Wildcard. „Allow package managers“ bleibt angehakt, sonst schlagen Installationen fehl. GitHub-Actions-Läufe haben offenes Netz und brauchen das nicht.

| Dienst | Hosts |
|---|---|
| Wikipedia | `*.wikipedia.org` |
| Wikidata | `www.wikidata.org` |
| RIS (Österreich) | `*.bka.gv.at` |
| fal.ai | `*.fal.ai`, `*.fal.media`, `fal.run`, `queue.fal.run` |
| OpenAI | `api.openai.com` |
| Anthropic | `api.anthropic.com` |
| Google Gemini | `generativelanguage.googleapis.com` |
| Mistral | `api.mistral.ai` |
| xAI | `api.x.ai` |
| Perplexity | `api.perplexity.ai` |
| Cohere | `api.cohere.com` |
| DeepSeek | `api.deepseek.com` |
| OpenRouter | `openrouter.ai` |
| Tavily | `api.tavily.com` |
| Exa | `api.exa.ai` |
| Brave Search | `api.search.brave.com` |
| SerpAPI | `serpapi.com` |
| Semantic Scholar | `api.semanticscholar.org` |
| OpenAlex | `api.openalex.org` |
| Ollama, LM Studio (lokal) | `localhost` |

Ort der Einstellung: Claude → Projekteinstellungen → Cloud-Umgebung → Zahnrad → Allowed domains; ChatGPT/Codex sinngemäß. Eine gesperrte Quelle meldet Dienst, Hosts und diesen Ort, statt nur „nicht erreichbar“. Die Liste steht auch in `providers.yml` unter `hosts`.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
