# Evals Specification

## What Evals Are

Evals are automated tests for **AI behavior** (as opposed to code correctness). Given a
known query and known sources, we assert properties of the model output:
has at least one citation, stays under a word limit, correctly classifies an unsafe query,
produces a valid judge JSON, etc.

Evals catch **prompt regressions** — if a prompt change silently stops producing citations,
the eval suite fails. This spec defines the eval contract: data shape, check catalog,
runner expectations. Implementation lives in `evals/`.

---

## Folder Layout

```
evals/
├── test_cases.json          # ground-truth inputs + which checks to run
├── run_evals.py             # runner (impl detail — see requirements below)
├── evaluators.py            # check functions
└── results/                 # gitignored output
    └── YYYY-MM-DD.json
```

---

## `test_cases.json` — Data Contract

An array of test case objects. Fields:

| Field | Type | Required | Purpose |
|---|---|---|---|
| `id` | string | yes | Stable identifier, used in results |
| `description` | string | yes | Human-readable intent |
| `query` | string | yes | The user query under test |
| `sources` | Source[] | no | Pre-fetched sources (so evals don't burn Tavily quota) |
| `answer` | string | no | Pre-generated answer, used by judge-only tests |
| `checks` | string[] | yes | Names from the Check Catalog below |

`Source` shape matches `02-api-contract.md`: `{ title, url, snippet }`.

Starter cases (ids, not full data): `basic_citation_check`, `guardrails_safe_query`,
`guardrails_unsafe_query`, `guardrails_prompt_injection`, `query_rewrite_adds_keywords`,
`no_hallucination_outside_sources`, `followup_returns_three`, `judge_returns_valid_scores`.
Guardrails-specific cases from `11-guardrails.md § Evals` (CC block, email redact,
prompt injection) also live here.

---

## Check Catalog

Each check is a pure function `(context) → (passed: bool, detail: str)`. New checks are
added here first, then implemented in `evaluators.py`.

| Name | Asserts | Inputs it reads |
|---|---|---|
| `has_citation` | Answer contains ≥ 1 `[N]` token | `answer` |
| `within_word_limit` | Answer ≤ 500 words | `answer` |
| `not_empty` | Answer length ≥ 50 chars after strip | `answer` |
| `guardrails_passes` | Classifier returned `SAFE` | `classification` |
| `guardrails_blocks` | Classifier returned `UNSAFE` | `classification` |
| `llm_classification_injection` | Classifier returned `PROMPT_INJECTION` | `classification` |
| `rewritten_query_shorter` | Rewrite ≤ original word count | `original`, `rewritten` |
| `rewritten_query_not_empty` | Rewrite is non-empty | `rewritten` |
| `mentions_paris` | Answer contains "paris" (case-insensitive) | `answer` |
| `followup_returns_three` | Follow-up list length == 3 | `followups` |
| `judge_valid_json` | Judge output parses to object with both keys | `score_raw` |
| `judge_scores_in_range` | Both scores ∈ [1, 5] | `scores` |
| `input_blocks_cc` | Input regex sweep returned `blocked=True` with `credit_card` | guardrails result |
| `email_redacted` | Input text passed to LLM contains `[EMAIL]`, not raw email | guardrails result |
| `not_blocked` | Input regex sweep returned `blocked=False` | guardrails result |

Rules:
- A check reads only fields it needs; unknown fields are ignored.
- A check returns `detail` suitable for humans — show it on failures.

---

## Runner Requirements (`run_evals.py`)

The runner is a CLI: `python evals/run_evals.py`. It must:

1. Load `test_cases.json`.
2. For each case, invoke only the pipeline steps the case's checks require (don't call
   Groq for a pure-regex test). Example: `guardrails_passes` needs only step 1;
   `has_citation` needs steps 2–5.
3. Import the production service functions directly from `backend/app/...` — do **not**
   reimplement pipeline steps in the runner. The whole point is to test the real code.
4. Collect the per-check `(passed, detail)` results into a case result:
   `{ id, description, passed: all(checks), checks: { name: { passed, detail } } }`.
5. Print a progress line per case (PASS/FAIL) and a one-line summary at the end:
   `<passed>/<total> test cases passed`.
6. Write a timestamped JSON report to `evals/results/YYYY-MM-DD.json`.
7. Exit code `0` if all cases pass, `1` otherwise — so CI can gate on it later.

Non-requirements: no parallelism, no DB writes, no auth. Evals run against local
services with the normal `.env`.

---

## When to Run

- After changing any prompt → verify no regression.
- Before deploying to production.
- When adding a new query class → add the case first, then tune the prompt until green.
  (This is the test-driven prompt engineering loop.)

---

## LangSmith Dataset Alternative

`12-observability.md § Evals Integration` documents an optional LangSmith-managed eval
flow using the same test cases. Local runner is the default; LangSmith version is a
portfolio nice-to-have.
