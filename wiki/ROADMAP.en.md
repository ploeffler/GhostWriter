# Roadmap: where GhostWriter stands

**GhostWriter 1.7.2 is released. Work is under way on 1.8. Beyond that there is a plan without commitments.**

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

## In development (1.8 “Knowledge”, not yet released)

The main branch already holds the groundwork for 1.8. It is **in no release yet** and therefore not available in your book:

- **Shared versioning:** widgets and general skills follow the GhostWriter version.
- **Plugin groundwork:** a registry for plugins, their commands and templates, a test plugin for the interfaces, plugin data on the levels book, series and library with an order of precedence and protection against paths outside the book.
- **Source list and evidence (groundwork):** schemas, import with a loss report and checking functions; sources can live on book, series and library level.
- **Research:** free accounts with cost 0, waiting when a quota is reached, a note on data use.
- **Preparing the move** of characters and memory (material, colorizing, anecdotes) into plugins: test books and the guarantee that an update leaves existing data unchanged.

Still open for 1.8 according to the milestone: quotations with footnotes and a bibliography, collections and search in the sources, knowledge sources (own files, other books and series, search sources), the rest of the translation, plugin blocks in the text, the move of characters and memory itself, and then the “Guide” plugin.

## Planned (planning, no commitment)

| Version | Intentions in the planning |
|---|---|
| **1.9 · Storytelling and readers** | Voice note, variants, writing goals, rights check, tension curve; “Reading circle” plugin with proofreading, test readers and feedback from e-mails |
| **2.0 · Assistants and providers** | Principle for assistants, batch operation of providers, chat providers with an account or key in the app, exchange with AI knowledge bases of other providers |
| **2.1 · Publishing** | “Publishing” plugin with publisher package, self-publishing and audiobook; trailer export in the “Film” plugin |
| **2.5 · Typesetting blocks in the editor** | Block element in the app editor, as known from block editors |

Which feature arrives in which version is decided during implementation. Only what the release notes of a published version say is binding.

---


<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ploeffler/GhostWriter/main/assets/logo-dark.svg"><img src="https://raw.githubusercontent.com/ploeffler/GhostWriter/main/assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
