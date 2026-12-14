# Feedback from emails

[Deutsch](FEEDBACK-MAIL.md) · English

Collect feedback from readers and test readers that arrives by email and turn it
into findings in the existing review chain (#657). The core calls **no mail
service** and needs **no key**: a chat or mail connector supplies a JSON batch,
and `scripts/feedback_mail.py` recognises the messages, removes duplicates and
writes findings. Gmail, Outlook, Fastmail and Zoho connections stay in the
author's connector; a scheduled run is a scheduled session in the author's own
account, not a workflow with credentials.

## Book settings

```yaml
feedback:
  mail:
    enabled: true
    label: GhostWriter/Barawitzka
    subject_terms: [Barawitzka, feedback]
    recipients: [name+barawitzka@example.org]
    readers:
      anna@example.org: AB
      Bert: CD
      "sha256:…": EF
```

- `label`: Gmail label or mail folder per book. It may be a list; nested labels
  such as `GhostWriter/Barawitzka/2026` match as well.
- `subject_terms`: words in the subject. Book title, short title and working
  title match in addition; `subject_terms` is only needed for extra keywords.
- `recipients`: the book's recipient addresses, including plus addresses. They
  are compared only for recognition and never written into findings.
- `readers`: sender → reader code. The key may be an address, a display name or
  a `sha256:` fingerprint. Only the code enters the book. For the privacy-friendly
  route use a fingerprint:

```sh
python3 scripts/feedback_mail.py fingerprint reader@example.org
```

- `enabled: false` turns mail intake off; if the value is missing, the block is
  on. Without `feedback.mail`, nothing happens.

## Batch

The connector passes a JSON file or JSON on standard input:

```json
{
  "messages": [
    {
      "id": "gmail-18f...",
      "label": ["GhostWriter/Barawitzka"],
      "subject": "Feedback chapter 2",
      "to": ["name+barawitzka@example.org"],
      "from": "anna@example.org",
      "date": "2026-12-14",
      "text": "This passage feels too harsh: “Just tidy up.”",
      "items": [
        {"text": "This passage feels too harsh.", "quote": "Just tidy up.", "kind": "ton"}
      ]
    }
  ]
}
```

`items` is optional. Without `items`, `text` is split into paragraphs and list
items; a quotation in “…” or a line starting with `>` becomes the reference.
`section` may be a section ID or a number such as `1.2` and takes precedence over
quote search. `kind` is `fakt`, `kontinuitaet`, `ton`, `aufbau` or `buchweit`;
`schweregrad` is `gering`, `mittel`, `wesentlich` or `blockierend`.

## Workflow

```sh
python3 scripts/feedback_mail.py . ingest batch.json
python3 scripts/feedback_mail.py . ingest - --json
python3 scripts/feedback_mail.py . status
```

1. **Recognise:** label, subject, recipient or a checkout code `GW-…` from
   `checkouts.yml`; one match is enough.
2. **Deduplicate:** after processing, each message ID is stored in
   `editorial/feedback-eingang.yml` (schema `schemas/feedback-inbox.schema.json`).
   A second run does not add the same message again.
3. **Assign:** a quotation is searched in the manuscript; with several matches
   the first in book order wins and the report counts the finding as unclear.
   Without a match the finding is book-wide (`abschnitt: book`); a quotation
   without a match also counts as unclear.
4. **Findings:** `editorial/feedback-<date>.yml` in the `findings` format (schema
   `schemas/findings.schema.json`), source `leser:<code>, mail <date>`. The finding
   appears in the review (`hinweise.py collect`); the text stays unchanged and is
   decided only there.
5. **Same points:** the same finding at the same place becomes one entry with
   `nenner: 2` and the codes and sources of both readers (#570). Thus
   "2 mentions" appears as one topic.
6. **Report:** `editorial/feedback-<date>.md` names the number of messages,
   feedback items, assigned/book-wide/unclear and topics with several mentions.

Example (the command reports in German):

```text
Feedback-Mails: 3 neu, 0 schon verarbeitet, 1 nicht für dieses Buch.
3 Rückmeldungen: 2 zugeordnet, 1 buchweit, 0 unklar.
Befunde: 2 (1 Thema mit mehreren Nennungen).
```

`--dry-run` prints the report but writes neither findings nor the inbox.

## Privacy

- `editorial/feedback-<date>.yml` contains only the finding, the necessary
  excerpt, reader code, date and message reference; no complete email.
- `editorial/feedback-eingang.yml` contains only message IDs, date, code and
  finding references; no addresses and no email text.
- Attachments (DOCX, PDF, photos) are not processed by this command. Returns go
  through `checkin.py`, other material through `material.py`.
- No automatic reply to readers; offering a dialogue remains the author's own
  decision.

## Scheduled

The core contains no schedule and no credentials. A scheduled session in the
author's account calls the same command with the batch supplied by the connected
mail service. The general question of who runs autonomously with which access
stays with #65/#647; until then, running on request is the normal path.

## Checks and tests

```sh
python3 -m unittest tests.test_feedback_mail
python3 scripts/validate_project.py .
```

The check validates `feedback.mail`, the inbox and existing finding files. It
requires no connection and no key.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
