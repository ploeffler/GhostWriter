# Test plan v1.9.28

Test bench for release 1.9.28. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.28.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. The release runs after green checks without the manual acceptances (Peter's word of 18 Dec 2026); the open checks from [test plan v1.9.27](TESTPLAN-v1.9.27.en.md), [v1.9.26](TESTPLAN-v1.9.26.en.md), [v1.9.25](TESTPLAN-v1.9.25.en.md), [v1.9.24](TESTPLAN-v1.9.24.en.md) and [v1.9.23](TESTPLAN-v1.9.23.en.md) stay there. #1110, #1366, #1584 and #925 have no target version and are not blockers. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. AI connections (#1815, #1822)

| Check | Result |
|---|---|
| Two enabled connections with a limit: the overview shows “on” and the limit, “Settings” leads to the connection, the header names the selected connection; the old card under “Advanced” is gone | ⏳ |
| Run without a pair of connection and model: a notice with the way to Settings › AI before the start, no error report; with a pair unchanged | ⏳ |

## 2. Reports and checks (#1817, #1818, #1035)

| Check | Result |
|---|---|
| Real report with a table (Portolan `strukturlektorat-kapitel-5`) on phone (360 px) and desktop: table with header row, scrollable sideways on the phone; reading view and character chat unchanged | ⏳ |
| Chapter and section show the “Checks” accordion with the same buttons as the book; open/closed is remembered; change text, open a report and go back: the text stays | ⏳ |
| Project overview shows action needed and open notes like the text version | ⏳ |

## 3. Known repositories (#1816)

| Check | Result |
|---|---|
| Sign out and sign in with the same account: the list is back; another account does not see it; “Remove” in the account list clears it | ⏳ |

## 4. Labelling and applying changes (#1828, #1030)

| Check | Result |
|---|---|
| Correction and rewrite in chat and web app: the commit names `KI:` and `KI-Art:`; manual change `KI: keine`; older books pass `validate` | ⏳ |
| Apply with remark and keywords: readable on the package, the chat reads them correctly; without entries as before | ⏳ |

## 5. Image model (#1363)

| Check | Result |
|---|---|
| Image run with Google and your own key uses `gemini-3.1-flash-lite-image` | ⏳ |

## 6. Conclusion

| Check | Result |
|---|---|
| Docs, glossary de and en, program version 1.9.28 on the website | ⏳ |

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
