# Test plan v1.8.9

Test status for the prepared, not yet published release 1.8.9. This plan grants no approval to merge or publish. [Deutsch](TESTPLAN-v1.8.9.md).

The automatic checks appear with their actual results in the release PR. The tables below are open manual follow-up checks, not claimed acceptances. Visual checks and real-book acceptance are recorded as open notes and do not block the preparation. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Technical reconciliation with the sources

| Change | Implementation and regression reviewed |
|---|---|
| Several accounts (#964, Q117) | `apps/web/konten-web.js`, `snap-web.js`, `outbox-web.js`, `ports-web.js`; tests under `apps/web/tests/` with stubs: account list, switching, offline store and outbox per account, removing, legacy store |
| Switch to owner account (#964, Q118) | `apps/web/bevollmaechtigung-web.js`: button only when the owner account is stored |
| Delegations (#983, Q127; #1019, Q139) | `apps/web/bevollmaechtigung-web.js`; `apps/web/tests/`: repository name capitalization, existing `buch/` branches before “Bücherregal aktualisieren”, message names missing branches |
| Create and edit series (#951, Q119) | `apps/web/serie-bearbeiten-web.js`, widget `serie-bearbeiten`; tests: ID from title, duplicates, single-book repository |
| Series volumes (#951, Q120) | `apps/web/serie-baende-web.js`; tests: add, remove, reorder, a book in only one series |
| Series without confirmation (#997, Q124) | `scripts/assistant.py`, `settings_overview.py`, `schemas/assistant.schema.json`; `tests/test_assistant.py`, `tests/test_settings_overview.py` |
| Book license in the footer (#1001, Q141) | `scripts/build_site.py`; `tests/test_build_site.py` |
| `public.content: draft` (#1005, Q134) | `scripts/build_site.py`, schema, data model; `tests/test_build_site.py` |
| Emoji in the PDF (#926, Q130) | `scripts/build_edition.py` (`strip_pdf_emoji`); `tests/test_output_options.py` (`PdfEmojiTest`) |
| `site.yml` after deleting (#927, Q131) | `.github/workflows/library.yml`; `tests/test_workflow_triggers.py` |
| Docs check for plugins (#1018, Q140) | `scripts/check_docs.py`; `tests/test_check_docs.py` |

## 1. Web app: accounts

| Check | Result |
|---|---|
| Sign in with token A, add token B via “Konto hinzufügen”: both appear under “Konten auf diesem Gerät”, the header shows the active account, no token is visible | ⏳ |
| “Wechseln” without signing out: shelf and book load with the new account; the other account’s offline store and pending changes are kept | ⏳ |
| Save a change offline under A, switch to B: no upload and no display as B; switch back to A and upload | ⏳ |
| Switching during an upload is refused | ⏳ |
| “Entfernen” of the active and of an inactive account: token and offline store gone, pending changes stay | ⏳ |
| Device from an older version with an offline store: the store belongs to the first account, a second account does not see it | ⏳ |
| Delegations: “Zum Eigentümer-Konto wechseln” when the owner account is stored; no button without it | ⏳ |

## 2. Web app: series and delegations

Test only in an explicitly provided test library.

| Check | Result |
|---|---|
| “Neue Serie” creates `series/<ser-id>/series.yml` on the default branch in one commit; a duplicate title is refused; the conversion notice appears in a single-book repository | ⏳ |
| “Bearbeiten” changes title, subtitle, kind, description, ISSN; the ID stays | ⏳ |
| “Band hinzufügen” offers only books without a series; “Entfernen” leaves the book unchanged; “Reihenfolge speichern” changes only the order | ⏳ |
| A review with different capitalization of the repository name is recognized; a book branch is selectable before “Bücherregal aktualisieren”, missing branches are named | ⏳ |
| Chat: `Series without confirmation on` creates a series without the second confirmation, `… off` restores it | ⏳ |

## 3. Website, PDF and workflow

| Check | Result |
|---|---|
| `public.license` in the book: text in the footer of book page and reading page; shelf and search with the library license | ⏳ |
| `public.content: draft`: sections with text appear, unfinished ones with “Entwurf” (book page, table of contents, reading page); search finds them; downloads and editions unchanged; without it only finished sections | ⏳ |
| Delete a book branch of a test library: `library.yml` starts `site.yml`, the website appears without the book | ⏳ |
| PDF of a chapter with an emoji in the heading (e.g. 🌑): no empty box, notice reported; running text, EPUB and Word unchanged (real xelatex run) | ⏳ |
| Regenerate and check the website theme previews with a working browser (open since 1.8.8) | ⏳ |

Accounts, series and delegations were tested only with scripted runs and stubs, not on a device and in a real library; a real xelatex typesetting run was not available. Automatic structure and regression tests do not replace these checks. Orders with milestone v1.8.10 and later are not part of this plan.

---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
