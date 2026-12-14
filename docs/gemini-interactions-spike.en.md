# Gemini Interactions API for research: spike report

**Status:** 14 Dec 2026 · **State:** report, nothing changed · **Basis:** #617, #529, #554, #596

## Question and result

Should research (`scripts/research.py`, Gemini with Google Search) move from
`generateContent` to the Interactions API?

**Not for now.** `generateContent` remains fully supported. The Interactions API
has been generally available since June 2026 and is recommended for new
projects, but it offers no functional gain for our single research request that
would justify the change now. Its concrete advantage is that sources hang
directly on the text and the search steps are visible.

**Triggers for the move:** Google deprecates `generateContent`, or we need
server-side conversation history, background execution or the Deep Research
agent. Then the change stays limited to `call_google`.

## Status and stability

- Interactions API: Generally Available (GA) since June 2026, described by
  Google as the recommended interface for new projects.
- `generateContent`: called "legacy" by Google but still fully supported; no
  shutdown is named.
- Our research model `gemini-3.8-flash` is in the list of supported models.
- Not yet available: Batch API, automatic function calling (Python) and explicit
  caching. We use none of them.

## Request and response

Same host and key as today, new path:

```bash
curl -X POST "https://generativelanguage.googleapis.com/v1beta/interactions" \
  -H "Content-Type: application/json" \
  -H "x-goog-api-key: $GEMINI_API_KEY" \
  -d '{
    "model": "gemini-3.8-flash",
    "input": "…",
    "system_instruction": "…",
    "tools": [{"type": "google_search"}],
    "store": false
  }'
```

The response is an `Interaction` with `steps`:

- `google_search_call` – the search query,
- `google_search_result` – the material found,
- `model_output` – the text, with `annotations` per text part (`title`, `uri`,
  `start_index`, `end_index`).

So sources hang directly on the text and the search is visible. Today
`generateContent` returns the sources separately as `groundingChunks` and
`groundingSupports` with character positions; `research.py` already resolves the
`vertexaisearch…` redirects.

`store` defaults to `true`. Paid projects store for 55 days, free projects for
1 day. `store: false` avoids storage but excludes `previous_interaction_id` and
`background`. For a single research call, `store: false` would be the right
choice.

## Comparison for our research

| | today `generateContent` | Interactions API |
|---|---|---|
| Endpoint | `/v1beta/models/{model}:generateContent` | `/v1beta/interactions` |
| Input | `contents` + `systemInstruction` | `input` + `system_instruction` |
| Search | `tools: [{"google_search": {}}]` | `tools: [{"type": "google_search"}]` |
| Response | `candidates[].content.parts[]` | `steps[]`, including `model_output` |
| Sources | `groundingMetadata.groundingChunks` + `groundingSupports` | `annotations` on the text, plus `google_search_result` |
| Searches | `webSearchQueries` | `google_search_call` steps |
| Usage | `usageMetadata.promptTokenCount` / `candidatesTokenCount` | `usage.total_input_tokens` / `total_output_tokens` |
| History | sent by us | optionally server-side via `previous_interaction_id` |
| Background | no | `background=true` |
| Maturity | legacy, fully supported | GA since June 2026, recommended |

## Cost

The pricing page names no separate surcharge for the Interactions API; model and
search prices apply. For `gemini-3.8-flash` (read 14 Dec 2026):

- Input 0.75 USD per 1M tokens through 31 Dec 2026, then 1.50 USD.
- Output 3.75 USD per 1M tokens through 31 Dec 2026, then 7.50 USD.
- Grounding with Google Search: 5,000 free search requests per month (shared
  across Gemini 3 and newer), then 14 USD per 1,000 requests, daily cap 1,500
  requests. On the free tier, grounding is not available for 3.8 Flash.

The prices are not yet in `providers.yml`; Google entries are deliberately
missing there because the pricing page was unreachable during the earlier check.
That is a separate task, not part of this spike.

## Impact on the code

- `scripts/research.py`, `call_google`: only this function would be affected.
  Endpoint, request shape, response parsing and source source change; `CALLS`,
  the queue and the run files stay the same.
- `providers.yml`: model `gemini-3.8-flash` stays; host
  `generativelanguage.googleapis.com` stays. No new network access needed.
- Queue: unchanged; the return value (text, sources, tokens, searches, request
  ID) keeps the same shape.
- Sources: the annotations name only the passages actually cited. The previous
  list from `groundingChunks` may be longer. That must be checked with a real key
  before we switch.

## Not checked

- No call with a real key (no `GEMINI_API_KEY` in this environment). The
  statements come from the documentation, not from a test.
- Not checked: behaviour with rate limits, errors, long answers and several
  search steps; actual number and quality of sources.
- Not checked: cost and rights of the Deep Research agent
  (`deep-research-preview-04-2026`). It is a separate agent, not a replacement
  for our one search request, and remains a later option.

## Sources

- [Interactions API](https://ai.google.dev/gemini-api/docs/interactions) – GA,
  behaviour, storage, limits (read 14 Dec 2026).
- [Migrating to Interactions](https://ai.google.dev/gemini-api/docs/migrate-to-interactions)
  – request, response, Google Search, annotations (read 14 Dec 2026).
- [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) – 3.8 Flash and
  grounding (read 14 Dec 2026).
- [#617](https://github.com/ploeffler/GhostWriter/issues/617),
  [#529](https://github.com/ploeffler/GhostWriter/issues/529),
  [#554](https://github.com/ploeffler/GhostWriter/issues/554),
  [#596](https://github.com/ploeffler/GhostWriter/issues/596).

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
