# Test plan v1.8.17

Test bed for the prepared release 1.8.17. This plan grants no release approval. [Deutsch](TESTPLAN-v1.8.17.md).

The automated checks and their results are in the release PR. The tables below are open manual re-checks, not claimed acceptances. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Comparison with the sources

| Change | Checked implementation and regression |
|---|---|
| Style values in the PDF (#1114, Q147) | `scripts/pdf_styles.py` (`apply`, `style_tex`), `scripts/build_edition.py` (format loop, `layout.tex`); `tests/test_pdf_styles.py` including a real XeLaTeX run |
| `pdf-gestaltung` plugin with two styles (#1114) | `ghostwriter-plugins` PR #16: `plugin.yml`, `styles/klassisch.yml`, `styles/modern.yml`; `plugins.py check` |
| Style choice in chat and web app (#1115, Q148) | `scripts/pdf_styles.py` (`catalog`, `selection`, `select`, `unselect`), `apps/web/pdfstil-web.js`, `apps/shared/s06-darstellung.js`; `tests/test_pdf_styles.py`, `apps/web/tests/pdfstil.test.cjs` |

## 1. Style in the PDF (⏳)

Check only in a library explicitly provided for testing.

1. `python3 scripts/pdf_styles.py <book> --list` shows `klassisch` and `modern`.
2. Choose `--style modern` and produce a proof: font, margins, header and page numbers follow the style.
3. Check the print PDF: a screen background does not appear there without a print variant.
4. Set your own value in `plugins/pdf-gestaltung/style.yml` (e.g. `values.font: sans`), change the style: the value stays.
5. `--off`: the choice is gone and values are inherited from library and series again.

## 2. Choice in the web app (⏳)

1. Project overview: the **PDF style** card shows the style and its origin.
2. Choose a style: the change lands as a change package (PR) in `plugins/pdf-gestaltung/style.yml`, not in `ghostwriter.yml`.
3. "Inherit again" removes only the pin; your own values stay in the file.
4. Switch the plugin off in the chat and reopen the view: a clear message instead of an empty list.

## 3. Open in the milestone

- Mini tier for weak phones (#1110): only after the trial run on a weak device.
- RSS stage 1 and 2 (#1028): planned for 1.8.18 and 1.8.19, not part of this release.

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
