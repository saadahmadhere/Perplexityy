# Frontend Specification — React + Vite

Defines **what** the frontend renders, **what** each module is responsible for, and
**how** success is judged. React + Vite + TypeScript + Tailwind are chosen, but no
pinned versions, config files, or implementation snippets are fixed here — those live
in `frontend/`.

---

## Folder Structure (responsibility map)

```
frontend/
├── src/
│   ├── components/
│   │   ├── SearchInput.tsx       # multiline auto-growing textarea
│   │   ├── AnswerMessage.tsx     # streaming markdown + citation badges
│   │   ├── SourcePill.tsx        # numbered favicon + domain chip
│   │   ├── CitationBadge.tsx     # inline superscript [N] badge
│   │   ├── MessageThread.tsx     # full conversation renderer
│   │   └── HistoryItem.tsx       # one row on /history
│   ├── pages/
│   │   ├── Home.tsx              # /
│   │   ├── Search.tsx            # /c/:id
│   │   ├── History.tsx           # /history
│   │   └── Login.tsx             # /login
│   ├── hooks/
│   │   ├── useStreamingSearch.ts # POST /api/search consumer
│   │   └── useAuth.ts            # Supabase session helpers
│   ├── lib/
│   │   ├── supabase.ts           # Supabase client factory
│   │   └── api.ts                # API base URL + health prewarm
│   ├── types.ts                  # shared TS interfaces
│   ├── App.tsx                   # router
│   └── main.tsx
├── public/
├── index.html
├── package.json
├── vite.config.ts
├── tailwind.config.ts
├── tsconfig.json
└── vercel.json                   # SPA fallback routing
```

The folder map is a contract: new components/pages register here first.

---

## Dependency Policy

Chosen libraries (versions pinned in `package.json`, not in this spec):
React, React Router, Supabase JS client, a POST-capable SSE client (native `EventSource`
is **forbidden** — it's GET-only and can't send `Authorization`), a Markdown renderer
with GFM support, a toast library, Tailwind + PostCSS + Autoprefixer, TypeScript, Vite.

---

## Shared Data Types (`types.ts`)

Mirrors the API contract in `02-api-contract.md`. Shapes must stay in sync; adding a
field there requires updating both.

- `Source`, `Message`, `Conversation`, `ConversationSummary` — see `02-api-contract.md`.
- Frontend-only field: `Message.status` ∈ `streaming | complete | error` for UI state.

---

## Hook Contract — `useAuth`

| Field | Type | Purpose |
|---|---|---|
| `user` | User \| null | Current Supabase user object; null if unauthenticated |
| `session` | Session \| null | Full session (contains access token for API calls) |
| `loading` | bool | True while session is being hydrated on mount |
| `signIn(email, password)` | async fn | Email/password sign-in; throws on failure |
| `signUp(email, password)` | async fn | Register; throws on failure |
| `signOut()` | async fn | Clears session |
| `signInWithGoogle()` | async fn | Triggers OAuth redirect |

Behavior requirements:
- `loading` is `true` only on initial mount while Supabase restores the session from
  storage. Once resolved it never returns to `true`.
- Auth state changes (sign-in, sign-out, token refresh) update `user` and `session`
  reactively — no manual refresh needed.
- `signIn` / `signUp` errors propagate to the caller; the hook itself does not render
  error UI.

---

## Hook Contract — `useStreamingSearch`

Public interface (TypeScript shape, language-neutral in intent):

| Field | Type | Purpose |
|---|---|---|
| `search(query, conversationId?)` | async fn | Open the SSE connection |
| `isLoading` | bool | True from submit until `done` or `error` |
| `sources` | Source[] | Populated by the `sources` event |
| `streamingContent` | string | Accumulates `token` events |
| `conversationId` | string \| null | Set/confirmed by `done` event |
| `error` | string \| null | User-visible message |
| `reset()` | fn | Clear state for a new search |

Behavior requirements:

- Reads JWT from the current Supabase session; attaches as `Authorization: Bearer`.
- Keeps streaming when the browser tab is hidden (do not pause on `visibilitychange`).
- On HTTP 429 at open time → set `error` to the rate-limit message and stop; don't
  auto-retry.
- Dispatches on `event:` names from the SSE stream (`sources`, `token`, `done`,
  `error`) per `02-api-contract.md`.
- On stream `error` event → stop and surface the message; do not retry automatically.

---

## Routing

| Path | Page | Auth required |
|---|---|---|
| `/` | Home | No (unauthenticated submit opens login modal) |
| `/c/:id` | Search | No, but history writes only when authenticated |
| `/history` | History | Yes — redirect to `/login?next=/history` |
| `/login` | Login | No |
| `/auth/callback` | OAuth exchange + redirect | No |

---

## Pre-Warm Behavior

On app mount the frontend fires a fire-and-forget GET to `/health` to wake Render's
free-tier dyno before the user submits. Failures are swallowed. If no SSE data arrives
within 3 s of submit, the UI shows "Server waking up…".

---

## Environment Variables

All Vite-exposed values are prefixed `VITE_`. **Vite inlines these into the client
bundle** — never put secrets there. Allowed values:

| Var | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Public anon key; RLS enforces per-user access |
| `VITE_API_BASE_URL` | Backend origin (`http://localhost:8000` or Render URL) |

Forbidden in the frontend bundle: `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`,
`GROQ_API_KEY`, `TAVILY_API_KEY`, `MEM0_API_KEY`, `LANGSMITH_API_KEY`.

---

## Deployment Target

Vercel. SPA fallback routing (rewrite all paths to `index.html`) is required so direct
hits to `/c/:id` and `/history` work. Exact configuration lives in
`07-environment-and-deploy.md`.
