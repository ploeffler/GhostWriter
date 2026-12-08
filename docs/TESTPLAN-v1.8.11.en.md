# Test plan v1.8.11

Test status for the prepared, not yet published release 1.8.11. This plan grants no approval to merge or publish. [Deutsch](TESTPLAN-v1.8.11.md).

The automatic checks appear with their actual results in the release PR. The tables below are open manual follow-up checks, not claimed acceptances. Visual checks and real-book acceptance are recorded as open notes and do not block the preparation. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Technical reconciliation with the sources

| Change | Implementation and regression reviewed |
|---|---|
| Create and save front and back matter (#951, Q121) | `apps/web/matter-bearbeiten-web.js`; `apps/web/tests/matter-bearbeiten.test.cjs` (result compared with `scripts/matter.py add`) |
| Glossary in the browser (#951, Q122) | `apps/web/matter-glossar-web.js`; `apps/web/tests/matter-glossar.test.cjs`, `matter.test.cjs` |
| Edit the omnibus (#951, Q123) | `apps/web/serie-sammelband-web.js`; `apps/web/tests/serie-sammelband.test.cjs` |
| Hide locked models (#944, Q128) | `apps/web/modelle-web.js`; `apps/web/tests/modelle.test.cjs` |
| Chapter subtitle (#911, Q129) | `schemas/ghostwriter.schema.json`, `scripts/assemble.py`, `scripts/build_site.py` and related tests |
| Section text font size (#998, Q132) | `typesetting.section_font_size`, `section_bold`; typesetting tests PDF, DOCX, EPUB |
| Series subtitle in the website template (#1015, Q133) | `templates/site/series-tile.html`, `scripts/build_site.py`; website tests |
| Visibility per chapter and section (#1005, Q135) | `public` on chapters and sections; website and search tests |

## 1. Web app: front and back matter, glossary, omnibus

Check only in an explicitly provided test library.

| Check | Result |
|---|---|
| Create and save a part: file in `matter/`, entry in `front_matter`/`back_matter`, title change in the same commit, `approvals` untouched | ⏳ |
| Glossary: change a term, take it from the series, apply it to the series (series default branch) | ⏳ |
| Edit the omnibus: volumes, parts, ISBN; a change resets the approval | ⏳ |
| “Model in the browser” on a phone: locked models hidden, note line and toggle | ⏳ |

## 2. Typesetting and website

| Check | Result |
|---|---|
| Chapter subtitle appears in typesetting (PDF, EPUB, DOCX) and on the website | ⏳ |
| Larger and bold section text in PDF, DOCX and EPUB | ⏳ |
| Series tile with and without subtitle; own template takes precedence | ⏳ |
| `public: false` on a chapter or section hides it, `public: true` shows it as a draft; search follows | ⏳ |

The changes were only checked with test runs and stubs, not on a device and in a real library. Automatic structure and regression tests do not replace these checks. Orders with milestone v1.8.12 and later are not part of this plan.

---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
