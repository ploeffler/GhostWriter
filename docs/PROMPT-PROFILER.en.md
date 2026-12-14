# Prompt profiler: inventory and stage 1

Reference: [issue #204](https://github.com/ploeffler/GhostWriter/issues/204).
Status: 14 December 2026. Read-only inventory; no additional platform support is
promised and there is no prompt compiler. German version:
[PROMPT-PROFILER.md](PROMPT-PROFILER.md).

## Existing model paths and prompt parts

| Path | Assembly and order | Visibility and measurement |
|---|---|---|
| Background analyses, `scripts/analyze.py`, `run`/`call_llm` | Per-kind system constant from `KINDS`, then user text with block ID, manuscript and known character context; merge runs use their own system constant and checked results | OpenAI Chat Completions: system/user in messages; Anthropic Messages: separate system, then user. The provider reports input/output tokens. The optional profiler captures cache tokens from the response; the return value of `call_llm` stays unchanged. Project prices yield estimated costs. |
| Import outline, `scripts/import_book.py`, `outline` | `OUTLINE_SYSTEM`, then `outline_prompt`: numbered manuscript paragraphs | Uses the same `analyze.call_llm`; no separate provider implementation. |
| Open WebUI pipe, `integrations/openwebui/ghostwriter_direct.py`, `pipe`/`_forward` | Existing history; start instructions at the beginning if not already present; current book context and behaviour rules immediately before the last user message, plus the section view when selected | `_prepare_forward` removes tool calls and navigation markers and sets model/options. `_forward` passes to `generate_chat_completion`. This is a platform boundary, not a proven provider request. Title/follow-up requests use their own path. Direct navigation creates no model call. |
| GitHub tool, `integrations/openwebui/ghostwriter_github.py` | Supplies start file, views and conversation context; contains repository read/write access | No model call of its own. The start cache avoids reloading but does not prove tokens saved at the model. |
| Chat work and "copy task", `START.md`, task templates under `templates/` | Start rules, profile, book rules/style, selected sources and context, task instruction and history; the assistant chooses the concrete parts | No central request builder in the repository. The actual app/web request and hidden platform rules remain unknown. This also applies to research, brainstorming, writing, editing and fact-checking in chat. |
| Image task, `scripts/images.py`, `build_prompt` | Image style, scene, character features, explicit reference descriptions, text/format instruction | Produces text and reference IDs; no automatic image provider call. The actual transfer of image bytes is therefore not proven. |

The `analyse.yml` and `import.yml` actions start the Python paths above. The other
actions make no further model HTTP calls. `scripts/make_logo.py` creates SVG
locally. GitHub HTTP access and research links are not model calls. `providers.yml`
describes possible services but implements no further adapters.

## Cache and repeated transmission

The analysis cache under `analysis/cache/` avoids complete new analysis calls when
the fingerprint matches. This is different from the provider prompt cache. Blocks
that are not cached send their system instruction again each time. The pipe takes
the supplied history and inserts fresh context; earlier context messages may remain
in it. A start cache does not limit this history. Without consecutive actual
requests and provider usage, no measurable cache effect or saving is proven.

## Available now: read-only snapshot profiler

`scripts/prompt_profiler.py` reads an explicitly supplied JSON request from standard
input and writes only a metadata report to standard output. Supported snapshot
formats are `openai-chat` and `anthropic-messages`. The CLI mode handles offline
snapshots. In addition, the existing direct API paths can be captured explicitly
during a regular model run (see below). Pass only the request body, never headers or
credentials. Do not add real manuscripts as test files to the repository.

```sh
python scripts/prompt_profiler.py --adapter openai-chat < /tmp/request.json
```

The temporary plan keeps origin, type, scope, priority, activation condition and
position. Without proven origin, priority and core attribution remain unknown. The
report contains checksums, character counts and exactly identical parts with
sources. It makes no deletion decision.

Tokens are explicitly estimated only as characters/3.5. The total refers to
canonically serialised JSON including other request fields; it is neither a
model-specific token count nor the sum of the content rows. Model framing and
image/audio tokens are unknown. Provider usage, cache use and costs are not
invented. Full texts and freely supplied extra fields are not copied into the
report; fingerprints can still allow conclusions about known content. Treat reports
as confidential. The snapshot profiler sends no request and writes no file.

## Core plan from book files (stage 1)

`--book` reads only what GhostWriter itself assembles for a run: `START.md`
(otherwise `templates/start/<language>.md`), the settings from `ghostwriter.yml`
(`project`, `rules`, `style`, `workflow`), optionally the selected section, a task
file and a conversation history. Every part carries origin, type, scope, priority,
activation condition, position and fingerprint. The report names layers,
characters and tokens; it contains no full texts.

```sh
python3 scripts/prompt_profiler.py --book /path/to/book \
  --section 1.1 --task-file /tmp/task.md --conversation-file /tmp/chat.md \
  --model <model> --tokenizer tiktoken
```

The section is an ID (`sec-…`) or a number (`1.1`). Without `--tokenizer tiktoken`
or without an installed `tiktoken`, measurement stays the open estimate
characters/3.5; the report names the reason (`tiktoken_unavailable`). The core plan
is not a transmission: `adapter_payload` stays `not_observed`, and provider tokens
and costs remain unknown.

The profiler also checks deterministically for exact duplicates, similar wording
(`sequence_matcher`, from 0.92) and possible opposite terms with a shared reference.
Every finding names sources and stays `review_only`; nothing is shortened, deleted
or rewritten. The cache candidate is only a stable prefix, not a claimed provider
cache effect.

The report contains `layers`, `repeated_content`, `cache`, `findings`,
`suggestions` and `analysis`. `expected_saving_tokens` is an estimate, not a
measured saving. Above 60 parts, pair comparisons are limited; the report names the
limit.

## Capture at the existing API paths

`GHOSTWRITER_PROMPT_PROFILE=1` enables metadata output for the existing
OpenAI/Anthropic calls of `scripts/analyze.py` and therefore also for the AI outline
in `scripts/import_book.py`. Without this exact opt-in no report is created. The
test shortcut `GHOSTWRITER_FAKE_LLM` creates no supposedly measured provider
reports.

The regular model run remains billable as before; the profiler calls no additional
model. Example for an analysis run that was ordered anyway:

```sh
GHOSTWRITER_PROMPT_PROFILE=1 python3 scripts/analyze.py /path/to/book run --kind summaries
```

In GitHub Actions, **Analyse im Hintergrund** and **Manuskript importieren** have
the field **Prompt-Profil erstellen** (`prompt_profile`), off by default. After the
official GhostWriter update in your own repository, start the run on the desired
book branch. For import this affects only the AI step `outline`. Reports appear in
the run log under **Analysieren** or **Schritt ausführen**. Unchanged analysis
blocks can come from the existing result cache; then there is no model call and no
prompt report for them.

Each report appears on stderr as one line prefixed `GHOSTWRITER_PROFILE `. There is
no automatic file storage. Output is protected against interleaved lines inside the
process. Whoever starts the run in CI must consider that stderr is retained in its
logs. Full texts, HTTP headers, credentials and response texts do not enter the
report. A transport error creates only the status `failed`, no copied error text.
Profiler errors must not abort the model run; they create a fixed note without
input or error details.

Captured are the body of the already built HTTP request before it is passed to
`urlopen`, and afterwards only the usage response. For the unchanged transport
bytes, byte count and SHA-256 are also captured; they are separate from the
canonical JSON representation of the snapshot report. `response_received` proves a
successful transport with readable JSON response, not content quality. A random
`call_id` distinguishes calls. The core arguments `call_llm.system` and
`call_llm.user` receive separate origins; the combined user text is not yet split
into book/section parts. Core and payload views describe the same content at
different levels and must not be added to one token total.

Reported usage stays separate from estimated character values. For Anthropic,
`input_tokens` does not include cache read/write tokens; total input is reported as
a sum only when all values are present. For OpenAI, `cached_tokens` is a detail of
total `prompt_tokens` and is not added again. Missing values remain unknown. Costs
remain unavailable without an actual cost value. Sources are the official
documentation for [Anthropic prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
and [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create).

## Comparing several calls

Explicitly saved metadata lines can be aggregated. Filter out other log lines first,
for example with `rg '^GHOSTWRITER_PROFILE '`. The aggregator reads only stdin and
writes to stdout:

```sh
python3 scripts/prompt_profiler.py --aggregate < /tmp/profile.jsonl
```

It sums only available measured values and names the number of unknown calls per
value. Repeated fingerprints are listed with call index and source. This proves
content contained again in the captured requests. Transport status remains visible
per source; for offline snapshots or failures the actual transmission is not
proven. Repetition proves neither a provider cache hit nor a monetary saving. The
input must contain each call exactly once.

## Open WebUI with a local model

The [direct pipe 1.7](../integrations/openwebui/README.md) contains the same
profiler as a generated code block. **Prompt-Profil** shows a diagnosis without a
model call. The valve `PROMPT_PROFILE` optionally enables metadata capture for
normal forwards. A local Ollama model needs no additional paid API access for this.

Visibility is narrower than with directly captured API bodies: the pipe sees only
its model fields before passing to Open WebUI. The report marks unknown
platform/provider parts and excluded fields. A call with streaming is returned
unchanged and not consumed for measurement. Measured usage and costs are therefore
not claimed. The snapshot CLI mode `--adapter openwebui-pipe` uses the same limited
view.

## Still open for phase 1

- Split project/workflow settings into individual rules (instruction catalogue).
- Accept a real model call and the actual provider values; transport has so far
  been tested with simulated HTTP responses.
- Book/chapter attribution and separate cost values; the tokenizer is optional and
  a missing one keeps the estimate marked.
- AI-based semantic suggestions; deterministic heuristics for duplicates, similarity
  and opposite terms exist, but are not an authoritative rule decision.
- Check Open WebUI/Ollama installation with a real chat; so far adapter tests use a
  simulated platform call.
- Representative task acceptance including rule preservation.

Stage 1 provides the core plan from book files, layer and token values, optional
tokenizer, repetition shares, cache candidates and deterministic review hints.
Phase 1 is therefore **not yet fully accepted**. Instruction catalogue and compiler
follow separately after real measurements.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
