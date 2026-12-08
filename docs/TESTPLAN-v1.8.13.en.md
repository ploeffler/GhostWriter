# Test plan v1.8.13

Test status for the prepared, not yet published release 1.8.13 (combined release of the steps 1.8.12 and 1.8.13). This plan grants no approval to merge or publish. [Deutsch](TESTPLAN-v1.8.13.md).

The automatic checks appear with their actual results in the release PR. The tables below are open manual follow-up checks, not claimed acceptances. Visual checks and real-book acceptance are recorded as open notes and do not block the preparation. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Technical reconciliation with the sources

| Change | Implementation and regression reviewed |
|---|---|
| Insert and edit blocks (#792, Q162, Q163) | `apps/web/baustein-web.js`; `apps/web/tests/baustein.test.cjs` |
| Wide section page, neighbouring paragraphs (#756, Q90, Q91) | `apps/web/abschnitt-breit-web.js`; `apps/web/tests/abschnitt-breit.test.cjs` (block order against the shipped UI runtime, 1100/1400/1600 px) |
| Marking and setting markers (#756, Q92) | `apps/web/markieren-web.js`; `apps/web/tests/markieren.test.cjs` |
| Notes list per section, format and reading (#1031, Q165) | `schemas/section-notes.schema.json`, `scripts/section_notes.py`; `tests/test_section_notes.py` |
| Notes list in the web app (#1031, Q166) | `apps/web/hinweise-web.js`; `apps/web/tests/hinweise.test.cjs` (against the schema and `section_notes.resolve`) |
| Reminder queue, format and re-entry (#1032, Q168) | `scripts/erinnerungen.py`; `tests/test_erinnerungen.py` |
| “Remember for later” in the web app (#1032, Q167) | `apps/web/merkliste-web.js`; `apps/web/tests/merkliste.test.cjs` (line format byte-identical to `erinnerungen.py`) |

## 1. Web app: blocks and wide section page

Check only in an explicitly provided test library.

| Check | Result |
|---|---|
| Insert a block and edit it again (plugin with `kind: blocks` enabled); placeholder card instead of a preview | ⏳ |
| From 1400 px three columns (sections, text, tabs); below that and on the phone single-column as before; “Text only” hides the side columns | ⏳ |
| Neighbouring paragraphs and the jump from a marker or note to the passage | ⏳ |

## 2. Web app: marking, remarks, reminder list

| Check | Result |
|---|---|
| Set a marker and a remark on a passage; changed text: the passage is shown as changed or lost, never silently re-anchored | ⏳ |
| Create a remark offline, upload later; two devices without duplicates by identifier | ⏳ |
| “Remember for later”: exactly one issue “Merkliste / Wiedereinstieg”; a token without the “Issues” permission gives a message instead of a silent failure | ⏳ |

## 3. Chat: re-entry

| Check | Result |
|---|---|
| Re-entry shows the open notes of the section and the reminder list (by library, book, section); without read access “unchecked” | ⏳ |

The changes were checked only with test runs, stubs and browser tests on test data, not on a device and in a real library. Automatic structure and regression tests do not replace these checks. Known: the optional browser test `editor-flow.html` already fails on `main`.

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
