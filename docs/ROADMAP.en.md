# Roadmap: where GhostWriter stands

**GhostWriter 1.9.11 is published. There is no separate 1.8.12 release. Further version steps are planning without commitments.**

This page keeps three things apart that are easily mixed up: what you get today, what is being worked on, and what is only planned. It gives no dates.

> **How to read this page:** *Released* means the version is available as a release and reaches your book through the daily update. *In development* means the change is on the main branch but in no release yet; it is **not yet available**. *Planned* means intentions from the planning. They are neither promised nor scheduled, and order and scope may change.

## Released

The full notes for each version are on the [GitHub releases page](https://github.com/ploeffler/GhostWriter/releases).

| Version | Focus |
|---|---|
| **0.7** | Characters and images: character profiles, illustrations and graphics, reference images, image position and text wrap; library with several books as branches (0.6 had no release of its own); manuscript import with an outline proposal |
| **0.8** | Talk to a character: chat with a character in their role; leaner checks in pull requests |
| **0.9** | overview of all settings, research with the internet, all-round check of a chapter, timeline in columns, colorize photos |
| **1.0** | Background jobs no longer get lost: one queue per book for research, analysis, colorizing and import; team and roles per book |
| **1.1** | Notes review in stages, AI provider models maintained centrally, mark sections as “outdated” (with 1.1.1 and 1.1.2) |
| **1.2** | Safer and more overview: check out areas for proofreading, colorizing through material, reference images, glossary analysis |
| **1.4** | Background queue and costs: start conditions for jobs, price table with the day's exchange rate, readable widget replies |
| **1.5** | Characters, background jobs and faster views: character image assistant, fix for the notes review |
| **1.6** | Own web app (installable, write offline), model in the browser as a first scaffold, media through a queue (with 1.6.2 and 1.6.3) |
| **1.7** | Plugins, fine-grained outline and map of locations, web app improvements (with 1.7.1) |
| **1.7.2** | Research without an AI provider (result list via Tavily), web app on phones, update protects a library's own files |
| **1.8** | Knowledge: source list, evidence, quotations with footnotes and a bibliography, knowledge sources with search adapters; plugins extended (checks, jobs, exports, views, defaults per book type, blocks in the text); the move of characters and memory into plugins prepared; the library website, place references, translation versions |
| **1.8.1** | Interim release for the web app: small phone models as trial models (only with a switch, never suggested), measuring page for commands, Hermes and Python-style tool formats, fix of the memory check after the download (#865) |
| **1.8.2** | Fixes: "Unsaved changes" bar in the dark theme, trial models without `preprocessor_config.json`, empty shelf on the public website, fal default model H3 Max Turbo priced per second |
| **1.8.3** | Fix for the trial models in the web app: chat template on the tokenizer path, full error message in the measuring page and the diagnosis, tab crash told from exception |
| **1.8.4** | Delegation checkable in cloud sessions (REST only, concrete reasons for a block) and selectable themes for the library website (`public.theme`, five themes) |
| **1.8.5** | “Bevollmächtigungen” (delegations) view in the web app (several books in one run), approval authority through the team entry with origin check by the owner, core hint “plugin active” |
| **1.8.6** | Web app: open conversation backups in the project overview and chat view, series view, “reload” on the bookshelf, inventory of the web app with buttons for backup, update and opening an edition, preview images for website themes |
| **1.8.7** | Web app: timeline, images of a section, front and back matter (read-only), “create book” and all open packages of the book; series tile on the website shelf and new theme preview images |
| **1.8.8** | Fixes for merging, notes review, outbox accounts and check reports; personal delegation requests; readable website series; chapter README preservation and cleaned RIS results |
| **1.8.9** | Web app: several accounts on one device, creating series and arranging volumes, delegation fixes; website: book license in the footer and `public.content: draft`; PDF without empty emoji boxes; series without confirmation in chat |
| **1.8.10** | Web app: delegating for large libraries, fully read evidence, correct check states, merging with draft and changed head, note and keywords on the package; update action with a clear message when access is missing |
| **1.8.11** | Web app: creating and saving front and back matter, glossary with series comparison, editing the omnibus, locked models hidden in the browser; chapter subtitle, own font size for section text, series subtitle in the website template, visibility per chapter and section |
| **1.8.13** | Combined release of the steps 1.8.12 and 1.8.13. Web app: insert and edit blocks in the editor, wide section page with three columns, neighbouring paragraphs, marking text and “set marker”, remarks on passages (notes list per section), “remember for later” (reminder list); chat: read the notes list per section and the reminder queue |
| **1.8.14** | Web app: characters in the section view, collapsible tab column and draggable column widths, full backup and update in the settings, book settings and output options, faster delegating with a book tree grouped by series |
| **1.8.15** | Web app: the remaining book forms (AI statement, ground rules, analysis, AI services), subsections on the wide section page, series in the breadcrumb; findings of removed sections no longer block an update; `collect --merge` without repetition; declarative PDF styles stage 1; website with feature overview and web app entry, roadmap up to 1.9.10 |
| **1.8.16** | Open bug reports: the web app merges non-overlapping section changes when saving, Qwen2.5 0.5B is blocked with a small GPU buffer; the “Short and clear” answer style checks every answer before sending; roadmap and wiki output brought to 1.8.15 |
| **1.8.17** | PDF styles: style values reach the PDF, `pdf-gestaltung` plugin with two styles, style choice in chat and web app; completes #1027 |
| **1.8.18** | Library website: RSS feed and public change history, at most 30 messages, stable IDs, state only from the published site (stage 1 of #1028) |
| **1.8.19** | Library website: one feed per series with volume reference and shared history, up to 30 events per series (stage 2 of #1028) |
| **1.8.20** | Sources: selectable citation style (footnotes or `[1]`, `[2]` with a numbered bibliography) and a bibliography without in-text markers; web app: its own AI group in the settings (model, local server, AI provider with approval prompt, keys in the browser) |
| **1.8.21** | Search adapters Wikipedia, Wikidata and RIS accepted live; library AI default in `ai.yml` (order book before library before programme, AI group usable without an open book); OpenHands cloud in the AI group (key in the browser, start a task, status and latest messages, consent per book); a "Plugins" group in the settings and the chronology in the project overview |
| **1.9.0** | Storytelling and readers, part 1: voice note as a skill with shortcut SN; family tree of the characters as SVG (stage 1, no relationship network); network allowlists with hosts per service and a clear block message; fire-signal notation in band-width style in editorial review; ECB rate once per day; UI and skills 1.9.0 |
| **1.9.1** | Checks as a shared table with a scope selector for book, chapter and section; check tags open the matching row; "Right now" disabled with a reason; short descriptions for a chapter or the whole book queued; writing-practice walkthrough "Writing with the web app" (simulated); UI and skills 1.9.1 |
| **1.9.2** | AI actions in the standalone web app, part 1: analysis (characters, short descriptions, style, places, timeline, contradictions, language, chronology, character images) for the book or a chapter via the action; "Right now" in the checks table; research for a section via the action; chapter revision checks the requirements and queues the editorial review; UI and skills 1.9.2 |
| **1.9.10** | Telling and readers, part 2: variants for section and chapter (#646), tension and pace curve per chapter (#652), writing goals in the bookshelf (#656), fine outline when creating (#707), map of locations as widget and book figure (#648), excerpt as partial edition (#713), change-set action creates the PR itself (#599), feedback from e-mails as offline core (#657), test reader round as the `leserunde` plugin (#649), book branch to the update check (#1256); UI and skills 1.9.10 |
| **1.9.12** | UI follow-ups: OpenHands in the AI provider dropdown (#1237), library settings as a separate page (#1282), compact character list with larger portraits (#1284), character conversation on the character detail page (#1286); roadmap cleaned up (#1288) |
| **1.9.11** | Starting and resuming safely: optional AI configuration without false alarms (#1259, #1260), uploads run one after another (#1261), rights check before the edition restored (#650); OpenHands sandbox: state, quota and start hardened (#1216, #1271) with follow-up for pending starts, server anchor and delete (#1273); V0 resource contract (#1244), Milkdown files in the delivery (#1275) |
| **1.9.9** | Sources, notes, reminders: source list per chapter (#1113), form for the source settings (#1145); comments and notes list without AI (#1031), reminder queue per library (#1032); OpenHands key per task (#1173); capability matrix of the chat clients (#555), Google AI Studio (#667); merge watchdog via label events (#1205); UI and skills 1.9.9 |
| **1.9.8** | Milkdown as an optional editor per device (#1154–#1157), round-trip check and block JSON; prompt profiler stage 1 with core plan and findings (#204); reader feedback part A with chapter code GWF1 (#1073) and chapter code in the print export footer (#1074); merge watchdog (#1205); UI and skills 1.9.8 |
| **1.9.7** | App AI part 2: gateway, modal and short actions (#1159), AI configuration repository → series → book (#1162), editorial findings and fact check (#1161); fal: identifier per provider (#801), cut plan straight into media jobs (#802), key in a cloud session (#803), plugin experiences (#804), rights to results (#832); Guide plugin stage 3 (#1169); merge watchdog (#1205); UI and skills 1.9.7 |
| **1.9.6** | OpenHands chat in the standalone web app: continue the chat with history, cost, balance and model/profile choice (#1143); AI actions on marked passages with an old/new proposal (#1051); chat at the bottom of the section page (#1052); session of the open book, one task per book (#1186); detect and report a renamed repository (#1072); Guide plugin stage 2 (#1168); smaller fixes to the browser test, PR check and branch fetch (#1048, #1085, #950); OpenHands API notes (#1174); UI and skills 1.9.6 |
| **1.9.5** | OpenHands Cloud in the standalone web app, second step: one sandbox per library, a connection check when a book is opened, a task only with an open book, a separate folder per task; section renumbering aligns heading and table (#1135); UI and skills 1.9.5 |
| **1.9.4** | AI actions in the standalone web app, part 2: import (store an original, convert, propose an outline, change the proposal, create chapters), character images (variants as idea or selected, save the image style) and anecdotes (capture, plan for a section, open placeholders); UI and skills 1.9.4 |

There is no separate 1.8.12 release; its orders belong to 1.8.13.

## In development

Work on 1.9.13 has started: web app offline with Git in the browser (#61, stage A2 after approval) and the F1/F2 acceptance in a real library and browser (#1268). 1.9.12 is released and brings the UI follow-ups: library settings as a separate page (#1282), compact character list with larger portraits (#1284) and character conversation on the character detail page (#1286); plus OpenHands in the AI provider dropdown (#1237). 1.9.11 is published and brings safe starting and resuming: the optional AI configuration is read without false alarms, simultaneous uploads run one after another, the rights check before the edition is restored, and the OpenHands part of the web app hardens state, quota and start including the follow-up. 1.9.9 is published and brings sources per chapter and in the form, comments and notes list without AI, the reminder queue per library, the OpenHands key per task, the capability matrix of the chat clients and the personal web app in Google AI Studio. 1.9.8 is published and brings Milkdown as an optional editor with round-trip check and block JSON, prompt profiler stage 1, reader feedback part A with chapter code and the chapter code in the print export footer. 1.9.7 is published and brings the second part of the app AI: gateway and short actions, an AI configuration for repository, series and book, editorial findings with a fact check; plus fal with identifiers per provider, cut plans straight into media jobs, plugin experiences, rights to results and Guide stage 3, and the merge watchdog. 1.9.6 is published and brings the chat in the standalone web app: one session per open book, continuing the chat with history and cost, AI actions on marked passages, a chat at the bottom of the section page; plus rename detection (#1072), the PR check on the book branch (#1085) and fetching branches without trees (#950). 1.9.5 is published and brings the second step of OpenHands Cloud in the standalone web app: one sandbox for the whole library, a connection check when a book is opened, a task only with an open book and a separate folder per task; section renumbering now aligns heading and table (#1135). 1.9.4 takes over the version prepared as 1.9.3; 1.9.3 did not appear as a separate release. The checks table and the writing-practice walkthrough were published with 1.9.1; analysis, research and the preparation of chapter revision with 1.9.2; import, character images and anecdotes in the standalone web app with 1.9.4. From the v1.9.0 milestone, the source settings form (#1145), the editor spike (#1144), the OpenHands chat in the PWA (#1143), reader feedback (#1073, #1074), the reminder queue (#1032), comments without AI (#1031) and the reader circle plugin remain open; the mini tier for weak phones (#1110, only after measurements) also remains open.

## Planned (planning, no commitment)

This sequence follows the 1.9.6–1.9.10 fine planning of 14 December 2026 and the issue assignments in the coding queue. Older milestone descriptions still name different contents in places; the newer assignment applies to the partial tasks listed below. This creates no new approvals or implementation guarantees.

| Version | Intentions in the planning |
|---|---|


| **1.9.13 · Follow-up** | Web app offline with Git in the browser (#61, stage A2 after approval), F1/F2 acceptance (#1268) |
| **Later** | AI source/foundation (#525), website index and map (#828), audiobook workflow and plugin (#1007) |
| **2.0 · Character conversation** | Stage 3 (#431) and related conversation actions |
| **2.1 · Publishing** | “Guide” and “Publishing” plugins, trailer export in the “Film” plugin |
| **2.2 · Appearance** | Website-theme selection in the web app (#972, planned no later than this version) |
| **2.5 · Translation** | Translation of the book (#75) |

Nothing remains open from the 1.9.6 planning; the editor spike (#1144) was closed as not planned. Open from the earlier 1.9.5 planning: models/prices (#661) and error reports from forks (#660). Open from the earlier 1.9.4 planning: assistant principles (#659) and the self-publishing check (#655). The upload architecture (#616) is decided: no separate API and no separate storage.

The broad steps in `workflow.yml` remain the planning framework. The more specific queue assignments above take precedence over contradictory older targets; they do not themselves create new roadmap decisions. Only what a published release delivers is available.

---


<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
