# Test plan v1.9.26

Test bench for release 1.9.26. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.26.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. The release runs after green checks without the manual acceptances (Peter's word of 18 Dec 2026); the open checks from [test plan v1.9.25](TESTPLAN-v1.9.25.en.md), [v1.9.24](TESTPLAN-v1.9.24.en.md), [v1.9.23](TESTPLAN-v1.9.23.en.md) and [v1.9.22](TESTPLAN-v1.9.22.en.md) stay there. #1110, #1366, #1584 and #925 have no target version and are not blockers. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Page title (#1790)

| Check | Result |
|---|---|
| Library settings › Website: change the “Page title” field, save as a change package; comments in `ghostwriter.yml` stay | ⏳ |
| Empty page title: the site shows the repository name; `python scripts/library.py site show` and `site-status.json` name the effective title | ⏳ |
| The “Website” chat menu names the same title; `site set --site-title` without `--write` only shows the preview | ⏳ |
| Build a real site (Aufgeschrieben site): the title appears in the head of every page and in the browser tab | ⏳ |

## 2. Standalone book on the shelf (#1792)

| Check | Result |
|---|---|
| Book settings › “Show on the shelf as a standalone book” appears only for a book in a series; the shelf overview shows “Standalone book” | ⏳ |
| Series with three volumes, one as a standalone book: own tile on the shelf and in search, not in the series tile, breadcrumb and series feeds; the other volumes stay a series | ⏳ |
| If only one volume remains in the series, the shelf shows the series tile as before | ⏳ |
| `library.py` and the chat menu set and read `public.standalone`; a book without a series is refused with a note | ⏳ |

## 3. Site build and checkers (#1791, #1788)

| Check | Result |
|---|---|
| Built site: the RSS link on the start page, book page and subpages contains no `${` | ⏳ |
| `site_repo` with spaces at the edge: the web card and `library.py site show` give the same reason | ⏳ |

## 4. Web app without a book, notice and lamps (#1748, #1749, #1751, #1752, #1672, #1622)

| Check | Result |
|---|---|
| Without an open book: sandbox display, gear lamp, the health block shows “Open a book”, the library's cloud consent can be given | ⏳ |
| Errors on automatic connect do not repeat on every redraw; after a failed resume the header returns to its previous state | ⏳ |
| After publishing: “New version available” names the version only if it differs | ⏳ |
| Warning and error lamp in the default design are clearly visible in light and dark | ⏳ |

## 5. Wrap-up

| Check | Result |
|---|---|
| Phone (<700 px): the “Website” tab and the book settings | ⏳ |
| Docs, user glossary de and en, program version 1.9.26 on the website | ⏳ |

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
