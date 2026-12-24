# Test plan v1.9.31

Test bench for release 1.9.31. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.31.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. The tests simulate the AI services; a run with your own key belongs to the manual checks. The release runs after green checks without the manual acceptances (Peter's word of 18 Dec 2026); the open checks from [test plan v1.9.30](TESTPLAN-v1.9.30.en.md) remain open.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Text marker (#1872)

| Check | Result |
|---|---|
| Mark text, “Rephrase” and “Check” with a single service: suggestion in the editor without a GitHub action; applied only by click | ⏳ |
| “Research” without a service with web search: reason named, “Queue via GitHub” as its own click; submitted job found again after reload | ⏳ |

## 2. Actions without AI (#1873)

| Check | Result |
|---|---|
| Add an image, change its position, place it in the text; bring in material (part A); image approval is known to be missing (#1894) | ⏳ |
| “Checkouts” view, ending and checking in, map of places, new edition through the “Without chat” card (part B) | ⏳ |
| Create and adopt a variant, approve and revoke an omnibus, change a chapter goal, add sections (part C) | ⏳ |

## 3. Notes and workflow (#1035)

| Check | Result |
|---|---|
| Note with a changed passage: suggestion with the finding, “Done” enters it as a note; unchanged passage without a suggestion | ⏳ |

## 4. Conversation view and series knowledge (#431, #1624)

| Check | Result |
|---|---|
| Conversation view in Claude and text alternative elsewhere: history, profile picture, nothing pre-ticked, taking over only after permission | ⏳ |
| Set `series_knowledge` on a character, conversation with `--figure`: blocked sections are not loaded and not named | ⏳ |

## 5. Wrap-up

| Check | Result |
|---|---|
| Docs, operating glossary de and en, program version 1.9.31 on the website | ⏳ |

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
