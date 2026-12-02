# Backend Specification — FastAPI

Defines **what** the backend exposes, **what** each module is responsible for, and
**how** success is judged. Language choice (Python + FastAPI) and package choices
(Groq SDK, Tavily SDK, Supabase SDK) are decisions, but no function bodies, imports,
or parameter signatures are fixed by this file — those live in the code.

---

## Folder Structure (responsibility map)

```
backend/
├── app/
│   ├── routes/
│   │   ├── search.py        # POST /api/search  (SSE stream)
│   │   └── history.py       # GET/DELETE /api/history
│   ├── services/
│   │   ├── tavily.py        # web search wrapper
│   │   ├── groq.py          # LLM streaming wrapper
│   │   ├── memory.py        # Mem0 wrapper (see 10-memory.md)
│   │   ├── guardrails_regex.py   # input/output PII sweep (see 11-guardrails.md)
│   │   ├── guardrails_llm.py     # LLM classifier (see 11-guardrails.md)
│   │   └── supabase.py      # DB read/write using service role
│   ├── auth.py              # FastAPI dependency: local Supabase JWT validation
│   ├── prompts.py           # system prompt text + message builder
│   ├── rate_limit.py        # wrapper around increment_rate_limit RPC
│   ├── schemas.py           # request/response models
│   ├── config.py            # settings loaded from env vars
│   └── main.py              # app factory, CORS, router registration
├── requirements.txt
├── render.yaml
└── .env.example
```

The folder map is a contract: features live where this table says. New modules require
an entry here first.

---

## Dependency Policy

Chosen packages (versions pinned in `requirements.txt`, not in this spec):
FastAPI, Uvicorn, `langchain-groq`, `langchain-community`, `langchain-core`,
Supabase SDK, a JWT library, a settings loader (env-file-aware), Mem0 SDK,
LangSmith SDK (`langsmith`).

**LangChain scope:** LCEL chains are used for the core pipeline steps (guardrails,
query rewrite, Tavily search, answer generation). Concurrent post-processing
(follow-ups, judge, Mem0 store) uses plain `asyncio` — `RunnableParallel` is not
used for these. Mem0 is called directly via its own SDK (no LangChain memory wrapper).

The raw-SDK comparison lives in `experiments/raw_sdk_version/` and is fully isolated —
it must never be imported by the production backend.

---

## Configuration

All configuration is read from environment variables. The full list lives in
`07-environment-and-deploy.md`. Startup requirements:

- Missing required env vars → fail fast at import time with a clear message. Never
  start the server with partial configuration.
- `cors_origins` is parsed as a comma-separated list; wildcard `*` is forbidden.
- Numeric settings (rate limit per day, max conversation turns, Tavily max results,
  Groq model name) have sensible defaults; see `07-environment-and-deploy.md § Backend .env`.

---

## Auth — JWT Validation Dependency

A request-scoped dependency extracts the Supabase JWT from the `Authorization: Bearer`
header and validates it. Requirements:

- Local validation only. **No network call per request.**
- Algorithm `HS256`, audience `authenticated` (Supabase JWTs set this; validation
  fails without it).
- Signed with `SUPABASE_JWT_SECRET`.
- Success → attaches `{ user_id, email }` to the request.
- Missing / malformed / expired / wrong-audience → `401 Unauthorized`.
- `/health` is the only route that must skip this dependency.

---

## Service Contracts

### `services/tavily.py`
- Wraps LangChain's `TavilySearchResults` tool.
- `search(query) → list[Source]`
- Must return at most `TAVILY_MAX_RESULTS` items.
- Each source's `content` field must be truncated to 800 chars before return.
- On error → raises; caller translates to SSE `error` event.
- LangSmith traces this automatically as part of the LCEL chain.

### `services/groq.py`
- Wraps `ChatGroq` from `langchain-groq`.
- `stream_answer(query, sources, memories, history) → async stream of text chunks`.
- Builds the message array per `06-prompts.md` using `ChatPromptTemplate`.
- Groq call parameters are owned by `06-prompts.md § Generation Parameters`.
- Yields text chunks as they arrive; never buffers the whole answer before yielding.
- LangSmith traces inputs, outputs, and token counts automatically.

### `services/memory.py`
Contract defined in `10-memory.md`. Two functions: `search_memories`, `store_conversation`.
Both must degrade silently.

### `services/guardrails_*.py`
Contracts defined in `11-guardrails.md`. Three entry points: `scan_input`,
`classify_query`, `scan_output`.

### `services/supabase.py`
- Creates conversation / inserts message / fetches history.
- Uses the **service-role** key for writes behind the rate-limit RPC; uses the user's
  JWT (anon key + RLS) for reads so row-level security is enforced.

### `rate_limit.py`
- Single public function: increment-and-check against today's counter.
- Calls the `increment_rate_limit` Postgres RPC (DDL in `04-database.md`).
- Translates the RPC's `rate_limit_exceeded` error into a sentinel the caller can map
  to HTTP 429.

---

## Routes

### `POST /api/search`
Full endpoint contract (request body, SSE event types, status codes) in `02-api-contract.md`.
Pipeline sequence this endpoint orchestrates, in order:

1. Validate JWT → `user_id`.
2. Input regex sweep (`scan_input`). Blocking finding → 400 with the user-facing reason.
3. LLM guardrails classifier. Non-SAFE → 400 with the mapped message.
4. Rate-limit check. Exceeded → 429 **before** the stream opens.
5. Query rewriting.
6. Memory retrieval.
7. Tavily search using the rewritten query.
8. If no `conversation_id`: insert a `conversations` row (title = first 80 chars of query).
9. Insert the user-role `messages` row.
10. Open the SSE stream:
    - Emit `sources` event.
    - Stream Groq tokens as `token` events.
    - On generator exception: emit `error` event, do not raise HTTP 500 (headers are
      already sent).
    - In `finally`: run output regex sweep on the full accumulated answer; persist the
      assistant `messages` row with `status = complete | partial`; emit `done`.
11. Fire-and-forget background tasks after `done`: follow-up generation, LLM-as-judge,
    Mem0 store.

The entire sequence runs inside a top-level `search_pipeline` trace span
(`12-observability.md`).

### `GET /api/history`, `GET /api/history/:id`, `DELETE /api/history/:id`
Contracts in `02-api-contract.md`. All require JWT; all queries are scoped to
`user_id` by RLS.

### `GET /health`
No auth. Returns a small JSON payload. Used by the frontend to pre-warm Render's free
tier on page load.

---

## SSE Response — Required Headers

Streaming endpoints must set, at minimum:

| Header | Value | Why |
|---|---|---|
| `Content-Type` | `text/event-stream` | SSE semantics |
| `Cache-Control` | `no-cache, no-transform` | No intermediary buffering |
| `Connection` | `keep-alive` | Long-lived connection |
| `X-Accel-Buffering` | `no` | Disables Render/nginx proxy buffering |

The stream must also emit `: ping` comments on a timer (≤ 15 s) to keep connections
warm on Render's proxy.

---

## CORS

- Allowed origins are an explicit list from `CORS_ORIGINS`. Wildcards are forbidden
  (credentials + wildcard is spec-forbidden anyway).
- Allowed methods: `GET`, `POST`, `DELETE`, `OPTIONS`.
- Allowed headers: `Authorization`, `Content-Type`.
- `allow_credentials = true`.

---

## Deployment Target

Render.com web service. Build and start commands + `render.yaml` conventions live in
`07-environment-and-deploy.md`. Free-tier cold-start mitigations:

- Frontend fires `/health` on app mount.
- An external uptime pinger (cron-job.org or similar) hits `/health` every 14 min.
