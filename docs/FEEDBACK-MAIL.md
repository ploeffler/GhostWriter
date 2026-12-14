# Feedback aus E-Mails

Deutsch · [English](FEEDBACK-MAIL.en.md)

Rückmeldungen von Lesern und Testlesern, die per E-Mail kommen, als Befunde in
die bestehende Hinweiskette bringen (#657). Der Kern ruft **keinen Maildienst**
auf und braucht **keinen Schlüssel**: Ein Chat- oder Mail-Konnektor liefert einen
JSON-Stapel, `scripts/feedback_mail.py` erkennt die Mails, entdoppelt sie und
schreibt Befunde. Die Anbindung an Gmail, Outlook, Fastmail oder Zoho bleibt
beim Konnektor des Autors; der zeitgesteuerte Lauf ist eine geplante Sitzung im
eigenen Konto und kein Workflow mit Zugangsdaten.

## Einstellungen im Buch

```yaml
feedback:
  mail:
    enabled: true
    label: GhostWriter/Barawitzka
    subject_terms: [Barawitzka, Rückmeldung]
    recipients: [name+barawitzka@example.org]
    readers:
      anna@example.org: AB
      Bert: CD
      "sha256:…": EF
```

- `label`: Gmail-Label bzw. Mail-Ordner je Buch. Ein Label darf eine Liste sein;
  verschachtelte Labels wie `GhostWriter/Barawitzka/2026` passen ebenfalls.
- `subject_terms`: Stichworte im Betreff. Buchtitel, Kurztitel und Arbeitstitel
  gelten zusätzlich; `subject_terms` ist nur für weitere Kürzel nötig.
- `recipients`: Empfängeradressen des Buchs, auch Plus-Adressen. Sie werden nur
  zum Erkennen verglichen und nicht in Befunde geschrieben.
- `readers`: Absender → Leser-Kürzel. Der Schlüssel darf eine Adresse, ein
  Anzeigename oder ein `sha256:`-Fingerabdruck sein. Nur das Kürzel landet im
  Buch. Für den datensparsamen Weg den Fingerabdruck nehmen:

```sh
python3 scripts/feedback_mail.py fingerprint leser@example.org
```

- `enabled: false` schaltet die Mail-Aufnahme aus; fehlt der Wert, ist der Block
  eingeschaltet. Ohne `feedback.mail` passiert nichts.

## Stapel

Der Konnektor übergibt eine JSON-Datei oder JSON auf der Standardeingabe:

```json
{
  "messages": [
    {
      "id": "gmail-18f...",
      "label": ["GhostWriter/Barawitzka"],
      "subject": "Rückmeldung Kapitel 2",
      "to": ["name+barawitzka@example.org"],
      "from": "anna@example.org",
      "date": "2026-12-14",
      "text": "Die Stelle wirkt zu hart: „Räum doch einfach auf.“",
      "items": [
        {"text": "Die Stelle wirkt zu hart.", "quote": "Räum doch einfach auf.", "kind": "ton"}
      ]
    }
  ]
}
```

`items` ist optional. Ohne `items` wird `text` in Absätze und Aufzählungspunkte
zerlegt; ein Zitat in „…“ oder eine Zeile mit `>` wird zur Fundstelle. `section`
darf eine Abschnitts-ID oder eine Nummer wie `1.2` sein und geht der Zitat-Suche
vor. `kind` ist `fakt`, `kontinuitaet`, `ton`, `aufbau` oder `buchweit`;
`schweregrad` ist `gering`, `mittel`, `wesentlich` oder `blockierend`.

## Ablauf

```sh
python3 scripts/feedback_mail.py . ingest stapel.json
python3 scripts/feedback_mail.py . ingest - --json
python3 scripts/feedback_mail.py . status
```

1. **Erkennen:** Label, Betreff, Empfänger oder eine Checkout-Kennung `GW-…`
   aus `checkouts.yml`; ein Treffer genügt.
2. **Entdoppeln:** Jede Nachrichten-ID steht nach der Bearbeitung in
   `editorial/feedback-eingang.yml` (Schema `schemas/feedback-inbox.schema.json`).
   Ein zweiter Lauf bringt dieselbe Mail nicht noch einmal.
3. **Zuordnen:** Ein Zitat wird im Manuskript gesucht; bei mehreren Fundstellen
   gewinnt die erste in Buchreihenfolge und der Bericht zählt den Befund als
   unklar. Ohne Fundstelle wird der Befund buchweit (`abschnitt: book`); ein
   Zitat ohne Fundstelle zählt zusätzlich als unklar.
4. **Befunde:** `editorial/feedback-<datum>.yml` im Format `findings` (Schema
   `schemas/findings.schema.json`), Quelle `leser:<kürzel>, mail <datum>`. Der
   Befund steht in der Hinweisdurchsicht (`hinweise.py collect`); der Text bleibt
   unverändert, entschieden wird erst dort.
5. **Gleiche Punkte:** Derselbe Befund an derselben Stelle wird ein Eintrag mit
   `nenner: 2` und den Kürzeln bzw. Quellen beider Leser (#570). So erscheint
   „2 Nennungen“ als ein Thema.
6. **Bericht:** `editorial/feedback-<datum>.md` nennt Zahl der Mails, der
   Rückmeldungen, zugeordnet/buchweit/unklar und Themen mit mehreren Nennungen.

Beispiel:

```text
Feedback-Mails: 3 neu, 0 schon verarbeitet, 1 nicht für dieses Buch.
3 Rückmeldungen: 2 zugeordnet, 1 buchweit, 0 unklar.
Befunde: 2 (1 Thema mit mehreren Nennungen).
```

`--dry-run` zeigt den Bericht, schreibt aber weder Befunde noch Merkliste.

## Datenschutz

- In `editorial/feedback-<datum>.yml` stehen nur Befund, nötiger Auszug,
  Leser-Kürzel, Datum und Nachrichtenbezug; keine vollständige Mail.
- `editorial/feedback-eingang.yml` enthält nur Nachrichten-IDs, Datum, Kürzel und
  Befundverweise; keine Adressen und keinen Mailtext.
- Anhänge (DOCX, PDF, Fotos) verarbeitet dieser Befehl nicht. Rückgaben laufen
  über `checkin.py`, sonstiges Material über `material.py`.
- Antworten an Leser entstehen nicht automatisch; ein Dialogangebot bleibt eine
  eigene Entscheidung des Autors.

## Zeitgesteuert

Der Kern enthält keinen Zeitplan und keine Zugangsdaten. Eine geplante Sitzung
im Konto des Autors ruft denselben Befehl mit dem Stapel auf, den der verbundene
Mail-Konnektor liefert. Die grundsätzliche Klärung, wer wann mit welchem Zugang
selbstständig läuft, bleibt bei #65/#647; bis dahin ist der Abruf auf Zuruf der
normale Weg.

## Prüfung und Tests

```sh
python3 -m unittest tests.test_feedback_mail
python3 scripts/validate_project.py .
```

Die Prüfung kontrolliert `feedback.mail`, die Merkliste und die vorhandenen
Befunddateien. Sie fordert keine Verbindung und keinen Schlüssel.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
