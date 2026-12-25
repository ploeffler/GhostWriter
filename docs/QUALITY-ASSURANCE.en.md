# Quality assurance for books

[Deutsch](QUALITAETSSICHERUNG.md) · English

## Purpose

This guide defines a repeatable editorial review for every GhostWriter book, regardless of genre, narrative perspective, language, length or AI provider.

Review supports the author. It replaces neither the author's content decisions nor their explicit approval.

## Basic rules

1. **Follow project requirements.** Read the general GhostWriter rules and the individual book profile before reviewing. Book-specific facts, characters, style, terms and continuity rules must come exclusively from approved project material.
2. **Do not invent missing information.** Mark gaps as open questions or uncertainty. Do not add unsupported facts, sources, character biographies, motives or events unless creative additions were expressly requested.
3. **Review the full context.** Never assess only the diff, new sentences or isolated corrections.
4. **Keep changes traceable.** Record problems, corrections, open points and the review result.
5. **Never approve automatically.** A positive review is a recommendation. Formal approval remains the author's explicit decision.

## Reconcile facts and continuity

For read-only reconciliation with character notes, timeline and confirmed
book requirements, use the [story memory guide](STORY-MEMORY.en.md).
It produces evidenced proposals without changing facts or markers.

## Focused review types

For **structural review**, **language review** and **proofreading**, load the
[editorial review guide](EDITORIAL-REVIEW.en.md). It specifies the assignment;
all general quality and approval rules still apply. A positive result covers
only the named review type and text version.

## Review scope

### Section review

For every newly written or revised section:

