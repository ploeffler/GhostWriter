# Leser-Feedback aus dem gedruckten Buch

Deutsch · [English](LESER-FEEDBACK.en.md)

Teil A (#1073): Der Owner lädt in einem Thread mit Repo-Hintergrund das Foto einer
Seite hoch. Der Thread liest die gedruckte Kapitelkennung, prüft und löst sie auf,
findet die Stelle im Kapitel und legt nach Bestätigung des Owners ein
Feedback-Issue **im Buch-Repo** an. GhostWriter liefert Format, Anleitung und
Bearbeitung; Bot, Webhook und Server sind Sache des Owners. Teil B (#1074) setzt
die Kennung in die Fußzeile des Druckexports.

## Kennung

```
GWF1-<ID><P>
```

- `GWF1` ist Formatkennung und Version 1. Der Gegenlesen-Code aus
  `scripts/checkout_files.py` heißt `GW1|…`; `GWF1-…` ist davon unterscheidbar.
- `<ID>` sind sechs Zeichen aus `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (ohne `0`, `1`,
  `I`, `L`, `O`), zufällig und ohne Bedeutung.
- `<P>` ist eine Prüfziffer aus demselben Alphabet.
- Beispiel: `GWF1-K7F3Q9M`.
- Die Kennung gilt **je Kapitel und Auflage**, nicht je Seite. Seite und Absatz
  findet der Thread im Bild bzw. im Seitentext.

## Prüfziffer

Zeichenwert = Position im Alphabet, beginnend bei 0 (`2` = 0, `3` = 1, …,
`Z` = 30). Die Prüfziffer ist die gewichtete Summe der sechs Zeichenwerte mit den
Gewichten **10, 11, 12, 13, 14, 15** modulo 31; das Ergebnis ist der Index im
Alphabet.

```
summe = Σ zeichenwert(id[i]) × (10 + i)   für i = 0 … 5
prüfziffer = alphabet[summe mod 31]
```

Testwerte:

| ID | Rechnung | Prüfziffer | Kennung |
| --- | --- | --- | --- |
| `K7F3Q9` | 793 mod 31 = 18 | `M` | `GWF1-K7F3Q9M` |
| `234567` | 205 mod 31 = 19 | `N` | `GWF1-234567N` |

Häufige Verlesungen: `O`/`0` statt `Q`, `I`/`1` statt `J`, `S` statt `5`, `B`
statt `8`, `Z` statt `2`. `feedback.py check` schlägt nach einer Verlesung
höchstens drei gültige Kennungen vor; der erste Vorschlag ist die
wahrscheinlichste Korrektur. Der Vorschlag wird nie stillschweigend übernommen.

## Auflösung

`feedback/kapitel-ids.yml` im Buch (Schema `schemas/feedback.schema.json`) ordnet
die Kennungen zu:

```yaml
format: gwf1
buch: <kürzel>
ids:
  K7F3Q9:
    auflage: 2
    kapitel: 3
    kapitel_id: ch-03-anfangen
    erzeugt: 2026-12-09
```

- `format` ist `gwf1`, `buch` das Kürzel des Buchs.
- Je Eintrag: `auflage`, `kapitel` (Nummer beim Anlegen), optional `kapitel_id`
  (stabile Kapitel-ID; geht bei der Auflösung vor der Nummer) und `erzeugt`.
- Einträge werden **nie gelöscht**. Eine neue Auflage bekommt neue Kennungen;
  alte bleiben als Verlauf stehen. Verschiebt sich ein Kapitel, führt
  `kapitel_id` zur richtigen Stelle.
- Die Datei ist Buchdaten und gehört nicht ins Hauptrepo.

## Buchprofil

Im Buchprofil `ghostwriter.yml` (alle Felder optional):

```yaml
feedback:
  modus: kennung        # kennung | link; fehlt = kennung
  code: text            # qr | text; Darstellung im Druck (Teil B, #1074); fehlt = text
  link: "https://example.org/f/{kennung}"   # nur bei modus: link, mit {kennung} oder {id}
```

- `modus: kennung`: der Code trägt nur `GWF1-<ID><P>`, keinen Link.
- `modus: link`: QR-Code mit `feedback.link`; das Muster braucht `{kennung}` oder
  `{id}`. Fehlt das Muster, meldet die Prüfung einen Fehler; GhostWriter erfindet
  keinen Standardlink und betreibt keine Zielseite.
- `feedback.code` beschreibt die Darstellung im Buchprofil. Der Schalter für den
  Druck ist `typesetting.footer.code` (Teil B, #1074); `feedback.code` ersetzt
  ihn nicht.
- Ohne `feedback`-Block ist das Leser-Feedback aus.

## Code in der Fußzeile (Teil B)

`typesetting.footer.code` schaltet den Code im PDF ein:

```yaml
typesetting:
  footer:
    code: qr            # none | qr | text; fehlt = none
    rule: true
    page_format: "– {page} –"
feedback:
  modus: link           # kennung | link
  link: "https://example.org/f/{kennung}"
```

- `none`: Der Satz ändert sich nicht.
- `text`: Die lesbare Kennung `GWF1-…` steht in der Fußzeile.
- `qr`: Ein QR-Code mit der Kennung (Modus `kennung`) oder dem aufgelösten Link
  (Modus `link`) steht in der Fußzeile; die lesbare Kennung steht daneben.
- Der Code gilt je Kapitel. Beim Bau werden fehlende Kennungen für die Auflage
  mit `feedback.py ids sync` angelegt; bestehende Einträge bleiben unverändert.
- Im Modus `link` braucht `feedback.link` `{kennung}` oder `{id}`. Fehlt das
  Muster, bricht der Bau mit einer Meldung ab; GhostWriter erfindet keinen
  Standardlink. Lange Links werden als Hinweis gemeldet, weil der QR sonst zu
  fein wird; ein kürzeres Muster hilft.
- Der QR ist etwa 1,5 cm hoch und hat eine Ruhezone. Die Kennung steht als Text
  darunter, damit sie auch ohne Kamera lesbar bleibt.
- `footer.code` wirkt auch, wenn die Seitenzahl im Kopf steht. `code_format` aus
  #1027 bleibt vorerst reserviert; die lesbare Kennung wird immer gesetzt.
- Für `qr` wird `segno` benötigt (wie beim Gegenlesen-QR). `pdf_formats.pdf` und
  `pdf_formats.pdf_print` können `footer.code` einzeln überstimmen.
- Der Sammelband lässt den Kapitelcode aus; die Kennungen gelten je Buch.

## Befehle

Im Buch-Repo:

```bash
python3 scripts/feedback.py . check GWF1-K7F3Q9M
python3 scripts/feedback.py . resolve GWF1-K7F3Q9M
python3 scripts/feedback.py . ids sync --auflage 2
python3 scripts/feedback.py . print --auflage 2
```

- `check` prüft Format und Prüfziffer und nennt bei einer Verlesung Vorschläge.
- `resolve` liefert Buch, Auflage, Kapitel und `kapitel_id`; eine unbekannte
  Kennung ist ein Fehler, kein Ratefall.
- `ids sync` legt für die Kapitel einer Auflage fehlende Kennungen an und ändert
  keine bestehenden Einträge. Ohne `--auflage` gilt `project.current_edition`,
  bei 0 die Auflage 1.
- `print` liefert die Kennungen der Auflage in Kapitelreihenfolge zum Einsetzen
  von Hand in die Fußzeile.
- `--json` gibt dieselben Ergebnisse maschinenlesbar aus.

## Issue-Vorlage

`templates/leser-feedback.md` (englisch `.en.md`) füllt das Issue im Buch-Repo:

- Kennung, Auflage, Kapitel, Absatz
- Trefferqualität `sicher` oder `unsicher`
- Art `Fehler`, `Wunsch`, `Frage` oder `Lob`
- Zusammenfassung in eigenen Worten
- Absender als Pseudonym, Kanal
- Antwortvorschlag an den Leser

Labels: `feedback`, `buch:<kürzel>`, die Art und `rückmeldung-offen`. Lob wird nur
gezählt, nicht als Issue angelegt. Ein Duplikat (gleiche Kapitel-ID und gleicher
Absatz) wird als Kommentar „weitere Meldung“ am bestehenden Issue vermerkt.

Beispiel für einen Aufruf (der Owner legt das Issue selbst an; kein Automatismus):

```bash
gh issue create --repo <owner>/<buch-repo> \
  --title "Leser-Feedback GWF1-K7F3Q9M" \
  --body-file feedback/entwurf-GWF1-K7F3Q9M.md \
  --label feedback --label "buch:<kürzel>" --label "rückmeldung-offen"
```

Derselbe Aufruf über die REST-API (Token nicht in Dateien ablegen):

```bash
curl -sS -X POST \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/<owner>/<buch-repo>/issues \
  -d @feedback/issue-GWF1-K7F3Q9M.json
```

`issue-GWF1-….json` enthält `title`, `body` (nach Vorlage) und `labels`
(`feedback`, `buch:<kürzel>`, Art, `rückmeldung-offen`).

## Ablauf im Owner-Thread

1. Art bestimmen: Foto der Seite, Screenshot oder Abschrift.
2. Ablegen: `quellen/feedback/<JJJJ-MM-TT>-<kennung>/original.<endung>`
   unverändert; nie überschreiben. Bilder mit Personen nur im privaten Buch-Repo.
3. Kennung lesen und mit `check`/`resolve` prüfen; unlesbar → höchstens eine
   kurze Frage, sonst `offen`.
4. Stelle im Kapitel der richtigen Auflage suchen; Trefferqualität nennen, bei
   Unsicherheit zwei oder drei Kandidaten zeigen.
5. Art und Zusammenfassung vorschlagen, Antwortvorschlag formulieren.
6. Duplikate über Kapitel-ID und Absatz suchen.
7. Issue nach Vorlage **erst nach Bestätigung** (Auswahl-Klick) anlegen.
8. Weiterverarbeitung nur auf Wunsch: Textfehler als Überarbeitungsauftrag,
   Programmfehler ins Hauptrepo, Wunsch/Frage als Entscheidung des Owners.
9. Rückmeldung als Text liefern; der Owner versendet. `rückmeldung-offen` bleibt
   bis „gesendet“.

## Eigener Bot

Das Format ist die Schnittstelle. Ein eigener Bot liest `GWF1-…`, prüft die
Prüfziffer und löst die ID über `feedback/kapitel-ids.yml` auf. Unbekannte
Versionen (`GWF2-…`) werden ignoriert, bis der Owner sie unterstützt; `GWF2` nie
ohne Übergangszeit einführen. Der Code im Druck und die Kennung bleiben gleich;
nur die Darstellung (Text oder QR, Modus `kennung` oder `link`) ändert sich.

## Feedback aus E-Mails (#657)

Rückmeldungen per E-Mail nimmt `scripts/feedback_mail.py` als JSON-Stapel vom
Chat- oder Mail-Konnektor auf. Der Kern erkennt die Mails über Label, Betreff,
Empfänger oder Checkout-Kennung, entdoppelt über Nachrichten-IDs und legt Befunde
in `editorial/feedback-<datum>.yml` an; der Text bleibt unverändert. Keine
Live-Aufrufe, keine Zugangsdaten im Repository. Einstellungen, Stapelformat,
Datenschutz und der geplante Lauf stehen in [FEEDBACK-MAIL.md](FEEDBACK-MAIL.md).

## Datenschutz

- Ins Issue gehen nur Kennung, Auflage, Kapitel, Absatz, Trefferqualität, Art,
  Zusammenfassung in eigenen Worten, Pseudonym und Kanal.
- Kein Name, keine Telefonnummer, kein Foto, **kein Buchzitat**.
- Original und Seitentext bleiben im Chat des Owners bzw. im privaten Buch-Repo;
  keine Bilder an externe Dienste, keine Texterkennung außerhalb des Chats, keine
  Erkennung von Personen auf Fotos.
- Kein automatisches Anlegen ohne Bestätigung, kein Versand an den Leser, keine
  Veröffentlichung.

## Grenzen

Teil A enthält keinen Druck und keine Fußzeile (Teil B, #1074), keinen Bot,
Webhook oder Server im Programm und keine Änderung am Checkout „Gegenlesen“. Die
Kennung ersetzt keine Freigabe und keine Qualitätssicherung.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
