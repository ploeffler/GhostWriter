# Chat apps for GhostWriter v0.5

This is a translation of the historical assessment dated 31 October 2026. App capabilities and permissions can change; verify them in your own session before relying on them.

Which capabilities (text, file display, choice questions, GhostWriter widgets, installed integrations) are available, unavailable or unchecked per client is on the page [Clients and capabilities](CLIENT-CAPABILITIES.en.md).

## Capabilities observed

At the time of the assessment, the built-in GitHub connections in Claude and ChatGPT were read-only. GhostWriter's chat-based operating path needs write capabilities for working branches, pull requests and releases.

| Capability | Claude built-in integration | Claude with a working environment | ChatGPT GitHub connector | ChatGPT Codex | Custom GitHub MCP connector |
|---|---|---|---|---|---|
| Read repository | Yes, branch files | Yes | Yes | Yes | Yes |
| Commit and branch | No | Yes | Yes, through the connector (evidenced 24 Nov 2026, #579) | Yes | Listed by the server; test in the chat |
| Open a pull request | No | Yes | Yes, through the connector (evidenced 24 Nov 2026, #579) | Yes | Test in the chat |
| Merge a pull request | No | Yes | Not established | Not established | Test in the chat |
| Create tags and releases | No | Rejected for the tested session type; branch deletion was also rejected | No | Not established | Not established |
| Inline widgets that respond in chat | Yes | If offered by the session | No | No | Depends on the app |

The original assessment refers to [Anthropic's GitHub integration help](https://support.claude.com/en/articles/10167454-use-the-github-integration), [OpenAI's GitHub connection help](https://help.openai.com/en/articles/11145903-connecting-github-to-chatgpt) and the official [GitHub MCP server](https://github.com/github/github-mcp-server). These are links for checking current information, not evidence that every capability is available in a particular session.

**Field report of 22 November 2026 (#22, reported by the owner):** Work with repositories was done in both Claude and ChatGPT. Changing a file with a commit, creating a branch, opening a pull request and merging a pull request worked in both apps, and a GhostWriter form saved as a pull request in ChatGPT. A mixed path was used; which connection was used in each app (custom connector, Codex or Claude Code) is not recorded per column. The custom-connector column therefore stays without individual evidence until this is added per app and plan.

**Addendum of 24 November 2026 (#579):** The report also holds for the ChatGPT chat: its GitHub connector offers branches, commits and pull requests, even without Git access, a `gh` login or `add_repo`. Evidence: a commit and the pull request "GhostWriter: offene Änderungen" in `chillyconcane/YAWA` created through the connector, with `validate` running. The write check therefore depends on the access (skill `ghostwriter`, section 2):

| Access | Check | Proof of writing |
|---|---|---|
| Clone and Git login (Claude Code, Claude with `add_repo`, Codex) | `permissions.push` and a probe push with `--dry-run` | the probe push, then the first commit |
| GitHub connector only (ChatGPT chat, Claude without a clone) | `permissions.push` through the connector; **no probe push** | the first real commit on `ghostwriter/<book-branch>` |
| Shell without Git login, connector available (ChatGPT Work Mode, observed 27 Nov 2026, #764) | check connector read access; local Git/`gh` is not logged in; check write access through the connector only when needed | connector read access is evidenced; no local clone, write access remains unverified |
| No write tool | nothing to check | output the full file contents with target paths in the chat (`START.md`, "Freigabe und Repository-Übertragung") |

The assistant states in one sentence which case applies instead of stopping. If a client cannot open a pull request, the “change package” action in the book repository opens it after a push to `ghostwriter/<book-branch>` (`GhostWriter: offene Änderungen`, #599); the assistant reports that in the result.

**ChatGPT Work Mode observation of 27 November 2026 (#764):** `git clone` failed with exit code 128 ("could not read Username"), and `gh api user` with exit code 4 ("gh auth login"). The same user could read the private repository through the GitHub connector. This evidences missing local Git/CLI credentials in that session, not missing repository permissions or a filesystem restriction. Connector read access does not prove write access. Whether Work Mode offers a supported way to provide short-lived Git credentials remains unknown.

## Ways to work with the repository

1. **Claude with a working environment:** The tested session could create commits, branches and pull requests and merge them. Tags and releases were rejected in that session.
2. **A custom GitHub MCP connector:** Configure it for the chat app and test the available write operations. See [connector setup](CONNECTOR-SETUP.en.md).
3. **Manual fallback:** The assistant supplies changed files for the user to commit. This works without chat write access but does not provide the same pull-request workflow in the chat.

The historical plan delegates creation of edition tags and releases and attachment of PDF, DOCX and EPUB files to a GitHub Action after the corresponding changes are merged.

## Web app “GhostWriter für Claude” (experiment)

**No longer maintained (decision of 27 Nov 2026; the successor is the own web app, #662).** Besides the chat there was an experimental web app that ran as an artifact in Claude; the link stays at the last published version: [GhostWriter für Claude](https://claude.ai/artifact/PQ3zcq4ofwwRcP7dMHMG9B). It shows the same widgets as the chat and carries out clicks directly. That covers saving a section, approvals, creating chapters and sections, reordering, project details, research and ghostwriting “now”, applying changes, the “Data” page and a Claude panel with suggestions. It reads and writes through each user's own GitHub connection, and Claude runs on that user's own account. There is no separate API, server or key.

The same rules apply as in the chat. Everything goes to the working branch as one commit per action. Changes reach the book only through “apply changes” with confirmation, and every approval needs its own confirmation. Private repositories need the GitHub App “Claude Github MCP Connector” installed on the owner account. The app is not part of the v1.0 scope ([D06](ENTSCHEIDUNGEN-v1.0.md#d06--eigene-web-app-ohne-integrierten-modellaufruf)). Its files are not copied into libraries by the update. The app is currently German only. Setup, limits and maintenance: [apps/claude/README.md](https://github.com/ploeffler/GhostWriter/blob/main/apps/claude/README.md) (German).

## Own web app: “Gleich jetzt” (#1159)

The own web app offers a direct path for short jobs: “Gleich jetzt” in the checks table. Sources are tried in this order: local server/proxy, key in the browser, loaded WebGPU model. Without a source the button is greyed out and names the reason. Editing and summaries run per section or chapter; whole-book runs stay with the queue (#1160). The modal shows source, model and context limit (12,000 characters), blocks navigation and can be cancelled; cancelling discards the partial result without history or storage. A result is a proposal with old/new text; “Apply” puts it into the form, and it is saved only with “Save”. A personal copy can be imported from GitHub into Google AI Studio; rules and storage are in [`apps/web/AGENTS.md`](https://github.com/ploeffler/GhostWriter/blob/main/apps/web/AGENTS.md), the guide in [Your own web app in Google AI Studio](AI-STUDIO.en.md).

## AI configuration: repository → series → book (#1162)

The settings show the effective AI configuration with the origin of each field. The canonical repository level is `ai.yml` on the library's default branch (`ai.default_provider`, `ai.default_model`, `ai.roles.<task>`, `ai.limits`). `series/<ser-id>/series.yml` may carry `ai_providers` with the same roles and `limits`; `ghostwriter.yml` remains the book level. Resolution is field by field, book → series → repository → programme, and a model is never inherited from a different provider. Older values in `ghostwriter.yml` are still read, but they are book level. Missing files do not block anything; broken YAML and unknown fields appear as a warning. No key is stored in any of these files, only secret names.

## Thinking mode of local models (#1391)

Local models with a thinking mode, such as `qwen3`, think along when addressed through the OpenAI interface: on a CPU, one paragraph then takes around 40 s instead of 3 s. It cannot be switched off through the interface, only in the server (Open WebUI: Workspace › Models, `think: false`). The form for the local connection states this, and the measurement page says it when a run takes conspicuously long, instead of only showing the duration. Example and model name: `docs/PROVIDERS.en.md`, “Thinking mode of local models”.

## Editorial findings and fact check (#1161)

The “Lektorat” tab in the AI actions reads the latest language run `analysis/language/run-NNN.json` as a structured list. Each finding shows the place, the finding, the old quote and the decision; “Apply” stores it as a hint in `story/hints.yml`, “Discard” leaves it. The manuscript text is never changed automatically. Contradictions from `analysis/continuity` are shown separately. The fact check is its own row: it starts only with a provider that has web search and shows sources; without one, the queue remains the path.



## Reading copy next to the view (#289)

For the chapter and section views the assistant creates the text as a Markdown file with `scripts/assemble.py … reading N` or `N.M` and hands it over next to the view, again after every change (`START.md`, "Lesefassung"). As of 15 November 2026:

| App | Path |
|---|---|
| Claude with a working environment | Send the file with display "render": it opens in the side panel, nothing is downloaded (tested in YAWA) |
| Codex / ChatGPT Work with file tools | Open the existing reading copy in the file panel or available preview tool. In Codex use `open_in_codex` with a file target, absolute path and `placement: right`; no browser. `queued` means only that display was requested. |
| ChatGPT without script execution | Use the "Manuskript ausgeben" action with `format md`, then supply the file from `lesefassung/<book>`. With a read-only connection the author starts the action via its link. Use only available file/preview tools; do not assume Canvas or writing-block support. Without preview, offer a file/link and state the limitation. **This fallback has not yet been tested in practice.** |
| Open WebUI | `dispatch_workflow` (`format md`, tool 1.7 or later), then `read_file` from the `lesefassung/<book>` branch. **Not yet tested in practice** |

The existing rule also applies to OpenAI (#316), independently of display mode. With local execution, generate the file directly; no workflow run is needed just to view it. Unsaved section proposals use `assemble.py <project> reading N.M --draft-file <proposal.md> -o <reading-folder>` (outside the book folder) and refresh the same file after edits. The preview changes no manuscript or approvals and labels the proposal separately from the saved section status. A local preview, work-branch storage and merged book content are distinct states.

With “Display: extended”, keep the extended section view in the chat: chapter/section, goal, summary, work and actual storage status, writing and finalization status, source status, open points and actions. Mark missing information as unknown; derive costs/markers only from data. Do not duplicate the complete text in the chat. `Lesefassung aus/an` affects this chat only and does not change display mode. Without visible confirmation report only a display request; disclose unavailable tools. A preview grants no approval.

The [official OpenAI file documentation](https://learn.chatgpt.com/docs/artifacts-viewer) distinguishes desktop, Work on the web, CLI and IDE capabilities. It does not establish identical side panels in every client. The concrete Codex call depends on its available tool. Verification on 15 November 2026 confirmed local generation and same-file updates. The Codex tool returned only `queued`; the user then confirmed readable rendering and automatic refresh of the same file without reopening it. This visual verification applies to the tested Codex session. ChatGPT Work remains untested in practice.

The `lesefassung/<book>` branch only holds the latest reading copies per chapter or section and is never merged. The file shows the state when the action started; after a change it is only refreshed if the action runs again. Each run costs about one Actions minute (no TeX).

## Getting started with OpenHands (#1373)

OpenHands is the agentic path: it works directly in the repository, reads and writes files, opens pull requests and runs tests. No local installation is needed; you need a GitHub account, a repository created from the GhostWriter template and an OpenHands plan.

**In five steps:**

1. **Connect the repository:** Open the book repository in OpenHands and grant access to that repository only.
2. **Start prompt from `START.md`:** Send the repository link. The assistant reads `START.md` and states what it can do in this session.
3. **First session:** Start with `New book: <title>` or open an existing book. The first answer shows the bookshelf and the next steps.
4. **Open the book:** Choose the book and the section. Without write access the assistant only reads and supplies changes as files.
5. **Start writing:** Work in the chat or in the web app. Every approval and every save request remains a separate, confirmed step.

**What OpenHands handles:** Chat and history, reading and writing files, GitHub (branch, commit, pull request), tests and previews. Work runs in a sandbox; the repository remains the source of truth.

**Roles:** `GW-PLAN` plans and maintains the queue, `GW-CODEBOSS` leads a code session, `GW-CODE` and further code tracks implement one pull request per issue, and `GW-MERGE` merges only after explicit approval. For getting started you only need to talk to the assistant and give your own approvals.

**Cost:** GhostWriter itself charges nothing extra. Your OpenHands plan applies; OpenHands shows usage and credit, and the web app shows the cost of a session. A blanket claim that everything is free would be wrong when OpenHands itself is billed.

**Limits:** Without OpenHands or another GitHub connection, work stays in the chat with file output. Reading works without write access; changes and pull requests do not. Do not put book content or secrets into the chat; approvals require explicit confirmation.

## OpenHands without a provider key (#1173)

OpenHands tasks use the library's provider configuration from `ai.yml` (`ai.default_provider`, `ai.default_model`). The app derives `llm_model` in the form `provider/model` and sends it at start; no provider key is taken from the browser, and the start carries no `secrets`. The OpenHands key for the account connection stays separate in `gw.ki.openhands`; `gw.ki.keys` is for other AI services and is not read by OpenHands. If `ai.yml`, the provider or the model is missing, the app states the reason and starts nothing. The interface shows only the resolved model, never a key; history, logs and the sandbox receive no provider key.

## Milkdown as an optional editor (#1154)
Milkdown 7.25.0 is vendored as a bundled IIFE in `vendor/milkdown.min.js`, with `vendor/milkdown.css`, `vendor/milkdown.LICENSE` and `vendor/milkdown.NOTICE`. No CDN and no third-party host at runtime; the service worker adds bundle and style to the offline shell. The bundle is built with esbuild from the MIT packages `@milkdown/core`, `preset-commonmark`, `preset-gfm`, `plugin-listener`, `plugin-history`, `plugin-clipboard` and `plugin-cursor`.
`?editor=milkdown` starts the section editor in Milkdown mode; without the parameter the local setting applies (EasyMDE by default), and `?editor=text` keeps the plain textarea. The adapter `milkdown-editor-web.js` writes every change into the existing textarea; save, outbox, lock/read-only and section switching keep running through it. The running editor is released on a switch. The “This device → Editor” setting (#1155) is stored locally under `gw.editor` and takes effect on the next section: EasyMDE (default), Milkdown or the plain textarea. A link with `?editor=milkdown`, `?editor=easymde` or `?editor=text` takes precedence and is not stored. The setting writes nothing to `ghostwriter.yml`; it applies to this device only.
Markdown stays canonical. Since #1156 a round-trip guard checks before showing: if the Milkdown serializer does not return the exact source text (only one final newline is reconciled), the plain textarea stays in place and states why; the text is never changed silently. Simple paragraphs, headings, lists, quotes, code blocks, `<!-- gw:q -->`, `bild:` references and `<!-- gw:block … -->` metadata pass through unchanged. The block JSON `{id,type,text,meta,source}` with exact `source` is available in the adapter for later phases; unknown blocks are preserved. `ghostwriter.yml` is not changed. Tests: `tests/milkdown.test.cjs` checks bundle, licence, service worker and wiring; `tests/milkdown-flow.html` and `tests/milkdown-mode.html` check loading, textarea sync, lock and section switching in a browser (optional with Chrome).

### Parity and acceptance (#1157)

The adapter provides the same small CodeMirror surface that the marker bar, blocks and notes already use: selection and cursor, `replaceRange`, locking, focus and jump to a position. Markers, blocks and notes therefore work in Milkdown mode too; a jump from the notes list marks the position. Text changes from these forms go through the textarea and are checked again by the round-trip guard. Typing, undo/redo and paste run natively through ProseMirror; the browser test checks them without data loss.

Measured in the headless check (`tests/milkdown-parity.html`): 40,891 characters in 1,000 paragraphs, heap around 25 MB; the test page stays below the 5 s limit. The mobile test (`tests/milkdown-mobile.html`, 390 px) checks viewport, editor width and marker bar without horizontal scrolling.

**Decision:** Milkdown remains a permanent **extra mode**; EasyMDE stays the default. Reasons: the source stays canonical, unknown GhostWriter syntax falls back to the textarea without data loss, and Milkdown mode still has no formatting toolbar of its own and no marker highlighting in the text. The “This device → Editor” setting allows switching at any time without changing `ghostwriter.yml`.
## Handing over files in the chat (#260)

"Export manuscript" builds the PDF in the "Manuskript ausgeben" action; the chat fetches it with `scripts/fetch_artifact.py` and hands it over as a file. As of 11 November 2026, **not yet tested in every app**:

| App | Expected path |
|---|---|
| Claude with a working environment | Fetch the PDF and send it as a file in the chat |
| Codex | Place the PDF in the working folder or attach it |
| ChatGPT (GitHub connector) | Depends on the connector and code environment; otherwise a link to the run |
| Open WebUI | Link to the run (`dispatch_workflow` starts `manuscript.yml`) |

Without file handover, the link to the run remains: download under *Artifacts*, 14 days, GitHub sign-in required.

**Tested on 11 November 2026 (Claude in the cloud):** Building and starting work; fetching failed because GitHub serves artifacts from `*.blob.core.windows.net`, which the session blocks. Remedy: allow that address under *Settings → Capabilities*; otherwise use the link to the run.

## Conversation and manuscript work (#315)

Book work alternates between **conversation** (discussing ideas, characters, scenes and research; no book files are changed) and **manuscript work** (writing and revising sections, saving the book state). With `work_modes: auto` in the assistant profile or the command `Automatic mode switch on`, the assistant picks the mode from the request and only mentions the switch briefly; without it, it asks once before manuscript work. Before the first write it checks the book, branch, pull request and the current state of the file again. Saving, applying changes and approvals stay separate, confirmed steps ([START.md](../START.md), “Gespräch und Manuskriptarbeit”).

| Environment | Conversation | Manuscript work | Switching |
|---|---|---|---|
| Claude with the repository attached or a work environment | yes | yes | in the same chat, no handover |
| Claude without repository, ChatGPT with the GitHub connector (read-only) | yes | no | prepared handover to an environment with write access |
| ChatGPT Work, Codex* | yes | yes | in the same chat; handover back to a plain chat if needed |
| Open WebUI | yes | depending on the configured tools | otherwise prepared handover |

* In Work Mode, a local shell does not imply that Git is authenticated. In the observed #764 case, the connector could read the repository but local cloning failed; availability may vary by session.

Switching the interface itself (for example from a ChatGPT chat to Work) is up to the provider; GhostWriter does not switch it. The assistant states this limit in one sentence and offers the `Handover` command: `python scripts/handover.py . --section 3.2 --mode manuskript` produces copy-ready text with a start prompt, the verified state (repository, book branch and commit, work branch, pull request, section with checksum, open sections, conversation backups) and a JSON block. From the backups – accepted ones in the book and still open `ghostwriter/chat/*` – it carries over the saved **decisions** and **open tasks** (planning topic), shortened to 600 characters per backup and with their origin; this is saved state, not an approval (#315, part 2). The assistant adds what exists only in the chat, explicitly marked as not saved. In the other environment, `python scripts/handover.py . check <handover>` checks before the first write: `✓` unchanged, `ⓘ` newer version (re-read first), `✗` conflict (do not write). The script only reads.

## Advisory mode (#1353)

Advisory mode is a neutral session: the assistant reads the repository, issues, pull requests and runs but changes nothing and wakes no other roles. It is **opt-in**; without `mode` or with `mode: umsetzend`, the previous behaviour is unchanged.

- **Turning it on:** `mode: beratend` in `assistant.yml` on the default branch or “Advisory mode on” in the chat. Persist it through `Profil` (profile); the chat choice lasts until changed.
- **Start contract:** The assistant names the mode in the first answer in one sentence. With `umsetzend` or no field, there is no additional line.
- **Allowed:** Reading, analysis, options with pros and cons, a recommendation and the risks; assumptions and open points are marked.
- **Not allowed:** Commit, comment, label, assignment, issue, file change and any wake-up call or instruction to other roles. A proposal is not an execution.
- **Write request:** The assistant first asks what exactly should happen and names the consequence (file, commit, comment, label, assignment or wake-up call). It executes only after the user's explicit approval for that step.
- **End:** Only on “Advisory mode off” or with `mode: umsetzend`; a new task does not switch it silently.
- **Limits:** No new role type in the queue, no automatic switch and no change to approval or merge rules. The mode replaces neither a check nor a confirmation. Rules and start contract: `START.md`, “Beratungsmodus”; chat behaviour: [quality assurance](QUALITY-ASSURANCE.en.md#advisory-mode-1353).

## Keeping chats and apps in step (#179)

An open chat can be out of date when another app has saved, a program update has arrived or `assistant.yml` has changed. After loading, the assistant records the state it read (`python scripts/standabgleich.py . stand --book <book> [--work <work branch>] --fetch`) and checks it at every new task, after a pause and before writing (`… check <state> --fetch`): `✓` unchanged, `ⓘ` newer state (re-read files, reload instructions or profile if they changed), `✗` conflict (do not write). It checks book, work branch, program, instructions, profile and data version, plus as a `⚠` hint whether the index file and summaries match the state (otherwise read the original files); not chat contents, unsent input or a connection's cache. The script only reads.

## Projects and threads (#799)

As of 28 Nov 2026. A task is a bounded piece of work: revising a chapter, editorial review, full chapter check, story memory, research, teaser, adding material. The binding rules are in `START.md`, “Claude projects with threads”.

| | Claude projects | ChatGPT projects | Clients without projects |
|---|---|---|---|
| Structure | project chat (coordinator) and one thread per task with its own session, checklist and status | chats sharing files, instructions and memory; no coordinator chat, no thread status | one chat |
| Library, series, menus | in the project chat | in the project's main chat | in the chat |
| New task | the coordinator starts a thread | the assistant proposes a title and start message; the user creates the chat | unchanged, see “Saving tokens during a chat” |
| Waiting for approval | thread is set to “waiting” | the open approval is clearly marked at the end of the reply | as before |

- **One thread or chat per task**, titled like “<Book title>: Revise chapter 3”; no permanent book thread. Program topics (issues for the main repository) go in a thread of their own.
- **Detecting it in Claude:** by the tools that exist. The coordinator has tools to list, read and message threads (`list_threads`, `read_thread`, `message_thread`); a thread session has the start note and tools for the checklist, title, message to the coordinator and closing (`update_progress_checklist`, `rename_thread`, `message_coordinator`, `set_thread_resolved`). If they are missing, the chat works as before.
- **Start note or start message:** repository, book branch, work branch, section, display mode, answer style, task. In ChatGPT the assistant outputs it for copying.
- **Approvals** are given only by the user in the respective thread or chat.
- **Per-section lock:** never two threads or chats writing to the same section at once, the same in both apps. Read-only review and research runs may run in parallel; their short report goes to the project chat or main chat ([Review runs in their own threads](EDITORIAL-REVIEW.en.md#review-runs-in-their-own-threads-799)).
- **ChatGPT Work:** splits tasks itself; whether it offers threads with status is not documented. We keep the light version with one chat per task.

## Saving tokens during a chat (#392)

A chat's usage grows with every message: the app resends the whole previous
conversation and the descriptions of all connected tools each time. GhostWriter
keeps its state in the repository, so nothing is lost when you switch.

- **New chat per task:** new book, new task or finished section → new chat. The
  assistant suggests this at suitable points (after an approval, after planning
  or research), never in the middle of a revision or debugging, and never forces it.
- **Handover sentence:** at the end of a task the assistant gives one short
  sentence for continuing (book, section, open step). In the new chat it loads
  book knowledge and saved conversations itself ([Story memory](STORY-MEMORY.en.md)).
  Save unsaved work first ([Session backup](SESSION-BACKUP.en.md)).
- **Fewer connections:** turn off connections not needed for book work
  (connectors, MCP servers, Open WebUI tools). Much of the base usage comes from
  their tool descriptions, not from GhostWriter (measured in #296).
- **Sub-agent for many chapters:** where the app supports sub-agents (e.g.
  Claude Code), one reads the chapters for story memory and editorial review and
  returns only findings with locations. This also keeps the rule "no whole book in the chat".
- **Smaller model for mechanical checks (#418):** proofreading and re-checks run
  on a small model, structural review and new text on a large one; see
  [Model choice for sub-agents](EDITORIAL-REVIEW.en.md#model-choice-for-sub-agents-418).
- **Research with sub-agents (#449):** one agent per research topic, in
  parallel; only the run-file skeleton comes back into the chat, see
  [Research runs with sub-agents](EDITORIAL-REVIEW.en.md#research-runs-with-sub-agents-449).

Not adopted: settings that only apply to Claude Code in the terminal (model
choice in `settings.json`, environment variables, `/cost`). Still open: measuring
with `Prompt-Profil JSON` from which conversation length a new chat pays off.

## Automatically loaded instructions

GhostWriter repositories include `CLAUDE.md`, `AGENTS.md` and the general skills for specific jobs; program updates maintain them. The re-entry flow is `START.md`, section 0; there is no `ghostwriter` skill with a flow of its own in the repository any more (#569). In a Claude account the slim `ghostwriter` skill from ghostwriter-skills is enough: it only points to `START.md`. An optional `assistant.yml` profile and its generated personal skill contain repository preferences such as Git identity, author and default narrative voice. Those belong to the book and are not overwritten by program updates.

**ChatGPT and Codex:** There is no separate ChatGPT entry file; `AGENTS.md` applies to ChatGPT and Codex just as `CLAUDE.md` applies to Claude. Codex reads `AGENTS.md` automatically. In a ChatGPT chat with the GitHub connector, point the project instructions to `AGENTS.md` and `START.md`. A hand-written `CHATGPT.md` in a book repository belongs to the book, never arrives with updates and therefore goes stale; prefer a short pointer to `AGENTS.md` and `START.md` (template in the German [chat apps guide](CHAT-APPS.md#automatisch-geladene-hinweise-136)).

Automatic loading depends on the assistant having repository access and actually supporting those files. Otherwise, the assistant must read `START.md` and `assistant.yml` as appropriate. Do not put secrets or manuscript text in these instruction files.

## Choosing skills (#261)

The general skills are maintained in [ghostwriter-skills](https://github.com/ploeffler/ghostwriter-skills). GhostWriter ships copies pinned to the source commit and SHA-256 digests in `ghostwriter-skills.yml`; these remain available offline and are distributed through normal program updates. Maintain them in the source repository, not independently in the copies. Personal skills remain in the book repository. The former "book teaser" skill has been merged into the `film` plugin ([ghostwriter-plugins](https://github.com/ploeffler/ghostwriter-plugins/tree/main/plugins/film), format: [Plugins](PLUGINS.en.md)); it is enabled in a book under `plugins.film`.

For maintenance, clone the source repository, select a reviewed full commit ID and run `python scripts/sync_skills.py --source /path/to/ghostwriter-skills --commit FULL_COMMIT_ID`. Without arguments the helper checks the bundled copies offline. `check_docs.py` includes this check. The helper neither commits nor uploads changes; changes in the source repository do not update existing books by themselves.



**Independent of the assistant:** the skills live in the repository under `.claude/skills/<name>/SKILL.md`. Claude Code loads them itself; ChatGPT, Codex and other assistants are told by `AGENTS.md` (Claude by `CLAUDE.md`) to read the headers of all `SKILL.md` files and load the matching skill in full before they start. Both files come from the main repository with the update; nothing needs setting up in the book.

**Skill resolution without native skill support (#766):** `START.md` (section 0, "Skills finden und laden") points to `ghostwriter-skills.yml` and fixes the order: a native skill of the chat app, only if it matches the intended version; otherwise the shipped `SKILL.md` in the book repository; if that is missing, `skills/<name>/SKILL.md` from the source repository at the pinned commit (never from `main`), verifying the digest where technically possible. An assistant with a GitHub read tool therefore finds the skill without a hint from the user; missing files or tools are reported concretely, and only what was actually read counts as loaded. Personal skills in the book repository take precedence. The rule arrives with the normal update; existing books need no manual change.

The local state comparison covers the entire `.claude/skills/` directory in the checked program version, including personal skills and their supporting files, as well as the `ghostwriter-skills.yml` source record. Adding, changing or removing one of these files marks instructions as stale. Reload the rules before the next task; this does not automatically refresh an already open chat.

Claude picks a skill from the skill descriptions. Users normally do not see that choice, and similar descriptions make it ambiguous. GhostWriter therefore asks (`CLAUDE.md`, `AGENTS.md`):

- **Name the choice:** at the start of a task, Claude states in one sentence which skill it uses, or that none fits.
- **General skills and their job:** `ghostwriter-lektorat` (review requests), `ghostwriter-buchgedaechtnis` (facts and continuity), `ghostwriter-gegenlesen` (check out for proofreading, check in the return, end checkout; shortcuts `AC`, `EC`, `CB`, #572/#573) `ghostwriter-material` (add material, shortcut `ME`, also on an upload without a command, #574), `ghostwriter-leserfeedback` (reader feedback from the printed book, check and resolve the `GWF1-…` code, create an issue in the book repository after confirmation; command "Capture reader feedback", shortcut `FE`, #1073) and `ghostwriter-anekdoten` (capture personal experiences and build them in anonymised, shortcut `AN`, also at an anecdote placeholder, #643). A return as photo or scan belongs to `ghostwriter-gegenlesen`, which refers to `ghostwriter-material` for storing and preparing.
- **Specific before general:** the repository's personal skill (`assistant.yml` → `skill`) comes before the general skills. The book skills are meant for book and library repositories, not for program work on the main repository. Claude asks once only if the choice is genuinely ambiguous.
- **Do not load twice:** each load puts the whole instructions into the conversation again, which costs context and makes summarising happen sooner. If the instructions are still in the conversation, Claude does not reload them; if they were lost when a long conversation was summarised, Claude reloads them and says so briefly.

**Account skills:** skills stored in the Claude account rather than in the repository cannot be changed by GhostWriter. If two of them have nearly the same description, remove the redundant one in Claude's settings under “Skills”. A project instruction such as “Confirm the skill choice” is then no longer needed but does no harm. The personal skill does not belong in the account: it depends on user and repository and lives only in the repository (`.claude/skills/<skill>/SKILL.md`, generated from `assistant.yml`). An account copy goes stale with the next regeneration; Claude points this out once and the repository version applies. General procedures such as setup, write-access check and reporting issues are in the `ghostwriter` skill, not in the personal skill.

## Display

Claude sessions that support inline widgets can use the pinned `ghostwriter-ui` script and data. Other sessions use text or their own supported native chat elements. Do not assume an app can display a widget merely because the template exists. The English chat mode currently uses text or native chat elements; all graphical templates also have English labels for explicitly selected previews.

**Open WebUI** shows no widgets. The “GhostWriter Direkt” pipe renders every view itself as Markdown and switches `Display: simple / organized / extended`, `Text only` and the answer mode without a model call (pipe 1.8 with GitHub tool 1.5, #282). From tool 1.6 the conversation model receives its own short start file `docs/start/einstieg-openwebui.md` instead of the general `START.md` (#204). From pipe 1.10, status rules reach the model only for status questions, and older pipe views are sent as one line each (#285). Details (German): [Open WebUI guide](../integrations/openwebui/README.md#darstellung-und-antwortmodus-direkt-pipe-18-werkzeug-15).

## Personal approval in each client

Before approval, establish the actually authenticated personal GitHub account and ownership or explicit delegation. A display name, `by`, commit author or successful save is insufficient. Local environments use `scripts/approval_authority.py BOOK actor`; an automated Actions job cannot make this personal decision on the user's behalf.

Without a local runtime, use only authenticated GitHub tools actually available in that session and state their account/permission limits. If authority cannot be checked, defer approval. The [personal content evidence](SAVING.en.md#personal-approval-authority-and-content-evidence) can be prepared and checked using the read-only manual GitHub Action. Drafts and proofs remain available.

Open WebUI needs GitHub tool 1.8.0 with personal UserValves for writing. The Claude web app must adopt the new verification and evidence workflow in Claude; an older app must not describe a stored technical status as personally verified approval. Practical acceptance remains necessary for each client separately.


## Network access for sources and services (#958)

In a cloud environment with restricted network access, allow the service's hosts: Claude → project settings → cloud environment → gear → allowed domains; ChatGPT/Codex likewise. Subdomains need `*.`; keep "Allow package managers" checked. The table is in [AI services](AI-SERVICES.en.md).

### fal in a cloud session (#803)

For fal in a Claude cloud session, **one** network secret with the fal key
(preset `API`) and the hosts `queue.fal.run`, `api.fal.ai`, `fal.run` and
`*.fal.media` is enough. Header `Authorization`, prefix `Key`. The proxy sends
the secret only to these hosts; result files from `*.fal.media` also need the
network access entry. Start a new session after changes. Details and the free
self-test are in
[AI services](AI-SERVICES.en.md#setting-up-fal-in-a-cloud-session-803).

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
