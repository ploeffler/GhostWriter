# Test plan v1.8.16

Check plan for the prepared release 1.8.16. This plan grants no publication approval. [Deutsch](TESTPLAN-v1.8.16.md).

The automated checks are listed with their results in the release PR. The tables below are open manual re-checks, not claimed acceptances. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Technical cross-check with the sources

| Change | Checked implementation and regression |
|---|---|
| Saving a section merges non-overlapping changes (#932, Q195) | `apps/shared/s09-schreiben.js`, `apps/shared/s08-aktionen.js`; `apps/web/tests/speichern.test.cjs` |
| Block the model when the GPU buffer is small (#937, Q196) | `apps/web/modelle-web.js`, `apps/web/modelle.json`; `apps/web/tests/modelle.test.cjs` |
| Check the answer style before sending (#921, Q198) | `AGENTS.md`, `CLAUDE.md`, `scripts/assistant.py`, `apps/web/antworten-web.js`, skill `ghostwriter-kurz-und-klar`; `tests/test_assistant.py`, `tests/test_app_web.py` |

## 1. Saving a section (#932)

Check only in an explicitly provided test library.

| Check | State |
|---|---|
| Two places change the same section in different spots; saving merges both changes. | ⏳ |
| Two places change the same line; saving stops with a hint. | ⏳ |

## 2. Model in the browser (#937)

| Check | State |
|---|---|
| Device with a small GPU buffer (Samsung A52s): Qwen2.5 0.5B is not proposed, the reason names the buffer size. | ⏳ |
| Computer with a large buffer: Qwen2.5 0.5B stays downloadable. | ⏳ |
| Diagnostics show the buffer size (`maxBufferSize`). | ⏳ |

## 3. Answer style (#921)

| Check | State |
|---|---|
| In chat the answer follows “Short and clear”: result first, at most five points, one question. | ⏳ |
| Tool output and batch jobs appear as a result line, not as raw output. | ⏳ |

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
