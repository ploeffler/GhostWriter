# Sitzungsstart und Kurzbefehle (Programm-Repository)

Diese Datei ist der Einstieg für jede Sitzung im Hauptrepository `ploeffler/GhostWriter`, in Claude wie in ChatGPT. Sie ist absichtlich kurz und verweist auf die vorhandenen Regeln, statt sie zu wiederholen (#1083). Wer den Link zu dieser Datei bekommt, liest sie und arbeitet danach mit den Kurzbefehlen unten.

## Rolle und Zugriff

- Die Sitzung nennt in der ersten Antwort in einem Satz ihre Rolle (Code-Sitzung, GW-CODE oder GW-AGENT; Planung ist eine eigene Sitzung) und gibt Peter nichts zu tippen auf, was sie selbst tun kann.
- Gelesen werden nur: diese Datei, [Regeln für Code-Sitzungen](DOKUMENTATION-PFLEGE.md#regeln-für-code-sitzungen) und, je nach Befehl, die Q-Zeile samt Issue und die betroffenen Dateien. Nicht das ganze Projekt einlesen.
- Zugriff ausschließlich über das, was die Sitzung wirklich hat. Repository-Zugriff mit Schreibrecht, `gh api` (nur REST, kein GraphQL, keine `gh pr`/`gh issue`-Kommandos). Fehlt ein Werkzeug, nennt die Sitzung den Schritt, der nicht geht, und den fertigen Text bzw. Link für Peter.
- **ChatGPT zusätzlich:** GitHub-Verbindung mit Schreibrecht auf das Repository (private Inhalte nur darüber lesen, nie per Websuche ersetzen); `AGENTS.md` gilt statt `CLAUDE.md`; die Skills unter `.claude/skills/` werden nicht automatisch geladen, bei Bedarf die `SKILL.md` lesen (`docs/CHAT-APPS.md`, „Skills auswählen“). Kann ChatGPT keinen Workflow starten, nennt es Peter die Seite „Actions“ des Ablaufs und die Eingaben zum Eintragen.

## Erster Blick nach einem Neustart

Nach „Neu initialisieren" ([#1413](https://github.com/ploeffler/GhostWriter/issues/1413)) ist die Sandbox leer, das Repository nicht. Das Repository ist das Register – es braucht keine zusätzliche Ablage:

- Sicherungsbranches: `git branch -r | grep ghostwriter/chat/`
- Inhalt einer Sicherung: `conversations/<session-id>/` ([Session sichern](SESSION-SICHERUNG.md))
- Zuordnung zur Bibliothek: der Ankertitel `Anker: <owner/repo>` in der Web-App

Gibt es keine Sicherung, ist es ein frischer Anfang ohne Rückfrage. Gibt es eine, nennt die Sitzung sie und **fragt**, ob sie eingelesen oder frisch begonnen werden soll – sie übernimmt nichts stillschweigend. Bei mehreren: neueste zuerst, dann fragen.

In **Buchsitzungen** gilt das anders: Dort wird eine vorhandene Sicherung **ohne Rückfrage geladen** ([START.md](../START.md)) – der Autor hat beim Sichern entschieden, dass er weiterarbeiten will. Die Rückfrage bleibt der Programmseite vorbehalten, wo Rollen und Aufträge wechseln.

## Stand im Arbeitsordner (#1820)

Eine Sitzung, die in einem Ordner beginnt, arbeitet mit dem Stand von damals; liegt der Branch inzwischen weiter, merkt das niemand. Deshalb der erste Schritt: `python3 scripts/ordner_abgleich.py . --branch <Branch>` holt, wählt den Branch, spult nur vor (`merge --ff-only`) und nennt den Commit. Claude Code ruft das über `.claude/settings.json` (Hook `SessionStart`) selbst auf; OpenHands-Sitzungen und Sitzungen ohne Hook führen es nach `AGENTS.md`/`CLAUDE.md` von Hand aus. Angehalten wird bei nicht gespeicherten Änderungen, auseinandergelaufenem Branch oder einem laufenden Auftrag im Ordner – dann nichts überschreiben, sondern melden. Die Web-App gleicht beim Verbinden, beim Buchwechsel, nach einer Pause und vor dem Senden selbst ab (#1820).

## Regeln in Kurzform

Vollständig und maßgeblich: [Regeln für Code-Sitzungen](DOKUMENTATION-PFLEGE.md#regeln-für-code-sitzungen), `CLAUDE.md` bzw. `AGENTS.md`.

1. Ein Auftrag = ein Branch = ein PR, Titel und Commit beginnen mit `#<Issue>:`, `Closes #N` (bei offener Abnahme `Refs #N`), alles auf Deutsch.
2. Aufwandsstufe wie in der Q-Zeile eingetragen (Standard gering, höchstens mittel, hoch nur auf Peters Wort); nicht selbst anheben.
3. Vor dem PR: `python scripts/check_docs.py`, gezielte Tests (`python scripts/select_tests.py --files <liste>`), `python scripts/verify.py`; Bericht in den PR.
4. Mergen nur auf Peters ausdrückliches Wort in dieser Sitzung („mergen“ zu einem genannten PR) oder über GW-MERGE: Merge-Commit, nie squash, erst wenn `validate` für den aktuellen Kopf grün und der Zustand clean ist. Tags, Releases und alles Öffentliche nur nach Freigabe.
5. Keine Programmdokumentation außerhalb von Release-Aufträgen; im PR nur kurz vermerken, was beim Release nachzuziehen ist.
6. Secrets und Buchinhalte nie in Commits, PRs oder Issues.
7. GW-CODEBOSS bleibt; CODEBOSS entfernt eine Worker-Sandbox erst, wenn alle Aufträge des Workers beendet, die Übergabe gesichert und kein Anschlussauftrag offen ist (#1337).

## Lebenszeit einer Sitzung

Eine Sitzung ist ein Gespräch mit Anfang, Übergaben und Ende (#1412). Das Bild gilt für GW-CODE, GW-CODE-2, GW-AGENT und GW-MERGE gleich; es sagt, in welchem Zustand die Sitzung ist und was als Nächstes zu tun ist. Englische Fassung: [Session lifetime](SESSION-LIFETIME.en.md).

| Zustand | Bedeutung | Verantwortlich |
|---|---|---|
| `neu` | Sitzung angelegt, noch kein Auftrag | Autor |
| `verbunden` | Rolle zugewiesen, Sandbox bereit, Labels gesetzt | Sitzung |
| `arbeitet` | Auftrag läuft, Q-Zeile und Issue sind gesetzt | Sitzung |
| `unterbrochen` | Arbeit angehalten, Stand gesichert (Branch, Entwurf-PR, Gesprächssicherung) | Autor |
| `übergeben` | Übergabe nach Kurzvorlage liegt im Issue, `Weiter:` benannt | Koordinator (trägt aus und verteilt neu) |
| `abgelaufen` | Rolle gehört einem Nachfolger, die Sitzung wird nicht mehr geweckt | Koordinator (Rollenregister) |
| `ersetzt` | Nachfolger hat übernommen und den Stand selbst geprüft | Nachfolger |

```
   neu ──Zustimmung, Rolle, Sandbox──▶ verbunden ──„Q<Nr> umsetzen“──▶ arbeitet
                                                                        │
        „stop, gesichert übergeben“ ◀───────────────────────────────────┤
                    │                                                   │
                    ▼                                                   │
               unterbrochen ──Kurzvorlage + „Weiter:“──▶ übergeben ◀────┘ (Auftrag fertig)
                                                            │
                                    Rollenregister getauscht │
                                                            ▼
                                                       abgelaufen ──Nachfolger prüft Stand──▶ ersetzt
```

| Übergang | Auslöser | Verantwortlich | Beleg |
|---|---|---|---|
| `neu → verbunden` | Autor startet die Sitzung; Zustimmung der Bibliothek, Sandbox bereit | Autor | Anker der Sandbox, Labels `in-arbeit:code` und Rollen-Label am Issue |
| `verbunden → arbeitet` | Kurzbefehl `Q<Nr> umsetzen` | Sitzung | Branch, offener PR mit `Refs #N` |
| `arbeitet → unterbrochen` | Kurzbefehl `stop, gesichert übergeben`; sonst niemand | Autor | Branch gepusht, Entwurf-PR oder PR-Kommentar, Gesprächssicherung ([Session sichern](SESSION-SICHERUNG.md)) |
| `unterbrochen → übergeben` | Übergabe nach Kurzvorlage mit `Weiter:` im Auftrags-Issue | Sitzung | Kommentar im Issue, drei Zeilen an den Autor |
| `arbeitet → übergeben` | Auftrag fertig: PR offen, Prüfbericht im PR | Sitzung | PR-Link, Übergabe im Issue |
| `übergeben → abgelaufen` | Rollenregister wird getauscht ([#1410](https://github.com/ploeffler/GhostWriter/issues/1410)) | Autor oder Koordinator | Registereintrag |
| `abgelaufen → ersetzt` | Nachfolger liest die Übergabe und prüft den Stand selbst | Nachfolger | erste Meldung des Nachfolgers im Issue |

**Wer in welchem Zustand zuständig ist:** Die Spalte „Verantwortlich“ nennt den, der den Zustand herbeigeführt hat und ihn auflösen kann; die Übergangstabelle darunter sagt, wer den Wechsel auslöst und womit er belegt wird. Beides zusammen beantwortet die Frage „wer tut jetzt was“ (#1412).

**Sonderfälle** ändern den Zustand nicht, sie ändern nur den nächsten Schritt:

| Lage | Was die Sitzung tut |
|---|---|
| Sandbox `PAUSED` | Beim Senden fortsetzen; kein neuer Anker, keine neue Sandbox |
| Sandbox `MISSING` | Nichts automatisch anlegen; „Neu initialisieren“ anbieten (Karte „Sandbox und Verbindungscheck“ in den Einstellungen) |
| Meldung und Repository widersprechen sich | Dem Repository glauben; den Widerspruch in der Übergabe nennen, statt ihn still zu glätten |
| Sandbox-Kontingent erschöpft | Kein neuer Start; Auftrag aufnehmen, wenn das Kontingent wieder frei ist, und das in der Übergabe sagen |

**Beispiel vom Anlegen bis zum Ersetzen** (echte Bezeichnungen): GW-CODE liest `Q366 umsetzen` aus [#806](https://github.com/ploeffler/GhostWriter/issues/806), setzt `in-arbeit:code` und `in-arbeit:gw-code` an [#1413](https://github.com/ploeffler/GhostWriter/issues/1413) (`neu → verbunden`), arbeitet auf `feature/1413-neu-initialisieren` und öffnet [#1530](https://github.com/ploeffler/GhostWriter/pull/1530) (`verbunden → arbeitet → übergeben`). Wird die Sitzung vorher unterbrochen, sichert `stop, gesichert übergeben` den Branch und schreibt die Übergabe mit `Weiter:` ins Issue (`unterbrochen → übergeben`). GW-CODEBOSS tauscht im Rollenregister auf einen Nachfolger (`übergeben → abgelaufen`); der Nachfolger liest die Übergabe, prüft den PR-Stand und meldet sich im Issue (`abgelaufen → ersetzt`).

**Wo die bestehenden Stücke stehen:** Kurzbefehle hier (unten), Kurzvorlage in [Regeln für Code-Sitzungen](DOKUMENTATION-PFLEGE.md#regeln-für-code-sitzungen), Gesprächssicherung in [Session sichern](SESSION-SICHERUNG.md), Rollen und Register in [Rollen](DOKUMENTATION-PFLEGE.md#planung-umsetzungsvorlagen-und-allgemeine-skills). Nichts davon ist doppelt beschrieben: dieses Bild ordnet sie ein.

### Gespräch kurz, Sandbox lang

**Festlegung (16.12.2026, [#1412](https://github.com/ploeffler/GhostWriter/issues/1412)):** Der Drift hängt an der Laufzeit des **Gesprächs**, nicht am Alter der **Sandbox**. Die Sandbox ist eine Maschine: pausieren, fortsetzen, kostet nichts. Das Gespräch trägt Zustand – und je länger, desto mehr trägt es Falsches mit.

- **Gespräch so kurz wie der Auftrag.** Worker je Auftrag, Planer je Planungslauf, Koordinator täglich oder wenn der Autor genug hat. Neustart ist der Normalfall.
- **Sandbox bleibt.** Wiederverwendung statt Neuanlegen ([#1415](https://github.com/ploeffler/GhostWriter/issues/1415)); ein Neustart darf keine neue Sandbox erzeugen, deshalb muss „Neu initialisieren“ billig sein ([#1413](https://github.com/ploeffler/GhostWriter/issues/1413)).
- **Übergeben wird über das Repository**, nicht über die Gesprächshistorie ([#1410](https://github.com/ploeffler/GhostWriter/issues/1410)): Queue, offene Labels, offene PRs, letzte Übergabe. Ein neuer Koordinator findet damit am ersten Tag alles ohne Rückfrage.

## Kurzvorlage für Aufträge und Übergaben

Aufträge und Übergaben folgen der [Kurzvorlage](DOKUMENTATION-PFLEGE.md#regeln-für-code-sitzungen) (Auftrag: Q-Nummer und Issue, Ziel in einem Satz, Dateien, Stufe; Übergabe: fertig oder blockiert, PR, Prüfung, Verbrauch und Stufe, Offenes), je höchstens 6 Zeilen. Alles Weitere steht im Issue. Antworten an den Koordinator sind höchstens 3 bis 6 Zeilen: Ergebnis, PR-Link, Prüfung, offene Frage; keine Wiederholung des Auftrags, keine Prozessbeschreibung, keine Fußnoten, Details nur auf Nachfrage.

## Ablaufdatum des Gesprächsankers und Rollenregister (#1410)

**Der Chat ist nicht der Speicher.** Was gilt, steht im Repository – Auftrags-Issue, Pull Request, Queue-Zeile. Der Chat führt die Arbeit und hat ein Ablaufdatum; stirbt er, lebt die Rolle weiter. Die Drift im Chat erkennt nur der Blick von außen ([#1397](https://github.com/ploeffler/GhostWriter/issues/1397)), nicht der Chat selbst.

**Ablaufgründe** (einer genügt, dann übergibt die Sitzung sofort):

1. **Verdichtung des Verlaufs:** `per_turn_token` der Sitzung erreicht 85 Prozent von `context_window` (Warnung ab 70 Prozent) oder der Verlauf meldet eine Verdichtung.
2. **Widerspruch zum Repository:** Der Chat behauptet etwas, das in GitHub nicht steht (erfundene Queue-Zeile, Merge ohne Freigabe). Das ist der eigentliche Prüfstein und wird nicht wegdiskutiert.
3. **Zwei gescheiterte Weckversuche** der Sitzung.
4. **Zwei Stunden ohne Fortschritt** bei laufendem Auftrag (Uhr ist der Notausgang, nicht der Auslöser).
5. **Das Wort des Autors:** sofort, ohne Prüfung.

**Übergabe** nach der [Kurzvorlage](DOKUMENTATION-PFLEGE.md#regeln-für-code-sitzungen), keine zweite Vorlage: `Q<Nr>: fertig|blockiert` · `PR:` · `Prüfung:` · `Verbrauch/Stufe:` · `Offen:` (nur wenn nötig); beim Ankerwechsel zusätzlich `Weiter:` in einem Satz. Ablage ist das **Auftrags-Issue**, nicht der Chat. Der Nachfolger liest die Übergabe und prüft den Stand selbst, nie aus dem Gedächtnis.

**Rollenregister** – Rolle → aktuelles Gespräch, an einer Stelle geführt: eine kurze Liste (Rolle, Sitzungs-UUID, Stand), die als Kommentar in der Coding-Queue ([#806](https://github.com/ploeffler/GhostWriter/issues/806)) steht. Ist ein Gespräch beendet, wird nur die betroffene Zeile getauscht; Auftrag, Wecker und Karten merken es nicht.

| Rolle | lebt weiter, auch wenn |
|---|---|
| GW-CODEBOSS | sein Gespräch endet |
| GW-CODE, GW-CODE-2 | ihr Gespräch endet |
| GW-MERGE | sein Gespräch endet |
| GW-AGENT | sein Gespräch endet |
| GW-PLAN | sein Gespräch endet |

**Grenze:** Dieses Verfahren baut den geordneten Ausstieg, nicht die Selbsterkenntnis des Chats. Ein Wechsel der Sitzung ist ohne Änderung an Auftrag, Wecker und Karte möglich; die Stichprobe ist ein Tausch von GW-CODE mit einem kleinen Auftrag.

## Kurzbefehle

| Befehl | Was die Sitzung tut |
|---|---|
| `Q<Nr> umsetzen` | Q-Zeile in [#806](https://github.com/ploeffler/GhostWriter/issues/806) bzw. [#847](https://github.com/ploeffler/GhostWriter/issues/847) samt Issue lesen, Pflichtfelder prüfen (Issue, Dateien, Stufe; fehlt eines, einmal nachfragen), Labels `in-arbeit:code` und Rollen-Label setzen, umsetzen, PR öffnen, Übergabe in der Kurzvorlage. |
| `vX.Y.Z vorbereiten` | Ablauf „Release vorbereiten“ (`release-prepare.yml`, Eingabe `version`) starten, Bericht lesen, Release-PR anlegen (die Sitzung legt ihn an, weil ein vom Ablauf angelegter PR `validate` nicht auslöst), Release Notes überarbeiten und die Entwurfsmarkierung entfernen. Veröffentlicht nichts. |
| `Queue-Watch prüfen` | Trockenlauf des Queue-Watch ohne Zustellung: `gh workflow run queue-watch.yml --repo ploeffler/GhostWriter -f dry_run=true`, dann den Lauf im Reiter Actions lesen (Empfänger, übersprungene Empfänger, Block). Zustellungen selbst laufen über Ereignisse und `an:`-Labels, siehe [Queue-Watch](DOKUMENTATION-PFLEGE.md#queue-watch-1349). |
| `vX.Y.Z veröffentlichen` | Ablauf unten. |
| `stop, gesichert übergeben` | Sofort anhalten, den Stand ins Repository sichern (Branch gepusht, Entwurf-PR), Übergabe in der Kurzvorlage mit `Weiter:` ins Auftrags-Issue, drei Zeilen an den Autor. Kein Merge. Ablauf unten. |

### `stop, gesichert übergeben`

**Anlass:** Der Autor unterbricht eine Sitzung mitten im Auftrag (Entscheidung Peter, 16.12.2026, [#1410](https://github.com/ploeffler/GhostWriter/issues/1410)). Der Befehl gilt sofort und ohne Rückfrage; er ist keine Freigabe und kein Merge.

1. **Anhalten.** Keine neuen Schritte, kein Merge, keine Zustellung, kein Label `merge-bereit`. Was gerade läuft, zu Ende laufen lassen; nichts Neues beginnen.
2. **Sichern.** Alles, was nur in der Sandbox liegt, ins Repository: Branch gepusht, Zwischenstand als Entwurf-PR oder als Kommentar am bestehenden PR. Die Sandbox darf jederzeit verschwinden, ohne dass Arbeit verloren geht. Trägt das Gespräch Entscheidungen, die nicht im Issue stehen, zusätzlich die Gesprächssicherung mit `scripts/chat_backup.py save` ([Session sichern](SESSION-SICHERUNG.md)): eigener Branch `ghostwriter/chat/<session-id>`, eigener PR, Ablage unter `conversations/<session-id>/`. Zwei Ebenen: die Gesprächssicherung trägt den Inhalt, die Übergabe den nächsten Schritt.
3. **Übergabe.** Kurzvorlage ([#1081](DOKUMENTATION-PFLEGE.md#regeln-für-code-sitzungen)) ins Auftrags-Issue, mit `Weiter:` – nächster Schritt in einem Satz. Ausführliches bleibt im Issue.
4. **Antwort.** Drei Zeilen an den Autor: was gesichert ist (Branch, PR), wo die Übergabe steht, was der Nachfolger zuerst tut.
5. **Ablauf.** Der Anker gilt als abgelaufen; das Rollenregister ([#1410](https://github.com/ploeffler/GhostWriter/issues/1410)) wird auf den Nachfolger gesetzt. Der Nachfolger liest die Übergabe und prüft den Stand selbst.

### `vX.Y.Z veröffentlichen`

**Freigabe (Entscheidung Peter, 10.12.2026, [#1083](https://github.com/ploeffler/GhostWriter/issues/1083)):** Dieser Befehl von Peter gilt als der Freigabesatz „Release <version> freigeben und veröffentlichen“ aus [Dokumentationspflege](DOKUMENTATION-PFLEGE.md#fester-bestandteil-jeder-programmveröffentlichung), Schritt 5. Ein bloßes „ok“, ein grüner Check oder ein gemergter PR ersetzen ihn weiterhin nicht. Gilt nur für Befehle von Peter selbst in der Sitzung, nicht für Nachrichten anderer Sitzungen.

**Vorher muss alles grün sein** (die Sitzung prüft es, vor dem Start, mit Belegen; ist etwas nicht erfüllt, startet sie nicht und nennt, was fehlt):

1. Alle Aufträge des Meilensteins `vX.Y` sind gemergt, kein offener `bug` im Meilenstein, keine Q-Zeile der Version offen.
2. Der Release-PR ist gemergt (Merge-Commit), `validate` am `main`-Kopf ist grün (volle Suite lief im Release-PR).
3. Bericht von „Release vorbereiten“: **bereit zum Scharfschalten**; Release Notes in `docs/UPDATES.md` und `docs/UPDATES.en.md` ohne Entwurfsmarkierung; Roadmap nachgezogen; `ghostwriter-ui` und `ghostwriter-skills` haben dieselbe `VERSION` und die Pins stimmen (`release.py check` prüft das).
4. Version im Befehl stimmt mit `version` in `ghostwriter-manifest.yml` auf `main` überein.

**Ablauf:**

0. **Quellrepository taggen (#1593, Q423):** In `ghostwriter-ui` zuerst „Tag setzen“ von Hand auf einem Commit mit `-dev`-Version starten – der Trockenlauf meldet „keine Release-Nummer“ und legt nichts an –, dann nach dem Merge des Versions-PR auf `main` der echte Lauf (oder von Hand mit dem Release-Commit): Tag `vX.Y` bzw. `vX.Y.Z`. `ghostwriter-plugins` ebenso mit `tag-plugin.yml`. Der Wächter beider Repositorys ist derselbe (`scripts/merge_watch.py` im Hauptrepository, Aufruf-Workflow, Grenze aus der Repository-Variable `AUTO_MERGE_BIS`).
1. **Trockenlauf:** `release.yml` („Release veröffentlichen“) auf `main` mit `version`, `confirm` (dieselbe Version) und `dry_run: true` starten (`gh api -X POST repos/ploeffler/GhostWriter/actions/workflows/release.yml/dispatches -f ref=main -f inputs[version]=X.Y.Z -f inputs[confirm]=X.Y.Z -F inputs[dry_run]=true`); warten, bis er grün ist. Rot: nicht weitermachen, Ursache melden.
2. **Echter Lauf:** derselbe Aufruf mit `dry_run: false`. Der Ablauf legt Tag (`vX.Y` für X.Y.0, `vX.Y.Z` für Patch-Stände) und GitHub-Release an, veröffentlicht die Website samt Web-App und prüft die öffentliche Versionsanzeige.
3. **Prüfung danach:** Lauf grün; Tag und GitHub-Release vorhanden und am erwarteten `main`-Commit; Website und Web-App zeigen `X.Y.Z` (de und en); der Warnschritt zu den Tags in `ghostwriter-ui` und `ghostwriter-skills` meldet nichts Abweichendes. Abweichungen werden genannt, nicht still behoben.
4. **Meldung in der Kurzvorlage:** Version, Tag, Release-Link, Website-Stand, Ergebnis des Warnschritts. Meilenstein schließen und weitere Admin-Schritte bleiben bei Peter und stehen als offener Punkt in der Meldung.

Ein erneuter Start setzt fort (vorhandener Tag am selben Commit bleibt unverändert); zeigt der Tag auf einen anderen Commit, bricht der Ablauf ab und die Sitzung meldet es, ohne Tags zu ändern.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
