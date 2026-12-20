# Editorial review: review types and full chapter check

[Deutsch](LEKTORAT.md) · English

These review types and the full chapter check that combines them are focused chat assignments. They extend
[quality assurance](QUALITY-ASSURANCE.en.md); its scope, correction loop,
severity levels and approval rules remain binding. They are not automated
program runs and require no additional AI service.

## Choose a review type

| Review type | Main question | Example |
|---|---|---|
| Structural review | Does the structure support the intended experience or argument? | “Structural review of chapter 3.” |
| Language review | Is the text clear and faithful to the agreed voice? | “Language review of section 2.3.” |
| Proofreading | What spelling, punctuation and consistency errors remain? | “Proofread chapter 4.” |
| Full chapter check (#447) | What is still open in this chapter, and what of it can be fixed without the author? | “Full check of chapter 3”, “Check chapter 3 completely” |

Understand equivalent requests such as “Check chapter 3 for structure and
pacing.” Proceed when the requested type is clear. For a general editorial
request, suggest the appropriate type based on the draft's stage; ask only
when a consequential ambiguity remains. When several types are requested,
review structure, then language, then proofread. Do not turn an explicit
proofreading request into an unsolicited structural revision.

## Shared assignment

- Record the book, complete affected unit, review type and identifiable text
  version. Read the book profile, confirmed facts, style and relevant neighboring
  text. Disclose missing prerequisites; do not invent facts or approvals.
  Chapter revision must also satisfy the existing
  [availability check](../START.md#8-start-des-laufenden-schreibbetriebs) (German).
- Read the complete relevant text before judging it. Explicitly exclude
  unavailable or unread material, including material omitted because of size.
  Do not describe a partial review as a complete chapter or book review.
- Make findings locatable through chapter/section identifiers, paragraphs or
  brief excerpts. Distinguish problem, impact and possible direction of change.
  Mark uncertainty as a query and respect intentional project choices.
- A review request initially produces a diagnosis in chat. It does not authorize
  manuscript, profile or status changes or uploads. Perform corrections already
  expressly requested within their authorized scope, then reread the complete
  affected context. Persist reports only in the permitted book storage under a
  saving assignment; keep book data out of product documentation.

## Structural review

Work from the overall purpose down to chapter and section functions. Prioritize
major issues; defer sentence polish where structural changes are needed.

**Narrative books:** Review the reader promise, causality, motivation, character
arcs, chronology and knowledge states. Do scenes serve the agreed purpose?
Are setup and payoff connected? Check pacing, transitions and information
flow. Quiet scenes do not require artificial escalation.

**Nonfiction:** Review the main question, audience, argument, introduction of
terms, prerequisites, evidence, counterarguments and conclusions. Chapters
should advance understanding; do not force dramatic conflict. A manuscript
statement is not verified evidence. Flag source questions; a full external
fact-check is a separate assignment.

Suggest cuts, moves, splits, combinations or additions as justified directions.
Do not present new events, claims or structural choices as settled decisions.

## Language review

First understand the agreed voice from the book profile and available confirmed
style samples. Review clarity, references, perspective, tense, register, rhythm,
word choice, imagery, dialogue, repetition and over-explanation. For nonfiction,
pay particular attention to terminology and understandable reasoning.

Describe recurring patterns using representative locations; a single instance
does not establish a book-wide pattern. Do not automatically normalize deliberate
fragments, dialect, repetition, ambiguity or unusual rhythm. Do not replace
missing style requirements with personal preferences. Query changes that may
alter meaning.

## Proofreading

Read the complete text slowly and linearly against agreed language and spelling
conventions: spelling, grammar, punctuation, missing or duplicated words, names,
numbers, variants, references, headings, paragraph/scene markers and remnants
left by revisions. Follow the project's language variety, including German,
Austrian and Swiss conventions where relevant; do not impose English rules.

**Light characteristics (#1102):** Write the characteristic, colour and rhythm
in one form across the book: a dot after the characteristic group, a space
before the unit, and no spaces inside groups or mixed colours. The target form
is `Fl.W 4 s`; likewise `Fl.R 3 s`, `Fl(2)R 10 s`, `Fl.WRG 5 s`, `F.R`,
`Q(9) 15 s`, `Oc.WRG 12 s`. Height and range stay as before:
`Fl.W 4 s, 9 m, 5 sm`. If the source leaves out the colour, keep it open and
report it as a note; never guess. Report deviations such as `Fl R 3s` or
`Fl(2)R 10s` as a note rather than blocking them; the checklist is in
[`templates/qa/feuerkennungen.yml`](../templates/qa/feuerkennungen.yml).
Do not silently align approved sections: bundle the alignment with the next
editorial pass or a separate step with explicit approval and re-approve the
affected sections together.

Locate individual errors. Group recurring errors and identify their scope.
Report larger structural or voice problems separately without silently rewriting
them. They can still prevent a positive overall result. Without a rendered
output, do not claim to have checked page breaks, hyphenation, type area or
print layout.

## Report and result

Use the existing [review report](QUALITY-ASSURANCE.en.md#review-result), adding
the review type and a short prioritized editorial assessment:

1. Book, text version, review type, scope and references actually read.
2. Brief overall assessment; identify strengths worth preserving when useful.
3. Findings with location, severity, rationale and direction of change.
4. Recommended revision order, unresolved author decisions and corrections
   already authorized and actually performed, clearly distinguished.
5. Result with limits: **passed**, **passed with notes** or **not passed**.
   If material is insufficient, state **not fully reviewable** and identify
   missing parts; do not claim a positive result.

The result applies only to the named review type and version. Passing
proofreading does not establish a structural review. Unresolved blocking or
significant issues prevent a positive result under quality assurance.
No report automatically grants author approval or changes status.

When the report is stored in `editorial/` as part of a save request, record the
run in the check log in the same commit (#331):
`python3 scripts/checks.py record <book> --kind structure|language|proofreading
--scope <book|chapter ID|section ID> --result passed|passed_with_notes|failed|incomplete
--report editorial/<report>.md --notes <n>`. The project overview, chapter view and section
form then show the run as a tag; if the text changes afterwards, the tag reads
“changed since check”. The entry is not an approval.
Always pass `--notes`: the number of open notes in the report, i.e. findings not
yet applied or decided (0 if none are open). The project overview shows it per
chapter (#362). If one report covers several check types, each of these entries
carries the same total of the report; the overview counts the report only once,
using its newest entry (#437). A later fix only shows up with the next entry.

## Reviewing notes (notes review, #367)

So that open notes can be reviewed later without parsing free text, the
assistant stores a saved report's findings as `editorial/<report>.yml` as well
(schema `schemas/findings.schema.json`): per finding `id` (`b-001`), `abschnitt`
(section ID; for front and back matter the part's ID, e.g. `mat-nachwort`; for
book-wide findings `book`, #423), optional `absatz`, `schweregrad`, `art`, `befund`, `richtung`,
for language findings `alt` (exact wording) and `neu` (proposal), optional
`frage` and `varianten` (two or three proposed solutions, #447), and `status` (`offen`, `erledigt`, `entschieden`). `--notes` in the check
log is the number of findings with `status: offen`.

On request (“review notes”, “notes review”),
`python3 scripts/hinweise.py collect <book> [--chapter <chapter-id> …]` gathers
all open findings in one review. If an open review already exists, `collect`
continues the newest one (#1608): the same findings appear once, decided entries
keep their decision, and the file name stays. `--neu` starts a new file instead,
`editorial/durchsicht-<date>.yml` or `durchsicht-<date>-2.yml` (next free number);
`--merge` appends to the review of the same day and leaves existing entries
unchanged (#438). A locked review is not continued. Structure (schema
`schemas/notes-review.schema.json`), split into **without the author** (`ohne_autor`)
and **author decision** (`autorenentscheidung`):

- Only a purely linguistic finding with a proposal can be solved without the
  author. It must not add a new fact, judgement or change of tone; when in
  doubt it becomes an author decision.
- Everything else is an author decision with `frage` and `art` (`fakt`,
  `kontinuitaet`, `ton`, `aufbau`, `buchweit`). All values for `art`:
  `rechtschreibung`, `zeichensetzung`, `grammatik`, `wiederholung`, `satzbau`,
  `sprache`, `fakt`, `kontinuitaet`, `ton`, `aufbau`, `buchweit`.
- Findings on front and back matter are listed under the part's title instead of
  a chapter. Book-wide findings (`abschnitt: book`) are always author decisions;
  `apply` does not apply them itself but reports them for manual work. With
  `--chapter` both are left out.
- Blocking findings (`schweregrad: blockierend`) are always author decisions and
  come first there, marked “⛔ blockierend” with their `varianten` (#447).
- `alt` must occur exactly once in today's manuscript; otherwise the finding is
  left out and listed under `ausgelassen` with the reason.
- Each entry carries the sentence with up to two sentences before and after
  (`kontext`), chapter and section details and `entscheidung: offen`.

`hinweise.py show <book> [--open]` shows the dialogue chapter by chapter.
Each answer is stored with
`hinweise.py decide <book> <entry> --decision ja|nein|geändert [--new …]` and
uploaded without asking as a small addition to the open change package
([Saving](SAVING.en.md#reviewing-notes)), so a later session can continue.

**Long lists in stages (#570).** From 12 open entries on, `show` (and the
widget) no longer displays everything at once but only the current stage:

1. **Blocking items first, one by one,** with question and variants.
2. **Same patterns bundled:** from three entries of the same kind and finding
   (digits and quotation marks do not count, a `muster` field takes
   precedence) one decision per group: “all as proposed”
   (`hinweise.py decide <book> --group gruppe:<key> --decision ja`, only
   entries with a proposal, the others stay open), “leave all”
   (`--decision nein`) or “look at them one by one”
   (`hinweise.py show <book> --group gruppe:<key>`).
3. **The rest in rounds of at most five,** by severity, with progress
   (“round 2 of 6 · 23 still open”; `--size` changes the round size). You can
   stop at any time; the next session continues there.
4. **“gering” (minor) collapsed,** shown as a number only. `show --gering`
   expands them, `hinweise.py decide <book> --gering` leaves all of them
   (`nein`, no change to the manuscript).

`show --alle` shows the whole list. The Claude web app keeps showing the whole list for now.

Decisions are applied at the end of a chapter or on request. First,
`hinweise.py plan <book> [--chapter …]` marks each decided entry ✅ applicable,
⚠️ manual (no old wording or proposal, or the wording is in a different section
than the finding names, the message says which) or ⛔ (section or chapter finalized,
wording not found or not unique). **An answer is not a replacement (#675):** If
`neu` does not look like new wording for `alt`, the entry is ⚠️ instead of ✅ and
`apply` does not apply it (a second check right before replacing). This covers an
answer to the question (one or two words for a whole sentence, such as “Hafen”), an
instruction (“… entsprechend ändern”, arrows such as “→”), a list or timeline and a
question. The author's answer goes into its own field `antwort`
(`hinweise.py decide . <id> --answer "…"`, also together with `--new`); `decide`
refuses such an answer in `--new`. The card shows “Antwort” (answer) apart from the
proposal. If a short text really is the new wording, the author confirms it with
`--as-text` (`ersatz_bestaetigt: true`). `collect --merge` reports suspicious `neu`
values in existing entries. **Locking:** `hinweise.py lock . --reason "…"` locks a
dialogue file (`gesperrt`): `apply` and `accept` stop with the reason, deciding
stays possible, `show`, `plan` and the card show the note; `hinweise.py unlock .`
lifts the lock. A YAML comment is only an annotation; only the `gesperrt` field enforces a lock. When a dialogue file is written, unchanged entries retain their original line breaks, quoting and comments byte for byte (#717); only changed entries are re-serialized. Comments inside an entry that is itself changed may be lost. Ellipses and spaces that the old wording carries
at its edges from the finding are left out before comparing and replacing (for `neu`
only the same edges, #522); if the wording really stands with the dots in the text it
stays unchanged. The script does not claim that the text has changed; it does not
check that. The assistant never reopens anything by itself:
reopening is a separate, explicitly confirmed approval (`START.md`).
`hinweise.py apply <book> [--chapter …]` applies only the ✅ entries, marks them
`umgesetzt: true` and writes the status back (`erledigt` when applied,
`entschieden` for “no”), so they do not come back on the next `collect`. The
assistant then rereads every changed sentence in context, records a follow-up
check for the affected chapters (proofreading and quality, with `--notes`) and
asks separately about finalizing again. Saving and merging work as for other
book changes.

Decisions are only `ja`, `nein` or `geändert` (wording in `neu`); “leave as is”
is `nein`. The author's reasoning goes into `begruendung`, their answer to the
question into `antwort` (#675), never into `neu`. Further places changed
by the same decision go into `weitere_ersetzungen` (`alt`, `neu`, optional
`datei`); `apply` only changes the first place, the assistant applies the others
by hand. Where something was applied (for example in `story/chronologie.md`)
goes into `notiz`; `umgesetzt` stays `true`/`false`. Further own details in an entry are allowed
and kept; only the fixed fields are checked.

In the chat, `render_view.py notes-review` shows the dialogue as a widget (template `hinweisdurchsicht`, UI 0.58.0 and later) with “Accept”, “Do not change” and “Rephrase” per entry and “Check what can be applied”; `--text` gives the text version.

**Presenting one at a time (#473):** `render_view.py notes-review --next` shows exactly one card (header with section, chapter status and kind, reason, old and new, context, progress “8 of 21”); `--entry <id>` a specific one. The order: blocking first, then the themes in their order, then the rest by severity, minor ones last. If the author asks for “one at a time” (also “always one at a time” in the conversation), the assistant shows the next card after each decision (`hinweise.py decide`) without asking, and ends with “Check what can be applied”. Text version: `hinweise.py show . --next`. **Header line (#608):** The card names stage, theme and progress within the theme, for example “Stufe 2 · Thema 1 von 22: Titel · 1 von 2 in diesem Thema · Eintrag 5 von 121 · noch 117 offen” (blocking: “Stufe 1 · Blockierendes, einzeln · 4 offen”). **Save and next card in one call (#609):** `hinweise.py decide . <id> --decision … --next-card [--repo <owner/repo>] [--text]` saves the decision and prints the next card (widget or text) with the `HEAD_SHA` of the current state; the assistant need not copy anything by hand. When this completes a theme or stage 1, the call reports on stderr “… abgeschlossen: Zwischenstand jetzt speichern” (finished, save the interim state now). For an author decision with `varianten` the author picks a variant (`hinweise.py decide . <id> --variant N`: decision “geändert” with the variant’s wording, `variante: N` in the entry), “Do not change” or their own wording. Without `alt`, `hinweise.py collect` takes the context from paragraph `absatz` of the section (paragraphs separated by blank lines, counted from 1). A profile default “always one at a time” does not exist yet; the wish applies within the conversation. **Proposal, questions, saving (#609):** for author decisions without a proposal the assistant writes its proposal into the entry before the card (`hinweise.py propose . <id> --new "…" [--variant "…"]`); the card shows it as “Suggestion · from the assistant”, “Accept” saves exactly that text. A question (“Rephrase” with a question mark at the end, or the “Ask a question” button, action `notes_review.ask`) decides nothing: `decide` refuses question texts (`--as-text` forces them), the assistant answers and shows the same card again (`hinweise.py ask . <id>`). The review is committed per completed theme or round and with “Zwischenstand speichern” (`hinweise.py checkpoint .`), also when the review ends. **Deleting (#615):** A deletion is a valid proposal: `hinweise.py propose . <id> --delete` or the decision `hinweise.py decide . <id> --decision streichen` sets `streichen: true` (`neu` stays empty, the entry needs an old wording). `plan` shows it as ✅ “streichen” (delete), `apply` removes the old wording together with a surplus space before or after it (one space stays mid-paragraph, none at the end of a paragraph, none before punctuation); the card shows “neu: (entfällt)” (“new: (deleted)”). An empty `neu` alone still means “no proposal”.

**Themes (#570):** Findings that can only sensibly be decided together are arranged by the assistant when merging (all-round review, step 4) into themes in dependency order (chapter goal and arc first, then characters, motifs, continuity, language polish last). The findings file optionally gets `themen: [{id, titel, befunde: [b-001, "report.yml#b-003"]}]` (including findings of older reports of the same chapter instead of reporting them again), a finding optionally `thema: <id>`; a finding can also carry a `muster` that steers grouping of equal patterns. `hinweise.py collect` copies theme, pattern and order into the review (`themen`). Order of themes across several files (#606): first themes containing only book-wide findings, then the themes in chapter order (chapter of the earliest finding of the file, for example one file per chapter); within the same chapter the newest file by the date in its name comes first, not by name sorting. Within a file the order of the `themen` list applies. **Minor items in a theme (#607):** a theme round contains all open entries of the theme; the minor ones sit collapsed at the end (“+ N minor ones in this theme”, unfold with `hinweise.py show . --gering`) so they can be decided together with the theme. A theme made only of minor items appears as its own round. Blocking items stay in stage 1; the theme round points to them (“Blockierendes dazu: e-001”). There is no setting; the behaviour always applies. The stages then are: blocking → **themes in order** (one round per theme, entries together with “Theme 2 of 5: …”) → equal patterns → the rest in rounds of five → “minor”. Without `thema` nothing changes.

## Proofreading by others: checking out an area (#572)

Whoever is to proofread chapters (co-author, editor) gets an **area**: single chapters, a range of chapters or the whole book. The area is **checked out** and **locked**; the lock is not an approval and not finalizing, but its own state “checked out” (`ausgecheckt`).

- `python3 scripts/checkout.py <book> start --chapters 3-5 --reader <name> [--until YYYY-MM-DD]` (or `--book`) adds an entry to `checkouts.yml` and prints the ID `GW-XXXX`. An area cannot be checked out twice.
- Only what changes the checked-out chapters is locked: writing, revising, merging, moving and deleting sections, applying notes, and approvals. Reading, checking and reports stay possible; other chapters and book-wide details stay editable. The notes review shows such entries as ⛔ “checked out” and accepts nothing there.
- `status` lists the checkouts, `check <section>` checks one section, `verify` reports checked-out sections that changed since the checkout.
- **Background queue (#572):** A job (for example research) for a checked-out section **waits** until the checkout has ended; the queue shows “waiting: checked out (GW-…)”, jobs for other chapters keep running. Jobs without a section (analysis, import) are not affected.
- **Dry run:** The workflow “Auschecken zum Gegenlesen” has the input `dry_run` (`checkout.py … start --dry-run`): it builds DOCX and PDF with the QR identifier and provides them as an artifact, but locks nothing and commits nothing, so the build can be checked without blocking an area.
- **Ending** is always explicit: `end <id> --reason "…"` (or `--abort`; external changes not yet brought back may then be lost). `extend <id> --until …` (extend the deadline) and `release <id> --chapters 5` (take part back, the rest stays locked) are their own steps. The owner and whoever checked out may do this; the proofreader does not have to agree.
- If the proofreader does not respond, nothing unlocks automatically. `overdue` names overdue checkouts with the number of days; then extend the deadline, take part back or abort.
- **Limit:** Editing directly on GitHub does not prevent the lock. `verify` and the `validate` check report it: `validate` fails when a pull request changes a section that was checked out in the base state. To protect the lock against deliberate bypassing as well, set branch protection “only via green pull request” on the book branch (you set that yourself on GitHub).
- **Files for proofreading:** `start --out <folder>` (or the “Check out for proofreading” action) builds a **DOCX and a PDF with the same identifier** from the working state of the area. A title sheet “For proofreading” comes first with book, area, proofreader, date, state, ID, a large QR code and a note for the proofreader. **Every page** carries a small QR code in the footer and “GW-XXXX · Ch. 3 · state … · p. n”; each chapter is its own Word section with its own footer, and the code carries the ID and the chapter (the page number sits next to it as text). Headings show the section number (“3.2 Title”). The DOCX additionally contains the document properties `ghostwriter_checkout`, `ghostwriter_repo`, `ghostwriter_commit` and a bookmark `gw_<section-id>` per section. The PDF is created from the DOCX (LibreOffice) so both carry the same identifier. If the build fails, no entry is left behind. The files are an artifact of the run (30 days), not part of the book; the original text is identified by `commit` in `checkouts.yml`.
- **Checking in a return (#573):** `python3 scripts/checkin.py <book> <file>… [--checkout GW-XXXX]` takes the proofreader's copy back: DOCX (also with comments and tracked changes), PDF (also with PDF comments) or a scan or phone photo of printed pages. The identifier comes from the document property (DOCX) or the QR code (PDF, images); an unknown or wrong identifier stores nothing. Then: store the **original unchanged** under `checkouts/<id>/rueckgabe-<date>/` (several returns per checkout are possible, also after abort or partial release), prepare scans and assign each page to a chapter via its QR code (`unbekannt` without a code, never guess) and, for DOCX, compare the text per section (bookmarks) with the **original state** (`commit` of the checkout) and today's state (three-way comparison). Changed passages become **findings** in `editorial/rueckgabe-<id>-<date>.yml`: unambiguous ones with `alt`/`neu`; if the passage changed since the checkout or is not unambiguous, with `frage` and all versions, never blindly. Comments become findings with `frage`. Tracked changes are never accepted silently. **Programs (#209):** Word, LibreOffice Writer, Google Docs (downloaded as DOCX) and Pages (exported as DOCX) are recognized. If the document property or the bookmarks are missing (Google Docs, Pages), the ID comes from the title page (“Kennung: GW-…”) or the QR code in the image, and sections are matched by their headings “N.M Title”. Without tracked changes and comments the return says “comparison over the text”; the three-way comparison carries on its own. **Programs (#209):** Word, LibreOffice Writer, Google Docs (downloaded as DOCX) and Pages (exported as DOCX) are recognized. If the document property or the bookmarks are missing (Google Docs, Pages), the ID comes from the title page (“Kennung: GW-…”) or the QR code in the image, and sections are matched by their headings “N.M Title”. Without tracked changes and comments the return says “comparison over the text”; the three-way comparison carries on its own. **Safeguards (#209):** the same file is not checked in twice (checksum). Footnotes, tables and images are compared as text only and listed in the report under “not taken over”; pure formatting changes do not count. If the outline changed since the return, applying is refused. **Structure changes (#209):** new, deleted, moved and renamed sections are listed separately in `rueckgabe.yml` under `aufbau` and applied only after the author's own explicit confirmation and once the checkout has ended (`python3 scripts/checkin.py <book> aufbau <folder> [--apply a-001,a-003 --confirm]`, using `scripts/sections.py` `add`, `rename`, `reorder`, `move`, `remove`). Renaming and reordering within a chapter change no text and are allowed for an approved section; deleting and moving to another chapter need the approval withdrawn first. A missing section only counts as deleted if the return otherwise contains sections of the checkout. `rueckgabe.yml` in the folder names recognized pages, assignment, number of annotations, `unbekannt` and open questions. Transcribing PDF comments are assigned to the section by the tool (the last heading “N.M” before the spot, otherwise `unbekannt`); transcribing handwriting and interpreting correction marks is the assistant's step (illegible = `unleserlich` plus a question, never guess): each margin note is entered with `python3 scripts/checkin.py <book> note <folder> --seite N --abschnitt N.M --text "…" [--alt … --neu …] [--frage …] [--unleserlich]` (the pages list the chapter's sections as `abschnitte_im_kapitel`), which adds the findings; from there the notes review (`hinweise.py collect`, in stages, #570), `plan` and `apply` follow. **The checkout is never ended automatically**, nothing is applied or approved; manuscript pages never go to external OCR services.
- **Limit:** The page number is not in the QR code (it is text in the footer). The tool does not read handwriting on scans itself; that is a step of the assistant.

## Full chapter check (#447)

The full chapter check reviews one chapter completely in a single pass:
structure, language, proofreading, ground rules with AI patterns, and story
memory. It fixes what can be solved without the author or has a clear proposal (#565), stores everything
else as a dialogue and provides the result as a change package. Nothing is
merged. Repository, Git user and narrative voice come from `assistant.yml` and
the book profile, models from `subagent_models`; there are no fixed names.

**What the assignment permits:** Unlike the shared assignment, a full chapter
check includes applying every entry with a clear proposal (#565): those under
**without the author** (`ohne_autor`) and also author decisions whose finding
brings `alt` and `neu`. Blocking findings, entries with several `varianten`,
book-wide findings and entries without a proposal stay with the author. No
approval and no merge. Finalized sections
(`approvals.section: true`) and finalized chapters are never changed; their
findings stay in the dialogue (`plan` shows them as ⛔).

1. **Prepare.** Determine the version to read (the work branch if a change
   package is open, otherwise the book branch) and note the commit.
   `python3 scripts/chapter_revision.py <book> <N>` must report “available”;
   otherwise check only what exists and set the result to `incomplete`. Read
   the book profile (`style`, `style.avoid`, `style.features`), the chapter
   README, the reading version (`python3 scripts/assemble.py <book> reading <N>`),
   the neighbouring chapters, `planning/`, characters and timeline. Do not report
   again findings from earlier reports (`editorial/*.yml`) with status
   `entschieden` or `erledigt`.
2. **Checks without AI.** `python3 scripts/analyze.py <book> run --kind language
   --scope <N>`. Also check the ground rule “take nothing from other books”: if
   this book is modelled on another book in the library, count shared five-word
   sequences and borrowed character names and record each hit as a finding.
3. **Distribute the checks.** Where the app supports sub-agents, run them in
   parallel with the model class from the [table](#model-choice-for-sub-agents-418):
   proofreading (`proofreading`, small), ground rules and AI patterns
   (`templates/qa/ki-muster.yml`, `style.avoid`; same class as `proofreading`),
   language review (`language`, medium), story memory and continuity
   (`continuity`, medium), structural review (`structure`, large). Each agent
   returns only a findings list following `schemas/findings.schema.json`; `alt`
   is the exact wording that occurs exactly once in the manuscript. In sexual or
   sexualized scenes, “all characters clearly adult” is always checked as
   blocking. Without sub-agents, run the same checks one after the other in the
   same order; the model class is then only a recommendation.
4. **Merge.** Combine duplicates, align severity with the
   [correction loop](QUALITY-ASSURANCE.en.md#correction-loop) (AI patterns and
   ground-rule violations at least `wesentlich`) and check every `alt` against
   the manuscript. Result per review type: `failed`, `passed_with_notes` or
   `passed` (or `incomplete`, see step 1).
5. **Save.** Report `editorial/kapitel-NN-pruefung-<date>.md` and
   `editorial/kapitel-NN-pruefung-<date>.yml`, then for each review type
   `python3 scripts/checks.py record <book> --kind <type> --scope <chapter-id>
   --result … --report … --notes <n> --commit <checked commit>` (types
   `structure`, `language`, `proofreading`, `story_memory`) and
   `python3 scripts/validate_project.py <book>`. One commit on the work branch;
   create or update the change package.
6. **Apply proposals.** `hinweise.py collect <book> --chapter
   <chapter-id>`, then `hinweise.py accept <book> --chapter <chapter-id>`: it
   accepts every open entry with a clear proposal and marks it with
   `angenommen: rundumpruefung`, followed by `plan` and `apply`. The report lists
   these places under “Applied without asking” (old → new) so the author can
   undo them. Reread each changed
   sentence with two sentences before and after (echoes, tense, rhythm) and
   record the follow-up check as `proofreading` and `quality_correction`.
7. **Prepare dialogues, do not show them.** The remaining entries stay in the
   notes review, with proposals in the book's narrative voice. Blocking findings
   get a `frage` and two or three `varianten` in the findings file; `collect`
   puts them first among the author decisions, marks them “⛔ blockierend” and
   never lists them as solvable without the author. No dialogue content appears
   in the chat.
8. **Follow up.** Rerun the language analysis and add the section “State after
   the full chapter check” to the report. Earlier author decisions that count as
   stylistic devices go, after confirmation, into `style.features` or the
   chapter README.
9. **Wrap-up in the chat.** Result per review type with model, number of open
   points, names of the dialogue files, automatically changed passages (old →
   new, one line each) and the link to the change package marked “not merged
   yet”. Offer merging and the notes review as choices.

### Full chapter check in the queue (#531)

Several chapters can be queued as a handover job: `python3 scripts/jobs.py <book> enqueue --type chapter_review
--field chapters=ch-03,ch-04` (or `all`; optionally with a start condition from #65: fixed time, free quota, after a
chapter is closed). The queue keeps the order, start conditions and status per chapter and runs only what works without
AI: chapter availability, approvals and stale marks, and the language analysis with the AI-pattern list (step 2). There
is no AI pipeline in the Action. The result is stored in the job under `handover`; the job shows “waiting for the AI parts
in chat” and costs nothing. At the next entry the assistant reports the prepared check and works through the remaining
steps (1, 3 to 9) from the job, then runs `python3 scripts/jobs.py <book> complete --request <job>`. Chapters that are not
complete yet are reported with the reason and not checked. No approval, no merge, nothing applied.

## Review runs in their own threads (#799)

In a Claude project with threads (`START.md`, “Claude projects with threads”), **every** review and research task runs in its own thread, even a small one: structural review, language review, final proofreading, full chapter check, research. Example title: “<Book title>: Full check chapter 4”.

- **Parallel runs are allowed**, also over the same chapters, because these runs only read. The per-section lock applies only when **fixing** a finding; that is a separate writing task (own thread, or assigned by the coordinator in the project chat).
- **Short report to the project chat:** the finished thread tells the coordinator the number of findings per level, the most important points and where the full version is stored in the repository (`editorial/…`), then it is closed. The coordinator collects the reports and offers the fixes as a choice.
- **ChatGPT:** the same rule with one chat per run; the assistant outputs the short report as copyable text for the project's main chat ([Projects and threads](CHAT-APPS.en.md#projects-and-threads-799)).
- Without projects or threads the review runs in the current chat as before.

## Many chapters: sub-agent (#392)

A review across several chapters is read by a sub-agent where the app supports
it (e.g. Claude Code). It receives the shared assignment and scope and returns
only findings with locations; the assistant writes report and findings file as
usual. Without sub-agents, work chapter by chapter and keep only the findings in
the chat ([Saving tokens](CHAT-APPS.en.md#saving-tokens-during-a-chat-392)).

### Model choice for sub-agents (#418)

Without a setting, a sub-agent inherits the main session's model, even for
purely mechanical work. Recommendation per review kind, using neutral classes
instead of product names:

| Review kind | Key | Class | Claude |
|---|---|---|---|
| Proofreading, mechanical language fixes, re-checks | `proofreading` | `small` | haiku |
| Extracting places, characters, timeline from the text | `extraction` | `small` | haiku |
| Language review (voice, rhythm) | `language` | `medium` | sonnet |
| Story memory, continuity | `continuity` | `medium` | sonnet |
| Structural review | `structure` | `large` | opus |
| New scenes, text suggestions in the narrative voice | `writing` | `large` | opus |
| Research: searching, collecting sources, extracting facts (#449) | `research_search` | `small` | haiku |
| Research: weighing sources, conflicts with the book and witnesses, marking conclusions (#449) | `research_review` | `medium` | sonnet |
| Chapter research with suggestions for goal and summary (#449) | `chapter_research` | `medium` | sonnet |

To change this permanently, set it in the assistant profile (`assistant.yml`,
command `Profile`), for example:

```yaml
subagent_models:
  language: large      # voice is delicate here
```

Missing review kinds follow the table. When starting sub-agents, the assistant
says in one sentence which class runs what (“proofreading with Haiku,
structural review with Opus”). In Claude Code the class is passed as the
agent's model. In Codex each class corresponds to its own agent under
`.codex/agents/`, for example `.codex/agents/proofreading.toml` with
`model = "<small model>"` and a short description; `AGENTS.md` points to this
table for delegation. Apps without per-agent model choice use the main model;
the assistant then says so in one sentence.

### Research runs with sub-agents (#449)

Section research, chapter research and free research tasks use sub-agents
where the app supports them; the binding procedure is in `START.md`,
“Recherche mit Hilfsagenten (#449)”. In short:

- One agent per section or research topic; independent topics run in parallel.
  Agents get the question, scope and the needed facts, never manuscript text.
- Agents return only the skeleton of the run file (question, findings, sources
  with URL, conflicts, open questions, relevance), no full web pages and only
  short quotes. The main assistant writes the run files in one commit.
- Two stages: small agents search (`research_search`), then a medium agent
  (`research_review`) or the main assistant checks the results against the
  book profile, character sheets and witness statements. Evidence and own
  conclusions stay separate.
- Limits: check people named in the statements against historical sources
  (directories, official calendars, newspaper archives, company registers,
  parish-record hints, gravestone databases with historical entries); never
  collect present-day data on living private persons. No paid services without
  confirmation.
- Without sub-agents (e.g. ChatGPT) research runs topic by topic as before.

## Integration and limits

This guide and its German counterpart are the shared subject-matter source.
The short repository skill `ghostwriter-lektorat` points here. Assistants without
native skills load the guide through repository instructions or an explicit
request. Program updates distribute these files; no global skill installation
is required. Automatic selection, file access and actual compliance depend on
the client and are not established merely by these instructions being present.

These instructions are independently written for GhostWriter. The reviewed
[story-review resources](https://github.com/haowjy/creative-writing-skills/tree/main/skills/story-review)
provided methodological ideas for separating review levels and prioritizing
findings; no external skill package was installed.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
