# User glossary

[Deutsch](BEDIENGLOSSAR.md) · English

[User guide](USER-GUIDE.en.md) · [Help](HELP.en.md) · **User glossary**

This glossary explains the terms you meet while working with GhostWriter. It belongs to the program documentation and is **not your book's glossary**; it never appears in a manuscript, proof or edition. Your book's own glossary is part of [front and back matter](#front-and-back-matter).

The linked guides remain authoritative. Technical identifiers in `code font` are the names used in project files and are not translated. German commands keep working; the German term is given in brackets where the interface may show it.

**A to Z:** [Actions budget](#actions-budget) · [Add material](#add-material) · [Allow writing](#allow-writing) · [Alt text](#alt-text) · [App update](#app-update) · [App shell reset](#app-shell-reset) · [Authorization](#authorization) · [Build identifier](#build-identifier) · [Reload](#reload) · [Anecdote](#anecdote) · [Take back an answer](#take-back-an-answer) · [Approval authority](#approval-authority) · [Approval](#approval) · [Background queue](#background-queue) · [Backup gap](#backup-gap) · [Full backup](#full-backup) · [Blocked](#blocked) · [Book version](#book-version) · [Book](#book) · [Brainstorming](#brainstorming) · [Caption](#caption) · [Change package](#change-package) · [Chapter](#chapter) · [Chat backup](#chat-backup) · [Character conversation](#character-conversation) · [Check in](#check-in) · [Check out](#check-out) · [Checked](#checked) · [Checkout ID](#checkout-id) · [Colorizing](#colorizing) · [Conflict](#conflict) · [Creation cycle](#creation-cycle) · [Detailed outline](#detailed-outline) · [DOCX](#docx) · [Draft](#draft) · [Edition](#edition) · [End checkout](#end-checkout) · [EPUB](#epub) · [Fact check](#fact-check) · [Finalize](#finalize) · [Finalized](#finalized) · [Front and back matter](#front-and-back-matter) · [Full chapter check](#full-chapter-check) · [Graphic](#graphic) · [Guided setup](#guided-setup) · [Illustration](#illustration) · [Image approval](#image-approval) · [Image style](#image-style) · [In progress](#in-progress) · [Library](#library) · [List of finds](#list-of-finds) · [Load session](#load-session) · [Map of places](#map-of-places) · [Media item](#media-item) · [Media section](#media-section) · [Merge session backup](#merge-session-backup) · [Measuring page](#measuring-page) · [Merged](#merged) · [Outdated](#outdated) · [Outline](#outline) · [PDF](#pdf) · [Personal content evidence](#personal-content-evidence) · [Placement](#placement) · [Place position](#place-position) · [Plugin](#plugin) · [Planned](#planned) · [Preview version](#preview-version) · [Proof copy](#proof-copy) · [Proofreader](#proofreader) · [Publication](#publication) · [Ready to finalize](#ready-to-finalize) · [Reference approval](#reference-approval) · [Reference image](#reference-image) · [Reopen](#reopen) · [Research](#research) · [Retry](#background-queue) · [Review result](#review-result) · [Revision](#revision) · [Role](#role) · [Save session](#save-session) · [Saved](#saved) · [Scene](#scene) · [Section](#section) · [Session](#session) · [Speak as a character](#speak-as-character) · [Structure approval](#structure-approval) · [Subsection](#subsection) · [Text wrapping](#text-wrapping) · [Update channel](#update-channel) · [Width slider](#width-slider) · [Working version](#working-version) · [AI draft](#ai-draft)

## Key distinctions

- **Allow writing** is not **finalize**: one permits drafting, the other confirms the finished text.
- **Saved** is not **merged**, and merged is not **finalized**. A passing [review result](#review-result) finalizes nothing.
- **Save session** protects conversation work and does not change the manuscript. **Loading** is not **merging**.
- A **reference image** serves a generation request. That does not make it an illustration in the book.
- A **proof copy** is not an **edition**. A published edition stays unchanged.

## Book structure

- <a id="library"></a>**Library** (Bibliothek): One repository holding several books. The default branch holds the program; each book has its own area (technically the branch `buch/<short-title>`). See the [user guide](USER-GUIDE.en.md#1-create-a-repository).
- <a id="book"></a>**Book** (Buch): A single book project with title, outline, manuscript and editions. A new book starts *in setup*. See [book lifecycle](BOOK-LIFECYCLE.en.md).
- <a id="outline"></a>**Outline** (Gliederung): The book's arrangement into chapters and sections. It is developed in the opening conversation and saved after [structure approval](#structure-approval).
- <a id="chapter"></a>**Chapter** (Kapitel): A group of sections. A chapter is assembled, reviewed as a whole and then [finalized](#finalize).
- <a id="section"></a>**Section** (Abschnitt): The smallest unit of work. Each section goes through the [creation cycle](#creation-cycle) and is finalized on its own.
- <a id="scene"></a>**Scene** (Szene): In GhostWriter one scene equals one section. Another scene gets its own section.
- <a id="front-and-back-matter"></a>**Front and back matter** (Vor- und Nachspann): Parts before chapter 1 or after the last chapter: dedication, foreword, prologue, epilogue, afterword, the book's glossary and acknowledgements. They are finalized like sections. See the [user guide](USER-GUIDE.en.md#6-work-on-the-book).

## Creation

- <a id="creation-cycle"></a>**Creation cycle** (Erstellungskreislauf): The repeatable path along which a section develops: research, brainstorming, draft and revision, until you finalize it. New ideas lead back to the right step. See [creation cycle](CREATION-CYCLE.en.md).
- <a id="background-queue"></a>**Background queue** (Hintergrund-Warteschlange, short: queue; start conditions: a fixed time, free AI budget or an event such as “chapter approved”, “edition created” or “material added”, all must hold, #65): jobs for AI work that takes time and costs money, starting with web research (#476). Every start adds a job; one run per book works through them in order and saves each result. The order follows fixed rules (priority, dependency, book order, time); in the queue view, waiting jobs can be **moved up** or **cancelled** (#478). Not to be confused with the **task queue** (issues for agents, form “AI services”). See [web research through the API](AI-SERVICES.en.md#web-research-through-the-api-462). A failed job can be reopened with **Retry** (#554, [AI services](AI-SERVICES.en.md)).
- <a id="research"></a>**Research** (Recherche): Collect sources, evidence, contradictions and open questions for a section (`research`). Earlier research runs are kept. **With internet**, the chat's web search or the workflow “Recherche” with the assigned API service searches the web; **without internet**, only the model's own knowledge is used and the run says so. See [web research through the API](AI-SERVICES.en.md#web-research-through-the-api-462).
- <a id="list-of-finds"></a>**List of finds** (Fundliste): The result of a research job that only searches (Tavily, no AI provider): the run file lists the hits with excerpts and says it is not summarized yet. The workflow writes no AI text; the assistant summarizes the hits at the next start, using only these sources, and closes the job. See [research with a search service only](AI-SERVICES.en.md#research-with-a-search-service-only-the-list-of-finds-836).
- <a id="brainstorming"></a>**Brainstorming**: Discuss ideas, variants and requirements with the assistant (`brainstorming`).
- <a id="character-conversation"></a>**Character conversation** (Figurengespräch): A chat conversation in which the assistant answers in the role of a character (`Talk to <Name>`). It saves nothing; new details go into the character profile only if you select them, never into the manuscript. See [user guide](USER-GUIDE.en.md#6-work-on-the-book).
- <a id="actions-budget"></a>**Actions budget** (Actions-Budget): The amount in US dollars you allowed at GitHub (*Settings → Billing and plans*) for Actions minutes beyond the included ones. If you enter it as `limits.actions_budget_monthly`, GhostWriter works out the quota itself (included minutes + budget ÷ price per minute) and shows the estimated status in the warning. Details: [Updates](UPDATES.en.md).
- <a id="speak-as-character"></a>**Speak as a character** (Als Figur sprechen): The reverse [character conversation](#character-conversation): you or the person themselves (a contemporary witness) speak as the character, and the assistant answers from the chosen knowledge base: book knowledge only, research only, or both (`Speak as <Name>`). What the speaker says is an account, not an invention; it goes into the character profile, the chronology or a saved conversation only if you select it, never into the manuscript. See [user guide](USER-GUIDE.en.md#6-work-on-the-book).
- <a id="draft"></a>**Draft** (Entwurf): The first text of a section. It is written only after you [allow writing](#allow-writing) (`writing`).
- <a id="ai-draft"></a>**AI draft** (KI-Entwurf, formerly "ghostwriting"): The section text is written by the AI as a suggestion, immediately in the chat or as a background job. Technically it stays `writing`. In the own web app "Now" is disabled while no chat and no model is available. See [Draft](#draft).
- <a id="revision"></a>**Revision** (Überarbeitung): The draft is improved with you and reviewed as a whole (`revision`). A reopened section returns here.
- <a id="fact-check"></a>**Fact check** (Faktenprüfung): On request, a report with suggested corrections (`fact_check`). It does not change the text by itself.
- <a id="review-result"></a>**Review result** (Prüfergebnis): Outcome of an editorial review: *passed*, *passed with notes* or *failed*. Even a pass finalizes nothing. See [quality assurance](QUALITY-ASSURANCE.en.md#review-result).
- <a id="full-chapter-check"></a>**Full chapter check** (Rundumprüfung): Reviews one chapter in a single pass for structure, language, spelling, ground rules and story memory. What needs no author or has a clear proposal is applied (never anything blocking); everything else goes to the notes review. Nothing is merged. See [editorial review](EDITORIAL-REVIEW.en.md#full-chapter-check-447).

## States, finalizing and approvals

Since #292 confirming finished text is called **finalize**, undoing it **reopen**. In the interface, **approval** is now used only for images, omnibus editions, editions and the structure. Project files keep their technical names (`approved`, `approvals.yml`).

- <a id="planned"></a>**Planned** (geplant): Initial state of a chapter or section (`planned`). Goal, questions and material are clarified.
- <a id="in-progress"></a>**In progress** (in Bearbeitung): A chapter whose sections are being worked on (`in_progress`). Assembly and review follow. See [book lifecycle](BOOK-LIFECYCLE.en.md#repeat-the-chapter-cycle).
- <a id="allow-writing"></a>**Allow writing / lock writing** (Schreiben erlauben / sperren): Your explicit permission for the assistant to write or change a section's text (formerly “writing approval”). It does not finalize the section.
- <a id="ready-to-finalize"></a>**Ready to finalize** (bereit zum Abschluss): The version awaits your finalization (`ready_for_approval`), for sections and chapters alike.
- <a id="finalize"></a>**Finalize** (abschließen): Your explicit confirmation of an exact text version: **finalize section** or **finalize chapter** (formerly “section approval” or “chapter approval”). Saving, merging or a check never replaces it. Open markers are shown as a warning.
- <a id="finalized"></a>**Finalized** (abgeschlossen): State after finalizing (`approved`). The text is locked until you reopen it.
- <a id="outdated"></a>**Outdated** (veraltet): A note (`stale`) on a section whose content is overtaken, for example by new information. The section stays [finalized](#finalized); the note names date and reason and disappears when the section is finalized again (#510). Edition and proof warn about it but are not blocked.
- <a id="update-channel"></a>**Update channel** (Update-Kanal): Where the daily update takes the program state from: `release` (default, newest release), `rc` (also pre-releases) or `main` (running state). Set with the Actions variable `GHOSTWRITER_UPDATE_CHANNEL`; see [Updates](UPDATES.en.md#update-channel-releases-only-604).
- <a id="reopen"></a>**Reopen** (wieder öffnen): Undoes a finalization (formerly “revoking approval”). The section returns to revision; allow writing again before the next draft.
- <a id="structure-approval"></a>**Structure approval** (Strukturfreigabe): Your confirmation of a new book's complete outline. Only then are the remaining book files created.
- <a id="image-style"></a>**Image style** (Bildstil): The chosen visual style for character images (such as photo, comic, watercolour) with light, colours and exclusions. It belongs to the project and is not the narrative voice. See [Character image assistant](IMAGES-AND-REFERENCES.en.md#character-image-assistant-540).
- <a id="image-approval"></a>**Image approval** (Bildfreigabe): Your decision that an image may appear in the book. Only approved images go into an edition; the proof copy shows all of them with a note.
- <a id="approval"></a>**Approval** (Freigabe): In the interface, a separate explicit decision about the structure, an image, a [reference image](#reference-approval), an omnibus or an edition. For text, the term is [finalize](#finalize).
- <a id="approval-authority"></a>**Approval authority** (Freigaberecht): Permission held by the owner or a person explicitly delegated for this book to approve content. The personal GitHub account and its authority are verified; write access or an entered name does not establish them. See [personal approval verification](SAVING.en.md#personal-approval-authority-and-content-evidence).
- <a id="personal-content-evidence"></a>**Personal content evidence** (Persönlicher Inhaltsnachweis): A verifiable personal GitHub review for the exact book state, edition and purpose. Saving its IDs alone does not pass verification. It neither finalizes sections automatically nor replaces editorial checks. See [workflow and limits](SAVING.en.md#personal-approval-authority-and-content-evidence).
- <a id="role"></a>**Role** (Rolle): Who may do what in a book: *owner* (everything), *editor* (write and save; finalize only if explicitly allowed) or *reader* (view only). Set in the book's team list; GitHub permissions always limit it. See [user guide](USER-GUIDE.en.md#10-resume-later).
- <a id="authorization"></a>**Authorization** (Bevollmächtigung): The owner allows another account to finalize in a specific book. In the web app under "Bevollmächtigungen" (owner only): choose books, check the account, authorize; the owner submits one review per book with their own token, collected on a carrier pull request that must not be merged. It applies to the named book only, cannot be passed on and ends when the review is withdrawn or edited. See [saving](SAVING.en.md).

## Saving and merging

These terms describe storage status. They are not section or chapter states. See [saving, merging and approving](SAVING.en.md#distinguish-the-states).

- <a id="working-version"></a>**Working version** (Arbeitsstand): The current state including all saved changes, also those not yet merged. Views read it from the open change package.
- <a id="book-version"></a>**Book version** (Buchstand): The merged state of the book. Proof copies and editions are built from it.
- <a id="change-package"></a>**Change package** (Änderungspaket): A bundle of related saved changes (technically a pull request). It can contain several change steps (commits). See [help](HELP.en.md#collect-and-merge-changes).
- <a id="saved"></a>**Saved, not yet merged** (gespeichert, noch nicht übernommen): The upload to the repository is confirmed; the change package is still open. For conversations the term is *backed up*.
- <a id="checked"></a>**Checked** (geprüft): The named technical checks have run. A merge is not yet guaranteed.
- <a id="merged"></a>**Merged** (übernommen): The change package is in the book version after your confirmation. With *merge immediately* (`changes.auto_merge`) this happens automatically for ordinary book changes, never for session backups or editions.
- <a id="blocked"></a>**Blocked** (blockiert): An operation failed or awaits clarification. The assistant reports what is actually saved and the next step.
- <a id="conflict"></a>**Conflict** (Konflikt): Affected files were changed differently in the meantime. They are reconciled before writing; a conflict is never bypassed.

- <a id="guided-setup"></a>**Guided setup** (Geführte Einrichtung): The wizard the own web app shows on first start: language, GitHub account, token, library, check, done. Every step can be skipped; restart it under Settings › Connections (“Einrichtung erneut starten”). See the [user guide](USER-GUIDE.en.md#first-start-of-the-web-app).

## Conversation work

- <a id="plugin"></a>**Plugin** (Plugin): an extension from [ghostwriter-plugins](https://github.com/ploeffler/ghostwriter-plugins) for a book type or task, such as an area guide. Enabled per book in the settings; its data lives in the book and is kept when the plugin is disabled. Not the same as a *skill* (instructions for the assistant) or a *Claude Code plugin* (an extension of the Claude Code program). Plugins never relax rules: approvals and checks stay as in the core. See [Plugins](PLUGINS.en.md).
- <a id="session"></a>**Session**: A conversation with the assistant that has a fixed ID. Its backup is kept separate from the manuscript.
- <a id="save-session"></a>**Save session** (Session sichern): Durably records the accessible conversation work: messages, research, brainstorming, decisions, drafts and open points. This happens automatically after each evaluated answer in a section question round. See [session backup](SESSION-BACKUP.en.md). A backup that is not merged yet shows in the web app's project overview as a notice "conversation backup not merged yet" (notice only; merging is done with "Merge session backup").
- <a id="load-session"></a>**Load session** (Session laden): Reads a backup to continue working. Loading saves and merges nothing.
- <a id="chat-backup"></a>**Chat backup** (Gesprächssicherung): The saved conversation work ([Save session](#save-session)) while it is not yet applied (technically: a `ghostwriter/chat/…` branch with an open pull request). The project overview shows it as a notice (“1 chat backup not yet applied”); it is applied only with [Merge session backup](#merge-session-backup).
- <a id="merge-session-backup"></a>**Merge session backup** (Session übernehmen): Checks the backup, attempts a safe repair on errors and merges it. Manuscript and finalizations stay unchanged.
- <a id="full-backup"></a>**Full backup** (Gesamtsicherung): The whole repository as one ZIP file: reading version, complete Git, GitHub settings without secret values, issues and pull requests. Readable without Git, restorable on GitHub or your own server. See [Full backup](FULL-BACKUP.en.md).
- <a id="backup-gap"></a>**Backup gap** (Sicherungslücke): Part of a conversation that could not be backed up, such as earlier messages or attachments that were no longer accessible. Gaps are reported explicitly, never hidden.

## Images and graphics

**GhostWriter is meant for text-centred books, not photo books or picture books.** See [media in sections](MEDIA-LAYOUT.en.md) and [images and visual references](IMAGES-AND-REFERENCES.en.md).

- <a id="media-item"></a>**Media item** (Medium): An image or graphic in a section. A section holds at most one media item, or one per subsection with the [detailed outline](#detailed-outline); the same image inserted twice counts as two.
- <a id="detailed-outline"></a>**Detailed outline** (Feingliederung): A book setting (#707): sections have [subsections](#subsection), and one media item is allowed per subsection instead of per section. Asked when the book is set up; later with “Detailed outline on” or “Detailed outline off”. See [detailed outline](MEDIA-LAYOUT.en.md#detailed-outline).
- <a id="subsection"></a>**Subsection** (Unterabschnitt): Part of a section with its own heading (`###` in the manuscript), only with the [detailed outline](#detailed-outline). No separate file and no separate approval.
- <a id="place-position"></a>**Place position** (Position am Ort): Coordinates of a place in `story/places.yml` with accuracy and origin (from the source, derived, estimated or confirmed by the author, #707). Only the author confirms. See the [data model](DATA-MODEL.md#schauplätze-zeitleiste-und-hinweise-124).
- <a id="map-of-places"></a>**Map of places** (Karte der Schauplätze): Shows the places with a [position](#place-position) on a map, the origin of each coordinate as a symbol, the accuracy as a blur circle and, per character, their route through the chronology (“who was where when”), optionally for one character, one chapter or one period (#648). Places without coordinates, including invented ones, are listed separately. Working material, not part of the book. See the [user guide](USER-GUIDE.en.md).
- <a id="colorizing"></a>**Colorizing**: Adding color to a black-and-white photo while keeping only the color from the image model; faces and shapes stay unchanged. Locked for images showing children and for documents. See [colorizing photos](IMAGES-AND-REFERENCES.en.md#colorizing-photos-452).
- <a id="illustration"></a>**Illustration**: An image for the book, usually without lettering.
- <a id="graphic"></a>**Graphic** (Grafik): A diagram or figure where labels are wanted.
- <a id="reference-image"></a>**Reference image** (Referenzbild): An image used as a model for a generation request, for example a character's or place's appearance. It is not a book illustration unless it is separately used and approved as one.
- <a id="reference-approval"></a>**Reference approval** (Referenzfreigabe): Your decision that a reference image may be offered for suitable requests. You choose explicitly each time which references a request uses. An upload alone is never an approval.
- <a id="media-section"></a>**Media section** (Medienabschnitt): A section of its own that contains only an image or graphic, directly before or after a text section.
- <a id="caption"></a>**Caption** (Bildunterschrift): The visible text below the media item.
- <a id="alt-text"></a>**Alt text** (Alternativtext): A description of the image for screen readers. If it differs from the caption, DOCX and EPUB carry it separately.
- <a id="placement"></a>**Placement** (Platzierung): Position of the media item in the section: top or bottom, each left, centre or right (six options). Implemented (#54); practical checks in all formats are still open.
- <a id="text-wrapping"></a>**Text wrapping** (Textumfluss): Text flows around media placed left or right, not around centred ones. Implemented for PDF, EPUB and DOCX (#54); practical checks still open.
- <a id="width-slider"></a>**Width slider** (Breitenregler): A slider with a percentage display for the media item's width as a share of the usable page width (10–100 %); the height follows. Implemented (#54). It does not change the original file.

## Output

- <a id="proof-copy"></a>**Proof copy** (Probedruck): A marked PDF of the merged book version, available at any time, also with unfinished text. It publishes nothing and finalizes nothing.
- <a id="preview-version"></a>**Preview version** (Vorabfassung): A proof copy kept permanently as “Vorabfassung N”, for test readers for example. Not an edition.
- <a id="check-in"></a>**Check in / return:** The proofreader's copy (DOCX, PDF or photo of the printouts) comes back and is assigned to the [checkout](#check-out) via its identifier. Changes and annotations become findings for the notes review; the original stays unchanged and the checkout remains until you end it. See [editorial review](EDITORIAL-REVIEW.en.md#proofreading-by-others-checking-out-an-area-572).
- <a id="check-out"></a>**Check out / checkout:** An area (chapters, a range of chapters or the whole book) is handed to a person for proofreading and locked against regular writing until you end the checkout explicitly. An ID `GW-XXXX` identifies it. The lock is not an [approval](#approval) and not [finalizing](#finalize). See [editorial review](EDITORIAL-REVIEW.en.md#proofreading-by-others-checking-out-an-area-572).
- <a id="end-checkout"></a>**End checkout:** Lifts the lock of a [checkout](#check-out), explicitly and as its own choice with confirmation; never by time or end of chat. [Checking in](#check-in) does not end it. Command `End checkout`, shortcut `CB`. Aborting additionally needs a reason.
- <a id="checkout-id"></a>**Checkout ID:** The identifier `GW-XXXX` of a [checkout](#check-out). It appears as a QR code on the title page and footers of the printouts and in the document properties, and assigns a [return](#check-in) to the checkout and its pages to the chapter.
- <a id="proofreader"></a>**Proofreader:** The person an area was [checked out](#check-out) to for proofreading. They read and comment in the working copy; only what you accept in the notes review reaches the manuscript.
- <a id="anecdote"></a>**Anecdote** (Anekdote): A personal experience you tell and that is kept in its original form (command “Capture anecdote”, shortcut AN). When it is built into a section you choose the version (anonymised, altered, original), the truth level and consent; names and places are replaced and the mapping stays on the entry. Visible only to owners and editors, never in editions or reader views except as the built-in text (#643).
- <a id="add-material"></a>**Add material:** A photo, photo of a photo, document or a returned copy is stored unchanged, described, prepared, marked with numbers and compared with the book. The original is always kept; people are never identified by their face; photos of minors and documents never go to external services. See the [user guide](USER-GUIDE.en.md#6-work-on-the-book).
- <a id="edition"></a>**Edition** (Auflage): A published version of the book. It needs at least one finalized chapter, no open markers and your explicit confirmation. A published edition stays unchanged; corrections go into a later edition. See [book lifecycle](BOOK-LIFECYCLE.en.md#leave-the-chapter-circle-to-publish-an-edition).
- <a id="publication"></a>**Publication** (Veröffentlichung): The step in which GitHub builds the output files of a confirmed edition and stores them as a release. A running or failed build is not yet an edition.
- <a id="pdf"></a>**PDF**: Output for reading on screen or for print.
- <a id="docx"></a>**DOCX** (Word file): Output for further editing in Word or LibreOffice.
- <a id="epub"></a>**EPUB** (e-book): Output for e-readers with reflowable text.

## Web app

- <a id="app-update"></a>**App update** (Auf Updates prüfen): Checks the published web app and reports a new build. The app reloads only after you click; save a changed section first. Pending entries stay in the outbox after a confirmation prompt. See the [user guide](USER-GUIDE.en.md#updating-the-web-app).
- <a id="app-shell-reset"></a>**App shell reset** (App-Hülle neu laden): Clears only the cached app files and its service worker. Your token, outbox, offline store and downloaded models stay on the device.
- <a id="take-back-an-answer"></a>**Take back an answer** (Antwort zurücknehmen): In the web app's notes review, this button sets an answered entry back to open (your own wording and chosen variant are dropped, a suggestion stays). It sits in the "Answered entries" overview. Only possible while the entry has not been applied to the manuscript and the review is not locked.
- <a id="reload"></a>**Reload** (Neu laden): Square button with two arrows in the header of the web app's bookshelf. Reads the book list fresh from GitHub, read-only and without AI, and says in one line if something is wrong (no network with the time of the stand shown, access, invalid or missing book list, book without branch, changes not yet uploaded). Changes that exist only on this device are kept. Not the same as [App shell reset](#app-shell-reset).
- <a id="build-identifier"></a>**Build identifier** (Baukennung): A short hash of the delivered web app. It distinguishes builds with the same version number and appears under Settings › Version.
- <a id="trial-models"></a>**Trial models** (Probemodelle): Very small language models for weak phones that appear in "Model in the browser" only for measuring: switch "Show trial models" in the diagnosis area. They are never suggested and suit simple tasks only. See [Measuring page](#measuring-page).
- <a id="measuring-page"></a>**Measuring page** (Messseite): Measures the loaded model with a fixed set of short commands (load time, start memory, time to first token, tokens per second, valid tool calls). The result is plain text to copy; nothing is uploaded. Found under "Model in the browser" › Diagnosis › "Open measuring page".

## Technical terms when reading the documentation

You do not need them to operate GhostWriter. **Branch:** a separate area, for example for one book. **Commit:** one change step. **Pull request (PR):** a [change package](#change-package). **Merge:** [merging](#merged). **Tag:** a permanent marker of a version, for example an edition.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
