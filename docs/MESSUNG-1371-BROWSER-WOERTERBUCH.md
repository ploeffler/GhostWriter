# Messung: deutsches Browser-Wörterbuch (Q437, #1371)

Stand 21.12.2026. Messung Teil 2 zur Machbarkeitsprüfung aus #1371: Größe, Speicher und
Zeit je Absatz eines deutschen Hunspell-Wörterbuchs im Browser, Fehlerklassen auf dem
Prüftext und Grenzen. Der Lizenzteil steht im Befund zu Q430; die Messung am Gerät
(Samsung A52s) bleibt bei Peter. Dieses Dokument ändert kein Programm und bindet nichts ein.

## Messaufbau

| Teil | Stand |
|---|---|
| Browser | Chromium 156.0.8078.129, headless, Linux-Container (Debian trixie), ohne GPU |
| Laufzeit | Node.js 24.22.3 für Aufbau, Bundle und Gegenproben |
| Bibliothek A | `nspell` 2.1.5 (MIT), JavaScript-Nachbau der Hunspell-Prüfung |
| Bibliothek B | `hunspell-asm` 4.0.2 (MIT), echte Hunspell-Engine als WebAssembly |
| Wörterbuch | `dictionary-de` 3.0.0 (GPL-2.0/3.0), igerman98 vom 07.12.2016 |
| Gegenprobe | Hunspell 1.7.2 als Programm (`hunspell -a`) auf denselben Dateien |
| Prüfgrundlage | `apps/web/probelauf-aufgaben-text.json`, 13 Absätze der Art `korrektur` mit 208 Wörtern |
| Speichermessung | `performance.measureUserAgentSpecificMemory()` nach Cross-Origin-Isolation, zusätzlich `performance.memory` |
| Wiederholungen | drei Läufe je Variante, Median und Ausreißer getrennt ausgewiesen |

Der Aufbau liegt als Wegwerfkopie außerhalb des Repositorys: ein statischer Server mit
`Cross-Origin-Opener-Policy` und `Cross-Origin-Embedder-Policy`, eine Seite je Bibliothek,
Chromium über `puppeteer-core` gesteuert. Das Wörterbuch wird als `index.aff` und
`index.dic` per `fetch` geladen, nicht im JavaScript eingebettet; so entsprechen die
Größen dem, was eine App tatsächlich übertragen müsste.

## Lizenz des Wörterbuchs

