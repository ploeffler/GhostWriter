# Using AI services with GhostWriter

Choose the services you already use and assign tasks in **AI services** (robot icon in the project overview; `D` in the text view). You do not need a new subscription to start. See [providers and roles](PROVIDERS.en.md) for the dated service catalog.

This guide reflects the German guide dated 1 November 2026. Provider menus and capabilities can change; check the provider's current instructions before setting up a service.

## Choose a route

| Service | Route | Work involved |
|---|---|---|
| The chat you use for GhostWriter | [Current chat](#current-chat) | None |
| Another chat app or website | [Copy the task](#another-chat-service-copy-the-task) | Copy and paste for each task |
| A model running on your computer | [Local models](#local-models) | Copy and paste; no web research |
| An API-only service | [API-only services](#api-only-services) | Technical setup; a GitHub secret |
| Research source | [Research sources](#research-sources) | Depends on the source |
| Queue agent | [Queue agents](#queue-agents) | Setup in GitHub |

## Current chat

If a task uses **Current chat**, or inherits a default set to the current chat, the assistant performs it in the conversation. Saving the result requires GitHub write access; see [connector setup](CONNECTOR-SETUP.en.md).

## Another chat service: copy the task

For example, select a second service for research in **AI services**. When you start research for a section, GhostWriter prepares an assignment containing the subject, rules and expected response format.

1. Start the task in the GhostWriter chat, for example **Research · Now** for a section.
2. Copy the complete assignment and paste it into a new chat with the selected service. Enable web search there for research and fact-checking if available.
3. Copy the whole response back into the GhostWriter chat, identifying the service and model if known.
4. GhostWriter checks the format and sources, summarizes the result and saves it through the normal workflow.

Research becomes a research run; brainstorming becomes a brainstorming run. Writing and revision produce a draft for one section that you review before saving. Fact-checking produces a report and does not automatically change the manuscript. Writing approval is required before drafting.

Use one assignment per section. A selected service must not be silently replaced by the current chat. Assignments can contain book material: review the other service's data handling before sharing it. Subscription chat use is not recorded as an individual GhostWriter API cost; background API calls are tracked separately when supported.

## Local models

Tools such as Ollama and LM Studio run on your computer. Copy the assignment into the local tool and return its response as above. They can help with brainstorming, writing and revision, but a local model without web access cannot verify online sources; unverified research claims must be marked accordingly.

## API-only services

Some providers offer APIs or model platforms rather than a chat. The current chat cannot directly call every such service. Never paste an API key into a chat. If the provider offers a playground, you may copy an assignment there; direct integration depends on the supported execution path. Store keys as GitHub secrets where an authorized GitHub Action needs them.

## API keys as GitHub secrets

Ordinary work in a subscribed chat does not itself require an API key. A background API action, agent or search API may need one. **Do not put a key in a chat, form, file or commit.** Store it as an encrypted repository secret; GhostWriter records only the secret's name.

1. In **AI services**, open the service settings, choose API-key access and note the proposed secret name.
2. Create a key with the provider and, where possible, set a spending limit.
3. In GitHub, open the repository's **Settings → Secrets and variables → Actions → New repository secret**. Enter the exact name and the key, then add the secret. Repository administration rights are required.
4. Save the service settings. The overview update can check secret names and report whether the expected name exists; it does not read secret values. If needed, run the overview update workflow again.

If a key was accidentally pasted into a chat, revoke it with the provider and create a new one. Some platforms also require a region or endpoint; record non-secret settings without including credentials. Provider-specific authentication and subscription options can change, so verify them with the provider.

## Research sources

Literature catalogs such as Semantic Scholar and OpenAlex can be named in a research assignment for a web-enabled service to search. Search APIs requiring keys need a supported integration; they can be configured for later use. Only Tavily is connected so far, for the [list of finds](#research-with-a-search-service-only-the-list-of-finds-836). Sources supplement the research service rather than writing the book themselves.

## Web research through the API (#462)

If a service with an API key is assigned to **research**, the workflow “Recherche” (`.github/workflows/research.yml`) researches on the web with that service's built-in search. Currently supported: **Anthropic**, **OpenAI**, **Google Gemini**, **Perplexity** (Agent API), **xAI (Grok)** and **OpenRouter**. Search APIs for services without their own web search are connected only for Tavily ([list of finds](#research-with-a-search-service-only-the-list-of-finds-836)).

- **Which service:** the one assigned to research; otherwise the first selected service with API-key access that can research; if the book has no settings, a library's default-branch settings apply.
- **Key:** the secret named in the service settings (e.g. `GEMINI_API_KEY`). The workflow reads only that secret; only names ending in `_API_KEY` are accepted.
- **Start:** in the [Claude web app](https://github.com/ploeffler/GhostWriter/blob/main/apps/claude/README.md) via research → **With internet via …**, in the chat in the section view via **Research → Queue · with internet via …** or by asking for web research, or under *Actions → Recherche → Run workflow* on the book branch with the section ID.
- **Background queue (#476):** every start adds a job, so you can queue several research tasks in a row, also for different sections, and look at the results later. One run per book works through the jobs in book order and saves each result immediately; one failure does not stop the rest. Leftovers are picked up by the daily “GhostWriter aktualisieren” run.
- **Suggestion when queuing (#478):** If a research job for the same section or chapter is already waiting, the assistant suggests before queuing: “Merge” (your question goes into the waiting job, no second job is created), “Queue after” (the new job waits for the other and receives its result as prior knowledge) or “Independent” (as before). Nothing changes until you choose. Jobs under review or with an error are not offered. With a shell: `python3 scripts/jobs.py . suggest --section <id>`.
- **Start conditions (#65):** A job can start later: `jobs.py … enqueue --not-before 2026-11-27T02:00:00+01:00` (fixed time, e.g. at night), `--when budget_free` (only if the month’s AI budget is not below the pause threshold) and `--after-event chapter_approved[:<chapter>]|edition_created|material_added` (after an event, measured against the state when queued). Several conditions apply together: the job starts when **all** hold. Until then it stays in the queue showing the open condition; the next run or the daily check in the update starts it, there is no separate scheduled action. Without a condition everything runs immediately as before.
- **Analyses after a chapter approval (#123):** With `analysis.auto_after_chapter: [characters]` in `ghostwriter.yml` the assistant queues the character analysis (or other analysis kinds) as a background-queue job after each chapter approval (`python3 scripts/jobs.py . auto`). Only what changed since the last run is read. Cost, budget check and pause work as for research; the result is a proposal, applied only after your choice. Default: off.
- **Viewing and ordering the queue (#478):** “View queue” shows waiting, waiting-for-confirmation, failed and finished jobs. You can **move up** a waiting job (it runs before all others) or **cancel** it; a job that is already running cannot be stopped. The order follows fixed rules and the AI never reorders it: priority, then dependency (a job can wait for another), then book order, then time. The times (“queued”, “failed”) appear in local time with `--timezone <IANA name>` (e.g. `Europe/Vienna`), otherwise in UTC (#718). **Retry (#554):** A failed job does not run again by itself. If the provider reports that the model is no longer available, the error line says what to do (change the model in the “AI services” form or update GhostWriter; GhostWriter never switches to another model on its own). Then “Retry”: the assistant removes the error and timestamp from the same job file (`python3 scripts/jobs.py . retry --request <path>`), no second job is created; question, provider and model of the job stay. For media jobs, a final provider-side 4xx result (except 408, 409, 425 and 429) clears the failed submission ID while retaining it as `previous_request`, so retry submits a new request. Timeouts and 5xx keep the original ID to avoid duplicate charges.
- **Prior knowledge (#478):** every job receives the research already done for the same section (results, contradictions, open questions, without the source list) and, shortened, for the other sections of the chapter, about 6000 characters at most, newest first. The provider is told not to repeat what is known, to name contradictions explicitly and to take up open questions. Jobs queued later therefore build on earlier ones, even when they run one after another in the same queue.
- **Result:** a research run with sources and a cost entry in the change set. The source list comes only from the web-search evidence (title, link, retrieval date), never from the model's text. Gemini returns temporary redirect links titled with the domain; the workflow resolves them to the real address and page title (if that fails, the redirect link stays). Nothing is applied without your confirmation.
- **Costs:** tokens and search requests are recorded for every run and count towards the AI budget. For an estimated amount, enter prices in the service settings: per million input and output tokens and per 1000 searches, in the project currency. Without prices the amount is “unavailable”. With less than 10 % of the budget left, a job waits for your confirmation (“Start anyway”); the budget is checked before every job.

## Research with a search service only: the list of finds (#836)

The workflow “Recherche” can also search without an AI provider that has an API. In `ghostwriter.yml`, add `tavily` to `ai_providers.available` and `[tavily]` to `ai_providers.research.search_tools` (in the “AI services” form under additional research sources). If no service with an API key is assigned to **research**, the workflow only searches and writes a **list of finds**. No AI runs in the workflow and there are no AI costs. If an AI provider with an API is assigned, that provider researches as before and Tavily is not used.

- **Result:** the run file `run-NNN.md` with `mode: search_only` and `status: handover`. The hits are listed under “Quellen” (title, link, retrieval date, publication date if Tavily gives one, and an excerpt); “Rechercheergebnisse” says it is not summarized yet. The section moves from “planned” to “research”; the search cost is in the cost entry.
- **Summarizing:** the assistant does this at the next start. The job stays in the queue as “list of finds ready” (like the editorial review). The assistant summarizes the hits, names only sources from the list, invents none, fills the sections of the run file, sets `status: completed` in its header and closes the job with `python3 scripts/jobs.py . complete --request <job>`. A list that is not summarized yet is not used as prior knowledge for later research.
- **What goes to Tavily:** only a short search query (400 characters at most): your question, otherwise the section's title and goal. Never manuscript text, the book description or prior knowledge.
- **Key:** the secret `TAVILY_API_KEY` (or the name in `ai_providers.services.tavily.api_key_secret`). The key of another provider never goes to Tavily, and the key appears in no output and no file. The workflow “Recherche” (`.github/workflows/research.yml`) passes the secret on to the queue as `GHOSTWRITER_RESEARCH_KEY_TAVILY`.
- **Without a key:** Tavily runs only after you switch it on explicitly: `ai_providers.research.search_options.tavily.keyless: true` in `ghostwriter.yml` (the “AI services” form leaves this setting unchanged). Without a secret and without the switch the job stops with a clear message. Tavily calls this mode “keyless”: the search goes to the same address without an account, with the header `X-Tavily-Access-Mode: keyless` instead of the key. According to Tavily the responses are the same as with a key; use is free but limited (“fair-use rate limit”; the documentation gives no number). When the limit is reached, Tavily answers in a different error format than with a key; the message then appears unchanged on the job. In free tiers, providers may use inputs for their own purposes; read Tavily's terms before switching it on.
- **State of verification:** the request format (`POST https://api.tavily.com/search`, key as `Authorization: Bearer`, `query`, `max_results`, `search_depth: basic`, `include_published_date`) and the response fields (`results[].title`, `url`, `content`, `published_date`) were checked on 2026-11-29 against Tavily's documentation (docs.tavily.com: Search, Headers & Authentication, Keyless, Credits, Rate Limits); the date is `checked_at` in `providers.yml`. Tavily returns the publication date only with `include_published_date` (beta), in the format “Tue, 11 Mar 2025 17:00:00 GMT”; the list of finds writes it as YYYY-MM-DD. **Still open:** data use (free and keyless operation; Tavily's privacy page was not reachable during the check) and the real trial run with a key.
- **Cost:** every search is recorded (one search request per run). An amount appears only if `price_per_1k_searches` is set in the service settings; otherwise it is “unavailable”. According to Tavily (as of 2026-11-29) a search with `basic` costs one credit; the “Researcher” account includes 1,000 credits per month without a credit card, after that (pay as you go) a credit costs US$0.008, i.e. US$8 per 1,000 searches. If you use the free allowance, enter 0; automatic cost booking of 0 for free accounts follows with stage 2.
- **Planned (#836, stages 2 and 3, not implemented yet):** free account with cost 0, waiting instead of failing when the limit is reached, data-use notice in the form, and the switch in the “AI services” form.

## Colorizing images with your own Gemini access

With Google Gemini set up and the secret `GEMINI_API_KEY`, the workflow “Bild colorieren” colorizes black-and-white photos and keeps only the color ([colorizing photos](IMAGES-AND-REFERENCES.en.md#colorizing-photos-452)). To use another image model, enter it as the service's **model** (a name containing `image`, e.g. `gemini-2.5-flash-image`). Other image services with their own secret are not yet supported by the workflow.

## Queue agents

There is only one queue, the background queue. The “agent for tasks” works on tasks kept as GitHub issues. An agent may work on an issue and propose a pull request; the default is manual processing in chat. Configure an agent in **AI services** and follow its provider's GitHub setup. An agent running in Actions may need an API-key secret. Approvals remain with you: completing an issue or an agent's work is not a book approval.

## Media from fal.ai (#701)

Image, video and audio can be produced by the background queue (job type `media`, action "Medien erzeugen (fal.ai)", secret `FAL_KEY`). It costs money at fal.ai, so the assistant only queues a job after your explicit confirmation. Each job is sent exactly once; the request is saved before waiting, and a later run only fetches the result. A job that fal reports as completed with an error (for example `content_policy_violation`) counts as finally failed and is never resent automatically. The key goes only to `queue.fal.run`; for a cloud session see [Setting up fal in a cloud session](#setting-up-fal-in-a-cloud-session-803).

Prices and the default model are in `providers.yml` (`prices.fal`, `model_defaults.fal.media`, service under `media_services`), read on the fal pages on 2026-11-28: the default model `minimax/h3-max-turbo/image-to-video` (since #879 the replacement for `fal-ai/wan/v2.2-a14b/image-to-video/turbo`, which fal removes on 4 January 2027) costs per second of the requested duration (`params.duration`) by resolution (`params.resolution`, default 768p): 0.025 USD (480p), 0.04 USD (768p) or 0.08 USD (1080p), i.e. about 0.20 USD for a 5-second 768p video; without a duration in the job the amount stays "unknown". Without `price_usd` in the job the table price is used; other models stay "unknown" (never 0) until a price is given. Credits are bought in advance and expire after 365 days. For rights to the output see [Rights to fal results](#rights-to-fal-results-832); the model page carries the label "Commercial use". A trial run with a real key (one clip, about 0.10 USD) is still pending. **Assigning costs to a section (#755):** a job can name what the medium is for with `section`, `sections` or `chapter`. The cost is then booked to the section (one section), to the chapter (several sections of the same chapter, or the chapter alone) or, as before, to the whole book (several chapters or no assignment, e.g. a book teaser). Nothing is split or re-booked; section, chapter, book and library totals agree and the monthly budget is unchanged.

**Character names (#801):** fal characters trained from datasets, LoRAs and voices go into `ghostwriter.yml` next to the character (`provider_names`, `age_stages`); these are names, not keys. The media job resolves them through `fal_media.figure_payload`/`figure_prompt`; `figurenbild.py prompt --anbieter fal --altersstufe …` shows the prompt with name and reference image. If a value is missing or ambiguous, the job stops with a clear message. Structure and example: [Images and visual references](IMAGES-AND-REFERENCES.en.md#provider-names-and-age-stages-801).

**Cut plan (#802):** when `story/schnittplan.yml` exists, `python3 scripts/cutplan.py . produce` turns each shot into a `media` job. It first shows the number of shots, the model and the estimated cost; only `--confirm` approves the whole run, then the existing `media.yml` queue works the jobs. Each job is sent exactly once; `status` shows waiting/running/done with result file and `request_id`. Structure: [cut plan](DATA-MODEL.md#schnittplan-802).

### Setting up fal in a cloud session (#803)

In a cloud session (Claude, Codex, Open WebUI) the fal key does not live in the
repository but as a **network secret** on the cloud environment. The proxy
attaches it to requests for the hosts you list on the secret. One key is enough;
you do not need three.

**Create the key:** fal dashboard → [Keys](https://fal.ai/dashboard/keys) →
**Create Key** → preset **`API`**. The preset covers model requests and the
Platform API for Assets and Characters (`assets:read`, `assets:write`).
`SERVERLESS` is only for your own deployments, `BILLING` only for billing. An
older `ADMIN` key has more rights than needed; create a new `API` key instead.

**Add the secret:** cloud environment → **Network secrets** → **Add secret**.
Keep the secret type **Bearer**, then under **Custom headers**: header
`Authorization`, prefix `Key`, value the fal key. Under **Allowed websites** add
all hosts:

| Host | Purpose |
|---|---|
| `queue.fal.run` | model requests: submit, status, result |
| `api.fal.ai` | Platform API: models, usage, Assets, Characters |
| `fal.run` | synchronous model calls and SDK/CLI paths |
| `rest.alpha.fal.ai` | older management interface; only add it if a tool still calls it |
| `*.fal.media` | result files (signed addresses, no key) |

`*.fal.ai` also covers `api.fal.ai` and `rest.alpha.fal.ai`; `*.fal.run` also
covers `queue.fal.run`. For result downloads, additionally allow `*.fal.media` in
the environment's network access; the signed addresses carry no key.

**Why several hosts but one key?** fal uses different addresses for different
tasks, but the same key in the same header everywhere
(`Authorization: Key <key>`). The proxy sends a secret only to the hosts listed on
it; that is why the host list belongs to the secret, not to the key.

**After the change:** start a new session; existing sessions do not reliably pick
up a changed secret. Self-test without cost (the answer only comes with a valid
secret):

```bash
curl -sS "https://api.fal.ai/v1/models?limit=1"
```

If JSON comes back, the key works. A model call costs money; test it only after
your explicit confirmation.

**Action and cloud session differ:**

| | Action “Create media” | Cloud session |
|---|---|---|
| Where the key lives | GitHub secret `FAL_KEY` | network secret of the cloud environment, outside the session |
| Hosts | runner has open network, no host list | proxy sends the secret only to the listed hosts |
| Change | a new workflow run reads the secret | a new session is needed |
| Visibility | environment variable in the workflow | not in the session's environment variables |

One secret with several hosts works in the owner's form. If your account only has
the **Admin** or **User** role, the form takes **one host per secret** and no
wildcard; create several secrets with the same key (one per host). That is why
some accounts show three secrets.

No key values in the repository, chat or examples. Read on 14 Dec 2026 in the fal
documentation (keys, queue, Platform API) and the Claude documentation on cloud
environments and network secrets.

### Rights to fal results (#832)

**Not legal advice.** Status 28 Nov 2026, read in fal's terms (ToS 8 Sep 2026,
API Services, Acceptable Use Policy). For a sale, check the individual case with
your legal adviser.

- **Result:** The [Terms of Service](https://fal.ai/legal/terms-of-service)
  (status 8 Sep 2026) neither assign the result to you nor claim it (4(c)). fal
  does not warrant that it is original or does not infringe third-party rights.
  Use is at your own risk (16); liability is limited to the greater of 50 USD or
  the amount paid in twelve months (17(b)).
- **Similarity:** The [API Services](https://fal.ai/legal/api-services) say that
  results may be the same or similar for other users.
- **Commercial use:** 4(a) allows use for your own personal or internal business
  purposes. Third-party models may have additional terms (14(b)); no precedence
  is regulated. The default model's page carries "Commercial use" without a
  licence text. The open Wan weights are under Apache 2.0; whether fal's Turbo
  variant carries the same is open.
- **Conditions:** The [Acceptable Use Policy](https://fal.ai/legal/acceptable-use-policy)
  prohibits, among other things, content with minors, sexual depictions of real
  persons without consent, deepfakes and rights violations. The terms read do not
  contain a labelling duty. Inputs (start images) must belong to you (6(d)).
  Inputs and outputs are stored for 90 days by default; processing runs in the
  USA.
- **Not read:** DPA, fal.ai/verify and the MiniMax terms; EU AI labelling was not
  checked.

For a book you want to sell: read the terms of the model you use yourself and ask
fal (support@fal.ai). GhostWriter does not replace that check.

## Add or remove a service later

Open **AI services** from the project overview, expand the list of additional services and select the one you use. Configure access method, optional model, GitHub connection, plan, monthly subscription cost and non-secret notes. Assign its tasks and save. The change follows the normal apply-changes workflow. To stop using a service, deselect it and save; its tasks revert to the default.

## Network access (allowed domains, #958)

If you work in a session with restricted network access (Claude cloud environment, code session, agent), allow the service's hosts. An entry without `*.` covers exactly that address; subdomains need the wildcard. Keep "Allow package managers" checked, otherwise installations fail. GitHub Actions runs have open network access and do not need this.

| Service | Hosts |
|---|---|
| Wikipedia | `*.wikipedia.org` |
| Wikidata | `www.wikidata.org` |
| RIS (Austria) | `*.bka.gv.at` |
| fal.ai | `*.fal.ai`, `*.fal.media`, `fal.run`, `queue.fal.run` |
| OpenAI | `api.openai.com` |
| Anthropic | `api.anthropic.com` |
| Google Gemini | `generativelanguage.googleapis.com` |
| Mistral | `api.mistral.ai` |
| xAI | `api.x.ai` |
| Perplexity | `api.perplexity.ai` |
| Cohere | `api.cohere.com` |
| DeepSeek | `api.deepseek.com` |
| OpenRouter | `openrouter.ai` |
| Tavily | `api.tavily.com` |
| Exa | `api.exa.ai` |
| Brave Search | `api.search.brave.com` |
| SerpAPI | `serpapi.com` |
| Semantic Scholar | `api.semanticscholar.org` |
| OpenAlex | `api.openalex.org` |
| Ollama, LM Studio (local) | `localhost` |

Where to set it: Claude → project settings → cloud environment → gear → allowed domains; ChatGPT/Codex likewise. A blocked source reports the service, the hosts and this location instead of just "not reachable". The list is also in `providers.yml` under `hosts`.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
