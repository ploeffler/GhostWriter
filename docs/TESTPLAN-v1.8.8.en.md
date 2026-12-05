# Test plan v1.8.8

Check record for prepared, unpublished release 1.8.8. This plan grants no merge or publication approval. The main release PR and UI/skills source-version PRs remain open; no tags and no website publication. [Deutsch](TESTPLAN-v1.8.8.md).

Actual automated results belong in the release PR and release report. The tables below are open manual follow-ups, not claimed acceptance. Visual checks and checks in real books remain open notes and do not block this preparation. Earlier test plans remain unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Source review

| Change | Implementation and regression reviewed |
|---|---|
| Merging/finalizing (#994, Q112) | `apps/shared/s15-ki-laeufe.js`, `s10-freigaben.js`; `apps/web/tests/merge-head.test.cjs`: full head, changed state rejected |
| Unreadable section (#993, Q113) | `apps/shared/s14-rueckgabe.js`; `apps/web/tests/review-missing.test.cjs`: unreadable section blocked, readable sections still checked |
| Website series (#995, Q114) | `scripts/build_site.py`, `templates/site/style.css`; `tests/test_build_site.py`: short title, compact list and mixed covers |
| Account-bound outbox (#964, Q116) | `apps/web/outbox-web.js`, `ports-web.js`, `boot-web.js`, `konflikt-web.js`; `apps/web/tests/outbox.test.cjs`, `ports-web.test.cjs` and `outbox-account.test.cjs`: own account, legacy entries, account change and local preview |
| Check reports (#984, Q108) | `apps/shared/s01-kern.js`, `s07-laden.js`; `apps/web/tests/checks-sortierung.test.cjs`: real YAML, date/time/list position, first five/all, date and history |
| Delegation requests (#924, Q89) | `apps/web/bevollmaechtigung-web.js`; `apps/web/tests/bevollmaechtigung-anfragen.test.cjs`: personal requests, confirmation, changed request and partial failures |
| Chapter README (#947, PR 1002) | `scripts/sections.py` (`renumber`), `tests/test_sections.py`: replace only the section table and preserve subsequent text |
| RIS results (#957, PR 1003) | `scripts/search_ris.py` (`_text`), `tests/test_search_ris.py`: `<br>` becomes a space, other tags removed; no new live-source verification |
| Website working branches (#1000, PR 1004) | `scripts/build_site.py` (`library.books` with manifest), `tests/test_build_site.py`: exclude working branches, identify branches in slug conflicts |

## 1. Web app: merging and notes review

| Check | Result |
|---|---|
| Confirm a clean change package with a shortened displayed identifier in a test library: no GitHub 422 error; request new confirmation if the head changed meanwhile | ⏳ |
| Finalizing with a shortened display uses the full current commit; existing approval boundaries and personal confirmation remain | ⏳ |
| “Umsetzen prüfen” (check implementation) for an unreadable section file: clear blocking reason, no crash or automatic text change; check again after reloading | ⏳ |

## 2. Accounts and check reports

| Check | Result |
|---|---|
| Save offline under account A, sign out and into B: neither upload nor local overlay as B; switch back to A to upload | ⏳ |
| Entry from an older app without an account identifier: check the active account before its first successful upload; new entries with unknown accounts remain protected | ⏳ |
| Changing account during upload stops the operation; sign-out confirmation explains which changes remain on the device | ⏳ |
| Report card: mixed quoted/unquoted YAML dates, matching dates/times, missing time; newest first, visible dates, same order in first five and all entries | ⏳ |

An account list with switching without sign-out and separate offline stores per account are not part of 1.8.8.

## 3. Personal delegation requests

Use only an explicitly provided test library; never submit personal reviews for real books without instruction.

| Check | Result |
|---|---|
| A personal editor with write access requests authority for selected books; the issue contains identifiers only, no book text and no approval authority yet | ⏳ |
| The owner uses the account/books and confirms authorization personally; only then personal reviews and checked result references | ⏳ |
| A fully valid unchanged request is commented/closed; a subset, changed request, missing Issues access or account change leaves it open or stops safely | ⏳ |
| Withdraw evidence while the result comment is read or written: the request stays open; a comment already written may remain (follow-up PR #1013) | ⏳ |

## 4. Public website and further fixes

| Check | Result |
|---|---|
| Series without covers: readable short titles and compact volume list; mixed series retain images and replacement cards | ⏳ |
| Closed/open at desktop and mobile widths, light/dark: stable tile width and no disruptive overflow | ⏳ |
| Regenerate and check preview images for neutral, klassisch, revier, modern and nacht using a working browser | ⏳ |
| Reordering sections preserves a custom note after the section table in the chapter README | ⏳ |
| A live RIS result contains no visible HTML breaks/tags; verify source content and licence separately | ⏳ |
| A test-library website with a working branch counts its book once; duplicate short titles identify the actual branches | ⏳ |

The local browser environment could not reliably load even a minimal page for Q114. Existing theme images were therefore retained; no new images or successful visual/geometry checks are claimed. No real book library was changed or accepted during this preparation. Automated structure/regression tests do not replace these checks.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