`dictionary-de` 3.0.0 ist **GPL-2.0 oder GPL-3.0** (igerman98, © 1998–2015 Björn Jacke,
Kopf der `index.aff` und beiliegende `license`). Die Bibliotheken sind unkritisch:
`nspell` und `hunspell-asm` stehen unter MIT, Hunspell selbst unter MPL 1.1, GPL 2 oder
LGPL 2.1 nach Wahl. Wird das Wörterbuch mit der App ausgeliefert, greift die GPL für das
Wörterbuch und die Weitergabe; die daraus folgenden Pflichten sind vor einer Einbindung zu
klären (Q430, #1371). Diese Messung trifft dazu keine Entscheidung.

## Größe

| Teil | entpackt | übertragen (gzip -9) |
|---|---|---|
| `index.dic` | 1.118.194 B (1,07 MiB) | 332.296 B |
| `index.aff` | 19.199 B | 4.428 B |
| Wörterbuch zusammen | 1.137.393 B | 336.724 B |
| npm-Paket `dictionary-de` | 1.142.963 B | 341.743 B (Tarball) |
| `nspell`, gebündelt und minifiziert | 10.444 B | 4.426 B |
| `hunspell-asm`, Browser-Build mit eingebettetem WASM | 779.742 B | 303.414 B |
| `hunspell-asm`, esbuild-Bundle | 745.777 B | 301.687 B |

Damit kostet der Weg über `nspell` rund **341 KB gzip** (Wörterbuch plus Bibliothek), der
Weg über `hunspell-asm` rund **638 KB gzip**. Das Wörterbuch lässt sich gut packen
(rund 70 % kleiner); der WASM-Teil von `hunspell-asm` ist mit 303 KB gzip der größere
Einzelposten.

## Speicher

| Messung | Wert |
|---|---|
| Chromium, leere Seite | 0,4 MB |
| Chromium, `nspell` mit geladenem Wörterbuch | 27,9–28,0 MB |
| Zuwachs durch `nspell` | rund **27,5 MB** |
| `hunspell-asm` in Node, Zuwachs der Prozessgröße (RSS) | rund **17,6 MB** |

`nspell` baut aus der 1,1-MB-Datei einen JavaScript-Index, der ein Vielfaches der Dateigröße
belegt. Die Zahl für `hunspell-asm` stammt aus Node, weil der Browser-Build sich in der
Messumgebung nicht laden ließ (siehe Grenzen); sie ist ein Anhaltspunkt, kein Browserwert.

## Zeit

Chromium, drei Läufe, jeweils kalt gestartet:

| Schritt | Wert |
|---|---|
| `fetch` für `index.aff` und `index.dic` | 10–13 ms |
| `nspell`: Wörterbuch auswerten (einmalig) | **451–589 ms** |
| `nspell`: Prüfung je Absatz (13 Absätze, 208 Wörter) | Median **0,015 ms**, erster Absatz 15,3–15,6 ms |
| `nspell`: Prüfung über alle Absätze | 7,4 ms je 100 Wörter einschließlich Aufwärmabsatz |
| `nspell`: Vorschläge für alle gefundenen Wörter | **439–474 ms**, je Wort 1,2–4,3 ms, ein Ausreißer 86,1 ms |
| `hunspell-asm` (Node): Prüfung je Absatz | 0,06–0,18 ms, erster Absatz 2,06 ms |
| `hunspell-asm` (Node): 1.010 Wörterbucheinträge prüfen | 10,2 ms |
| `hunspell-asm` (Node): Vorschläge je Wort | 25,25 ms |

Die Prüfung eines Absatzes ist bei beiden Bibliotheken unauffällig schnell. Teuer sind das
einmalige Auswerten des Wörterbuchs (bei `nspell` eine halbe Sekunde im Hauptthread) und die
Vorschläge. Ein Absatz mit drei bis vier falschen Wörtern kostet bei `nspell` rund 5–15 ms
zusätzlich, bei Hunspell rund 75–100 ms. Vorschläge gehören deshalb hinter eine bewusste
Anforderung (Klick auf das Wort), nicht in die laufende Prüfung.

## Fehlerklassen auf `probelauf-aufgaben-text.json`

Geprüft wurden die 13 Absätze der Art `korrektur` mit 208 Wörtern und 20 eingebauten
Fehlern. „Treffer“ heißt: das falsch geschriebene Wort wurde als falsch gemeldet.

| Fehlerart | Stellen | wortbasiert | `nspell` | Hunspell 1.7.2 |
|---|---|---|---|---|
| Tippfehler | 3 | 3 | 3 | 3 |
| Groß-/Kleinschreibung | 10 | 10 | 8 | 6 |
| Komma | 5 | 0 | 0 | 0 |
| Schiefer Satz | 2 | 0 | 0 | 0 |

Die acht Treffer von `nspell` bei der Groß-/Kleinschreibung sind nur zum Teil belastbar:
`lesen` und `herbst` lehnt es auch in der richtigen Schreibweise ab, der Treffer entsteht
also aus einer Falschmeldung. Hunspell erkennt `nacht`, `frau`, `unterschrift`, `küche`,
`wasser` und `minute`, aber nicht `das` (statt „dass“), `wichtigste` und `herbst`; die
letzten drei brauchen Kontextwissen.

Falschmeldungen im Prüftext:

| Bibliothek | falsch gemeldete Wörter | Anzahl |
|---|---|---|
| `nspell` | `schließen`, `warten`, `lesen`, `laut`, `herbst`, `Bürovorsteherin`, `Neumann` | 7 von 195 richtigen Wörtern (3,6 %) |
| Hunspell 1.7.2 | `Kessler`, `Dr`, `HGB`, `Mühlbach` (Eigennamen und Abkürzung) | 4 von 195 (2,1 %) |

Der Unterschied wird bei einer größeren Stichprobe deutlich. Von 1.010 Wörterbucheinträgen
akzeptiert Hunspell 712; `nspell` lehnt davon **83 ab (11,7 %)**. Das Muster ist eindeutig:
trennbare Verben und Präfixbildungen wie `abbiegen`, `abdunkeln`, `abmelden`, `anbeten`,
`anfertigen`, `annähern`, `aufstellen` gelten bei `nspell` als falsch. Es wertet die
Affixregeln der igerman98-Datei nicht vollständig aus; das gleiche Bild zeigt sich mit
`dictionary-de` 2.0.0 (33,9 % der Einträge abgelehnt gegenüber 29,5 % bei Hunspell, die
dort nur in Zusammensetzungen gültig sind). Ein Vergleich mit der echten Engine auf
denselben Dateien schließt einen Fehler des Wörterbuchs aus.

## Grenzen

- **Komma, Grammatik, Wortstellung und Kontext** prüft kein Wörterbuch. Fünf Kommafehler
  und zwei schiefe Sätze im Prüftext bleiben unentdeckt; `das`/`dass` und die
  Großschreibung von `wichtigste` ebenfalls.
- **Groß-/Kleinschreibung von Substantiven** erkennt Hunspell nur teilweise: `herbst`
  wurde akzeptiert, `minute` nicht. Verlässlich ist die Regel nicht.
- **Eigennamen, Abkürzungen und Fachwörter** erzeugen Falschmeldungen (`Kessler`, `Dr`,
  `HGB`, `Mühlbach`). Eine App bräuchte ein eigenes Wörterbuch dafür.
- **Zusammensetzungen** kann Hunspell bis zu einer Mindestlänge bilden, aber nicht alle
  fachlichen Komposita; `nspell` scheitert schon an den Präfixbildungen.
- **`nspell` ist für diesen Zweck nicht brauchbar.** 11,7 % falsch abgelehnte Wörter
  bedeuten bei einem Absatz mit 100 Wörtern im Schnitt rund zwölf rote Markierungen ohne
  Anlass.
- **`hunspell-asm` ließ sich im Browser nicht ohne Anpassung laden.** Das Paket ist für
  webpack gebaut; im esbuild-Bundle bricht es mit `TypeError: k is not a function` ab, und
  der Emscripten-Build direkt geladen ließ sich in der Messumgebung nicht initialisieren.
  Die Engine selbst ist in Node geprüft und stimmt mit dem Hunspell-Programm überein
  (`gehen`, `abbiegen`, `zurückführen`, `schließen` richtig, `troknete` falsch mit dem
  Vorschlag `trocknete`). Für eine Einbindung wäre ein eigenes Bundle nötig.
- **Umgebung statt Zielgerät.** Gemessen wurde in einem Container ohne GPU, headless und
  mit einem kleinen Prüftext. Die Zahlen sind Größenordnungen; die Messung am A52s und an
  einem echten Desktop bleibt offen.

## Entscheidungsvorschlag

1. **`nspell` nicht einbinden.** Die Falschmeldungen machen die Prüfung schlechter als
   keine Prüfung: Der Anwender klickt zwölf Mal auf ein Wort, das richtig ist.
2. **Wenn Orthografie gewünscht ist, dann `hunspell-asm` mit `dictionary-de`.** Preis:
   rund 638 KB gzip Download, rund 18 MB Speicher, unter 0,2 ms Prüfung je Absatz,
   rund 25 ms je Vorschlag. Das ist im Rahmen einer PWA tragbar, aber kein Nebenprodukt.
3. **Vorschläge nur auf Anforderung.** Die laufende Prüfung meldet nur Fundstellen; die
   Vorschlagsliste entsteht beim Klick auf das Wort.
4. **GPL vorher klären.** Ohne belastbares Lizenzurteil für die ausgelieferte App keine
   Einbindung (Q430).
5. **Eigennamen und Abkürzungen** brauchen eine eigene Wortliste, sonst bleibt jede vierte
   Falschmeldung stehen.
6. **Keine Einbindung in v1.9.x.** Das Issue verlangt dafür einen eigenen Auftrag samt
   Web-Bau, Cache und Doku; diese Messung liefert nur die Grundlage.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
