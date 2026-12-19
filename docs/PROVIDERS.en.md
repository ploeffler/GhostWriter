# AI providers and selection

[Deutsch](PROVIDERS.md) · English

GhostWriter is independent of any provider. Each book project assigns an AI provider to each task. The machine-readable list is in [`providers.yml`](../providers.yml); the book's selection is under `ai_providers` in [`ghostwriter.yml`](../ghostwriter.yml).

> This is a translation of the list dated 31 October 2026. Features, models, prices and privacy terms change. The list helps with selection and is not a recommendation; check the provider before use.

## Start with what you have

You do not need new subscriptions for GhostWriter. The setup conversation asks which AI services you already use; only those are recorded in `ai_providers.available` and assigned tasks. If you do not name a service, the current chat handles everything.

You can add services later through **AI services** in the project overview (`D` in the text view). Select the services you have and assign tasks. Each service has a **Guide** link explaining [how to use it](AI-SERVICES.en.md), a **Website** link, and settings for access method, model, GitHub connection, plan, monthly cost and notes. For API access, record only the GitHub secret's name. See [connector setup](CONNECTOR-SETUP.en.md) for chat connections.

The configuration is stored in `ai_providers.services`. For runs through the API (e.g. [web research](AI-SERVICES.en.md#web-research-through-the-api-462)) you can enter prices per service in the project currency: `price_input_per_mtok`, `price_output_per_mtok` (per million tokens) and `price_per_1k_searches`; GhostWriter estimates the cost entry from them, otherwise only tokens and searches are recorded. Validation reports tasks assigned to a service outside `available`, and settings for services you have not selected.

```yaml
ai_providers:
  available: [anthropic, perplexity]
  services:
    anthropic: { access: app, model: "", github_connected: true, plan: "Max", monthly_cost: 90 }
    perplexity: { access: app, model: "sonar-pro", github_connected: false, plan: "Pro", note: "research only" }
  default: { provider: "anthropic", model: "" }
  research: { provider: "perplexity", model: "" }
```

## Roles

| Role | Task | What matters |
|---|---|---|
| `research` | Research for sections | Web research; real, accessible sources |
| `brainstorming` | Ideas, arguments, examples | Creativity and context length |
| `writing` | Manuscript drafting | German-language quality, adherence to style, long texts |
| `revision` | Revision | Consistent style and precise corrections |
| `fact_check` | A report checking claims | Preferably a provider independent of the writing provider; web research |
| `queue_processing` | Processing GitHub issues | Whether the agent can work with GitHub technically |

Unassigned roles inherit `default`. The special value `chat` means the assistant in the current conversation.

## Example configuration

```yaml
ai_providers:
  default:       { provider: "chat", model: "" }
  research:      { provider: "perplexity", model: "", search_tools: ["semantic_scholar"] }
  brainstorming: { provider: "chat", model: "" }
  writing:       { provider: "anthropic", model: "" }
  revision:      { provider: "anthropic", model: "" }
  fact_check:    { provider: "google", model: "" }
  queue_processing: { agent: "github_copilot_agent", model: "" }
```

## Language-model providers

| ID | Provider | Based in | Access | Web search | Suitable roles |
|---|---|---|---|---|---|
| `openai` | OpenAI (ChatGPT / API) | US | App, API | Built in | All roles |
| `anthropic` | Anthropic (Claude / API) | US | App, API | Built in | All roles |
| `google` | Google (Gemini / API) | US | App, API | Built in | All roles |
| `mistral` | Mistral AI (Le Chat / API) | FR | App, API | Via tool | Research through fact-checking; European provider |
| `xai` | xAI (Grok / API) | US | App, API | Built in | Research through fact-checking |
| `perplexity` | Perplexity (App / Agent API) | US | App, API | Built in | Research, fact-checking |
| `microsoft_copilot` | Microsoft Copilot | US | App | Built in | Research, brainstorming, writing, revision |
| `cohere` | Cohere (Command / API) | CA | API | Via tool | Research using your own documents, revision, fact-checking |
| `deepseek` | DeepSeek | CN | App, API | Via tool | Brainstorming, writing, revision; check privacy |
| `qwen` | Alibaba Qwen | CN | App, API | Via tool | Brainstorming, writing, revision |
| `moonshot` | Moonshot AI (Kimi) | CN | App, API | Via tool | Brainstorming, writing, revision |
| `meta_llama` | Meta Llama (open models) | US | Platforms or local | None | Brainstorming, writing, revision |

## Platforms, aggregators and local models

| ID | Name | Note |
|---|---|---|
| `openrouter` | OpenRouter | One key for many models; specify the model in `model` |
| `aws_bedrock` | Amazon Bedrock | Multiple providers; data center region can be selected |
| `azure_ai_foundry` | Microsoft Azure AI Foundry | Multiple providers; data center region can be selected |
| `google_vertex` | Google Cloud Vertex AI | Gemini and other models; data center region can be selected |
| `local_ollama` | Ollama | Local, offline, no recurring cost or web search |
| `local_lmstudio` | LM Studio | Local, offline, no recurring cost or web search |
| `local_openwebui` | Open WebUI (OpenAI-compatible) | Local, base URL without `/v1`, token optional, no web search (#1303) |

### Thinking mode of local models (#1391)

Models with a thinking mode, such as `qwen3` via Open WebUI, LM Studio or Ollama, think along as soon as they are addressed through the OpenAI interface. On a CPU, one paragraph then takes around 40 s instead of 3 s. It cannot be switched off through the interface; thinking has to be a separate model in the server with `think: false` (Open WebUI: Workspace › Models). Enter exactly that model name:

```yaml
ai_providers:
  default: { provider: "local_openwebui", model: "qwen3-think-off" }   # created in the server with think: false
```

Without this entry the connection feels slow or broken although it works.

## Additional research sources (`search_tools`)

These provide search results and sources rather than writing text. They supplement the research provider.

| ID | Name | Strength |
|---|---|---|
| `brave_search` | Brave Search API | Own index, independent of Google |
| `tavily` | Tavily | Search API built for AI agents; connected for the [list of finds](AI-SERVICES.en.md#research-with-a-search-service-only-the-list-of-finds-836) (#836) |
| `exa` | Exa | Semantic search and similar pages |
| `parallel` | Parallel | Excerpts prepared for LLMs |
| `perplexity_sonar` | Perplexity Sonar API | Cited answers with sources |
| `serpapi` | SerpAPI | Conventional search engines, including Google Scholar |
| `semantic_scholar` | Semantic Scholar API | Scientific literature, free |
| `openalex` | OpenAlex | Open publication catalog, free |

**Tavily without an AI provider (#836):** If no service with an API is assigned to `research` and `tavily` is in `search_tools`, the workflow only searches and writes a list of finds that the assistant summarizes at the next start. `search_options` per search tool lets you switch on operation without a key explicitly; the default is off:

```yaml
ai_providers:
  available: [tavily]
  research:
    provider: ""
    model: ""
    search_tools: [tavily]
    search_options:
      tavily: { keyless: true }   # only if Tavily should run without a key; otherwise the secret TAVILY_API_KEY
```

Procedure, limits and state of verification: [Research with a search service only](AI-SERVICES.en.md#research-with-a-search-service-only-the-list-of-finds-836).

## Queue agents (`queue_agents`)

For the queue, the agent's ability to work with the repository matters: it reads an issue, edits files and creates a pull request. Book approvals remain with the user in the chat; see [`workflow.yml`](../workflow.yml).

| ID | Agent | Provider | Note |
|---|---|---|---|
| `github_copilot_agent` | GitHub Copilot Coding Agent | Microsoft/GitHub | Assign an issue in GitHub to obtain a pull request |
| `openai_codex` | OpenAI Codex | OpenAI | Can also be assigned as a GitHub partner agent, depending on Copilot plan |
| `claude_code` | Claude Code | Anthropic | Can also be assigned as a GitHub partner agent, depending on Copilot plan |
| `google_jules` | Jules | Google | Asynchronous agent for GitHub repositories |
| `gemini_cli` | Gemini CLI | Google | Usable in GitHub Actions, for example |
| `manual` | Manual in chat | — | Default; no automatic processing |

## Rules

- Global AI rules (`strict`, `required`, `explicit`, etc.) apply to every provider. Switching providers never relaxes them.
- Every research, brainstorming or fact-checking run and each cost entry records `provider` and `model`.
- If the selected provider cannot be called directly, the assistant prepares an assignment for you to run there. It must not silently substitute another provider.
- A provider without web research may perform `research` only if every claim is explicitly marked as unverified.

## Maintaining the list

Add providers to `providers.yml` with a unique `id` and the appropriate fields, and update the corresponding documentation tables. Update `checked_at` when checking a provider. Keep the German and English versions in sync.

**Model defaults (#554):** The models GhostWriter itself uses when a book sets none (research in the workflow, colorizing) live in `providers.yml` under `model_defaults`, per provider and task with `model` and `checked_at` (date of the last check). When a model is retired, one change there is enough (example #638: OpenAI research uses `gpt-6.1-terra` instead of `gpt-5`, which is retired on 11 Dec 2026); a book can override it in its settings (“AI services”, model). `python3 scripts/model_defaults.py show` lists the defaults (with `retire_at` when the provider has announced a shutdown; the check warns 90 days ahead, also without a key); `python3 scripts/model_defaults.py check` compares them and the configured models with the providers’ free model lists, only for providers whose key is present in the environment (a read-only call, never a live test, never an automatic switch to another model). **In the daily update (#596):** the “GhostWriter aktualisieren” workflow runs `model_defaults.py check --report`; findings appear in the daily report (section “KI-Modelle”). Only the secrets `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and `GEMINI_API_KEY` are used; models with a differently named secret and everything without a key stay unchecked, while upcoming shutdowns from `providers.yml` appear anyway. Failed jobs with “model no longer available” are named in the message on re-entry, with the command to retry (#484).

**Price table (#66):** Under `prices` in `providers.yml` the prices per provider and model are kept (currency, input and output per 1M tokens, optionally per 1000 searches, source, check date). Each call automatically produces an “estimated” cost entry from it; a model without an entry stays “unknown”, never 0. Enter prices only from the provider’s page and update `checked_at`. The amount is converted into the project currency with the ECB reference rate of the day (`python3 scripts/pricing.py estimate <provider> <model> --input N --output N`). Prices set in the book (“AI services” form) take precedence.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
