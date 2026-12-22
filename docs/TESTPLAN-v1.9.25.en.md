# Test plan v1.9.25

Test bench for release 1.9.25. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.25.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. Connectors on Claude and OpenAI are tested with simulated answers only; real runs are done by Peter with his own key, consent and a daily limit. The release runs after green checks without the manual acceptance (Peter's word of 18.12.2026); the open checks from [test plan v1.9.24](TESTPLAN-v1.9.24.en.md), [v1.9.23](TESTPLAN-v1.9.23.en.md) and [v1.9.22](TESTPLAN-v1.9.22.en.md) stay there. #1110, #1366, #1584 and #925 have no target version and are no blockers. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Library settings with tabs (#1773)

| Check | Result |
|---|---|
| Shelf → Library settings, without an open book: the tabs Library, AI, Connections, Connectors and Website can be clicked through, the last open tab stays after a reload | ⏳ |
| All former AI functions in the new place: who works for me, exceptions, costs, OpenHands, connection register, keys (marked “only on this device”), consent | ⏳ |
| Device settings: only Account, Appearance, App and device, Advanced, Error reports; AI, connections and connectors are gone, the cogwheel jumps correctly | ⏳ |
| An old jump (“Settings › AI”, return after saving a key) opens the matching tab of the library | ⏳ |
| Traffic-light dot and warning dot point to the right tab | ⏳ |

## 2. Website (#1766, #1768, #972)

| Check | Result |
|---|---|
| “Website” tab: change site repository, theme (tiles with preview), search and feedback, check the change package, comments in the file stay | ⏳ |
| An invalid site repository (e.g. `site`, `owner/name.git`) is rejected; a key value never appears, only “present” or “not present” | ⏳ |
| Last run of `site.yml` and the error pictures (key missing, repository missing, last run red) agree with the Actions tab | ⏳ |
| Book settings › “Website (book)”: `public.show`, `content`, `downloads`, `notices`, `license` and, per chapter and section, “show” or “hide”; only what you change is changed | ⏳ |
| Build the site: site title and shelf sorting (series, title, new) appear on the website; the 404 on the “Aufgeschrieben” page is confirmed or fixed | ⏳ |
| `python scripts/library.py site show` and `site set --site-repo owner/name` without `--write`: display is right, an invalid value is rejected | ⏳ |

## 3. Connectors in runs (#1716, with Peter's key)

| Check | Result |
|---|---|
| Connector with a limit and one assignment to Claude: a run sends `mcp_servers` along and shows the tool log, without a token | ⏳ |
| The same run with OpenAI | ⏳ |
| Limit 0, a tool that is not allowed or the main switch off: the run continues without tools, the view names the reason | ⏳ |
| Claude accepts the beta header `mcp-client-2025-11-20` together with `anthropic-version 2023-06-01` (open question from Q475) | ⏳ |
| No cloud start and no paid call without consent | ⏳ |

## 4. Series knowledge (#1627)

| Check | Result |
|---|---|
| A series with knowledge files in `series/<ser-id>/wissen/`: `python scripts/series_knowledge.py index --book buch/<short-title>` shows the outline without full text | ⏳ |
| Character conversation with series knowledge: statements name file and section; sections of later volumes stay locked (spoiler limit) | ⏳ |
| `check` reports a passage copied word for word from a third-party non-fiction book | ⏳ |

## 5. Conclusion

| Check | Result |
|---|---|
| Phone (<700 px): the tabs of the library settings and the “Website” tab | ⏳ |
| Documentation, glossary de and en, program version 1.9.25 on the website | ⏳ |

---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
