# Prompt Engineering Specification

Defines the **behavior and rules** the answer-generation prompt must enforce, and the
**message-array shape** the backend must assemble. The actual prompt text, user-message
builder, and SDK call all live in `backend/app/prompts.py` / `services/groq.py`.

See also:
- `08-ai-pipeline.md` — pipeline-level prompt requirements for guardrails, query
  rewrite, follow-ups, and LLM-as-judge.
- `10-memory.md` — memory-block prepend rules.

---

## System Prompt — Required Behavior

The system prompt for Step 5 (answer generation) must enforce:

**Citation rules (strict).**
- Every factual claim is followed by an inline citation of the form `[N]` where `N`
  maps positionally to the `SOURCES` list in the user message.
- Citations appear immediately after the clause they support, before punctuation.
- Multiple sources supporting one claim combine as `[1][3]`.
- The model never invents a citation number not present in the sources list.
- The model does not emit a trailing "References" / "Sources" section — the UI renders
  sources separately.

**Grounding.**
- The model answers **only** from the provided sources.
- If the sources don't support an answer, the model replies with a fixed sentence
  indicating insufficient sources, and does not fall back on general knowledge.
- Disagreements between sources are called out neutrally.

**Style.**
- Lead with a 1–2 sentence direct answer, then expand.
- Markdown allowed: short paragraphs, bullet lists, `**bold**`. Headings limited to
  `###` or smaller (no `#`, `##`).
- Neutral, factual tone.

**Length.**
- 150–400 words. Longer only when the question clearly requires it.

**Memory interplay** (when memory block is present — see `10-memory.md`).
- Use memories to personalize phrasing or emphasis.
- **Never** cite memories. Citation numbers refer only to web sources.

**PII hygiene.**
- Don't emit PII (emails, phone numbers, credit cards, SSNs, API keys) even if sources
  contain them. The output sweep (`11-guardrails.md § Layer C`) is a safety net, not a
  primary defense.

---

## User-Message Shape

Each user message sent to the generator includes two labeled blocks in this order:

```
QUESTION:
<the query>

SOURCES:
[1] <title>
URL: <url>
<snippet, truncated to 800 chars>

[2] ...
```

Rules:
- Source indices are 1-based and positional — index `N` corresponds to the `N`-th item
  in the ordered list the backend passes in.
- The snippet is pre-truncated by `services/tavily.py`.

---

## Message Array Construction (Follow-ups)

For each request the backend assembles:

1. One `system` message containing the system prompt (with memory block prepended if
   applicable).
2. The **last 2 Q/A pairs** from history as alternating `user` / `assistant` messages,
   in chronological order. Each prior `user` message retains its own `SOURCES` block
   from that turn.
3. The current `user` message built as above.

**Citation numbering resets per turn** — `[1]` always refers to that turn's sources.
The model is told this is expected by virtue of each user turn carrying its own list.

**Why last 2 pairs only.** Prevents quadratic token growth. The most recent exchange
carries the context the follow-up depends on; earlier turns rarely add value and
balloon the prompt.

---

## Generation Parameters

| Parameter | Value | Reason |
|---|---|---|
| Model | `llama-3.1-8b-instant` (via `GROQ_MODEL`) | Free-tier, fast, good-enough quality |
| Temperature | `0.2` | Faithful summarization, not creative generation |
| Max tokens | `800` | ≈ 600 words; caps worst-case latency and cost |
| Stream | `true` | SSE forwarding to the browser |

Non-generation calls (guardrails, rewriter, follow-ups, judge) use their own
parameters documented in `08-ai-pipeline.md`.
