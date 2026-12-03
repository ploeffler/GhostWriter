# Roadmap: where GhostWriter stands

**GhostWriter 1.8.0 is released. Work begins on 1.9. Beyond that there is a plan without commitments.**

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

## In development (1.9 “Storytelling and readers”, not yet released)

Work on 1.9 begins only after 1.8.0 is released. **None of it is in a release yet**; the intentions are in the table below and are neither promised nor scheduled.

## Planned (planning, no commitment)

| Version | Intentions in the planning |
|---|---|
| **1.8.8 · Web app, project** | Settings, rules, output, AI disclosure, providers and analysis (`project.*`) in the web app |
| **1.8.9 · Web app, series and matter** | Buttons `series.*` and `matter.*` (without AI) |
| **1.8.10 · App editor** | Typesetting block in the app editor (#792, moved up from 2.5) |
| **1.8.11 · Section page** | Wide section page of the web app with three columns (#756, part 1) |
| **2.0 · Assistants and providers** | Principle for assistants, batch operation of providers, chat providers with an account or key in the app, exchange with AI knowledge bases of other providers |
| **2.1 · Publishing** | “Guide” plugin (moved from 1.8), “Publishing” plugin with publisher package, self-publishing and audiobook; trailer export in the “Film” plugin |
| **2.5 · Translation** | Translation of the book (#75); the block element in the app editor moved up to 1.8.10 |

Which feature arrives in which version is decided during implementation. Only what the release notes of a published version say is binding.

---


<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
