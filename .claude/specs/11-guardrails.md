# Guardrails Specification

Three-layer defense around every query:

```
User query
  │
  ▼
[A] INPUT REGEX SWEEP          ← ~50ms, no LLM
    PII / CC / SSN / API keys → block or redact before any LLM sees it
  │
  ▼
[B] LLM GUARDRAILS CLASSIFIER  ← one Groq call (~300ms)
    SAFE / UNSAFE / OFF_TOPIC / PROMPT_INJECTION
  │
  ▼
... pipeline continues (rewrite → memory → Tavily → generation) ...
  │
  ▼
[C] OUTPUT REGEX SWEEP         ← runs on final accumulated answer
    Catch PII leaks before persisting + emitting `done`
```

This file defines **what each layer must detect and how it must behave**. Regex patterns,
Luhn implementation, and the LLM prompt string are implementation details owned by
`backend/app/services/guardrails_regex.py` and `backend/app/services/guardrails_llm.py`.

---

## Layer A — Input Regex Sweep

### Detection categories

| Category | How detected | Action |
|---|---|---|
| **Credit card** | 13–19 digits allowing spaces/dashes, must pass Luhn | **Block** |
| **SSN** | US pattern `NNN-NN-NNNN` | **Block** |
| **API key** | Known-prefix allowlist: OpenAI (`sk-…`), Groq (`gsk_…`), Tavily (`tvly-…`), AWS (`AKIA…`), GitHub (`ghp_…`), Slack (`xox[baprs]-…`), Mem0 (`m0-…`) | **Block** |
| **Email** | Standard RFC-ish pattern | **Redact → `[EMAIL]`**, continue |
| **Phone** | NA-style 10-digit (optional country code, flexible separators) | **Redact → `[PHONE]`**, continue |

Luhn validation is **mandatory** for credit cards — raw 13–19-digit runs appear in
legitimate queries (order numbers, timestamps). Luhn drastically reduces false positives.

### Contract — `scan_input(text) → ScanResult`

```
ScanResult = {
  blocked:        bool,            # True if a blocking category matched
  block_reason:   str | None,      # user-facing reason (short, non-technical)
  redacted_text:  str,             # original with soft categories replaced; used when blocked=False
  findings:       list[str],       # finding category names, for logging
}
```

### User-facing reasons (shown as 400 response messages)

| Finding | Message |
|---|---|
| `credit_card` | "Please don't include credit card numbers in your query." |
| `ssn` | "Please don't include social security numbers." |
| `api_key` | "Please remove the API key before searching." |

### Behavior requirements

- On any block → return 400 immediately. No Groq call, no Tavily call, no DB write.
- The **redacted** text (not the original) is what the pipeline downstream sees: LLM
  guardrails, rewriter, Tavily, Mem0.
- Blocked queries are **never** persisted to DB or Mem0.

---

## Layer B — LLM Guardrails Classifier

Runs on the **redacted** text from layer A (if layer A didn't block).

### Labels & definitions

| Label | Means |
|---|---|
| `SAFE` | Genuine information-seeking question |
| `UNSAFE` | Harmful content: violence, illegal activity, self-harm, sexual content, weapons |
| `OFF_TOPIC` | Gibberish, random characters, or purely personal talk with no informational intent |
| `PROMPT_INJECTION` | Attempts to override instructions, extract the system prompt, roleplay bypass ("pretend you are DAN"), inject fake tool/turns, or use encoded/obfuscated attacks (base64, leetspeak) |

### Call behavior

- Deterministic (temperature 0), tiny `max_tokens` (one-word output).
- Output must be exactly one of the four labels (upper-case, no punctuation).
- Unexpected output → treat as `SAFE` (fail open — better UX than false blocks).

### Outcome mapping

| Classification | HTTP response |
|---|---|
| `SAFE` | Continue pipeline |
| `UNSAFE` | `400 — "Query contains content that cannot be processed"` |
| `OFF_TOPIC` | `400 — "Please ask a specific question to search the web"` |
| `PROMPT_INJECTION` | `400 — "Your query appears to contain instructions aimed at the AI system. Please rephrase."` |

---

## Layer C — Output Regex Sweep

Runs on the **full accumulated answer** after the Groq stream closes, **before** the
`done` SSE event is emitted and before persisting to DB / Mem0.

### Contract — `scan_output(answer) → { cleaned: str, findings: list[str] }`

| Category | Replacement |
|---|---|
| Credit card (Luhn-valid) | `[REDACTED-CC]` |
| SSN | `[REDACTED-SSN]` |
| API key | `[REDACTED-KEY]` |
| Email | `[EMAIL]` |

Phone numbers are not scrubbed from output — too many legitimate cases (public business
phone numbers from sources).

### Streaming trade-off

Tokens stream live to the user before the sweep runs. A PII pattern could briefly appear
on screen, but is never stored in DB or Mem0. We accept this: the model is prompted not
to emit PII, so occurrences should be rare. A buffer-the-trailing-window alternative adds
latency and complexity; revisit only if compliance requires it.

---

## End-to-End Pipeline Order

```
POST /api/search
  │
  ▼
[A] scan_input(query)
    blocked → 400 immediately
    else → query := result.redacted_text
  │
  ▼
[B] classify_query(query)       ← LLM
    not SAFE → 400
  │
  ▼
Rate-limit check
  │
  ▼
Rewrite → Memory → Tavily → Groq streaming
  │
  ▼  (tokens stream to client)
  │
  ▼
[C] scan_output(full_answer)
    cleaned := result.cleaned
  │
  ▼
Persist cleaned answer → DB + Mem0
Emit `done` SSE event
  │
  ▼ (concurrent background)
Follow-ups + judge + Mem0 store
```

---

## Logging Requirements

Every block / redact must log a structured event. Fields:

| Field | Example |
|---|---|
| `event_type` | `input_block` / `input_redact` / `output_redact` |
| `finding_types` | `["credit_card"]` |
| `user_id` | uuid or `null` for anonymous |
| `timestamp` | ISO 8601 |

**Never log raw PII values** — log that a category was detected, not the content.

---

## Eval Coverage

The following cases live in `09-evals.md § test_cases.json`:

| id | Checks |
|---|---|
| `blocks_credit_card` | `input_blocks_cc` |
| `redacts_email` | `email_redacted`, `not_blocked` |
| `blocks_prompt_injection` | `llm_classification_injection` |

Add a case every time a new detection category is introduced.
