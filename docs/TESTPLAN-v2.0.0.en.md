# Test plan v2.0.0

Test bench for release 2.0.0. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v2.0.0.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. The tests simulate the AI services; a run with your own key belongs to the manual checks. The release runs after green checks without the manual acceptances (Peter's word of 18 Dec 2026); the open checks from [test plan v1.9.31](TESTPLAN-v1.9.31.en.md) and earlier ones stay open. The steps for heartbeat, offline devices, the A52s and the chat clients, with record fields, are in the [manual protocols 2.0.0](abnahme-2.0.md) (German).

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Image approval (#1894)

| Check | Result |
|---|---|
| Approve and take back an image in the web app: status in the image file and entry in the approval log match the chat | ⏳ |

## 2. Actions in the web app (#1873)

| Check | Result |
|---|---|
| Build an anecdote into a section and apply an analysis result: a change package appears only after a click | ⏳ |
| Answer and skip assistant questions in the book start, glossary suggestion, image brief | ⏳ |
| `figurenbild.change` honestly says the change is made in the chat | ⏳ |

## 3. Character conversation (#431, #1624)

| Check | Result |
|---|---|
| Conversation in the web app: choose character and passage, take over the yield only by click, save as a change package, spoiler limit stays | ⏳ |
| Save “limit knowledge” in the control card and check it in the next conversation | ⏳ |
| Conversation view in Claude, ChatGPT, Codex and Open WebUI (protocol 4 in `abnahme-2.0.md`) | ⏳ |

## 4. Omnibus and workflow (#1579, #1035)

| Check | Result |
|---|---|
| Switch on the plugin `sammelband` in the library settings, see it on the bookshelf, build an edition with `source: edition` | ⏳ |
| Re-check group in the chapter: “Note for the chat” only fills the list, nothing is closed without a click | ⏳ |

## 5. Manual protocols (#1545, #1358, #1110, #1366)

| Check | Result |
|---|---|
| Sandbox heartbeat (protocol 1) | ⏳ |
| Offline work on real devices (protocol 2) | ⏳ |
| Measurement on the Samsung A52s (protocol 3) | ⏳ |

## 6. Wrap-up

| Check | Result |
|---|---|
| Docs, operating glossary de and en, program version 2.0.0 on the website | ⏳ |

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
