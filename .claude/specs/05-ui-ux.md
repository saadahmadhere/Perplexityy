# UI/UX Specification

## Design Principles
- Dark mode default (Perplexity-style dark gray, not pure black)
- Clean, minimal — content first
- Streaming answer feels "alive" (typewriter effect)
- Sources appear before the answer starts

## Color Palette (Tailwind classes)
```
Background:    bg-[#1a1a1a]      (page)
Surface:       bg-[#242424]      (cards, input)
Border:        border-[#333]
Text primary:  text-white
Text muted:    text-gray-400
Accent:        text-teal-400     (links, citations, focus rings)
```

---

## Page: Home ( / )

**Layout:** full-height centered column, logo at top 1/3, search input middle.

**Components:**
- Logo: "Radiant Creek" (or your chosen name) in white, subtitle in gray-400
- `SearchInput`: multiline textarea
  - placeholder: "Ask anything..."
  - auto-grows up to 4 rows
  - Enter = submit, Shift+Enter = newline
  - submit button (arrow icon) inside input right side
  - disabled while loading
- Example query chips below input (4 items):
  - "What is the Model Context Protocol?"
  - "How does React Server Components work?"
  - "Latest news about AI agents"
  - "What is RAG in LLMs?"
- "Sign in to save searches" subtle link if unauthenticated

**Unauthenticated submit flow:** open login modal (not redirect)

---

## Page: Search ( /c/:id )

**Layout (desktop ≥1024px):** 2-column
- Left 65%: conversation thread + follow-up input (sticky bottom)
- Right 35%: sources panel (sticky, scrolls with active message)

**Layout (mobile):** single column
- Sources collapse into horizontal scrollable row above each answer

### Streaming States (in order after submit)

**State 1 — Searching:**
```
[pulsing skeleton bars]
Searching the web...
```

**State 2 — Sources arrived** (SSE `sources` event):
```
[Source pills fade in]  ①anthropic.com  ②github.com  ③docs.example.com
Reading sources...
```

**State 3 — Answer streaming** (first `token` event):
```
①anthropic.com  ②github.com  ③docs.example.com

The Model Context Protocol (MCP) is an open standard [1] that allows...▍
```
Blinking cursor `▍` at end of content. Markdown renders live.

**State 4 — Done** (`done` event):
- Cursor disappears
- "Related questions" section appears (3 chips)
- Follow-up input unlocks

**State 5 — Error** (`error` event):
```
⚠ The model is unavailable, please try again.  [Retry]
```
Retry re-submits same query.

### Citation Rendering
Every `[N]` token in the assistant's markdown must be replaced with a `CitationBadge`
component bound to `sources[N-1]`. Requirements:

- Superscript styling, teal accent background.
- Hover shows the source title as a tooltip.
- Click opens the source URL in a new tab.
- An `[N]` where `N > sources.length` falls back to rendering plain text (never crash).

### Follow-up Input
- Sticky bottom of left column
- Same look as `SearchInput` but smaller (max 2 rows)
- Disabled + tooltip "Max conversation length reached" when `turn_count >= 6`
- Sends `{ query: followUpText, conversation_id: currentId }`

### New Search Button
Top-left back arrow + "New search" → navigates to `/`

---

## Page: History ( /history )

**Requires auth** — redirect to `/login?next=/history` if not signed in.

**Layout:** single centered column, max-width 720px

**Header:** "Search History" + search bar (filters client-side by title)

**Each row (`HistoryItem`):**
```
┌──────────────────────────────────────────────────────┐
│ What is the Model Context Protocol?           3 turns │
│ The Model Context Protocol is an open stan...  2h ago │  🗑
└──────────────────────────────────────────────────────┘
```
- Click → navigates to `/c/:id`
- Delete: trash icon → confirmation step → `DELETE /api/history/:id`

**Empty state:** "Your search history will appear here."

**Pagination:** "Load more" button at bottom (fetches next page).

---

## Page: Login ( /login )

**Layout:** centered card, max-width 400px

**Components:**
- Email input + Password input + "Sign in" button
- "Don't have an account? Sign up" toggle (same page, switches form)
- Divider "or"
- "Continue with Google" button (Supabase OAuth)
- Error display below form

**OAuth flow (requirements):**
1. "Continue with Google" triggers Supabase's Google OAuth with redirect target
   `<origin>/auth/callback`.
2. On return, the `/auth/callback` route exchanges the URL code for a session and
   stores it in the Supabase client.
3. Redirect to `/` after success (or to the `?next=` param if present).
4. Any OAuth error surfaces as a toast and returns the user to `/login`.

---

## Global Components

**Toast system (`sonner`):**
- Rate limit hit: "You've reached your 10 searches/day limit"
- Auth error: "Please sign in to continue"
- Delete success: "Search deleted"
- Network error: "Connection error, please retry"

**Loading states:** Tailwind `animate-pulse` skeleton bars, not spinners.

**Responsive breakpoints:**
- Mobile: < 768px (single column, collapsed sources)
- Tablet: 768–1023px (single column, sources below answer)
- Desktop: ≥ 1024px (two columns)
