# Test plan v1.8.15

Check stand for the prepared, not yet published release 1.8.15. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.8.15.md).

The automatic checks with their actual results are in the release PR. The tables below are open manual re-checks, not claimed acceptances. Visual checks and real book acceptances are kept as open notes and do not block the preparation. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Factual match with the sources

| Change | Checked implementation and regression |
|---|---|
| Book forms in the web app (#1060, Q179) | `apps/web/projekt-einstellungen-web.js`, `apps/web/ports-web.js`, `apps/shared/s06-darstellung.js`, `apps/shared/s09-schreiben.js`; `apps/web/tests/projekt-formulare.test.cjs` |
| Subsections on the wide section page (#1086, Q180) | `apps/web/abschnitt-breit-web.js`, `apps/web/web.css`; `apps/web/tests/unterabschnitte.test.cjs` |
| Series in the breadcrumb (#1064, Q190) | `apps/shared/s18-ereignisse.js`, `scripts/build_site.py`; `apps/web/tests/pfadleiste.test.cjs`, `tests/test_build_site.py` |
| Findings of removed sections (#1053, Q191) | `scripts/hinweise.py`; `tests/test_hinweise.py` |
| `collect --merge` without repetition (#1071, Q193) | `scripts/hinweise.py`, `schemas/notes-review.schema.json`; `tests/test_hinweise.py` |
| Declarative PDF styles, stage 1 (#1027, Q146) | `scripts/pdf_styles.py`, `scripts/build_edition.py`, `scripts/plugins.py`, `scripts/settings_overview.py`, `schemas/pdf-style.schema.json`; `tests/test_pdf_styles.py` |
| Feature overview and web app entry (#1066) | `website/was-ghostwriter-kann.html`, `website/index.html`, `README.md`; `tests/test_check_docs.py` |
| Checking version notes (#1068) | `scripts/check_docs.py`, `tests/test_check_docs.py` |

## 1. Web app: book forms

Check only in a library provided expressly for testing.

| Check | Result |
|---|---|
| Open the AI statement, take minimum statement and addendum from a completed run, save: only changed fields in `ghostwriter.yml`, comments stay | ⏳ |
| Switch mode or services: the addendum is cleared and must be confirmed again | ⏳ |
| Loosen a ground rule: second click and personal approval record, otherwise nothing is saved | ⏳ |
| Change analysis settings (including LanguageTool), existing automatic analysis kinds stay | ⏳ |
| Edit AI services: exact model names, secret names, roles; an empty price field keeps the existing price | ⏳ |

## 2. Web app: subsections

| Check | Result |
|---|---|
| Subsections of a section appear on the wide section page and can be expanded | ⏳ |
| Inserting creates the subsection at the chosen place; order and numbering match afterwards | ⏳ |
| Inserting on a narrow screen: fallback without error message | ⏳ |

## 3. Breadcrumb with series

| Check | Result |
|---|---|
| Web app and public website show the series above the book for a book of a series | ⏳ |
| Book without series: breadcrumb as before, no empty entry | ⏳ |

## 4. Findings of removed sections

| Check | Result |
|---|---|
| Remove or merge a section, collect findings: old findings appear as “removed or merged (historic)” and not as text work | ⏳ |
| Reports and earlier decisions stay unchanged; the book check stays green | ⏳ |
| A second run of `collect --merge` does not append merged findings again | ⏳ |

## 5. PDF styles, stage 1

| Check | Result |
|---|---|
| Create an own style per `schemas/pdf-style.schema.json`, build an edition: font, spacing and footer apply | ⏳ |
| Unsafe or missing footer values are rejected and reported | ⏳ |
| The settings overview and plugin notes name the new fields | ⏳ |

## 6. Website and docs

| Check | Result |
|---|---|
| “What GhostWriter can do” in both languages: eight areas, screenshots, links | ⏳ |
| Home page, README and getting-started page point to the web app as a second entry point | ⏳ |
| Roadmap shows 1.8.15 under “released”, 1.8.16 as the next step | ⏳ |

The web app changes were checked only with test runs, stubs and browser tests with test data, not on a device and in a real library. A real typesetting and website run with the new PDF styles is pending. Still open in the milestone: #1070 (repository settings, admin step) and #1073 (reader feedback from the printed book, part A).

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
