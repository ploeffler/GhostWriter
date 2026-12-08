# Test plan v1.8.10

Test status for the prepared, not yet published release 1.8.10. This plan grants no approval to merge or publish. [Deutsch](TESTPLAN-v1.8.10.md).

The automatic checks appear with their actual results in the release PR. The tables below are open manual follow-up checks, not claimed acceptances. Visual checks and real-book acceptance are recorded as open notes and do not block the preparation. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Technical reconciliation with the sources

| Change | Implementation and regression reviewed |
|---|---|
| Delegating over 100 books (#1025, Q143) | `apps/web/bevollmaechtigung-web.js`; `apps/web/tests/bevollmaechtigung-gross.test.cjs`: groups up to 100, serial owner run, pause, `Retry-After`, abort on account switch |
| Reading evidence completely (#1026, Q144) | `apps/web/tests/bevollmaechtigung-bestand.test.cjs`: all pages, “incomplete” on read error, “historical book branch” |
| Review shown as “invalid” (#1037, Q157) | `apps/web/tests/bevollmaechtigung-pruefung.test.cjs`: GraphQL first, states valid/invalid/cannot be checked |
| Images context (#1024, Q145) | `apps/web/bilder-web.js`; `apps/web/tests/bilder.test.cjs`: section from the index, anonymous diagnosis |
| Merging with draft and changed head (#1038, #1029, Q158) | `apps/shared/s02-dateien.js`, `s15-ki-laeufe.js`, `apps/web/ports-web.js`; `apps/web/tests/merge-entwurf.test.cjs`, `ports-web.test.cjs` |
| Note and keywords (#1030, Q159, Q160) | web app as above; `scripts/merge_notes.py`; `tests/test_merge_notes.py` |
| Update access errors (#1023, Q142) | `scripts/update_from_upstream.py`, `.github/workflows/update.yml`; `tests/test_update_zugang.py`, `tests/test_daily_summary.py` |

## 1. Web app: delegations

Check only in an explicitly provided test library.

| Check | Result |
|---|---|
| Select more than 100 books: the split is shown and confirmed beforehand, one issue per group | ⏳ |
| Direct owner run with a large selection: progress per book, abort on account switch names “x of n processed” | ⏳ |
| Evidence of a library with many pull requests: read completely, a read error shows “incomplete” | ⏳ |
| A valid review is recognized as valid; requests that cannot be checked stay open | ⏳ |

## 2. Web app: merging and images

| Check | Result |
|---|---|
| Draft package: notice and “mark as ready” button, then merging works | ⏳ |
| Change the package after confirmation: new changes are named, confirmation is required again | ⏳ |
| Merge with note and keywords: one comment on the package with `gw-merge-note`; repeating replaces it; the chat shows it when resuming | ⏳ |
| Images view of a section found through the index opens without error | ⏳ |

## 3. Update action

| Check | Result |
|---|---|
| Library with an expired or read-only token: exactly one collective issue, no pushes after the first access error; a run with a valid token closes it | ⏳ |

The changes were only checked with test runs and stubs, not on a device and in a real library. Automatic structure and regression tests do not replace these checks. Orders with milestone v1.8.11 and later are not part of this plan.

---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
