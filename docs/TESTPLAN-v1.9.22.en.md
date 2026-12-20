# Test plan v1.9.22

Test stand for release 1.9.22. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.22.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. What only works with Peter's account (sandbox starts) counts as “not checked live” until confirmed on the account. The release runs after green checks without the manual acceptances (Peter's word of 18 Dec 2026); the open checks of [test plan v1.9.21](TESTPLAN-v1.9.21.en.md) stay there. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Header and sandbox

| Check | Result |
|---|---|
| #1492: long levels in the breadcrumb are shortened, the tooltip shows the full path | ⏳ |
| #1493: red and yellow of the status lamps are clearly visible in light and dark | ⏳ |
| #1487: grey lamp names the next step; at start it shows the sandbox state, warm-up updates it (account) | ⏳ |
| #1677: opening a book does not create a sandbox (account) | ⏳ |
| #1509: warning before the sandbox is full, cleanup when returning to the tab, shared conversation folder (account) | ⏳ |

## 2. AI and site repository

| Check | Result |
|---|---|
| #1584: Claude without a key or book states the missing prerequisite in plain words | ⏳ |
| #1586: character view without an open book does not abort | ⏳ |
| #925: card “Seiten-Repo einrichten” in the settings (account) | ⏳ |

## 3. Phone and wrap-up

| Check | Result |
|---|---|
| Phone (<700 px): header with lamp and breadcrumb | ⏳ |
| Docs, glossary de and en, program version 1.9.22 on the website | ⏳ |


---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