- Read the entire section from beginning to end.
- Check logical consistency, internal chronology and transitions.
- Check whether actions, processes, places, dates and relationships are plausible.
- Look for conflicts with established facts and earlier sections.
- Identify repetition, unnecessary duplication and unintended restatement.
- Compare character voices, perspective, tense, tone and phrasing against project requirements.
- Check grammar, spelling, punctuation and clarity.
- Check the [ground rules for all book text](#ground-rules-for-all-book-text).
- Look for AI-typical patterns, especially in the final sentence (see [Avoiding AI-typical patterns](#avoiding-ai-typical-patterns)).
- Explicitly mark unresolved factual and source questions.

### Chapter review

When changes affect more than one section, or a chapter is ready for assembly or approval:

- Read the entire chapter in its intended order.
- Check transitions between every section.
- Compare chronology, character development, what characters know, changes of location and recurring motifs.
- Look across the whole chapter for contradictions, repetition, gaps and unintended duplication.
- Check that all sections follow the agreed style and project rules.
- Look for AI-typical patterns in every section, including finalized ones, before the chapter is finalized; pay particular attention to the final sentences of the sections and the chapter.
- Ensure that changes do not silently undermine already approved content.

### Review across the book

For major changes to plot, characters, narrative perspective, time structure or central facts:

- Reread affected chapters and relevant neighboring chapters.
- Check continuity across the book.
- Use the project profile and binding fact/character material as references.
- Perform a complete linear final reading of the manuscript when needed.

## Ground rules for all book text

These rules apply to every GhostWriter book, new and existing, as soon as the program update is in the library (#307). They are in `START.md` (section 3) and are not tied to any level; no setting relaxes them. A violation is at least **major**, rule 7 is **blocking**.

1. **No inflated pathos.**
2. **Take nothing from other authors’ works:** no sentences, characters, names or running gags. Attitude and tone may echo; the text stays original.
3. **Take nothing from other books in the same library:** no phrasings, characters or gags, unless explicitly connected, for example in a series.
4. **Write cleanly:** consistent spelling, punctuation and names. No deliberate mistakes to make a text seem human; voice, wit and rhythm do that.
5. **No preface or afterword:** the assistant’s explanations belong in the chat, not in the manuscript.
6. **Revising is not rewriting:** content and plot stay, only voice, rhythm and wording change, unless more is requested.
7. **Characters in sexual scenes are adults:** all characters involved in sexual or erotic acts or described in a sexualized way are clearly at least 18 years old, and the text makes this clear. Memories of youth or school contain no sexual acts or descriptions, including flashbacks and allusions. This rule is a floor and applies even with confirmation.

What belongs to the narrative voice or the book (perspective, dialect, humor, dramaturgy, sentence habits such as “verbs before nouns”) stays in the profile or book profile. Personal skills and book profiles need not repeat these ground rules.

## Avoiding AI-typical patterns

Some phrasings give a text away as AI-written, whatever the book and narrative voice (#305). They therefore apply to every GhostWriter book: while writing, in section and chapter review and in the “Language” analysis. A violation is at least **major**; a section containing such a pattern does not pass editorial review.

1. **No announcing final sentence.** A section or chapter does not end with a sentence that only says something will follow (“That is what the next section is about”, “I will explain what this means at the end”). A transition may resonate in the last sentence with content, but it is not announced.
2. **No summarizing formulas** such as “In summary”, “All in all”, “To sum up”.
3. **No AI stock phrases** such as “let’s dive in”, “embark on a journey”, “it is important to note”, “another important aspect is”, “by and large”, “plays a crucial role”, “in today’s fast-paced world”, “revolutionize”, and no buzzword metaphors such as beacon, heartbeat, symphony, tapestry or landscape in a figurative sense. Used literally, these words are fine.
4. **No automatic triplets of adjectives** (“calm, friendly and inviting”); two precise words or a concrete image are enough.
5. **No explanatory moral at the end of a paragraph** (“This shows that …”, “In the end, what matters …”); the scene or thought speaks for itself.

The maintained list with detection patterns for German and English is in [`templates/qa/ki-muster.yml`](../templates/qa/ki-muster.yml) and ships with every update. New patterns are added there, not in the book profile. A book can extend the list with `style.avoid` in `ghostwriter.yml` (phrases that must never appear); no general rule can be switched off. Automatic detection is a heuristic: it finds typical phrasings, not every variant, and occasionally reports a deliberate one. Editorial review therefore remains necessary.

The rule is part of every instruction GhostWriter uses to have an AI write or review book text: `CLAUDE.md`, `AGENTS.md`, the general `ghostwriter` skill, `START.md` (ground rules, writing, chapter revision) and the entry generated from it including the Open WebUI entry, as well as the chat analyses “Blurb” and “Language”. The background analyses for characters, summaries, style profile, places, timeline, contradictions and tension/pace only evaluate and do not write book text; they do not receive the rule.

## New material and reconciling findings

For anecdotes, notes, sources and findings supplied later, follow
[Integrating new material and catching up](NACHZIEHEN.md) (German). Compare all
sections within the selected scope, then review the complete affected context
after integrating the material. Analysis alone does not complete a revision.

## Correction loop

1. Record the review scope and the text version being reviewed.
2. Read the complete relevant text.
3. Classify findings by severity:
   - **Blocking:** A contradiction, implausible process, unsupported material factual claim, unclear action or violation of a binding project requirement.
   - **Major:** A clear style deviation, continuity problem, distracting repetition or language problem affecting understanding.
   - **Note:** An optional improvement without a factual or narrative error.
4. Propose corrections, or make them if expressly authorized.
5. Reread the entire affected section after corrections.
6. Repeat the broader review when chapter or book context is affected.
7. Record unresolved points with reasons and a specific question.

## Evaluation loop with a fixed scale (#339)

The correction loop says **what** to do; this scale makes visible **how well** a
criterion is met. It is an editorial assessment, not a program: no automation,
no widget, no approval.

### Five criteria

| Criterion | Review question |
|---|---|
| Narrative voice | Do perspective, tense, tone and rhythm stay the same across the whole review scope and match the book profile? |
| Continuity/story memory | Do facts, timeline, places, objects and names agree with the confirmed records and earlier sections? |
| Character knowledge | Does each character know only what they experienced, learned or reasonably suspected? Do motives and behaviour remain understandable? |
| Pace/tension | Does every scene carry the plot? Are length, transitions and tension curve appropriate, without filler? |
| Language | Are grammar, spelling, punctuation and clarity clean? Are distracting repetitions and AI-typical patterns absent? |

### Scale

- **4 – met:** No finding. The text can stay as it is.
- **3 – holds:** Notes only. No revision needed; improvements are optional.
- **2 – weak:** At least one major finding. Revise this criterion specifically.
- **1 – missed:** A blocking finding or several major ones. Revise, no approval.

The scale does not replace the severity levels from the correction loop. A
blocking finding stays blocking even if other criteria are 4. Rule 7 (characters
in sexual scenes are adults) is always blocking.

### Threshold and procedure

**Threshold:** All five criteria at least **3**. A criterion below 3 starts the
loop.

1. Record the review scope and text version; read the complete text.
2. Score the five criteria, each with an evidence passage and a short reason.
3. If all are at least 3: result **passed** (all 4) or **passed with notes** (at
   least one 3). No loop.
4. Otherwise revise the criterion or criteria below 3 specifically. Change only
   that place; do not rewrite the rest.
5. Re-score all five criteria, because a correction can affect other criteria.
6. **At most two revision rounds** after the first assessment. Then stop and
   report to the author: scores, open findings, specific questions. No further
   round without their decision. If a criterion remains below 3, the result is
   **failed**.

### Report

In addition to the fields under [Review result](#review-result), the review
report names the five scores with an evidence passage each and the number of
revision rounds. The assessment appears in the chat, not in a separate widget. A
score below 3 is an open point, not an approval.

**Limits:** The scale is an aid for the editorial decision. It does not measure
sales, reader effect or literary quality in an absolute sense. Two reviewers may
disagree by a point; the reason with its evidence decides. The author decides.

## Review result

Each documented review includes at least:

- Book/project and affected chapters or sections.
- Reviewed text version or commit.
- Review scope.
- The five scores of the [evaluation loop](#evaluation-loop-with-a-fixed-scale-339) with evidence and the number of revision rounds.
- Findings by severity.
- Corrections made or proposed.
- Remaining open points.
- Result: **passed**, **passed with notes** or **failed**.

A section or chapter must not be described as having passed editorial review while unresolved blocking or major issues remain. Passing review does not automatically grant formal GhostWriter approval.

Saved reviews are also recorded in the check log `editorial/checks.yml` (#331, `scripts/checks.py record`): kind `quality_correction` for quality corrections, the review kinds as in the [editorial review guide](EDITORIAL-REVIEW.en.md). The views show them as tags; a tag is not an approval. Every entry gets `--notes <n>` with the number of open notes (0 if none are open); the project overview shows it per chapter (#362). The text version of the project overview lists only what needs doing under **Needs attention** (#538): per chapter failed checks, checks whose text changed since the check (asterisk in the tag) and open notes; a book-wide entry whose text changed in any section since the check appears as **“Check the book again (<kind>)”**; without need the line is omitted. The “Latest checks” header line appears only in the “extended” display. The check history stays in the details and the chapter view. A tag shows only the latest state per kind; older runs are listed under “Earlier checks” in the chapter view and section form (#340). Reports from before the check log are listed by `scripts/checks.py import <book>` as suggestions; they are recorded only with `--apply` and without invented results (otherwise “result unknown”). Compare each suggested line with its report before recording, since recorded values cannot be changed later: leave out single reports with `--skip <report>`, correct scope or result with `--only <report> --scope … --result …` (#347). Record unrecognised reports by hand with `record … --report <report> --date <day>`: with a date before today the entry gets no fingerprint of today's state (#344). A missing time is added with `checks.py set <book> pr-NNN --time HH:MM` (#345).

## Individual book profile

General rules apply to every book. Each book also needs its own versioned project profile, recording its individual requirements, for example:

- Genre, audience and intended effect.
- Narrative perspective, tense and basic tone.
- Style features and deliberately avoided techniques.
- Binding facts and character/location information.
- Chronology, continuity rules and recurring motifs.
- Spelling, terminology and project conventions.
- Creative freedom and boundaries for additions.

The author must confirm the profile. Changes must be traceable. It can strengthen general GhostWriter safety and quality rules, but cannot weaken them. General rules such as [Avoiding AI-typical patterns](#avoiding-ai-typical-patterns) therefore do not belong in the book profile; it only lists additional phrases for this book (`style.avoid`).

The profile contains only information belonging to its book. It belongs in the book repository and must not be copied into global GhostWriter product documentation or other book projects.

## Images and visual references

Images can be added at any point, including after text or characters have been created. Image management is part of the book material and must remain traceable separately from the manuscript.

### Adding images later

- Authors can upload image files later and associate them with the relevant book, chapter, section, place or person.
- A person or other recurring element should be addressable across the project, so an image is not tied to only one passage.
- Record known origin/creator, image type (author-provided, AI-generated or external), description, usage and rights information.
- Uploaded images expressly accepted by the author are saved as project material. An image merely displayed or found in chat is not yet durably accepted.
- External images may be accepted and used only in accordance with usage rights and license terms.

### Images as generation references

- For each suitable image, the user explicitly chooses whether it is only a book illustration or also a visual reference for generation.
- A reference can describe a character's appearance, clothing, an object, a location, a mood or a recurring visual style.
- The generation workflow must show which references are considered for a particular generation or revision. References are associated with that assignment or step.
- Reference use is optional and is not activated by upload. The user may enable, change or withdraw it.
- References provide visual guidance; they must not be treated as unchecked evidence of narrative or historical facts.
- With multiple references, specify which properties should come from each one. Identify conflicts before generation.
- For images of people, pay particular attention to rights, consent and the user's intended use.

### Image review

Before publication or a book edition, check:

- Is the image durably saved and correctly associated with the project?
- Are origin, creator and rights/license status documented or marked as unresolved?
- Is its role clear: illustration, generation reference or both?
- Were the intended references actually used in the generation step?
- Does the result follow binding character, location and style requirements?

## Rights check (#650)

`python3 scripts/rechte.py <book> check` reviews the recorded information about real people, quotations, lyrics, brands, photos and illustrations before an edition. This is **not legal advice**: the report names possible problems and the author decides. Findings are hints by default; `rights.block: true` in `ghostwriter.yml` makes high findings block the edition, and `--strict` makes them an error for that call.

It reads `sources/belege.yml` (`use`, `quoted_chars`, `rights`), the optional `rechte.yml` register, reference-image and illustration metadata, and the consent recorded for anecdotes. The check changes neither the manuscript nor typesetting; details and the register schema are in the [data model](DATA-MODEL.md#rechte-prüfung-650) (German).

## Process improvement and responsibilities

GhostWriter also assigns new requirements and possible improvements to the appropriate project level.

### Responsibilities

- **Book repository:** Individual content and rules, such as characters, plot, places, chronology, style, research findings and open manuscript questions.
- **Main GhostWriter repository:** Reusable rules and procedures, such as research/writing phases, quality assurance, approvals, book profiles and general assistant instructions.
- **Technical product requirement:** Features, data models, interfaces, automations, scripts or GitHub Actions. Record these in the main repository instead of making spontaneous product-code changes in a book project.

### Procedure

1. Classify requirements and recurring procedures as book-specific, generally reusable or technical.
2. State the recommended location with a short reason.
3. Check existing rules and open issues for overlap.
4. Generalize findings before transferring them into GhostWriter. Do not transfer book content, character facts or confidential project data into central documentation.
5. Change central rules, workflows or technical components only with the user's explicit consent.

GhostWriter should actively identify, classify and propose improvements. It must not adopt them into central rules or technical procedures on its own. Code changes are not part of an editorial book task. The user decides whether to adopt and implement them.

## Clear chat output and response mode

GhostWriter defaults to **simple mode**. Chat output is for authors rather than Git or software developers.

In simple mode:

- Summarize results briefly in everyday language.
- Avoid terms such as branch, commit, SHA, merge, pull request or issue unless needed for the user's decision.
- Explain what technical actions mean: “Changes are saved”, “Please review and confirm this version” or “Application is still pending”.
- Include only the information needed for the next step.
- Still state material limitations, missing permissions, errors and pending approvals. Simplification must not hide them.

The user can change response mode at any time:

- **“Extended answers on”** or **“Debugger mode on”**: Show technical detail, repository/file paths, branches, commits, validation messages, causes and status more fully.
- **“Extended answers off”**, **“Debugger mode off”** or **“Simple mode”**: Return to concise, everyday explanations.

**“Short and clear on” / “Short and clear off” (#698):** Answer style, independent of the response mode: result first, at most 3–5 points, one question as a choice, decisions one at a time, a separate “👉 You: …” line, everyday language, recommendation first for research. The procedure is in the skill `ghostwriter-kurz-und-klar` (ghostwriter-skills). Errors, risks, costs and approvals are never dropped. As the library default: `answer_style: kurz-und-klar` in `assistant.yml` (“Short and clear permanently”). In the own web app, choose “Kurz und klar” under Einstellungen › Antworten (Settings › Answers; libraries only; one commit with `assistant.yml` and the personal skill, `apps/web/README.md`).

The selected mode lasts for the current chat until changed. Do not claim it has been saved permanently unless an explicitly available project setting is used.

### Read-aloud answer style (#1826)

For people who cannot type or cannot see: the chat program handles speaking and listening, GhostWriter delivers short, read-aloud output. The style governs only the form of chat answers; response mode and display mode still apply, widgets are dropped.

**“Read-aloud on” / “Read-aloud off”** applies to the current chat; “Read-aloud permanently” sets `answer_style: vorlesbar` in `assistant.yml`. In the web app the choice sits under Einstellungen › Antworten next to “Standard” and “Kurz und klar”.

1. **Result first,** few short sentences; more only on “more”.
2. **Nothing that must be seen:** no tables, symbols, bold or bars; links, paths and check IDs only on request.
3. **Announce book text:** “Buchtext” before and “Ende Buchtext” after. The saved book text never changes.
4. **Choice with a word or a number,** at most three options, one question per answer.
5. **Explain changes** instead of before and after side by side: “In the second sentence, … becomes …”.
6. **Split longer output,** with “continue”, “back”, “again” and “where are we?”.
7. **Describe images, covers and page views** in words.
8. **Dictation:** repeat what was heard briefly, check names against characters, places and the glossary, ask when unsure.
9. **Approvals:** say beforehand what is being approved, then require an unambiguous confirmation; a casual “yes” is not enough.

Errors, risks, costs and open approvals are always named. The style includes no speech output and no speech recognition of its own; whether a voice mode can read and save depends on the chat program (in ChatGPT, approvals for app actions in web and app work only on screen). A trial with speech output in Claude, ChatGPT and Gemini is still pending.

## Advisory mode (#1353)

Advisory mode keeps a session neutral: reading and advising yes, writing and waking other roles no. It is opt-in and changes no approval or merge rules.

- **Detect and name:** Read `mode` from `assistant.yml`; with `beratend`, name the mode in the first answer in one sentence. `umsetzend` or no field behaves as before.
- **Read only:** No commits, comments, labels, assignments, issues or file changes; no wake-up calls and no instructions to other roles, including through queue or handover commands.
- **Advice:** Analysis, options with pros and cons, a recommendation and the risks; mark assumptions and open points. Errors, risks and missing permissions remain visible.
- **Write request:** First ask what exactly should happen and what consequence follows; execute only after explicit approval for that step. A general task is not an approval.
- **Switch:** Only “Advisory mode off” or `mode: umsetzend`; new tasks do not switch it silently. The chat choice applies to the current chat; persist it through `Profil`.
- **Limits:** No new role type, no automatic switch; checks and explicit confirmations stay unchanged. Details: [chat apps](CHAT-APPS.en.md#advisory-mode-1353), `START.md`, “Beratungsmodus”.

## Display modes

Display mode is independent of simple or extended answers. It controls how the current chat client presents information.

### ChatGPT

Use suitable native presentation elements when the client supports them and they add value:

- Cards or clearly separated areas for a book, chapter, section or result.
- Tables for comparisons, lists and status overviews.
- Status indicators and progress displays.
- Charts for quantities, costs and trends.
- Images when requested or useful for understanding.
- Interactive controls when a real choice or action is required.

Keep the presentation calm, consistent and functional. Avoid decoration without information, overcrowded views and controls without real functionality. Do not assume Claude-specific widgets or HTML automatically work in ChatGPT. Fall back to clear text and Markdown when unsupported.

### Claude and other clients

Claude uses the GhostWriter widget according to the presentation instructions. Other clients use what they support; when support is uncertain, text is the reliable fallback. English defaults to native text as described in the [interface guide](INTERFACES.en.md).

### Switching in chat

The user may select:

- **“Display: simple”** — concise text with minimal structure.
- **“Display: organized”** — a structured view with suitable cards, tables and status indicators.
- **“Display: extended”** — detailed structured views, with extra charts or interactive elements when useful and supported. The project overview then shows note and check ID in the tooltip of the check tags and at most one short line per chapter with what needs attention (failed checks, changed text, open notes; no line when nothing is due), but no check history; “Earlier checks” appear only in the chapter view (`render_view.py … project --darstellung erweitert`, #398, #672).
- **“Text only”** — text and Markdown only.

**Reading copy (#289, #316):** The same rule applies to Claude, ChatGPT Work and Codex: supply a Markdown file alongside the view, label unsaved proposals clearly and refresh the same file after edits. Use Codex's available file panel, never a browser. `queued` confirms only a display request. Do not duplicate the full text in chat; offer a file/link and state limitations when preview is unavailable. Extended views identify actual storage state and unknown source status; never invent costs or markers. Reading-copy toggles and display mode remain independent and apply only to the current chat. Distinguish preview, work-branch storage and merged book content; displaying grants no approval. See `START.md`, “Lesefassung”.

The selection lasts for the current chat until changed. **Persistent default (#330):** `display` in `assistant.yml` (`einfach`, `uebersichtlich`, `erweitert`, `text`) sets the display mode for every new chat, `answers` (`einfach`, `erweitert`) the answer mode; without the field, “organized” and simple answers apply. Save only on explicit request (“Display: extended permanently”) with `python scripts/assistant.py . set '{"display":"erweitert"}'` under the assistant-profile rules. A choice in the chat still takes precedence for that chat.

## Scope and limitations

This guide describes the intended editorial behavior. It does not claim all checks are already automated. AI reviews can miss errors or produce incorrect findings; reliable sources and the author's decision govern disputed facts.


### Shared organized display: Claude, ChatGPT and Gemini

Default to `display` from `assistant.yml`, otherwise “Display: organized” (#330), unless the user selected simple, extended or Text only. Display choice and answer detail remain independent. Keep a compact title and metadata area, followed by a ten-segment approval bar and exact approved/total section counts. With no sections, show 0 of 0 and no filled bar. Count other non-planned sections separately as in progress; the bar measures section approvals only, never publication readiness.

Highlight open marker counts and preserve all warnings, pending changes and approval requirements. Offer one valid navigation shortcut: the current unapproved section, otherwise the first unapproved section, or creation for an empty outline. Keep the complete actions available below. Opening a section grants no approval. Use status words alongside symbols; never invent buttons, commands or missing data.

Claude (Anthropic) uses existing GhostWriter widgets when supported by the actual client, with Markdown as fallback. The external widget templates are maintained separately; this rule does not claim their HTML has changed. ChatGPT (OpenAI) uses organized Markdown plus native elements only when actually supported. Gemini (Google) explicitly receives the same Markdown foundation, with additional native elements only when client support is confirmed. Provider or API availability alone does not establish display capabilities.

Book and chapter text views calculate the summary from section files. The library adds the same bar to its existing approval counts. German and English share the calculation. Rendering does not change book files.

## Focused choice questions in conversation

Use short choice questions more often at useful decision points, particularly for a book's direction, audience, viewpoint, style, working method and next step. Do not turn every message into a choice card: storytelling, research, clarification and collaborative revision remain natural conversation.

- Ask one concrete question, usually with two to four distinct, understandable options. Offer a brief recommendation when useful and respect the limits of the available question tool.
- Always allow a custom answer, either in the supported element or freely in the chat. Users should not have to force their idea into a listed option.
- Use supported native question elements or existing GhostWriter choice cards. Fall back to readable text when unavailable; never simulate nonfunctional buttons.
- Do not repeat answered questions. Group related questions only when this makes the decision easier. Avoid frequent minor interruptions and long click-through sequences.
- A proposed or preselected option is not a decision. Silence is not consent. A style choice does not replace writing/content approval or a separate request to save, accept changes or publish.

**Terms (#292):** In chat output, section, chapter and part approval is called “finalize” (state “finalized”) and its withdrawal “reopen”; writing approval is called “allow writing” / “lock writing”. “Approval” remains for images, omnibus and editions.

**Approvals as a choice (#266):** Pending approvals – writing approval, section and chapter approval, revocations and “accept changes” – are also offered as a choice instead of asking the user to type a sentence such as “say ‘approve section 3.2’”.

- Options name the step precisely with the terms from #292 (“Finalize section 3.2”, “Reopen section 3.2”, “Allow writing”, “Change something first”, “Later”); a custom answer remains possible.
- State the check points briefly beforehand. If there is a blocker (⛔), offer no approval option.
- Several pending approvals can be confirmed in one element, individually or together (“Finalize all”).
- Clicking the approval option is the explicit confirmation and is recorded in `approvals.yml` like a typed approval. No preselected option, no timeout, no approval without a click or an unambiguous own answer.
- An approval option never includes saving, accepting into the book or publishing; each remains a separate choice.

Details: `START.md`, “Freigaben”, “Freigabe im Chat”.

Example: “How would you like to develop chapter 1?” — “Bring my own text”, “Work scene by scene together” or “Discuss a complete chapter draft”, with room for a custom answer. Choosing clarifies the working method; it does not automatically start drafting or saving.


## Reviewing large books section by section

Perform book-wide editorial reviews one section at a time. Process source files
locally where supported. Keep complete file collections and original/revised
full-text snapshots out of chat tool output. Show progress, concise findings,
source references and decisions in chat; keep detailed results in files.
Use targeted patches and checks that report results rather than full texts.

Review sections with the required character, time, place and research context.
Then check chapter structure and transitions using those findings and targeted
source passages. Finally compare plot threads, character development, timelines
and contradictions across the book. Summaries alone cannot establish consistency.
Verify suspected conflicts against original passages and recheck affected
neighbours and wider relationships after changes. Disclose missing file access
or execution support; do not claim a background job ran when it did not.

API background analyses (`scripts/analyze.py`) send one section per extraction
request, splitting long sections into parts of at most 12,000 manuscript
characters. Paragraph and sentence boundaries are preferred, with a hard character
split as fallback. Parts do not overlap; boundary-spanning observations require
a targeted follow-up check. Front/back matter is processed per entry. Local
language checks use whole sections without sending text to a provider.

In the Action, the language check (`kind: language`) also starts a
LanguageTool server inside the runner (#280) and reports spelling, grammar,
punctuation and typography, at most 15 hints per section, each with a verbatim
quote and a suggestion where available. No AI, no key, no costs; the text does
not leave the runner. The variant comes from `analysis.languagetool.language`
(e.g. `de-AT`), otherwise `project.language` (`de` means `de-DE`). Character and
place names and `analysis.languagetool.words` never count as typos;
`analysis.languagetool.disabled_rules` switches off rules, e.g. for dialect in
dialogue. LanguageTool style rules are not reported because the narrative voice
takes precedence. Hints are recommendations only; the text stays unchanged. A
local language model or image generation inside the runner is deliberately not
provided: standard runners have no GPU.

Verified results are cached per section/part; old chapter caches are ignored.
Text, numbering, prompt, configured model/provider and known-character context
changes invalidate affected entries. Chapter summaries and goals concatenate
verified section descriptions; they are not separately generated chapter prose.
Style variants identify sections.

Merge calls contain extracted results only. Large result lists are compared in
bounded batch pairs, including distant passages. This may require quadratically
many calls; plan estimates are approximate, not guaranteed cost ceilings.
Oversized individual result entries cause an explicit error. Exact quotation
checks establish source presence, not interpretive correctness. These analyses
do not replace a complete editorial review of a novel.


---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
