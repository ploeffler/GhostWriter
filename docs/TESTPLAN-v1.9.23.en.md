# Test plan v1.9.23

Test bench for release 1.9.23. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.23.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. OpenAI, Google and own servers are tested with simulated answers only; real runs are done by Peter with his own key and a daily limit. The release runs after green checks without the manual acceptance (Peter's word of 18.12.2026); the open checks from [test plan v1.9.22](TESTPLAN-v1.9.22.en.md) stay there. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Terms and connection list

| Check | Result |
|---|---|
| #1708: tabs and messages say “connection”; “executor” only in the “advanced” display | ⏳ |
| #1709: open an existing library: settings unchanged, former main access at position 1, nothing is written | ⏳ |
| #1709: add two OpenAI-compatible connections, reorder them, delete one, save | ⏳ |
| #1710: overview in the AI tab: without key “not set up”, wrong key “error” in plain words, valid key “ok”; “Check all” | ⏳ |

## 2. New executors (with Peter's key)

| Check | Result |
|---|---|
| #1712: OpenAI: free “Check”, one chat run with a daily limit | ⏳ |
| #1713: Google Gemini: free “Check”, one chat run with a daily limit | ⏳ |
| #1714: own server (Ollama or Open WebUI): “Check”, one run; a wrong address names the cause in plain words | ⏳ |

## 3. Limits and fallback

| Check | Result |
|---|---|
| #1711: a paid connection without a limit does not start and names the way (Settings › AI); this includes OpenHands | ⏳ |
| #1711: limit reached → the run goes to the next position, the message names the connection that took over | ⏳ |
| #1711: the overview shows “usage today” and is back to zero the next day | ⏳ |

## 4. Site repository and wrap-up

| Check | Result |
|---|---|
| #925: website run with site repository: Pages note, fetch of the published page, no links into the private repository (account) | ⏳ |
| Phone (<700 px): AI tab with overview and connection list | ⏳ |
| Docs, user glossary de and en, program version 1.9.23 on the website | ⏳ |


---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
