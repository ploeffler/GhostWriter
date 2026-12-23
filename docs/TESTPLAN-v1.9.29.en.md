# Test plan v1.9.29

Test bench for release 1.9.29. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.29.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. The release runs after green checks without the manual acceptances (Peter's word of 18 Dec 2026); the open checks from [test plan v1.9.28](TESTPLAN-v1.9.28.en.md) remain open.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Chat buttons (#951)

| Check | Result |
|---|---|
| Book, chapter and section show no greyed-out chat buttons; switch “Show chat functions” on: they are back, greyed out with the reason; role locks unchanged | ⏳ |

## 2. Research through connectors (#1717)

| Check | Result |
|---|---|
| Research through a connection with a connector: hit as a pointer, evidence only as stored full text with the origin “connector”; a quote without a passage is rejected; GitHub action stays as the fallback | ⏳ |

## 3. Omnibus and family tree (#1579, #645, #1500)

| Check | Result |
|---|---|
| Omnibus with two books (e.g. YAWA): a correction in the source book shows up, a broken reference is reported | ⏳ |
| Sample book with parents, children, marriage and friendship: family tree and relationship network as SVG and figure, uncertain details dashed | ⏳ |

## 4. Back-matter plugins (#1825, #28, #29, #30)

| Check | Result |
|---|---|
| Index, Image credits and Author and works at the end of the book in PDF, EPUB and DOCX; index with page numbers in the PDF, links in the EPUB; existing books remain valid | ⏳ |

## 5. Labels and external AI dialogue (#1828, #794)

| Check | Result |
|---|---|
| Pull request with two models carries both `ki:` labels and the `ki-art:` label | ⏳ |
| Order and return of the external AI dialogue played through as an example | ⏳ |

## 6. Wrap-up

| Check | Result |
|---|---|
| Docs, user glossary de and en, program version 1.9.29 on the website | ⏳ |

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
