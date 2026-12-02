# Project Overview — Perplexity Clone

## What We're Building
A full-stack AI-powered search application that mirrors the core Perplexity.ai experience:
- User types a natural language question
- App runs a **7-step AI pipeline**: guardrails → query rewriting → memory retrieval → web search → streaming answer → follow-up generation + LLM-as-judge scoring + memory write (concurrent)
- User can ask follow-up questions in the same thread
- Logged-in users can revisit past searches

## Goals
- **Portfolio showcase**: demonstrate LLM integration, multi-step AI pipelines, guardrails, evals, streaming, full-stack engineering
- **Near-zero cost**: stay within free tiers of all services

## AI Pipeline (5 Groq calls + 2 Mem0 calls per conversation)
1. **Input Guardrails** — classifies query as SAFE / UNSAFE / OFF_TOPIC (Groq)
2. **Query Rewriting** — rewrites conversational question into optimal search keywords (Groq)
3. **Memory Retrieval** — Mem0 semantic search over past user memories
4. **Web Search** — Tavily fetches top 5 sources using the rewritten query
5. **Answer Generation** — Groq streams a cited markdown answer with memory context (SSE to browser)
6. **Post-processing** (concurrent):
   - Follow-up question generation (Groq, 3 suggestions in `done` event)
   - LLM-as-judge scoring (Groq, relevance + groundedness 1–5, logged silently)
   - Mem0 store (background — Mem0 auto-extracts durable facts from Q/A)

## Stack
| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + TypeScript + TailwindCSS |
| Backend | Python 3.11 + FastAPI |
| AI Pipeline | LangChain LCEL (chains) + plain asyncio (concurrent post-processing) |
| LLM | Groq via `langchain-groq` (llama-3.1-8b-instant) |
| Web Search | Tavily via `langchain-community` TavilySearchResults |
| Memory | Mem0 (direct SDK — no LangChain wrapper) |
| Observability | LangSmith (automatic for LCEL; `@traceable` for async steps) |
| Auth + DB | Supabase (Postgres + JWT) |
| Frontend Deploy | Vercel |
| Backend Deploy | Render.com |

## Project Root Structure
```
E:\Perplexityy\
├── .claude/
│   └── specs/           ← you are here
├── .env                 ← API keys (never commit)
├── backend/             ← FastAPI app
├── frontend/            ← React app
├── evals/               ← AI behavior test suite
├── experiments/         ← raw-SDK reimplementation (portfolio comparison)
└── supabase/
    └── migrations/      ← SQL schema files
```

## Spec Files Index
| File | Contents |
|---|---|
| `00-overview.md` | This file — goals, stack, structure |
| `01-backend.md` | FastAPI folder structure, all services, endpoints |
| `02-api-contract.md` | Exact HTTP API + request/response shapes (language-neutral field tables) |
| `03-frontend.md` | React structure, components, hooks |
| `04-database.md` | Full Supabase SQL migration + RLS |
| `05-ui-ux.md` | Page designs, streaming states, color palette |
| `06-prompts.md` | Main answer system prompt + message builder |
| `07-environment-and-deploy.md` | Env vars, Render + Vercel deploy steps |
| `08-ai-pipeline.md` | Full AI pipeline with all prompts (guardrails, rewrite, judge, etc.) |
| `09-evals.md` | Eval test suite specification |
| `10-memory.md` | Cross-conversation memory via Mem0 |
| `11-guardrails.md` | Input regex sweep + LLM classifier (PII/CC/SSN/keys/prompt injection) + output sweep |
| `12-observability.md` | LangSmith tracing — per-step inputs, outputs, latency, token counts, quality feedback |
| `13-raw-sdk-experiment.md` | Raw-SDK reimplementation of the core pipeline — portfolio comparison artifact showing what LangChain abstracts |

## Development Phases
1. **Backend foundation** — FastAPI + full AI pipeline (guardrails → rewrite → Tavily → Groq streaming)
2. **Frontend foundation** — React UI + streaming consumer (no auth yet)
3. **Auth + history** — Supabase auth, JWT middleware, conversation saving
4. **Follow-up questions** — multi-turn conversation state
5. **Evals** — write test cases, run eval suite, verify pipeline behavior
6. **Polish + deploy** — rate limiting, error states, Vercel + Render deploy
7. **Raw-SDK experiment** (optional, post-launch) — reimplement the core pipeline without LangChain in `experiments/` as a portfolio comparison artifact (see `13-raw-sdk-experiment.md`)
