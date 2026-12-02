# Observability Specification — LangSmith

Every search request produces a **trace** in LangSmith: a hierarchical timeline of every
pipeline step with inputs, outputs, latency, token counts, and errors. This is how we
answer "why did the model give a bad answer?" and "why was that slow?" in production.

**How tracing works with our stack:**
- **LCEL chain steps (1–5):** traced automatically. LangChain instruments every
  `Runnable` and reports to LangSmith with no extra decorators — just the env vars.
- **Async post-processing steps (6a/6b/6c):** not in the LCEL chain, so they need
  explicit `@traceable` from the `langsmith` package to appear in the trace.

This spec defines **what gets traced and how traces are organized**. Wiring belongs
in `backend/app/services/`.

---

## Setup

1. Create an account at [smith.langchain.com](https://smith.langchain.com).
2. Create an API key and two projects: `perplexity-clone-dev`, `perplexity-clone-prod`.
3. `langsmith` is already pulled in as a LangChain transitive dependency; list it
   explicitly in `requirements.txt` to pin the version.
4. Set the env vars from `07-environment-and-deploy.md`:
   `LANGCHAIN_TRACING_V2`, `LANGCHAIN_API_KEY`, `LANGCHAIN_PROJECT`,
   `LANGCHAIN_ENDPOINT`.

LangChain reads these env vars automatically — no `init()` call needed. Production
sets `LANGCHAIN_PROJECT=perplexity-clone-prod` in the Render dashboard.

---

## Integration Pattern

### LCEL chain (steps 1–5) — automatic

LangChain reports every step of the LCEL chain to LangSmith as nested spans with no
extra code. Each `Runnable` in the chain gets its own span named after the class or
any `name=` passed at construction time.

Span naming requirement: when constructing each chain step, pass a human-readable
`name` so spans are identifiable in the UI:

| LCEL step | Required `name` |
|---|---|
| Guardrails LLM | `guardrails_llm` |
| Guardrails gate (`RunnableLambda`) | `guardrails_gate` |
| Query rewrite LLM | `rewrite_query` |
| Mem0 retrieval (`RunnableLambda`) | `mem0_search` |
| Tavily tool | `tavily_search` |
| Answer generation LLM | `answer_generation` |

### Async post-processing (steps 6a/6b/6c) — `@traceable`

These run outside the LCEL chain. Decorate each with `@traceable` from `langsmith` so
they appear as child spans under the outer `search_pipeline` trace.

| Function | `run_type` |
|---|---|
| `generate_followups` | `llm` |
| `judge_answer` | `llm` |
| `store_conversation` (Mem0) | `tool` |

### Non-LCEL bookend steps — `@traceable`

These also run outside the chain and need explicit decoration:

| Function | `run_type` | Captured |
|---|---|---|
| `scan_input` | `tool` | findings, blocked flag, redacted text |
| `check_rate_limit` | `tool` | user_id, count, limit |
| `scan_output` | `tool` | findings, cleaned text |

### Outer wrapper

Wrap the entire `run_search_pipeline` function with `@traceable(run_type="chain",
name="search_pipeline")`. All child spans — both LCEL-auto and `@traceable` — nest
under it as one logical trace per request.

---

## Full Trace Span Table

Every search produces exactly one root trace. The following spans must appear within it:

| Span name | Source | Type | Captured |
|---|---|---|---|
| `scan_input` | `@traceable` | tool | findings, blocked, redacted text |
| `guardrails_llm` | LCEL auto | llm | prompt, classification, tokens |
| `guardrails_gate` | LCEL auto | chain | classification passed/raised |
| `check_rate_limit` | `@traceable` | tool | user_id, count, limit |
| `rewrite_query` | LCEL auto | llm | original, rewritten |
| `mem0_search` | LCEL auto | retriever | query, memories returned |
| `tavily_search` | LCEL auto | retriever | query, sources |
| `answer_generation` | LCEL auto | llm | full prompt, full streamed answer, tokens |
| `scan_output` | `@traceable` | tool | findings, cleaned text |
| `generate_followups` | `@traceable` | llm | input, 3 questions |
| `judge_answer` | `@traceable` | llm | relevance + groundedness scores |
| `mem0_store` | `@traceable` | tool | messages stored |
| **outer:** `search_pipeline` | `@traceable` | chain | all of the above nested |

Skipped steps (e.g. blocked at `scan_input`) end the trace early; downstream spans
simply don't appear.

---

## Metadata Requirements

The outer `search_pipeline` span must attach metadata for filtering in the LangSmith UI:

| Key | Value |
|---|---|
| `user_id` | authenticated user uuid or `anonymous` |
| `conversation_id` | uuid |
| `env` | `development` / `production` |

Filter by `metadata.user_id` to debug "this specific user got a bad answer."

---

## Streaming + Tracing

The `answer_generation` LCEL span records the **full concatenated output** automatically
— LangChain collects streamed chunks and reports the joined result as the span output.
Verify in the UI that the full answer text appears (not an empty string).

---

## Judge Scores as Trace Feedback

After `judge_answer` returns, attach scores to the outer `search_pipeline` trace as
LangSmith **feedback** (not as span outputs). Use the `langsmith.Client`:

| Feedback key | Value |
|---|---|
| `relevance` | `score / 5` (normalized 0–1) |
| `groundedness` | `score / 5` (normalized 0–1) |

The UI surfaces these in a Quality column; sort by groundedness to find worst-performing
queries.

---

## Debugging Playbook

### "Model gave a weird answer"
1. Open the trace.
2. Inspect `tavily_search` output — were the sources relevant?
3. Inspect `mem0_search` — did bad memories get injected?
4. Inspect `answer_generation` — read the actual prompt sent. Is the citation rule
   present? Is memory context polluting it?
5. Fix at the right layer (prompt, retrieval, or memory).

### "That request was slow"
1. Open the trace — each span shows latency.
2. Typical culprits (ordered by likelihood):
   - Tavily slow → consider timeout.
   - Groq first-token slow → rate-limited? check headers.
   - Mem0 search slow → check Mem0 dashboard.
3. P95 per step visible on the project dashboard.

### "User claims wrong memories"
1. Filter traces by `metadata.user_id`.
2. Inspect `mem0_search` outputs across their recent requests.
3. Cross-check against the Mem0 dashboard for that user_id.

---

## Evals Integration (Optional)

LangSmith's datasets + evaluations feature can run `09-evals.md` test cases against the
deployed pipeline. The local runner in `09-evals.md` is primary; LangSmith version is for
A/B comparisons between prompt revisions.

---

## Quota / Cost

LangSmith free tier (Developer plan):
- 5,000 traces/month, 1 seat, 400 traces/hour.

At 10 searches/day with a handful of demo users, well under free tier. Child spans do
**not** count separately — only the root trace counts toward the 5k limit.

---

## Portfolio Pitch

> "The app has full observability via LangSmith — every search produces a trace covering
> guardrails, retrieval, generation, and post-processing with per-step latency, token
> counts, and inputs/outputs. LCEL steps are auto-traced; async post-processing steps
> use `@traceable`. LLM-as-judge scores attach as feedback on the trace, enabling
> regression detection across prompt changes."
