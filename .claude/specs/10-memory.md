# Memory Specification — Mem0

Cross-conversation memory layer so the app can personalize answers over time ("the user
is learning React, prefers concise answers, asked about MCP last week"). We use
**[Mem0 Platform](https://mem0.ai)** (hosted) so we don't have to run an embedding
service, a vector store, or write fact-extraction prompts ourselves.

This file defines **the memory contract and pipeline integration**. SDK usage, client
lifetimes, and error handling live in `backend/app/services/memory.py`.

---

## Why Mem0

- Zero infrastructure — no pgvector tables, no embedding model, no custom extraction prompts.
- One API handles both profile-style facts ("user is learning React") and semantic recall.
- Free tier covers development and portfolio demo traffic.
- Portfolio signal: awareness of the AI tooling ecosystem.

---

## Setup

1. Sign up at [app.mem0.ai](https://app.mem0.ai), copy API key.
2. Set `MEM0_API_KEY` in backend `.env` (see `07-environment-and-deploy.md`).
3. Add `mem0ai` to `backend/requirements.txt`.

---

## Service Contract — `services/memory.py`

Two functions, both async, both must **degrade silently** on any error (log and return a
safe default — memory is enhancement, never a critical path).

### `search_memories(user_id, query, limit=5) → list[str]`
- Returns up to `limit` memory strings relevant to `query`, ranked by Mem0.
- On any error (timeout, auth, network) → returns `[]`.
- Must emit a `mem0_search` trace span (see `12-observability.md`).

### `store_conversation(user_id, query, answer) → None`
- Hands the Q/A turn to Mem0, which extracts durable facts asynchronously on their side.
- Fire-and-forget; caller does not await the result in-request.
- On any error → log, return. Never raises.
- Must emit a `mem0_store` trace span.

No other memory methods. If future features need deletion/listing, add them with
contracts here first.

---

## Pipeline Integration

```
User query
    ▼
[1] GUARDRAILS
    ▼
[2] QUERY REWRITING
    ▼
[3] MEMORY RETRIEVAL         ← search_memories(user_id, rewritten_query)
    ▼                          returns list[str]; empty list is fine
[4] WEB SEARCH (Tavily)
    ▼
[5] ANSWER GENERATION        ← system prompt includes memory block if non-empty
    ▼  (background, concurrent with 6a/6b)
[6c] MEM0 STORE              ← store_conversation(user_id, query, full_answer)
```

See `08-ai-pipeline.md` for the full pipeline diagram including guardrails and judge.

---

## System Prompt Memory Block

When memories are non-empty, the answer-generation system prompt is prepended with a
`RELEVANT MEMORIES ABOUT THIS USER` section. Full prompt text is owned by `06-prompts.md`.

Requirements for that section:
- Lists memory strings as bullet points.
- Instructs the model: use memories to personalize, but prioritize web sources.
- Instructs the model: **never cite memories** — citations `[N]` always refer to web
  sources only.
- When memories list is empty → the memory block is omitted entirely (no empty header).

---

## Database Changes

**None.** Mem0 holds all memory state. Specifically, `04-database.md` has no
`profiles.memory` column and no `conversation_memories` table.

---

## Cost Envelope

Per conversation on top of the Groq calls documented in `08-ai-pipeline.md`:
- 1 Mem0 search (~100 ms).
- 1 Mem0 store (background, not user-visible).

Mem0's internal LLM calls for fact extraction are on their dime on the free tier.

---

## Verification

1. In session A, have a conversation about React.
2. In a new session B, ask: "what frontend library did we discuss?"
3. During retrieval, Mem0 should surface a memory referencing React.
4. The answer should incorporate it naturally **without** citing it as `[N]`.
5. Mem0 dashboard (app.mem0.ai) shows the extracted facts for that `user_id`.
