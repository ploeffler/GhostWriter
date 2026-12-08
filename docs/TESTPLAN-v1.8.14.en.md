# Test plan v1.8.14

Test status for the prepared, not yet published release 1.8.14. This plan grants no approval to merge or publish. [Deutsch](TESTPLAN-v1.8.14.md).

The automatic checks appear with their actual results in the release PR. The tables below are open manual follow-up checks, not claimed acceptances. Visual checks and real-book acceptance are recorded as open notes and do not block the preparation. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Technical reconciliation with the sources

| Change | Implementation and regression reviewed |
|---|---|
| Characters in the section view (#1049, Q159) | `apps/shared/s05-daten-vorlagen.js`, `apps/shared/s09-schreiben.js`, `apps/web/abschnitt-breit-web.js`; `apps/web/tests/figuren-abschnitt.test.cjs` |
| Collapsible tab column, draggable column widths (#1050, Q176) | `apps/web/abschnitt-breit-web.js`, `apps/web/web.css`; `apps/web/tests/abschnitt-breit-flow.html` |
| Full backup and update in the settings (#1056, Q177) | `apps/web/einstellungen-web.js`, `apps/web/runs-web.js`; `apps/web/tests/runs.test.cjs` |
| Book settings and output options (#1059, Q175) | `apps/web/projekt-einstellungen-web.js`; `apps/web/tests/projekt-einstellungen.test.cjs` |
| Faster delegating, book tree by series (#1055, #1058, Q174) | `apps/web/bevollmaechtigung-web.js`; `apps/web/tests/bevollmaechtigung-schnell.test.cjs` |

## 1. Web app: section page

Check only in an explicitly provided test library.

| Check | Result |
|---|---|
| Show the characters of a section, change the selection and save (`characters:` in the section header); the button next to a character opens the character page | ⏳ |
| Collapse and reopen the tab column; the state survives a reload | ⏳ |
| Change column widths with the mouse, arrow keys and double-click (limits 160–360 and 260–520 px) | ⏳ |

## 2. Web app: settings and delegating

| Check | Result |
|---|---|
| “Repository” group in the settings: start full backup and “Update GhostWriter”; “Output and runs” points there | ⏳ |
| Open, change and save book settings and output options: only changed fields in `ghostwriter.yml`, comments stay, back-cover texts in `cover/rueckseite.md` | ⏳ |
| Delegating for many books: write reviews first, then check together; book tree by series with folder checkmarks and filter | ⏳ |

The changes were checked only with test runs, stubs and browser tests with test data, not on a device and in a real library. Hands-on checking of the book settings in a real book is still pending. The other eight `project.*` actions target version 1.8.15. Known: the optional browser test `editor-flow.html` is red because of #1048, independent of this release.

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
