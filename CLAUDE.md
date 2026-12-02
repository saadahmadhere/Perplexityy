# Claude Code Project Context — Perplexity Clone ("Radiant Creek")

Persistent context for Claude Code. Read this first before touching the repo.

## What This Is

Portfolio-grade Perplexity.ai clone. Streaming AI search with guardrails, memory, web
retrieval, citations, follow-ups, LLM-as-judge scoring, and full LangSmith observability.

## Source of Truth

**Specs live in `.claude/specs/`.** Every behavioral question is answered there. Read
specs before writing code — never guess a contract.

- `00-overview.md` — stack, structure, phases
- `01-backend.md` — FastAPI folders + service contracts
- `02-api-contract.md` — HTTP + SSE event shapes
- `03-frontend.md` — React modules + hook contracts
- `04-database.md` — Supabase DDL + RLS
- `05-ui-ux.md` — page/streaming states, color palette
- `06-prompts.md` — answer-prompt behavior requirements
- `07-environment-and-deploy.md` — env vars, Render + Vercel
- `08-ai-pipeline.md` — 7-step pipeline, LCEL + asyncio
- `09-evals.md` — eval test cases + check catalog
- `10-memory.md` — Mem0 contract
- `11-guardrails.md` — three-layer guardrails
- `12-observability.md` — LangSmith tracing
- `13-raw-sdk-experiment.md` — post-launch comparison artifact

Project plan: `C:\Users\Lenovo\.claude\plans\i-want-to-make-radiant-creek.md`

## Stack (Committed)

- Frontend: React 18 + Vite + TypeScript + Tailwind, deployed to Vercel
- Backend: Python 3.11 + FastAPI, deployed to Render
- Pipeline: **LangChain LCEL** (steps 1–5) + plain `asyncio` (steps 6a/6b/6c)
- LLM: Groq via `langchain-groq` (llama-3.1-8b-instant)
- Search: Tavily via `langchain-community.TavilySearchResults`
- Memory: Mem0 direct SDK (wrapped as `RunnableLambda` inside LCEL)
- Tracing: LangSmith (auto for LCEL; `@traceable` for async post-processing)
- Auth + DB: Supabase (Postgres + JWT, local JWT decode with `python-jose`)

## Pipeline Shape (memorize)

```
[1] guardrails → [2] rewrite → [3] mem0 search → [4] tavily → [5] answer (SSE stream)
                                                                      │
                                                     ┌────────────────┼────────────────┐
                                                [6a] follow-ups   [6b] judge      [6c] mem0 store
                                                                 (all fire-and-forget)
```

## Project Conventions

- **Specs are contracts, not code.** Never inline implementation code into specs.
- **LangChain-first.** Prefer LCEL composition over raw SDK calls in `backend/app/`.
- **Mem0 is the exception.** No LangChain wrapper exists; call the SDK directly inside
  a `RunnableLambda`.
- **Local JWT decode only** — no network calls per request for auth. `audience="authenticated"`.
- **Rate limit via SECURITY DEFINER RPC** — atomic, bypasses RLS.
- **SSE headers matter:** `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`.
- **Never use native `EventSource`** on the frontend (GET only, no `Authorization` header).

## Never-Do List

- Never put `SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `TAVILY_API_KEY`, `MEM0_API_KEY`, or
  `SUPABASE_JWT_SECRET` in any `VITE_*` var — Vite inlines into the client bundle.
- Never block the request on Mem0 or judge failures — degrade silently.
- Never raise HTTP 500 mid-stream — emit an `error` SSE event instead (headers are gone).
- Never commit `.env` / `.env.local`.

## Key Env Vars

Backend `LANGCHAIN_*` prefix (not `LANGSMITH_*`) — LCEL auto-tracing requires it.
Full list in `07-environment-and-deploy.md`.

## When Starting a New Task

1. Read the relevant spec file(s) first.
2. If a spec contradicts the code or is ambiguous, update the spec before coding (ask for user permission first before updating the spec, giving him the full context of the contradiction).
3. Keep responses terse; the user prefers short updates and will ask for depth.
