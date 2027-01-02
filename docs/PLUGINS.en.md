# Plugins: format and enabling them in a book

[Deutsch](PLUGINS.md) · English

Plugins extend GhostWriter with workflows for particular book types or tasks, such as an area guide or a film package. They live in their own repository [ploeffler/ghostwriter-plugins](https://github.com/ploeffler/ghostwriter-plugins), each plugin in its own folder with its own version (tag `<name>-v<version>`). A book uses a plugin only once it is enabled.

**Status:** the format, the check and the wrappers are implemented (ghostwriter-plugins#2, stage 1). Available plugins are `film` (teaser and short film, version 0.1.0), `erinnerung` (anecdotes and material, version 0.2.0), `figuren` (character images and character conversation, version 0.1.0), `pdf-gestaltung` (two declarative PDF styles, version 0.1.0, tag `pdf-gestaltung-v0.1.0`) and `guide` (area, travel and hiking guides, with scaffold, fact sheet, maps, checks and, since 0.5.0, two [site hook-in points](#site-hook-in-points-829)); new with 2.2.0 are `hoerbuch` ([audiobook](#audiobook-1007)), `queue` ([job queue](#job-queue-835)) and the library-wide `publish` ([publishing](#publishing-to-targets-1329)); `verlag` ([publisher package](#publisher-package-651)) has been available since 2.3.0; with 2.4.0 `film` can also build a [package for animated trailers](#film-package-for-animated-trailers-523) (version 0.2.0). All plugins with their versions are listed in the [plugin repository](https://github.com/ploeffler/ghostwriter-plugins); `hello` is the example for the format. Installing plugins through the update run is implemented (#811, stage 2; [update run](UPDATES.en.md#plugins-in-the-update-run-811)). **Planned:** further plugin sources, plugin defaults per book type and the extension points of the individual kinds (templates, checks, jobs, outputs, views); blocks in the text follow with v1.8 (#791).

## Terms

- **Plugin:** an extension from ghostwriter-plugins with a `plugin.yml`. Not to be confused with a **skill** (instructions for the assistant under `.claude/skills/`) or a **Claude Code plugin** (an extension of the Claude Code program). A plugin brings its own skill wrapper but is not tied to a particular chat program.
- **Wrapper:** a file generated from `plugin.yml` and `ANLEITUNG.md` through which an assistant finds the plugin. Never edit it by hand.

## Plugin layout

```
plugins/<name>/            # in the ghostwriter-plugins repository
  plugin.yml               # name, version, core version, kinds, commands, settings
  ANLEITUNG.md             # instructions for the assistant (source of the wrappers)
  README.md / README.en.md
  scripts/  templates/  tests/   # as needed
```

Example `plugin.yml` (schema: `schemas/plugin.schema.json`):

```yaml
name: guide
title: { de: Guide, en: Guide }
description: { de: Revier-, Reise- und Wanderführer, en: Area and travel guides }
version: 0.1.0
ghostwriter: ">=1.7"            # required core version
requires_core: [subsections, place_coordinates]
kinds: [instructions, templates, data, exports, views]
capabilities:
  chat: [scaffold, checklist]
  scripts: [check, gpx]
  network: [geocode]            # only with explicit permission
commands: [{ de: Guide, en: Guide, short: GD }]
secrets: []                     # keys the scripts may see
data_levels: [book, series, library]
settings:                       # schema for plugins.guide in the book profile
  type: object
  properties:
    region: { type: string }
```

`name` (equal to the folder name), `title` (de, en), `version` (SemVer), `ghostwriter` and `kinds` are required. Every kind is declared explicitly in `kinds`:

| Kind | `kinds` | Related fields |
|---|---|---|
| 1 Instructions and commands | `instructions` | `commands` |
| 2 Templates and scaffolds | `templates` | – |
| 3 Own data and fields | `data` | `data_levels`, `settings` |
| 4 Additional checks | `checks` | – |
| 5 Jobs for the queue | `jobs` | – |
| 6a Outputs next to the book | `exports` | – |
| 6b Blocks and typesetting hooks (from v1.8, #791) | `blocks` | `blocks`, `hooks` |
| 7 Views and widgets | `views` | – |
| 8 Site hook-in points (#829) | `site` | `site` |

## Checking

```
python scripts/plugins.py check <plugin-folder> [--core-version 1.7.0]
python scripts/plugins.py skill <plugin-folder>      # preview the wrapper
```

`check` reports missing files and required fields, an invalid version, a wrong name, undeclared kinds, an invalid settings schema and a core version that is too old.

## In a book

- **Enable** in the book profile, one place for enabling and settings:
  ```yaml
  # ghostwriter.yml
  plugins:
    guide:
      use_library: true   # use the library's shared data (explicit only)
      region: Adria       # according to plugin.yml → settings
    film: {}
  ```
  Not listed means disabled. Data is kept anyway.
- **Installing:** the update run fetches enabled plugins through the tag `<name>-v<version>` from ghostwriter-plugins (channel as for the core), places them under `.ghostwriter/plugins/<name>/` and records the state in `ghostwriter-plugins.yml` (source, tag, source commit, checksum). `python scripts/plugin_sync.py` runs this by hand too; wrappers are regenerated afterwards. If the core is too old, the plugin waits. To release a new plugin version, set its tag (workflow "Plugin-Tag setzen" in the plugin repository).
- **Storage:** program under `.ghostwriter/plugins/<name>/` (arrives through updates, never edit by hand), data under `plugins/<name>/`. Series data lives under `series/<ser-id>/plugins/<name>/`, library-wide data under `plugins/<name>/` on the default branch. Precedence: book before series before library.
- **Generate wrappers:** `python scripts/plugins.py wrappers` writes `.claude/skills/plugin-<name>/SKILL.md` for every enabled, installed plugin (Claude; other assistants read that folder according to the rule in `AGENTS.md`) and the “Eingeschaltete Plugins” block at the end of `AGENTS.md` (ChatGPT, Codex). Hand-edited wrappers are not overwritten but reported; wrappers of disabled plugins are removed. `--check` only checks.
- **Core hint “plugin active” (Q76, Q78):** `python scripts/plugins.py hint <function> [--language en]` (`figuren`, `anekdoten`, `material`) returns one sentence if a valid, installed plugin has taken over that core function and offers the core shortcut, otherwise nothing (fall back to the core). `figurenbild.py`, `anekdoten.py` and `material.py` show it on stderr, `material.py colorize` does not (colorizing stays in the core); an error in the hint never stops the command. The core skills for character images, anecdotes and material then point to the plugin.
- **Show status:** `python scripts/plugins.py list` (installed, missing, faulty).
- **Book check:** `validate_project.py` checks `plugins.<name>` against the settings schema of the installed plugin. Hints (not errors): enabled but not yet installed; data of a disabled plugin.
- The program repository itself has neither `plugins/` nor `.ghostwriter/plugins/` (`library.py check-program`).

## Parts in the back matter (#1825)

A plugin with the kind `blocks` can supply parts of the back matter, for example a directory or an index. The entry lives in `structure.back_matter` and needs no file under `matter/`:

```yaml
structure:
  back_matter:
  - id: mat-index-psm
    kind: plugin
    plugin: index
    part: psm
    title: PSM index
```

- `plugin` is the name of the enabled plugin, `part` the identifier of the part, `id` freely chosen (`mat-…`) and unique. Several parts of the same plugin are allowed, for example several directories.
- The position in the list decides where the part stands in the book; core parts keep their usual order, plugin parts stay where the author put them.
- The part is rendered through the plugin's `back_matter` hook: the core calls it per part and passes `part`. The plugin must evaluate `part`, otherwise the same text appears several times in the book. The return value is Markdown (field `output: text`) so that the form holds in PDF, EPUB, DOCX and text alike.
- Plugin parts need no completion and no approval; an error in the hook becomes a note and the edition keeps building.
- If a plugin announces its parts via `structure.back_matter`, the core does not additionally call its general `back_matter` hook. Without an announced part the previous behaviour stays: one text at the end of the book.
- Add one: `python scripts/matter.py <book> add plugin --plugin index --part psm --title "PSM index"`. In the list “Front and back matter” the part appears as “from plugin”; it is changed in the plugin's settings (`plugins.index`), not like a manuscript.
- Check: `validate_project.py` checks unique IDs and that the plugin is enabled and announces the `back_matter` hook. The rule “one glossary only” does not apply to plugin parts.

## Site hook-in points (#829)

The public library (#826) offers plugins **five fixed points** to hook into. A plugin that is enabled and installed in a book appears there without any further setting; while it is switched off, nothing changes.

| Point | Where it appears | What the script returns |
|---|---|---|
| `register` | index: own kinds, one page per entry with the occurrences in the book | `kinds` with `entries` |
| `tiles` | tiles on the home page (`where: home`) or the book page (`where: book`, default) | `tiles` |
| `sidebar` | sidebar next to the reading text, per section | `items` |
| `downloads` | next to PDF and EPUB on the book page | `files` |
| `pages` | own page under `seiten/<book>-<plugin>-<slug>.html` with a menu entry | `pages` |

The declaration lives in `plugin.yml` under `site` (kind `site`, `capabilities.scripts` needs `site`):

```yaml
kinds: [instructions, data, exports, site]
capabilities:
  scripts: [export, site]
site:
  sidebar:
    script: site/sidebar.py
    title: { de: Hafen-Steckbrief, en: Harbour fact sheet }
  downloads:
    script: site/downloads.py
    title: { de: Routen, en: Routes }
```

Every point needs `script`, plus `title` (heading on the page) and optionally `description`; only tiles also know `where`.

**Call:** the site build starts the script like any other plugin script (own process, time limit, no keys except those named in `secrets`); the working directory is the plugin folder and `GW_BOOK` points at the book. JSON on stdin:

```json
{"site": "sidebar", "plugin": "guide", "language": "de",
 "book": {"slug": "revier-adria", "title": "Revierführer Adria", "mode": "approved"},
 "root": "/path/to/book",
 "sections": [{"id": "sec-02-02", "number": "2.2", "file": "2-2.html", "chapter": "Testrevier", "title": "Testhafen"}],
 "chapters": [{"number": 2, "title": "Testrevier"}]}
```

`root` is the copy of the book that the site build reads: data lives under `plugins/<plugin>/`, outputs under `exports/<plugin>/`. `sections[].id` is the stable section ID from `ghostwriter.yml`; only it connects a contribution with the right page, and only sections that appear on the site are in the list. All texts arrive in the language of the site (`language`).

**Return value per point** (JSON on stdout, all texts plain text in that language):

- `register`: `{"kinds": [{"id": "haefen", "title": "Harbours", "entries": [{"name": "Triest", "kind": "Harbour", "short": "…", "sections": ["sec-02-02"]}]}]}`. `id` is lowercase with hyphens. An entry without an occurrence in a shown section does not appear (as in the core index); its page is created under `register/<book>/<plugin>/<kind>/<entry>.html`.
- `tiles`: `{"tiles": [{"title": "Today", "text": "…", "href": "seiten/…"}]}`. `href` is a relative path from the root of the site and must not lead out of it; without `href` the tile is plain text.
- `sidebar`: `{"items": [{"sections": ["sec-02-02"], "title": "Fact sheet", "rows": [["Radio", "Channel 17"]], "text": "…"}]}`. `rows` are pairs of label and value, `text` is a paragraph.
- `downloads`: `{"files": [{"path": "chapter-02.gpx", "label": "GPX chapter 2", "description": "…"}]}`. `path` lies under `exports/<plugin>/` and must already be there, for example from `python scripts/plugins.py export guide/gpx <book>`; allowed are `.gpx`, `.geojson`, `.json`, `.csv` and `.txt`. The file lands under `buch/<slug>/downloads/<plugin>/` and keeps a subfolder from `path`, so two files with the same name in different subfolders do not overwrite each other.
- `pages`: `{"pages": [{"slug": "map", "title": "Map", "text": "## …"}]}`. `slug` is lowercase with hyphens; `text` counts as Markdown and is cleaned (no script, no form, no embedded image). If a page has the same title in two books, the book title follows in the menu.

**Limits:** an error in the script, an unknown section, a path out of the book, a foreign file type or an address with a foreign scheme becomes a hint: the point is missing, the page is still built, and the reason appears in `site-status.json` and on stderr. Per plugin there are maximums: 10 kinds, 200 index entries, 12 tiles, 5 blocks per section, 12 rows per block, 10 own pages, 30 downloads. If an enabled plugin is not installed yet or is faulty, the build says so as a hint.

**Two books, one plugin:** The paths contain the book slug (`<book>`). Each book keeps its own pages, index entries and downloads; equal slugs in two books do not overwrite each other, and index and menu name the book.

**Who contributes:** only enabled (`ghostwriter.yml` → `plugins.<name>`), installed (`.ghostwriter/plugins/<name>/`) and valid plugins of kind `site`. The site build reads the program and its data from the book; of that, only what a point explicitly names is published — never `.ghostwriter/`.

**Probe:** `guide` 0.5.0 contributes the harbour fact sheet to the sidebar and the GPX files as downloads; register, tile and own page follow with the next plugins.

## Publishing to targets (#1329)

The library-wide plugin `publish` delivers approved content to one or more targets. Enable it in the library settings, tab “Bibliothek”, under **Plugins der Bibliothek**; the program arrives with the next update run. The page then shows one card per target with fields, the name of the secret, the state, **Probelauf** (dry run) and **Jetzt veröffentlichen** (publish now).

| Target | What is delivered | Secret (store it in GitHub only) |
|---|---|---|
| `website` | the built website, into a site repository (GitHub Pages) | `SITE_TOKEN` or `SITE_DEPLOY_KEY` |
| `sftp` | the same website, to a web space through SFTP, FTPS or rsync | `SFTP_KEY` or `SFTP_PASSWORD` |
| `wordpress` | chapters or sections as pages or posts | `WP_APP_PASSWORD` (application password) |

- **Run:** Both buttons start the “Veröffentlichen” action (`publish.yml`) on the default branch, never by themselves; “Jetzt veröffentlichen” asks first. The state per target is then in `plugins/publish/status.yml` and on the card. A target that fails does not hold up the others.
- **Dry run first:** It checks settings and access and changes nothing at the target.
- **Approved content only:** The same rules as for the website apply (`public.show`, `public.content`, finished sections). Withdrawn content disappears with the next run; WordPress moves it to the trash. If no book is approved any more, the website is not rebuilt: remove the old page at the target by hand.
- **Its own folder:** The `sftp` target deletes only in an empty folder or one marked by GhostWriter. WordPress changes only pages and posts that GhostWriter created itself.
- **By hand:** `python scripts/plugins.py library-run publish . --target website` is the dry run; add `--apply` to publish.

In `plugin.yml` a library-wide plugin (`level: library`) declares its targets under `targets`: per target `title`, `description`, `script`, `secrets` and `fields` (JSON schema of the fields). The settings live in `assistant.yml` under `plugins.<name>.config.targets.<target>`, secrets by name only.

## Audiobook (#1007)

The `hoerbuch` plugin reads a chapter or selected sections aloud with the Tontaube engine. Enable it in the book, then start “Hörbuch mit Tontaube erzeugen” under Actions and name the chapter. The run works on GitHub’s machine, at most five hours per run; if that is not enough, a second run resumes the finished sections.

- **Result:** one WAV per section, for a complete chapter also one WAV and one MP3 file, attached to a release in the book repository. Reading text and metrics are under `exports/hoerbuch/<chapter>/`. Audio never enters the repository.
- **Pronunciation first** (plugin 0.2.0, with 2.4.0, #653): the assistant lists names, places and terms of the chapter without a confirmed pronunciation. You settle each one once; they are kept in `exports/hoerbuch/aussprache.yml` and apply to the whole book.
- **One voice per character** (plugin 0.3.0): on request, direct speech is read in the character's voice. The assignment is in `exports/hoerbuch/stimmen.yml`. Only what the text states explicitly is assigned (“said Moira”); otherwise the narrator speaks and the run reports the passage.
- **Approval per chapter:** after listening you approve the chapter. If the text, pronunciation or voice changes, the approval is outdated.
- **The text is checked,** not how it sounds: listening remains your task.
- **Licence:** The speech model TontaubeV1.1-Turbo is not open source. Non-commercial use is free; commercial use is free up to EUR 200,000 revenue a year and requires the note “Powered by TontaubeV1”, above that a licence from the provider is needed. Many platforms require labelling as an AI voice. Details: [licence and sources](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/hoerbuch/README.en.md).
- Runs in a private repository count towards your GitHub Actions minutes.

### Another speech service: ElevenLabs (#653)

The default remains the engine on GitHub's machine, without costs per call. Alternatively ElevenLabs speaks through your own key; the service charges per character. Create the secret `ELEVENLABS_API_KEY` in the book repository and enter the narrator's voice ID in `stimmen.yml`.

| Field when starting the action | Meaning |
|---|---|
| `dienst` | `lokal` (default) or `elevenlabs` |
| `dialoge` | empty = as set in the book, otherwise `true` or `false` |
| `neu` | numbers of sections to be spoken again, separated by commas |
| `kosten_bestaetigt` | confirmation mark from the plan shown |

1. The first run shows the plan, the number of characters and a **confirmation mark** in its summary. Nothing is spoken.
2. Only a second run with this mark speaks and costs money. If anything in the plan changes, the mark is no longer valid.

Enter the price per 1,000 characters with source and date in `exports/hoerbuch/preise.yml`. Without it the plan only states the number of characters; the plugin does not estimate a price. There is no cost limit. The new fields require plugin version 0.3.0 or later in the book.

## Film: package for animated trailers (#523)

The `film` plugin (from 0.2.0) builds a production package for the program [claude-make-an-anime](https://github.com/makevoid/claude-make-an-anime) from selected chapters or sections: manuscript excerpt, character profiles, settings, style rules, explicitly chosen reference images and a plan with estimated calls and a retry limit.

- **First stage:** the export only writes files under `exports/film/`. It starts no production, uploads nothing and does not change the manuscript. Costs arise only when you use the package in the target program.
- **Nothing invented:** missing details such as voices, image prompts or licences are visibly marked as open in the package's `docs/FEHLT.md`.
- **Provenance:** `herkunft.yml` records the state of the book and checksums. The check uses it to tell whether the package still matches the book.

A storyboard in the plugin is required. Commands and structure: [guide in the plugin](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/film/README.en.md).

## Job queue (#835)

The `queue` plugin queues book jobs as GitHub issues, shows them as a generated table and records handovers. It is an interface to the existing queue (`scripts/jobs.py`), not a second one. **Stage 1:** the session executes the jobs; no agent runs on GitHub. Setup: [guide in the plugin](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/queue/README.en.md).

## Publisher package (#651)

The `verlag` plugin (short VP) drafts documents for publishers and agents from the approved state of the book: exposé, synopsis, reading sample, cover letter per recipient and author bio, optionally with a list of recipients contacted. Enable it in the book, then write `Publisher package` (`Verlagspaket`) in the chat.

- **Approved content only:** Open sections never enter a document; the assistant names them.
- **Nothing invented:** Comparable titles come only from the settings, personal details only from you. The assistant asks for anything missing.
- **You sign off:** Every draft needs your explicit approval. If the text changes afterwards, the draft counts as outdated and is presented again.
- **Nothing is sent:** The plugin has no network access; you send the documents yourself.
- **Output:** Drafts are Markdown under `plugins/verlag/entwuerfe/`, cover letters are under `exports/verlag/`. The reading sample is typeset as an excerpt (PDF and DOCX).

Settings and commands: [guide in the plugin](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/verlag/ANLEITUNG.md) (German).

### Platform check (#655)

The same plugin checks the book and the built files for self-publishing against the specifications of **Amazon KDP, Tolino Media, BoD and epubli**: page size, page count, bleed, cover with spine, embedded fonts, image resolution, EPUB structure, metadata and ISBN. Enter platforms and files in `plugins/verlag/pruefung.yml`.

- **Three results per platform:** “passt” (fits), “anpassen” (adjust) with the reason, or “nicht vollständig geprüft” (not fully checked) when a file, a tool or a specification is missing.
- **Specifications with source and check date:** They are data in the plugin, as of 29 December 2026. What the platform does not publish is not included. After twelve months the check reminds you to compare them again.
- **The platform has the final say.** The check uploads and changes nothing. For BoD only the provider's calculator gives the spine width; enter it as `print.spine_mm`.

Usage and fields: [platform check in the plugin](https://github.com/ploeffler/ghostwriter-plugins/blob/main/plugins/verlag/pruefungen/README.md).

## Choosing a PDF style

`pdf-gestaltung` provides the `klassisch` and `modern` styles. The choice lives in `plugins/pdf-gestaltung/style.yml`; library and series may keep the same file, and the book overrides individual values. Precedence is library → series → book; explicitly set `typesetting` values in the book win. Check with `python3 scripts/pdf_styles.py <book> --format pdf`; the report names each value and its origin.

## Limits

Plugins never relax core rules: approvals only with explicit confirmation, checks and quality assurance as in the core, never a whole book in chat, budget and costs stay with the core. Network access only when the plugin declares it under `capabilities.network` and the book permits it. A plugin receives only the keys listed in `secrets`. Manuscript text is never shared.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
