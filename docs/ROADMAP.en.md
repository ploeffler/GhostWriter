# Roadmap: where GhostWriter stands

**GhostWriter 1.8.10 is published. 1.8.11 is prepared but not yet published. Further version steps are planning without commitments.**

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
| **1.8.11 · prepared, not published** | Web app: creating and saving front and back matter, glossary with series comparison, editing the omnibus, locked models hidden in the browser; chapter subtitle, own font size for section text, series subtitle in the website template, visibility per chapter and section |

The last table row records the prepared documentation version and explicitly has no published status. 1.8.10 remains the latest published release; preparing 1.8.11 creates neither a tag nor a release.

## In development (1.8.12, planning for the next step)

1.8.11 is prepared but not yet published. The assignment for 1.8.12 is confirmed; it does not claim finished implementation. It covers the notes list per section (#1031) and the reminder queue (#1032) and further queue orders.

## Planned (planning, no commitment)

This sequence follows the latest coding queue and issue assignments checked on 5 December 2026. Older milestone descriptions still name different contents in places; the newer assignment applies to the partial tasks listed below. This creates no new approvals or implementation guarantees.

| Version | Intentions in the planning |
|---|---|
| **Afterwards · App editor** | Typesetting block in the app editor (#792) |
| **1.8.12 · Section page** | Wide three-column section page (#756, part 1) |
| **1.9.0 · Storytelling and readers** | Existing storytelling/reader plans and workflow actions for editions, checkout, images and material |
| **1.9.1 · AI foundation and website** | AI source/foundation (#525), website index and map (#828), audiobook workflow and plugin (#1007) |
| **1.9.2 · Claude AI** | Group 3 AI actions in the Claude app |
| **1.9.3 · Web AI** | Group 3 AI actions in the standalone web app, import and character images |
| **1.9.4 · Principles and upload** | Assistant principles (#659), upload architecture (#616), self-publishing check (#655) |
| **1.9.5 · Models and reports** | Models/prices (#661), error reports from forks (#660) |
| **1.9.6 · Queue** | Agents and start conditions (#65) |
| **1.9.7 · Continuity and checks** | Continuity watcher (#647), evaluation loop (#339) |
| **1.9.8 · Prompt profiler** | Prompt profiler (#204) |
| **1.9.9 · More clients** | Views for other clients (#555), Google AI Studio (#667) |
| **2.0 · Character conversation** | Stage 3 (#431) and related conversation actions |
| **2.1 · Publishing** | “Guide” and “Publishing” plugins, trailer export in the “Film” plugin |
| **2.2 · Appearance** | Website-theme selection in the web app (#972, planned no later than this version) |
| **2.5 · Translation** | Translation of the book (#75) |

The broad steps in `workflow.yml` remain the planning framework. The more specific queue assignments above take precedence over contradictory older targets; they do not themselves create new roadmap decisions. Only what a published release delivers is available.

---


<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
