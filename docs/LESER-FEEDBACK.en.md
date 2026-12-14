# Reader feedback from the printed book

[Deutsch](LESER-FEEDBACK.md) · English

Part A (#1073): the owner uploads a photo of a page in a thread with repository
access. The thread reads the printed chapter code, checks and resolves it, finds
the place in the chapter and creates a feedback issue **in the book repository**
after the owner confirms. GhostWriter provides the format, the instructions and
the processing; bot, webhook and server are the owner's business. Part B (#1074)
puts the code into the footer of the print export.

## Code

```
GWF1-<ID><P>
```

- `GWF1` is the format marker and version 1. The proofreading code from
  `scripts/checkout_files.py` is `GW1|…`; `GWF1-…` is distinguishable from it.
- `<ID>` is six characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (without `0`,
  `1`, `I`, `L`, `O`), random and without meaning.
- `<P>` is a check character from the same alphabet.
- Example: `GWF1-K7F3Q9M`.
- The code applies **per chapter and edition**, not per page. The thread finds
  the page and paragraph in the image or the page text.

## Check character

Character value = position in the alphabet starting at 0 (`2` = 0, `3` = 1, …,
`Z` = 30). The check character is the weighted sum of the six character values
with the weights **10, 11, 12, 13, 14, 15** modulo 31; the result is the index in
the alphabet.

```
total = Σ value(id[i]) × (10 + i)   for i = 0 … 5
check = alphabet[total mod 31]
```

Test values:

| ID | Calculation | Check | Code |
| --- | --- | --- | --- |
| `K7F3Q9` | 793 mod 31 = 18 | `M` | `GWF1-K7F3Q9M` |
| `234567` | 205 mod 31 = 19 | `N` | `GWF1-234567N` |

Common misreadings: `O`/`0` instead of `Q`, `I`/`1` instead of `J`, `S` instead of
`5`, `B` instead of `8`, `Z` instead of `2`. `feedback.py check` suggests at most
three valid codes after a misreading; the first suggestion is the most likely
correction. A suggestion is never applied silently.

## Resolution

`feedback/kapitel-ids.yml` in the book (schema `schemas/feedback.schema.json`)
maps the codes:

```yaml
format: gwf1
buch: <short>
ids:
  K7F3Q9:
    auflage: 2
    kapitel: 3
    kapitel_id: ch-03-anfangen
    erzeugt: 2026-12-09
```

- `format` is `gwf1`, `buch` the book's short name.
- Each entry has `auflage`, `kapitel` (number when created), optional
  `kapitel_id` (stable chapter ID; it takes precedence over the number when
  resolving) and `erzeugt`.
- Entries are **never deleted**. A new edition gets new codes; old entries remain
  as history. If a chapter moves, `kapitel_id` leads to the right place.
- The file is book data and does not belong in the main repository.

## Book profile

In the book profile `ghostwriter.yml` (all fields optional):

```yaml
feedback:
  modus: kennung        # kennung | link; missing = kennung
  code: text            # qr | text; presentation in print (part B, #1074); missing = text
  link: "https://example.org/f/{kennung}"   # only for modus: link, with {kennung} or {id}
```

- `modus: kennung`: the code carries only `GWF1-<ID><P>`, no link.
- `modus: link`: QR code with `feedback.link`; the pattern needs `{kennung}` or
  `{id}`. Without a pattern the check reports an error; GhostWriter invents no
  default link and runs no target page.
- `feedback.code` describes the presentation in the book profile. The print
  switch is `typesetting.footer.code` (part B, #1074); `feedback.code` does not
  replace it.
- Without a `feedback` block, reader feedback is off.

## Code in the footer (part B)

`typesetting.footer.code` enables the code in the PDF:

```yaml
typesetting:
  footer:
    code: qr            # none | qr | text; missing = none
    rule: true
    page_format: "– {page} –"
feedback:
  modus: link           # kennung | link
  link: "https://example.org/f/{kennung}"
```

- `none`: the typesetting does not change.
- `text`: the readable code `GWF1-…` appears in the footer.
- `qr`: a QR code with the code (mode `kennung`) or the resolved link (mode
  `link`) appears in the footer; the readable code stands next to it.
- The code applies per chapter. During a build, missing codes for the edition are
  created with `feedback.py ids sync`; existing entries never change.
- In mode `link`, `feedback.link` needs `{kennung}` or `{id}`. Without a pattern
  the build stops with a message; GhostWriter invents no default link. Long links
  are reported because the QR becomes too fine; a shorter pattern helps.
- The QR is about 1.5 cm high and has a quiet zone. The code is printed as text
  below it so it stays readable without a camera.
- `footer.code` also works when the page number is in the header. `code_format`
  from #1027 remains reserved; the readable code is always set.
- `qr` needs `segno` (as does the proofreading QR). `pdf_formats.pdf` and
  `pdf_formats.pdf_print` can override `footer.code` individually.
- The omnibus leaves out the chapter code; the codes apply per book.

## Commands

In the book repository:

```bash
python3 scripts/feedback.py . check GWF1-K7F3Q9M
python3 scripts/feedback.py . resolve GWF1-K7F3Q9M
python3 scripts/feedback.py . ids sync --auflage 2
python3 scripts/feedback.py . print --auflage 2
```

- `check` checks format and check character and suggests corrections for a
  misreading.
- `resolve` returns book, edition, chapter and `kapitel_id`; an unknown code is
  an error, not a guess.
- `ids sync` creates missing codes for the chapters of an edition and changes no
  existing entries. Without `--auflage`, `project.current_edition` applies, or
  edition 1 if it is 0.
- `print` returns the codes of the edition in chapter order for manual entry in
  the footer.
- `--json` returns the same results for machines.

## Issue template

`templates/leser-feedback.md` (English `.en.md`) fills the issue in the book
repository:

- code, edition, chapter, paragraph
- match quality `sicher` (certain) or `unsicher` (uncertain)
- kind `Fehler`, `Wunsch`, `Frage` or `Lob` (error, wish, question, praise)
- summary in our own words
- sender as a pseudonym, channel
- suggested reply to the reader

Labels: `feedback`, `buch:<short>`, the kind and `rückmeldung-offen`. Praise is
only counted, not filed as an issue. A duplicate (same chapter ID and paragraph)
is noted as a "weitere Meldung" comment on the existing issue.

Example call (the owner creates the issue; no automation):

```bash
gh issue create --repo <owner>/<book-repo> \
  --title "Reader feedback GWF1-K7F3Q9M" \
  --body-file feedback/draft-GWF1-K7F3Q9M.md \
  --label feedback --label "buch:<short>" --label "rückmeldung-offen"
```

The same call through the REST API (do not store the token in files):

```bash
curl -sS -X POST \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/<owner>/<book-repo>/issues \
  -d @feedback/issue-GWF1-K7F3Q9M.json
```

`issue-GWF1-….json` contains `title`, `body` (from the template) and `labels`
(`feedback`, `buch:<short>`, the kind, `rückmeldung-offen`).

## Flow in the owner's thread

1. Determine the kind: photo of the page, screenshot or transcript.
2. Store: `quellen/feedback/<YYYY-MM-DD>-<code>/original.<ext>` unchanged; never
   overwrite. Images with people only in the private book repository.
3. Read the code and check it with `check`/`resolve`; unreadable → at most one
   short question, otherwise `offen`.
4. Find the place in the chapter of the right edition; state the match quality,
   show two or three candidates if uncertain.
5. Suggest kind and summary, write a suggested reply.
6. Search duplicates by chapter ID and paragraph.
7. Create the issue from the template **only after confirmation** (selection
   click).
8. Follow-up only on request: text errors as a revision task, program errors in
   the main repository, wishes/questions as the owner's decision.
9. Deliver the reply as text; the owner sends it. `rückmeldung-offen` stays until
   "sent".

## Your own bot

The format is the interface. A bot reads `GWF1-…`, checks the check character and
resolves the ID via `feedback/kapitel-ids.yml`. Unknown versions (`GWF2-…`) are
ignored until the owner supports them; never introduce `GWF2` without a transition
period. The code in print and the identifier stay the same; only the presentation
(text or QR, mode `kennung` or `link`) changes.

## Feedback from emails (#657)

`scripts/feedback_mail.py` accepts email feedback as a JSON batch from the chat
or mail connector. The core recognises messages by label, subject, recipient or
checkout code, removes duplicates by message ID and writes findings to
`editorial/feedback-<date>.yml`; the text stays unchanged. No live calls and no
credentials in the repository. Settings, batch format, privacy and the scheduled
run are described in [FEEDBACK-MAIL.en.md](FEEDBACK-MAIL.en.md).

## Privacy

- The issue contains only the code, edition, chapter, paragraph, match quality,
  kind, summary in our own words, pseudonym and channel.
- No name, no phone number, no photo, **no quotation from the book**.
- The original and page text stay in the owner's chat or the private book
  repository; no images to external services, no text recognition outside the
  chat, no identification of people in photos.
- No automatic issue without confirmation, no sending to the reader, no
  publication.

## Limits

Part A contains no print and no footer (part B, #1074), no bot, webhook or server
in the program and no change to the "Gegenlesen" checkout. The code is not an
approval and does not replace quality assurance.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
