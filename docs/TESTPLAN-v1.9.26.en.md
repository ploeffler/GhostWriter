# Test plan v1.9.26

Test bench for release 1.9.26. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.26.md).

The automatic checks appear with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. The manual acceptance needs a real library with three volumes of a series. The release proceeds after green checks without the manual acceptances (Peter's word of 18 Dec 2026); the open checks from [test plan v1.9.25](TESTPLAN-v1.9.25.en.md), [v1.9.24](TESTPLAN-v1.9.24.en.md), [v1.9.23](TESTPLAN-v1.9.23.en.md) and [v1.9.22](TESTPLAN-v1.9.22.en.md) stay there. Earlier test plans remain unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Site title of the library (#1790)

| Check | Result |
|---|---|
| “Website” tab: fill the “Site title” field, save, build the site – heading and `site-status.json` name the title | ⏳ |
| Empty the field: the key `public.site_title` disappears, the page carries the repository name | ⏳ |
| `python scripts/library.py site show` and the chat menu “Website” name the same title with its origin | ⏳ |

## 2. A single book taken out of a series (#1792)

| Check | Result |
|---|---|
| Library with three volumes of a series, mark one in the book settings as “Show on the shelf as a standalone book” | ⏳ |
| Built page: the volume has its own tile, the series tile counts only the remaining volumes, breadcrumb and series feed leave it out | ⏳ |
| Search: hits from the volume appear under its own title, not under the series | ⏳ |
| Library: the volume stays a volume of the series (volume number, order, series knowledge) | ⏳ |
| Book without a series: the switch is missing, `library.py site set --standalone on` declines with an explanation and changes nothing | ⏳ |

## 3. Page build and RSS (#1791)

| Check | Result |
|---|---|
| Feed readers find the feed from the start page and from a book page (link per page with the right prefix) | ⏳ |
| No `${…}` in the delivered HTML of any page | ⏳ |
| A placeholder deliberately left in the text aborts the build with an error instead of publishing a page | ⏳ |

## 4. Web app: checks and notices (#1788, #1672, #1622)

| Check | Result |
|---|---|
| `public.site_repo` with spaces at the edge: the web app and `library.py site show` report the same | ⏳ |
| New build with the same version: the notice reads “Neue Fassung (Bau …)”, not “Neue Version” | ⏳ |
| Genuinely new version: the notice names the version number | ⏳ |
| Header lamp in all five states (ok, error, warning, busy, idle) readable in the light and the dark design | ⏳ |

## 5. Completion

| Check | Result |
|---|---|
| Phone (<700 px): “Website” tab with the site title field and the “On the shelf” column | ⏳ |
| Docs, operating glossary de and en, program version 1.9.26 on the website | ⏳ |

---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
