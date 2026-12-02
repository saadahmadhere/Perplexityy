# AI Pipeline Specification

Defines the multi-step AI pipeline that runs on every search. Each step is a separate LLM
call with a focused purpose — this is what makes the app "AI-heavy" rather than a simple
chat wrapper.

This file defines **requirements and behavior**. Prompt text, LCEL chain wiring, and
SDK-specific details are implementation concerns owned by `backend/app/services/`.

## Implementation Approach

**Steps 1–5** (guardrails → rewrite → memory → Tavily → answer) form a **linear
LangChain LCEL chain**. Each step is a `Runnable`; they compose with `|`. LangSmith
traces the whole chain automatically with no extra decorators needed.

**Mem0 in the LCEL chain (step 3).** Mem0 has no LangChain wrapper. It is integrated
as a `RunnableLambda` that calls the Mem0 SDK directly and injects the returned memory
strings into the chain's running state. It participates in the LCEL chain (and is
therefore auto-traced) but its internals use the Mem0 SDK, not LangChain primitives.

**Steps 6a / 6b / 6c** (follow-ups, judge, Mem0 store) run as plain `asyncio` tasks
after the stream closes — not as LCEL. Plain `asyncio.gather` is used here because
the steps are fire-and-forget and don't benefit from chain composition.

---

## Full Pipeline

```
User query
    │
    ▼
[1] INPUT GUARDRAILS          ← Groq, non-streaming
    │   Classifies query; unsafe/off-topic → 400, no further cost
    ▼
[2] QUERY REWRITING           ← Groq, non-streaming
    │   Rewrites conversational question → search keywords
    ▼
[3] MEMORY RETRIEVAL          ← Mem0 (see 10-memory.md)
    │   Semantic search over user's past memories
    ▼
[4] WEB SEARCH                ← Tavily (not LLM)
    │   Top 5 sources using the rewritten query
    ▼
[5] ANSWER GENERATION         ← Groq, STREAMING
    │   Cited markdown answer, SSE tokens to client
    ▼  (after stream closes, concurrent background)
   ┌──────────────────────────────┐
   ▼              ▼                ▼
[6a] FOLLOW-UPS  [6b] JUDGE      [6c] MEM0 STORE
     3 suggestions   relevance +    background fact
     in `done`       groundedness   extraction
                     logged
```

**Design rule:** Steps 6a / 6b / 6c run concurrently after the stream closes. The `done`
SSE event carries the follow-up questions. Scoring and memory writes are fire-and-forget —
the user never waits.

See also: `11-guardrails.md` (regex layers wrap step 1), `12-observability.md` (tracing
wraps every step).

---

## Step 1 — Input Guardrails (LLM Classifier)

**Purpose.** Catch harmful, nonsensical, or prompt-injection queries before spending
Tavily + generation credits.

**Classification labels.** `SAFE`, `UNSAFE`, `OFF_TOPIC`, `PROMPT_INJECTION`.
Full category definitions and outcome mapping live in `11-guardrails.md § Layer B`.

**Behavior requirements.**
- Deterministic (temperature 0), one-word output.
- Fail-open: unexpected output is treated as `SAFE`. Better UX than false blocks.
- Must emit a trace span named `guardrails_llm` (see `12-observability.md`).

---

## Step 2 — Query Rewriting

**Purpose.** Transform conversational question into an optimal web-search query.

**Behavior requirements.**
- Strip filler ("what is", "can you tell me", "I want to know").
- Preserve proper nouns, technical terms, acronyms.
- Output is a single line, ≤ 10 words, no surrounding quotes or trailing punctuation.
- Low temperature (near-deterministic) so repeated queries produce stable rewrites (enables the Tavily cache in § Caching Layer to hit).
- **Fallback:** on error, empty output, or > 10-word output, fall through with the
  original query unchanged. Rewriting must never block the pipeline.

**Acceptance examples.**

| Input | Expected rewrite shape |
|---|---|
| "what's the deal with mcp?" | A short keyword phrase containing `Model Context Protocol` or `MCP` |
| "who created python programming language" | Keywords including `Python` and `creator`/`history` |
| "is react still worth learning in 2025?" | Keywords including `React` and `2025` |

Evals in `09-evals.md` assert the general shape, not an exact string.

---

## Step 3 — Memory Retrieval

Covered in `10-memory.md`. Contract summary: given `(user_id, query)` return up to N
short memory strings for injection into step 5's prompt. Must degrade silently on error.

---

## Step 4 — Web Search (Tavily)

Uses the **rewritten** query from step 2, not the original. Contract defined in
`01-backend.md § services/tavily.py`. Returns up to `TAVILY_MAX_RESULTS` sources with
`title`, `url`, `snippet`, `content`, `favicon`.

---

## Step 5 — Answer Generation (Streaming)

