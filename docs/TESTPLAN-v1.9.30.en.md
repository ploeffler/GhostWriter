# Test plan v1.9.30

Test bench for release 1.9.30. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.30.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. The tests simulate the AI services; a run with your own key belongs to the manual checks. The release runs after green checks without the manual acceptances (Peter's word of 18 Dec 2026); the open checks from [test plan v1.9.29](TESTPLAN-v1.9.29.en.md) remain open.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Key lookup and analysis (#1868, #1869)

| Check | Result |
|---|---|
| Enter keys for Claude, OpenAI and Google in the settings: “Right now” shows the service as ready; deleting removes it everywhere | ⏳ |
| “Start analysis” with only Claude set up: no request, plain text names the reason; unchanged with OpenHands | ⏳ |

## 2. Instant paths, chat and chapters (#1870)

| Check | Result |
|---|---|
| AI draft, research without internet, suggest characters and the follow-up question of the note review with a direct service up to the suggestion | ⏳ |
| Section chat and character conversation with a direct service; without a service the app names the reason and the way | ⏳ |
| Description and blurb without an OpenHands key; chapter revision delivers suggestions and writes only after “Apply” | ⏳ |

## 3. Direct checks (#1871)

| Check | Result |
|---|---|
| Structural review, final proofreading, book memory, quality check and language review per section and chapter: report, check entry, manuscript unchanged | ⏳ |
| Contradictions state the limit; the fact check starts the research through GitHub | ⏳ |

## 4. Library-wide plugins (#1579, stage 1)

| Check | Result |
|---|---|
| `plugins: {sammelband: {enabled: true}}` in a library’s `assistant.yml`; `python3 scripts/plugins.py library` shows “enabled”, “faulty” if the core version is too old | ⏳ |

## 5. Wrap-up

| Check | Result |
|---|---|
| Docs, operating glossary de and en, program version 1.9.30 on the website | ⏳ |

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
