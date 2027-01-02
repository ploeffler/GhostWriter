# User guide: from an empty repository to the first edition

[Deutsch](ANLEITUNG.md) · English

This guide follows the German [Anleitung](ANLEITUNG.md). You need a GitHub account and an AI chat assistant, ideally with GitHub access and web research. You do not need to know Git. Say `Interface: English` to request English chat operation. All current views support native English output; some linked documentation remains in German.

Three dedicated pages provide the visual workflows:

- [Book lifecycle](BOOK-LIFECYCLE.en.md): from **New book**, through the repeated chapter circle, to a published edition.
- [Creation cycle](CREATION-CYCLE.en.md): develop a section through research, brainstorming, new input and revision.
- [Saving, merging and approving](SAVING.en.md): book changes, conversation backups, their states and separate confirmations.

**For text-led books, not photo books or picture-led collections:** One scene corresponds to one section, with at most one media item. With the [detailed outline](MEDIA-LAYOUT.en.md#detailed-outline) switched on, the limit is one media item per subsection (#707). See [media within a section](MEDIA-LAYOUT.en.md) for planned positions, wrapping and size controls.

## Getting started with OpenHands

OpenHands is an agentic path that works directly in the repository. The short route in five steps: connect the repository, send the start prompt from `START.md`, start the first session, open the book and begin. OpenHands handles chat, files, GitHub, tests and previews without a local installation. GhostWriter charges nothing extra; your OpenHands plan applies. Details, roles and limits: [Chat apps → Getting started with OpenHands](CHAT-APPS.en.md#getting-started-with-openhands-1373).

## 1. Create a repository

1. Open the [GhostWriter repository](https://github.com/ploeffler/GhostWriter) and select **Use this template → Create a new repository**.
2. Choose a name, such as `my-books`, and select **Private** if the manuscript should not be public. A fork of a public repository is public.
3. Follow [Updates: create a private book repository](UPDATES.en.md#create-a-private-book-repository) to set up updates.

The repository is a library: the default branch holds the program and each book gets its own `buch/<short-title>` branch.

## 2. Connect the chat to GitHub

Connect your assistant to GitHub and restrict access to the intended repository. See [chat apps](CHAT-APPS.en.md) and [connector setup](CONNECTOR-SETUP.en.md). Without a connection the assistant can provide files in the chat for you to transfer yourself.

## 3. Start the first chat

Send the repository URL to a new chat, for example `https://github.com/<you>/my-books`. The assistant reads `START.md`, explains which capabilities it has and shows the bookshelf. Without GitHub access, attach `START.md` or copy its start prompt into the chat.

**Writing goals and progress:** The bookshelf and project overview show how many words the manuscript contains, how the count developed over recent weeks and, when you set a goal, how many words remain until the deadline and what pace that requires. The numbers come from commits on the manuscript files; you do not enter them by hand. A goal is optional and lives in `ghostwriter.yml`:

```yaml
writing_goals:
  words: 80000
  deadline: 2027-03-31
  words_per_day: 500
  label: Rohfassung
```

Without `writing_goals`, progress stays visible without a target. There are no reminders; the display is only a hint. Details: [Data model](DATA-MODEL.md).

**Private library, public site (`public.site_repo`):** If only the site should be public and not the repository, add `site_repo: owner/name` under `public` in `ghostwriter.yml` (the public site repository). `site.yml` then keeps building in the private library and puts only the finished `_site` as a new state on `gh-pages` of the site repository (`scripts/site_publish.py`); set Pages in the site repository to “GitHub Actions” once. Write access for that one repository only: either a deploy key (secret `SITE_DEPLOY_KEY` with the private key; in the site repository under Settings → Deploy keys with “Allow write access”) or a fine-grained token (secret `SITE_TOKEN`, only “Contents: read and write” for the site repository). If the key is missing, expired, or the repository does not exist, the run says so in plain text; the key never appears in the log. While the library is private, the site leaves out the links that lead into the library repository (editions and “report an error”) – visitors could not open them. After pushing, the run checks whether Pages in the site repository is set to “GitHub Actions” and names the address in the run summary; a wrong source does not turn the run red. The run then fetches the address and compares it with the published `site-status.json`, so the summary says whether this build is really live or Pages is still building. Dry run: `python scripts/site_publish.py _site --repo owner/name --dry-run`; `library.py check` validates the name and warns if `site_repo` points at the library itself.

## 4. Create a book

Choose **New book** (`Neues Buch` in the German form) or enter `New book: <title>`. Enter a working title and, optionally, a short title and author. The form previews the branch name and warns if it is already in use. For travel and non-fiction books with several images per section, tick **detailed outline** (subsections, one media item per subsection). After creation, the book has its own branch. See [chat views](INTERFACES.en.md) for examples.

**Start with nothing but an idea (since 2.3.0, #1680):** At the top of the web app's bookshelf is the card **Start a new book**. Write down what it should be about and choose **Start the book**. The form opens with a working title taken from the first words; change it or create the book right away. Your idea is then stored in the book as the note `ideen/start.md`. Narrative voice, AI service and approval level come up only when you need them.

If an AI service that answers directly is connected, **Suggest title and profile (AI)** proposes a title, audience, book type and language. Only this click sends the idea to the service; nothing is saved until you create the book. The suggestion is not available in the form through OpenHands.

## 5. Develop the outline

The assistant asks about subject, goal, audience, book type, language and style. Fixed choices can be presented as cards; open questions remain a conversation. Together you develop chapters and sections, with goals and summaries.

The book structure is created only after you explicitly approve the outline. The assistant also asks whether to apply saved changes immediately in future. Book language and interface language are separate choices.

## 6. Work on the book

The project overview lists chapters, status and costs (AI API calls only; “≈” means estimated; `python3 scripts/costs.py . summary` breaks them down into actual, estimated, manual and unknown, and `costs.py . add` records an invoice amount; `costs.py . summary --by month|provider|activity|chapter|section` groups them by month, service, task, chapter or section; estimates arise automatically per call from the price table in `providers.yml` and are converted into your currency with the ECB reference rate of the day, the original amount stays on the entry). Open a chapter to see its sections; open a section to work on it.

Work follows a [creation cycle](CREATION-CYCLE.en.md): introduce new ideas, requirements and material at any time, returning to research, brainstorming or revision as needed. Once its sections are finalized, assemble, review and finalize the chapter. Repeat this [chapter circle](BOOK-LIFECYCLE.en.md) for further chapters.

- **Research:** Research a section or an entire chapter. Results and sources are proposals for your review.
- **Character conversation:** With `Talk to <Name>` (German `Figurengespräch <Name>`) you talk to one of your characters in the chat. The assistant answers in their role, with the voice, traits and relationships from the character profile. Anything beyond the profile and the text is invented and not book knowledge. Nothing is saved during the conversation. `End conversation` makes the assistant step out of the role and show what was new, such as a trait or a piece of backstory; only what you select goes into the character profile, nothing into the manuscript. By default the character knows the current state of the book; with `Talk to <Name> until 5.2` (or `until chapter 5`) it knows only what happened up to that point, with a source for each entry (“documented” from the timeline when the event names the character, otherwise “approximated”: events in sections where the character appears; #430). A dedicated conversation view for v1.5 (#431). **Control card (#431):** Where your client shows widgets, a card next to the chat controls the conversation: pick a character and a position in the book, “Start conversation”; during the conversation “End conversation”, “Change position” and “Switch character” (one message per click). The talking stays in the chat; the card cannot read the character’s replies. Afterwards the card shows “Insights” as suggestions: nothing is ticked, you choose one by one and confirm; only then does anything enter the character profile. Without widgets the text version applies (`character-talk --text`).
- **Speak as a character:** `Speak as <Name>` (German `Als <Name> sprechen`) works the other way round: you speak as the character, and the assistant answers as a conversation partner. For biographies and family books the person themselves can also sit down and tell their story, for example a parent who has never got on with computers. First you choose what the assistant answers from: **book knowledge only**, **research/background only** (with sources) or **book + research**. Short form: `Speak as Vilmos: book + research`. If the person speaks themselves, the assistant first asks you whether they agree that what they say goes into the book project, and whether to save quietly after every answer. Ideally switch on the chat app's voice mode. The person then sees only the conversation: no commands, no technical terms, no messages. Anything that does not match the book is not corrected; at most the assistant asks a friendly question. After the end (`End conversation` or “thanks, that's enough”) you get the evaluation: save the conversation, new details for the character profile, chronology entries (evidence status “reported”, with the conversation as source) and the contradictions. Only what you select is saved, nothing goes into the manuscript.
- **Timeline:** `Zeitleiste` shows your book’s chronology: what happened when, with source and evidence status (documented, reported, uncertain, creative licence), even before there is text. The assistant suggests entries from characters, places, research and saved conversations; only what you select is saved. At the top it lists where dates do not fit together, such as two dates for the same event or overlapping life stages. The chart shows one lane per character with life stages and events on a shared time axis, colour for the place and shape for the evidence status; use “from” and “to” or click a year to look closer at a busy period. The project overview has a button for it. If you link a passage of the text timeline to an entry, GhostWriter reports when the year or chapter in the text does not match. The “chronology” analysis reads your notes (characters, places, sources, research, your own messages in saved conversations), never the manuscript, and suggests entries with a quotation; a date only when it is stated, “documented” only from sources and research. For a novel without a calendar year, the chronology counts days from a reference day (“Day −3”, “Day 0, 06:42”) without inventing a year; GhostWriter can read an existing table in `story/chronologie.md` as suggestions. To print or share it, run the action “Zeitleiste ausgeben”: it saves the timeline as HTML, PDF and PNG under `story/`; it never goes into the book.
- **Map of places (#648):** If your places have coordinates ([position](USER-GLOSSARY.en.md#place-position)), `Map` (`Karte`) shows them on a map with a grid and a scale bar: the symbol tells where the coordinate comes from (confirmed, from the source text, derived, estimated), a circle shows the accuracy. The time axis comes from the chronology: entries with a place are stations, and for each character a line connects their stations in time order. You can narrow it down to one character, one chapter or one period, also in story days. Invented places without coordinates are listed separately; to show an invented place on the map anyway, give it a stand-in location as an estimated position with a note. The map needs no internet and no map service. In the chat it comes as a widget (`python3 scripts/render_view.py . map`, filters `--character`, `--chapter`, `--from`/`--to`) or as text, as a file with `python3 scripts/places_map.py . export` (`story/karte.html`; with `--format svg` only the map as `story/karte.svg`). For an illustration in the front or back matter, `python3 scripts/places_map.py . export --format png --image mat-… --caption "…"` creates a PNG (`story/karte.png`) and places it as a draft image in that part; you add the reference to the text and approve the image yourself. Without approval no edition prints it.
- **Writing:** **Allow writing** before a section is drafted. A **finalized** section is locked: explicitly **reopen** it and allow writing again before editing it.
- **Front and back matter:** Add a dedication, foreword, prologue, epilogue, afterword, glossary or acknowledgements when needed. They are finalized like sections; you write the dedication and acknowledgements yourself. Glossary entries are maintained individually and sorted alphabetically in the book.
- **AI disclosure:** Every book contains a minimum statement: “Functions of an AI were used in creating this book, for example for spelling, grammar, punctuation and source research. *Author* has reviewed all content and is responsible for the text.” (in German books in German). It needs no confirmation and cannot be switched off; you can adjust the list. Anything beyond that is your decision; a proposed addition is included only after your confirmation. It always comes with the mandatory “AI assisted” badge (“KI-unterstützt” for German books) as a small logo next to the statement, in every format; it cannot be turned off.
- **Output:** Set layout, fonts, spacing, running heads, formats, ISBN and publisher information in output settings. A proof shows the result. Cover options include spine, bleed, back-cover text and barcode; the EPUB uses the front cover. Proofs show the front cover as the first page; editions can too (setting “Front cover in the PDF”). For home printing, choose the **Booklet** format: the PDF arranges the pages so you print the sheets double-sided (flip on short edge), stack them and fold them in the middle – with page size A5, A4 sheets become an A5 booklet. No booklet feature in the printer driver is needed.
- **Excerpt as a partial edition (#713):** An excerpt combines finalized chapters, sections or subsections from one or more books into its own booklet; it never counts as an edition of the book. The request lives in `jobs/request-NNN.yml` (`type: excerpt`) with title, sources (`book`, `units`), order (`given` or `book`), formats and page size (A6 too). Build it with `python3 scripts/build_edition.py <library> --excerpt jobs/request-NNN.yml`; `--check` only validates the selection. Parts that are not finalized are named and omitted. Required information (source, date, AI notice, short imprint) is included. The result is written to `editions/auszuege/<date>-<short-name>/`.

- **Save and apply:** Changes are collected until you choose to apply them, unless you enabled immediate application.
- **Commands:** `Home`, `Overview`, `Chapter 3`, `Section 3.2`, `New chapter`, `Proof`, `Edition` and `Help` are English chat commands. German commands remain available. Terms are explained in the [user glossary](USER-GLOSSARY.en.md).

### Get ideas and learn a style from text

**Idea tool (since 2.3.0, #1683):** Three chat commands fetch suggestions from the AI: `Ideen für Abschnitt 3.2` (ideas for section 3.2: turns, conflicts, scenes), `Ideen für Figuren und Orte` (characters and places) and `Ideen für die Handlung` (plot: what-if turns for the whole book). The assistant first states the estimated cost and what is sent to the AI service; it runs only after your yes. You then decide per idea: accept, adapt or discard. Without a selection nothing in the book changes.

- Selected section ideas go into the section's brainstorming, characters and places into their lists, plot turns are noted in `story/handlung-ideen.yml`. The manuscript stays untouched.
- New places get no coordinates; name suggestions are only shown, not saved.
- Whether a turn contradicts the timeline is the AI's judgement. The only check is that the events it names exist. For series, knowledge is used only up to this book's volume.

**Learn a style from text (since 2.3.0, #1679):** The assistant describes the style of the whole book, a chapter or a pasted sample (300 to 2,000 words). You choose from the findings and save them as this book's style profile or as the default voice for all books. The sample itself is never saved, but it is sent to the AI service for the analysis. An existing description of your default voice stays until you explicitly replace it.

### Save change packages and merge them

Related book changes are saved together in a change package (pull request). A confirmed upload means **saved, not yet merged**; **Apply changes** confirms the current package and merges it into the book version. Immediate application, if deliberately enabled, applies only to ordinary book changes.

For conversation work, use **Save session** (`Session sichern`): messages, research, brainstorming, decisions, drafts and open questions are backed up separately from the manuscript. A completed section discussion also triggers this backup when no reply is pending and all discussed items are resolved or explicitly deferred. This is not continuous background saving.

**Load session** (`Session laden`) reads the backup to resume work. **Merge session backup** (`Session übernehmen`) validates the package, diagnoses failures, attempts safe technical repair, revalidates and merges only after successful checks. It is never auto-merged on save. Neither saving nor merging finalizes a section or chapter. See the [saving diagram and states](SAVING.en.md) and [session backup details](SESSION-BACKUP.en.md).

## 7. Finalize

**Finalize** a section (🔒) when its text is ready; it is then locked, and you **reopen** it to make changes. The confirmation warns about open review markers; unresolved markers prevent inclusion in an edition. Finalize a chapter when every section is finalized and the chapter has been assembled and is ready to finalize. Each finalize and reopen step requires its own confirmation and is recorded. (Earlier versions called this “approve” and “withdraw approval”.)

## 8. Produce a proof

Use **Proof** (`Probedruck`) to create a PDF of the current state for review or sharing. It includes all chapters, highlights open markers and is marked as a proof. It is not an edition and does not change the book's edition number.

The proof note appears on every page in its own red line below the page number, and on the title page. Choose its look on the title page under **Proof marking** in the output settings: a red line, a red box with date and version, or an additional “PROBEDRUCK” watermark on the title page or on every page. **Title page design** offers “with rules”, “modern”, “letter-spaced” and “with band” besides “classic”. In the form a small preview image under each choice shows the title page or the marking; in the text view use `Title page design: with rules`. The design applies to PDF, EPUB and DOCX: in the EPUB the title page takes over alignment, font, rules or band, but title, subtitle and author always keep this order, and the reading device may override some of it. In the DOCX, title, subtitle and author get alignment, font, rules or band; there is no separate title page with a page break. The proof marking (box, watermark) exists only in the PDF.

It uses the merged book version. Merge pending changes first if you want them included in the proof.

**Preview version:** When a state is worth keeping (for test readers, say) but is not yet the edition, say `Vorabfassung`. It is built like a proof but marked “Vorabfassung 1” (2, 3 …) and stays in the repository as a pre-release with its own tag instead of disappearing after 14 days. The edition number does not change; preview numbers keep counting across editions. The assistant asks before creating it, since a tag and a release are created. The “New edition” form also has a “Vorabfassung” (preview version) button next to “Proof”: the first click shows which tag will be created, only the second one creates it. Afterwards the project overview shows the latest preview version with its date and a link to the release next to the edition.

**Reading copy:** Opening a chapter or section supplies a Markdown file alongside the chat view, including in ChatGPT Work and Codex using available file tools. Codex uses its file panel; a queued display request does not confirm an open view. The complete text is not duplicated in the chat. Refresh the same file after edits, including unsaved proposals, which are labelled separately and grant no approval. `Lesefassung aus/an` applies to this chat only, independently of “Display: extended”. If preview is unavailable, offer the file or a link and explain the limitation. Without script execution, the “Manuskript ausgeben” action (format `md`) remains the fallback for saved work. See [chat apps](CHAT-APPS.en.md#reading-copy-next-to-the-view-289).

**Export manuscript:** `Export manuscript` (`Manuskript ausgeben`, or `Export manuscript chapter 3` for one chapter) creates a PDF of the working state that you can download directly in the chat. Sections with text appear as in the proof. Sections without text appear as a "Planned" box with the goal and content as bullet points, what has been done (research, brainstorming) and what is still open. The bullet points are taken unchanged from your entries; the AI adds nothing. An overview at the front shows how many sections have text and how many are still planned. If your chat cannot hand over files, you get the download link on GitHub instead (14 days).

**Emoji in the PDF:** The PDF typesetting fonts have no emoji. Since 1.8.9 the PDF typesetting leaves out emoji and symbols in headings and table rows (table of contents, work status) and reports them in a message instead of setting empty boxes. In running text, and in EPUB and Word, they stay unchanged; if you need them in the PDF, write them as a word.

**Public website, draft view and license:** With `public.content: draft` in the book, the library website shows every section with text; unfinished ones are marked “Entwurf” (draft), no approval entries are created, and downloads and editions stay unchanged. Without it the default `approved` applies (only finished sections). The license from the book’s `public.license` appears in the footer of the book page and the reading pages. If you delete a book branch, the bookshelf restarts the website so the book disappears; `site.yml` still decides whether anything is published. Details: [Data model](DATA-MODEL.md).
**Book text in a public repository:** A public website does not make the repository private. If the library sits publicly on GitHub, every book branch is readable there, with all drafts and earlier versions – including books without `public.show`. `python3 scripts/site_exposure.py --repo <owner>/<name>` checks this and reports per book how many words the website shows and how many exist only in the repository; it never prints manuscript text. Without `--public` or `--private` the script asks the GitHub API for the visibility; if that stays unknown it does not warn. Exit code 1 means hidden text exists. The script only checks and changes nothing. If you want private books and still a public site, keep the library private and set `public.site_repo` (see above, #925).

**RSS feed and change history:** Once the site is published, `scripts/build_site.py` writes `rss.xml` and `aenderungen.html` next to the shelf and points to the feed from every page head via `<link rel="alternate">`. The feed reports changes, not books: an entry appears when the visible text of a book differs from the last published state; several changed sections of one run share a single message. A plain rebuild creates no message, a failed deploy does not count, and hidden sections or books with `public.show: false` never appear. The ID hangs on the content and the date stays stable; when a book returns to earlier text, no new message appears. The feed keeps at most 30 messages. The build reads the last published state from the site's `feed-state.json` (`--feed-state-url`); if it is unreachable, the first run applies and announces the visible volumes once as new. Locally: `python3 scripts/build_site.py . -o _site --base-url https://… --feed-state previous.json`. Without `--base-url` the feed stays off. **Per-series feeds (stage 2):** Every series with a published volume gets its own feed at `reihe/reihe-<id>/rss.xml`, linked from the home page below the shelf. It lists only that series' messages, with the volume reference (“Volume 2: …”), drawn from the same history as the library feed. The state keeps up to 30 matching events per series so a quiet series does not drop out of its feed.

**Website index (#828):** Three switches in a book's `public:` block, all off by default (the first switch-on needs your explicit approval): `characters` (people from `characters/`), `places` (places from `story/places.yml`) and `terms` (terms of the approved glossary). When on, `scripts/build_site.py` writes an overview and one page per entry under `register/`; entries with the same name in several books are one entry with the occurrences from all books, and each book contributes only its own. In the reading text the first mention per section links to the page, and the sidebar “In this section” lists the section's entries. An entry appears only with at least one occurrence in a shown section. `public: false` in the character file or on the place hides the entry everywhere; characters may carry `aliases`. The page shows only name, kind, short line or glossary explanation and occurrences; notes, images and the chronology are not read. With no switch on there is no menu item and no page.

**Website map (#828):** Places with `position.source: confirmed` (confirmed by the author) appear on `karte.html`, but only if they are also visible in the index (`public.places`, no `public: false`, an occurrence in a shown section). One colour per book; clicking a point leads to the first occurrence; the books' `public.notices` are shown on the map and the credit “© OpenStreetMap contributors · ODbL 1.0” is always below it. Building and opening the page contact no third-party server; the browser fetches the `tile.openstreetmap.org` tiles only after a click on “Load OpenStreetMap background” (OpenStreetMap then sees the reader's address; the page says so). Without confirmed coordinates there is neither the page nor a “Map” menu item.

**Showing a volume of a series as a standalone book (`public.standalone`):** A volume that belongs to a series can appear on the website like a standalone book (#1792). To do that, put `standalone: true` under `public` in the book branch's `ghostwriter.yml` – or set it without editing a file with `python scripts/library.py site set --standalone on` (`off` to revert), in the web app with the switch “Show on the shelf as a standalone book” in the book settings, which appears only for a book in a series. The build then gives it its own tile on the shelf instead of the series tile, search hits under its own title, no volume number, no series reference in the breadcrumb and no entry in the series feed. The series stays for the remaining volumes and counts only them; in the library the book remains a volume of the series (volume number, order, series knowledge). Outside a series, `site set --standalone on` declines with an explanation, because the book already stands alone there. The RSS link in the page head is built per page with that page's prefix, also on book and section pages; if a `${…}` placeholder is left over during the build, the build aborts with an error instead of publishing a broken page (#1791).
**Selection as PDF (`public.select_pdf`):** With `select_pdf: true` under `public` in a book, the website offers a selection page (`auswahl.html`, menu item “Selection as PDF”). Each chapter becomes a PDF in the typesetting of the editions: the same typesetting settings from `ghostwriter.yml` (`typesetting`) and the same toolchain as the edition (Pandoc and XeLaTeX), with book and licence in the footer. On that page the reader picks chapters from one or more books; the merge happens in the browser with the bundled pdf-lib (fixed version, no CDN, licence and provenance included), nothing is uploaded. The result carries a title page with the selection, one closing page per book with licence, source and `public.notices`, and continuous page numbers. Only what the website shows appears: a section without approval, with `public: false`, or in a book without `public.show` never does; sections that are not finished carry “Draft” in their heading, as on the website. When space runs out, the title page and the closing pages continue on further pages, and long addresses are wrapped. Titles, licence, source and notices use the fonts built into the browser (WinAnsi): characters outside that set lose their accent (ć becomes c), and whatever is still missing appears as “?”. `select_pdf` is off by default; switching it on for the first time needs your explicit approval. Only what changed is rebuilt: the state lives as `select-pdf-state.json` in the published site, and unchanged chapters are taken from there. Without `pandoc` and `xelatex` no selection is built and the website is built without it; `site.yml` installs the typesetting packages only when a book carries `select_pdf`.


## Choose a PDF style

A PDF style bundles font, margins, header and footer, colours, background and frame. The `pdf-gestaltung` plugin ships two styles: `klassisch` and `modern`.

In the chat:

```
python3 scripts/pdf_styles.py <book> --list          # available styles and the current choice
python3 scripts/pdf_styles.py <book> --style modern  # choose a style for the book
python3 scripts/pdf_styles.py <book> --off           # drop the choice and inherit again
```

In the web app the project overview shows a **PDF style** card with the current choice, where it comes from and a button to change it; "Inherit again" removes only the book's own choice.

The choice lives in the book's `plugins/pdf-gestaltung/style.yml`; the library and a series may keep the same file as a preset, and the book overrides only what it sets explicitly. Your own values in that file survive a style change. The next proof shows the style. Screen backgrounds do not reach the print PDF without an explicit print variant.

## 9. Create the first edition

Once the desired chapters are finalized, open **New edition** (`Neue Auflage`) and provide the name, publication date, formats and release notes. At least one chapter must be finalized; included sections must also be finalized and free of unresolved markers. Merge pending book changes first. Before the edition the assistant checks the recorded information about people, quotations, lyrics, brands and images with `scripts/rechte.py`. This is not legal advice; findings are hints and the author decides. With `rights.block: true` high findings block the edition ([rights check](QUALITY-ASSURANCE.en.md#rights-check-650)).

The assistant presents the release notes for approval and prepares a separate edition change package. You explicitly confirm its merge, even if immediate application is enabled. GitHub then builds the files and publishes the release and tag. A failed build is not a finished edition. Published editions remain unchanged; corrections go into a later edition. See the [book lifecycle](BOOK-LIFECYCLE.en.md) for the full path.

## 10. Resume later

- **New chat:** Send the repository URL to return to the bookshelf. A book-branch link opens its project overview; a chapter or section file link opens that location. The saved state remains in the repository.
- **More books:** Create them from the bookshelf.
- **Profile:** `Profil` stores the Git identity used for commits, default author and narrative voice. The generated personal skill can be loaded automatically by compatible assistants; see [chat apps](CHAT-APPS.en.md).
- **Updates:** Program updates are separate from book content; see [updates](UPDATES.en.md).
- **Working with others (#455):** Invite people as GitHub collaborators (repository → Settings → Collaborators; readers with “Read”, editors with “Write”). In `ghostwriter.yml` under `team`, set who is owner, editor or reader and which editor may finalize (`approve: true`); with `name` and `email` a person's commits appear under their own name instead of yours. The assistant tells everyone their role and only offers permitted actions. GitHub permissions remain the real limit: anyone with “Write” can also change files directly. To rule that out, add a rule with required review (Settings → Rules). The check on the change package rejects finalizing and editions by people without approval rights, and changes to the team list by anyone but an owner. The team list before the change counts, and the check looks at who opened the pull request or pushed.
- **A v0.5 single book:** It can continue as a single book. To manage multiple books in one repository, the [updates guide](UPDATES.en.md#convert-an-existing-single-book-into-a-library) describes the optional conversion.

## Repository renamed

If you rename your book or library repository on GitHub, GitHub redirects old addresses. GhostWriter stores the name in several places. This first stage detects the rename and reports it:

- **Web app:** On the next open it asks for the current name, updates `gw.repo` and reports the rename. Check the GitHub Pages address afterwards; GitHub does not redirect old links.
- **Check-in:** QR codes on printouts from before the rename are accepted when the old name points to the current repository. The return report names the rename. Without a network connection, the previous rejection with a clear message remains.
- **Profile and skill:** `python scripts/assistant.py . rename-repo owner/new-name` updates `assistant.yml`, the skill name and `START.md`. Replace the copy of the personal skill in your Claude account by hand.
- **Daily report:** The update reports when `assistant.yml`, `library.json` or `origin` still name a different repository.

Nothing is written to the default branch automatically; you change profile and skill deliberately.

## Design graphic covers

Ask in chat, for example: “Use the cream color at the top of the cover image for the spine and back. Place the title, subtitle and author in the free upper area.” The assistant shows the hex color, affected panels and proposed settings. Check a preview with the current book text, then explicitly ask to save the settings for this book. Analysis and preview alone save nothing. Text areas are adjusted numerically in chat; a graphical drag editor is not included.

Title, subtitle and author remain linked to project metadata. Each text part supports position, width, maximum height, alignment, font size, serif/sans font, bold, color, wrapping and visibility. Coordinates are millimeters from the top left trim edge of the front cover; font sizes are points. A 10 mm safety margin applies. Uncustomized parts keep the selected template. Existing `classic`, `modern` and `plain` covers work without new settings.

Choose a color from an original-image location or suggested colors including image corners. Location coordinates range from 0 to 1 from the top left, **before automatic cropping**. The visible hex value can be corrected. Set colors per panel without changing other panel colors. Transparent areas are composited over white for color sampling.

**Already lettered image:** Select `image_mode: finished` to suppress additional front-cover text. Spine and back remain separately typeset. `motif` is the default for unlettered artwork. The original image is preserved in both modes. Existing lettering is not detected automatically.

**Back-cover blurb:** `back_blurb_position` places the blurb at the top (`top`, default), in the middle (`middle`) or at the bottom (`bottom`). At the bottom it ends 8 mm above the author bio and author image; barcode and price stay at the bottom right. For example: “Move the blurb on the back cover to the bottom.” A very long blurb placed at the bottom can reach the top margin, so check the preview.

**Finished front cover as a file** (#324): If the front cover is already designed, for example `cover/vorderseite.pdf`, enter it as `cover.front` (PDF, JPG or PNG in the book format, bleed allowed). It goes into the book unchanged, without an additional title: as the first page of the PDF and as the EPUB cover. Without `cover.front`, GhostWriter uses the cover template. Proofs start with the front cover followed by a blank page, so the title page stays on the right (“never” turns this off); for editions set “Front cover in the PDF” to “proofs and editions” (`typesetting.pdf_cover: always`). The proof note stays on the inner pages, not on the front cover. If the aspect ratio does not match the book format, nothing is distorted: an edition stops with a message, a proof is built without the front cover. Since 2.4.0 you notice this earlier: the book overview and the new-edition form in the web app show the actual and the required size, and the check before the edition stops with the same message (#1964). Print PDF, booklet and cover wrap stay unchanged.

**Preview and limits:** Front preview, print wrap and EPUB cover share the same renderer. The image is scaled to fill and cropped; check the actual preview. Text exceeding the area height or words exceeding its width stop output. Without custom text areas, the template's title, subtitle and author wrap at word boundaries; if a single word is wider than the front cover, its font is reduced until it fits and the output reports the new size (#326). Reduce the font or adjust the area. Visually check contrast, overlap with artwork and the crop. Preview is a 150 dpi JPEG without bleed; print output is a PDF with bleed. Spine width still requires accurate book/print data. Preview and guides do not grant print approval. DOCX and ordinary interior PDFs do not gain a cover from these settings.

### Local cover tools

The general tools require no book-specific script. Color sampling needs Pillow; typesetting needs XeLaTeX with TikZ/TeX Gyre; raster preview also needs Poppler (`pdftoppm`). Settings live in `ghostwriter.yml`; text comes from `project.title`, `project.subtitle` and `project.author`.

```sh
# Read only: suggestions, sampled location, current settings
python scripts/cover_design.py BOOK colors
python scripts/cover_design.py BOOK colors --point 0.5 0.1
python scripts/cover_design.py BOOK show
# After an explicit save request: change only the named panels
python scripts/cover_design.py BOOK set '{"panel_backgrounds":{"spine":"#EEDDCB","back":"#EEDDCB"}}'
# Preview an unsaved proposal; original settings remain unchanged
python scripts/cover_design.py BOOK preview '{"panel_backgrounds":{"back":"#EEDDCB"}}' --pages 200 --out /tmp/cover-preview.pdf --front-jpg /tmp/cover-preview.jpg
```

Example text areas for A5 are shown below. The assistant can save these using `cover_design.py BOOK set` with a JSON patch. `preview` checks an unsaved JSON proposal in memory; write preview output away from the original image. Keep book-specific changes out of program files.

```yaml
cover:
  image: cover/motif.png
  image_mode: motif
  panel_backgrounds:
    spine: '#EEDDCB'
    back: '#EEDDCB'
  text_boxes:
    title: {x: 12, y: 12, width: 124, height: 24, font_size: 24, color: '#312A24', align: center, bold: true}
    subtitle: {x: 12, y: 39, width: 124, height: 12, font_size: 13, color: '#312A24'}
    author: {x: 12, y: 55, width: 124, height: 12, font_size: 14, color: '#312A24'}
```

`visible: false` hides a part. `font: serif` or `sans` selects its font family. `break_after: [2]` forces a break after word two; output stops if a metadata change makes the break position invalid. Otherwise width controls wrapping. `background_targets` limits `background` to `front`, `spine` and/or `back`; explicit `panel_backgrounds` take precedence. Unselected panels without a specific color use the default color. The image still covers the front background. JSON patches modify only named fields and merge individual text areas and panel colors. `null` removes an override, for example `{"text_boxes":{"title":null}}` restores the template title.


## First start of the web app

When you open the web app (`https://ploeffler.github.io/GhostWriter/app/`) in a browser that holds no token, no previously opened repository and no changes waiting for upload, the guided setup walks you through six steps:

1. **Welcome:** what the app can and cannot do (no chat; saving creates a change package that reaches the book only after you confirm); language German or English. In English only the setup is translated so far; the other views are German.
2. **GitHub account:** a token always belongs to the account currently signed in on github.com. Check it with the link. If you enter the account you want to work with, the app detects a wrong account in the next step by itself.
3. **Create a token:** link to the form for a fine-grained token, the required permissions as a list (Contents and Pull requests read and write, Actions optional for runs). After pasting, the app checks the token and shows “Signed in as …” with the avatar. Only then is it saved, in this browser only. Wrong account: the token is not saved or is deleted again, and you return to step 2.
4. **Choose a library:** the app searches the repositories the token reaches (at most 60) and offers only those with GhostWriter content (`library.json` or `ghostwriter-index.json`). Without a match it explains how to create a library or extend the token's access; you can also enter `owner/repo` by hand.
5. **Check what works:** the token's permissions on the chosen repository and what this device can do (write offline, install the app, voice note, in-browser model …), plus “Install the app” when the browser offers it. For “Modell im Browser” (in-browser model) the app checks the memory before the download and says so when the model does not work on this device; then use the chat with GhostWriter or a computer. Write access for change packages only shows on the first save.
6. **Done:** opens the bookshelf.

Every step can be skipped; “End setup” goes to the previous start page. Only what you click is saved (language, checked token, chosen library). Restart: **Settings › Connections › Einrichtung erneut starten** or **Geführte Einrichtung starten** on the start page. Not yet validated on a real device.

### Local models with thinking mode

Models with a thinking mode, such as `qwen3`, answer through the OpenAI-compatible interface with thinking switched on; on a CPU one paragraph then takes about 40 s instead of 3 s. That interface cannot switch thinking off. Create a separate model with `think: false` in the server - in Open WebUI under **Workspace › Models** - and pick exactly that model in the app; LM Studio and Ollama have their own switches. The settings repeat the hint at the model field (#1391).

## Switching plugins on and off

Under **Library settings › Plugins in the book** you see the plugins the open book can use, with a description and their state (on or off). A click switches them; the app asks before saving and names what changes. Saving commits `ghostwriter.yml` and needs the right to change plugins. A plugin you switch off only loses its entry and settings - the data under `plugins/<name>/` stays in the book. The next update run fetches a plugin you switch on. For an enabled plugin, **Configure** opens a form generated from `settings` in `plugin.yml` (text, switches, choices, numbers, required fields); empty fields are not written. Saving validates the schema, asks first and writes only the changed fields as one change package in `ghostwriter.yml`, keeping comments. Without write permission the form is read-only.

## Updating the web app

Under **Settings › Version**, “Version dieser App” also shows the build identifier. **Auf Updates prüfen** checks immediately. The app also checks at startup and when you return to it, at most every 30 minutes. When an update is ready, a bar offers **Jetzt aktualisieren** and **Später**. The app reloads only after you click; save a changed section first. It tries to upload pending changes first. If entries remain offline in the outbox, the app asks before reloading; they stay on this device.

Under **Settings › Storage**, **App-Hülle neu laden** asks before refreshing only the app files and service worker. Your token, outbox, offline store and downloaded models remain. The first move from an older app version may still need one extra reload.

### Pending changes and the GitHub account

The outbox assigns each new change to the account under which it was created. It uploads only with that account and asks you to switch back for entries from another account. The local book preview also uses only the active account's changes. Pending changes stay on the device when signing out; the confirmation explains this. Entries from older versions without an account identifier are assigned to the account confirmed on their first successful upload. Check the signed-in account before that first upload. New entries whose account identifier is still unknown are not automatically assigned to another account. Switching accounts during upload stops the operation.

### Several accounts on one device

Since 1.8.9 the web app remembers several GitHub accounts. The header shows the active account; a click opens **Konten auf diesem Gerät** (accounts on this device). Each account lists its login, GitHub ID and, when known, the token expiry. **Wechseln** (switch) changes account without signing out, **Konto hinzufügen** (add account) starts the guided setup at the “Token” step, and **Entfernen** (remove) deletes that account’s token, repository history and offline store from this device. Pending changes stay even then and are uploaded only under their own account. Switching is blocked during an upload.

The offline store is separate per account; the store of the older version belongs to the first account. Every additional token lives in this device’s browser: choose a short expiry and do not share the device. Tokens are never displayed. In the **Bevollmächtigungen** (delegations) view, **Zum Eigentümer-Konto wechseln** (switch to the owner account) goes to the owner’s account without signing out, if it is stored on the device.

### Open recent repositories

On “GhostWriter öffnen”, **Bekannte Repositories** lists up to ten repositories per active GitHub account. The list is saved in this browser on this device and fills itself when a repository opens successfully. The most recently opened repository is selected. Click **Öffnen** (Open) to load it. Choose **Anderes Repository …** (Other repository) to enter any `owner/repo` manually.

To add a repository you have never opened, go to **Settings › Konto › Bekannte Repositories**: type `owner/repo` into the field and press **Zur Liste hinzufügen** (Add to list). A full GitHub address is shortened to `owner/repo`, spaces are dropped. The app first checks whether the signed-in account can read the repository; otherwise it shows a message and leaves the list unchanged. An entry that already exists moves to the top instead of appearing twice. With an eleventh entry the oldest drops out. Added does not mean opened: the repository is not loaded.

If access fails, the app displays the error. Use **Aus Liste entfernen** (Remove from list) to clear the entry from your list. The repository stays on GitHub. After switching accounts, the start screen shows the newly selected account’s history. The guided setup is still available in settings.

## Web app: more views

The web app has four views that only read and change nothing in the book:

- **Timeline:** the events from `story/chronology.yml` ordered by date, with one track per character, the chapter band, narrative time and the places from `story/places.yml`. The project overview first states how many entries are recorded ("Chronology: N entries"); when there are none yet, the view explains that it reads the book branch and that an open change package must be taken over first. The check for overlaps, gaps and contradictions does not run here; ask for “check chronology” in the chat instead.
- **Images of a section:** the image descriptions in the image folder of the section or part, with whether the image is in the text, plus characters and style. The view does not show the image files themselves.
- **Front and back matter:** the list of parts in book order. A part shows goal, manuscript, markers, approvals, author and place, the glossary terms (sorted per DIN 5007-1) and an obsolete note.
- **Open packages:** the project overview has a card with all open change packages on the book state: own ones, conversation backups, packages from Claude threads and others, with author, branch and link. Owners and users with write access see all of them, readers only the count. You take over a package from a Claude thread or from others with **Übernehmen** and a second click to confirm, and only if it merges cleanly; otherwise it says “auf KI warten”. The app still reads and edits only the book state and your own package.

**Series in the web app:** In a library, **Neue Serie** (new series) in the bookshelf creates a series (title, subtitle, kind, description, ISSN, series characters). **Bearbeiten** on a series page edits it. **Band hinzufügen** (add volume) picks from books without a series, **Entfernen** removes a volume, **Reihenfolge speichern** saves a new order. Each action is one commit on the default branch (`series/<ser-id>/series.yml`); the book itself stays unchanged and a book belongs to at most one series. You need write access; a single-book repository has no series. In chat the assistant asks once more before creating a series; `Series without confirmation on` (profile `assistant.yml`) skips that, `… off` restores it.

**Neues Buch** on the web app's bookshelf now creates a book too, including **Neues Buch in dieser Serie**. You need write access; the app refuses a single-book repository. Afterwards the book shows as *in setup* on the shelf until the “update bookshelf” action rewrites the book list, and the introductory dialogue runs in the chat. If only the series entry fails, the book stays and the app says the entry has to be added later.

The **Prüfberichte** (check reports) card shows the five newest checks first; “Alle Prüfungen” (all checks) keeps the same order. Date and time determine the order, with the later list entry first on a tie. Entries without a time follow timed checks on the same day. A YAML date without quotes is displayed too. This changes neither reports nor approvals.

Under **Bevollmächtigungen** (delegations), personal editor accounts with GitHub write access can send the owner a request for selected books. A request grants no approval authority. Owners check open requests and confirm delegations themselves. This path additionally needs Issues read and write access; see [delegation requests](SAVING.en.md#delegation-requests-in-the-web-app).

## Manuscript editor in the web app

The section page provides a Markdown editor with formatting buttons and a preview. Editing remains in Markdown source: headings use normal text size, syntax markers are visually subdued but remain visible, and GhostWriter markers stay readable. “Preview” shows the formatted text. GhostWriter still handles saving and editing locks. The preview shows no images and does not represent book typesetting. Add `?editor=text` to the app URL to use the plain text area. Save before switching sections. A real mobile keyboard and saving in a real book have not yet been practically validated.

When you select text, a bar above the editor offers “Set marker” and five AI actions: **AI: Research**, **AI: Rewrite**, **AI: Describe**, **AI: Expand** and **AI: Check**. “Describe” suggests sensory impressions for the passage (sight, hearing, smell, touch, taste) that fit the character, the place and the style; “Expand” lengthens the moment in a direction you choose in the form: more action, more interior view or more surroundings. An optional instruction guides the action. Short rewrites run immediately when the app can reach a model; otherwise, and for research and checks, the job goes to the background queue and costs are recorded. This needs an AI provider with web search in the book; without internet, use the chat. The result appears as a proposal with **Old** and **New** (plus findings and cost); rewrite, describe and expand offer up to three variants to choose from, and only the one you click is applied, one passage at a time. AI changes need writing permission for the section, and finalized sections are locked. The anchor is checked again before applying; if it is no longer unambiguous, nothing changes.

At 1400 px and wider, a **section chat** (OpenHands Cloud) sits below the section text and the start of the next paragraph; on narrow devices the same panel sits below the editor and loads only when expanded. It knows only the open section and its neighbouring paragraphs, never the whole book; the line above names the context. The session history survives a section change, and the context changes visibly. Cost and credit are shown before sending; at most five sessions run at once. Answers with `ALT`/`NEW` or a selected passage become a proposal and are applied only after your click. Without a key, consent or a reachable session, the chat names the reason and points to settings or the queue; nothing goes to OpenHands without explicit consent.


## Voice notes (#644)

Dictate a note with your chat or device, then hand the transcript to GhostWriter. GhostWriter does not listen itself and calls no speech service; without a transcript, it names the route (device, chat dictation, your own service) and never uploads the recording. Clean the transcript only (punctuation, paragraphs, obvious mishearings), never rewrite it; mark unclear places as `[unverständlich: …]`. Check names against `characters/`, `places.yml` and `glossary.yml` and report deviations. Store it as `notizen/sprachnotiz-<YYYY-MM-DD>-<topic>.md` with a header (`datum`, `quelle`, `dauer`, `ziel`), the transcript and `## Auswertung` with suggestions (anecdote, character, section, research). Nothing is applied automatically, no audio file is committed, and no approval is given. Skill `ghostwriter-sprachnotiz` (command “Sprachnotiz”, short SN).

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