Prompt and message-builder contract in `06-prompts.md`. Streaming contract (SSE events,
headers, error handling) in `02-api-contract.md` and the plan's "Streaming" section.

**Pipeline-level requirements for this step:**
- Must receive: rewritten query, Tavily sources, retrieved memories, prior turns (≤ 2
  Q/A pairs).
- Must emit `sources` event before the first `token` event.
- Full accumulated answer is passed through output guardrails (`11-guardrails.md § C`)
  before persistence.

---

## Step 6a — Follow-up Question Generation

**Purpose.** Suggest 3 natural next questions to display as chips after the answer.

**Behavior requirements.**
- Exactly 3 questions.
- Each question ≤ 12 words.
- Questions are distinct — no overlapping topics.
- Higher temperature OK (creativity wanted here).
- Returned in the `done` SSE event under `follow_up_questions`.
- On parse failure → return `[]`; UI simply shows no chips.

---

## Step 6b — LLM-as-Judge Scoring

**Purpose.** Automatic answer-quality measurement. Never surfaced to the user — logged
to DB and as LangSmith feedback (see `12-observability.md`).

**Scoring dimensions.**
- **Relevance** (1–5): does the answer address the question?
- **Groundedness** (1–5): is every claim supported by the cited sources?

**Rubric anchors.**
- `1` — completely off-topic / contradicts sources.
- `3` — partially relevant / partially grounded.
- `5` — directly answers / every claim is source-supported.

**Behavior requirements.**
- Deterministic (temperature 0).
- Output: strict JSON `{"relevance": int, "groundedness": int}`.
- Both values are integers in `[1, 5]`.
- On parse failure → store `null`; never block the main flow.
- Persisted to `messages.quality_score` (JSONB).

---

## Step 6c — Memory Write

Covered in `10-memory.md`. Fire-and-forget background call that lets Mem0 extract
durable facts from the Q/A turn.

---

## Caching Layer

Purpose: reduce Tavily quota burn (1000 req/month free tier) and smooth repeated
guardrail classifications. **In-process TTL cache only** — no Redis. Render's single
worker keeps this simple; cache is lost on restart (acceptable).

| Cache | Key | Value | TTL | Where |
|---|---|---|---|---|
| Tavily results | `rewritten_query` (lowercased, stripped) | `List[Source]` | 30 min | wraps `services/tavily.py` |
| Guardrails classification | `sha1(raw_query)` | label (`SAFE` / `UNSAFE` / …) | 10 min | wraps `guardrails_llm` step |

Requirements:
- Cache hit must emit a trace span attribute `cache_hit=true` on the wrapping step so
  LangSmith shows which requests were cached.
- Cache misses behave as if no cache existed — no fallback logic, no retry.
- Max 512 entries per cache (simple LRU eviction); memory footprint stays trivial.
- Never cache per-user data (memories, user queries verbatim). Tavily cache is global
  because the rewritten query is already generic keywords.
- Cache is bypassable for debugging via env var `CACHE_DISABLED=true`.

Not cached (and why): answer generation (streamed, user-specific context, memory-mixed),
Mem0 lookups (per-user), judge scores (already fire-and-forget), follow-ups (per-answer).

---

## Lightweight Groundedness Check (Non-LLM)

Before persisting the answer, run a cheap regex check: does the answer contain at least
one `[N]` where `N` maps to a real source index (1..len(sources))?

- If no valid citation present → log a warning tagged `ungrounded_answer` with
  conversation + message IDs. Do not block the response.
- Used as a prompt-regression signal when combined with judge scores.

---

## DB Schema Additions

Added to the `messages` table (DDL lives in `04-database.md`):

| Column | Type | Purpose |
|---|---|---|
| `quality_score` | `jsonb` | `{"relevance": 4, "groundedness": 5}` or `null` |
| `rewritten_query` | `text` | What Tavily actually searched |

---

## `done` SSE Event Shape

```json
{
  "message_id": "<uuid>",
  "conversation_id": "<uuid>",
  "follow_up_questions": [
    "How does MCP compare to function calling?",
    "Which AI models support MCP natively?",
    "How do you build an MCP server?"
  ]
}
```

(Canonical event schema lives in `02-api-contract.md`.)

---

## Cost Envelope — Per Search (Worst Case)

| Call | Tokens in (est.) | Tokens out (est.) | Latency (est.) |
|---|---|---|---|
| Guardrails | ~50 | ~5 | ~200 ms |
| Query rewrite | ~40 | ~30 | ~300 ms |
| Memory retrieval (Mem0) | — | — | ~200 ms |
| Answer generation (streaming) | ~2000 | ~800 | ~3–5 s |
| Follow-up generation | ~50 | ~120 | ~400 ms |
| LLM-as-judge | ~1500 | ~30 | ~500 ms |

**Groq total:** ~3,640 in + ~985 out per search. Free tier (14,400 req/day,
6,000 tokens/min) is comfortably within limits at 10 searches/user/day.
