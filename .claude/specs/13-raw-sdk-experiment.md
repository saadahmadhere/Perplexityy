# Raw-SDK Experiment Specification

The main backend is built with **LangChain LCEL** (see `01-backend.md`). This spec
defines a **parallel reimplementation** of the core search pipeline using **raw SDKs
only** (Groq SDK, Tavily SDK, plain `asyncio`), kept in `experiments/raw_sdk_version/`.

This file defines the **scope, deliverables, and comparison framework**. Code lives in
the experiment folder.

---

## Why This Exists

Portfolio artifact showing you understand what LangChain abstracts. In an interview:
> "I built the pipeline with LangChain LCEL. There's also a raw-SDK version under
> `experiments/` — here's exactly what LangChain is doing for us and what it costs."

This is a stronger answer than "I used LangChain" alone.

---

## Scope

**In scope.** Reimplement the core linear search flow with raw SDKs only:
guardrails → query rewrite → Tavily search → answer generation (streaming).

**Out of scope.** Auth, DB, SSE endpoint, memory, evals, observability, judge,
follow-ups. This is a CLI demo, not a second product.

Timebox: half a day. If it slips, the LangChain backend already carries all the
production value — this is a bonus deliverable.

---

## Folder Structure

```
experiments/
└── raw_sdk_version/
    ├── pipeline.py          # raw SDK implementation
    ├── run.py               # CLI entrypoint: `python run.py "your question"`
    ├── README.md            # side-by-side comparison (see below)
    └── requirements.txt     # groq, tavily-python, python-dotenv only
```

Reuses the backend's `.env` (`GROQ_API_KEY`, `TAVILY_API_KEY`). Fully isolated from
the production backend — never imported by it.

---

## `pipeline.py` — Requirements

Expose a single public function:

```
stream_answer(query: str) -> Iterator[str]
```

The pipeline must, in order:
1. Classify the query (SAFE / UNSAFE / OFF_TOPIC). Non-SAFE raises.
2. Rewrite the query into search keywords.
3. Call the Tavily SDK directly (no LangChain wrapper).
4. Build the message array manually (plain dicts, no `ChatPromptTemplate`).
5. Call the Groq SDK directly with `stream=True`.
6. Yield raw token chunks as they arrive.

No LangChain imports anywhere in this folder.

---

## `run.py` — Requirements

- CLI: `python run.py "your question"` (positional argv joined with spaces).
- If no argv, prompt interactively.
- Load `.env` via `python-dotenv`.
- Print streamed answer chunks to stdout as they arrive.
- Print a trailing newline when done.

---

## `README.md` — Comparison Deliverable

The README is the portfolio artifact. It must contain:

### 1. Line-count + dependency comparison

| Approach | Lines of Python | Key dependencies |
|---|---|---|
| LangChain (production backend) | ~180 | `langchain-groq`, `langchain-community`, `langchain-core` |
| Raw SDK (this) | ~60 | `groq`, `tavily-python` |

(Fill in real numbers once implemented.)

### 2. What LangChain gives you (observed in the production backend)

- Terser pipeline composition via `|` operator (LCEL).
- `ChatPromptTemplate` cleaner than hand-rolled message dicts.
- `TavilySearchResults` wraps the Tavily SDK.
- Automatic LangSmith tracing without extra decorators.
- Built-in `.stream()` on any chain.

### 3. What raw SDKs give you (observed in this experiment)

- **Streaming nuance** — Groq tokens arrive exactly as the SDK yields them; no
  intermediate wrapping, making SSE forwarding more predictable.
- **Full visibility** — the final prompt sent to Groq is a local variable you can
  print or log directly.
- **Smaller dependency surface** — `groq` + `tavily-python` ≈ 5 MB vs LangChain +
  extras ≈ 50 MB. Matters for Render's free-tier cold start.
- **No abstraction leaks** — when something breaks, the stack trace is your code, not
  LangChain internals.

### 4. Where LangChain's abstractions are thinner than they look

- **Mid-stream error recovery** — SSE `error` events for partial-failure UX require
  wrapping LCEL output; the abstraction doesn't help here.
- **Custom retry logic** — per-step retry with backoff is more explicit in raw SDKs.
- **Services LangChain doesn't model** — Mem0, Supabase, auth middleware are raw SDK
  calls regardless; LangChain only helps the LLM + search parts.

### 5. When each choice is right

- **Pick LangChain** when: iterating on prompt chains fast, want automatic tracing,
  team is familiar with LCEL, pipeline is predominantly linear.
- **Pick raw SDKs** when: fine-grained streaming for real-time UX, minimizing
  dependency surface in production, or wiring services without LangChain wrappers.

---

## Acceptance

- `python run.py "What is the Model Context Protocol?"` prints a cited answer
  comparable to the LangChain backend's output.
- README contains all five sections with real line counts.
- Zero LangChain imports in the experiment folder.

---

## Where This Fits in the Plan

**Phase 4.5** — after follow-ups, before evals:

> Build `experiments/raw_sdk_version/` as a standalone CLI.
> Write the comparison README.
> Verify output quality matches the main backend.

---

## Interview Talking Points

- "I chose LangChain for the main backend — LCEL composition is genuinely elegant for
  a linear pipeline and automatic LangSmith tracing saved setup time."
- "There's also a raw-SDK version under `experiments/` — building it showed me exactly
  what LangChain abstracts and helped me understand the tradeoffs."
- "For streaming to a browser, raw SDKs give more predictable chunk behavior — that's
  the main thing I'd reconsider if I rebuilt it."
- "LangChain adds ~50 MB of dependencies. On a latency-sensitive or cold-start-heavy
  deployment I'd weigh that more seriously."
