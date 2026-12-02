# API Contract — Frontend ↔ Backend

This is the source of truth for all HTTP communication between React and FastAPI.

---

## Base URL
- Dev: `http://localhost:8000`
- Prod: `https://<your-app>.onrender.com`

Stored in frontend as `VITE_API_BASE_URL`.

---

## Authentication
All endpoints except `/health` require:
```
Authorization: Bearer <supabase_access_token>
```
The token comes from `supabase.auth.getSession()` on the frontend.

---

## Endpoints

### GET /health
No auth. Frontend calls this on mount to pre-warm Render.
```json
Response 200: { "status": "ok" }
```

---

### POST /api/search
Initiates a search and streams the response as SSE.

**Request:**
```json
{
  "query": "What is the Model Context Protocol?",
  "conversation_id": null        // null = new conversation; UUID = follow-up
}
```

**Response:** `Content-Type: text/event-stream`

SSE event sequence:
```
event: sources
data: [
  { "title": "...", "url": "https://...", "snippet": "...", "favicon": "https://..." },
  ...
]

event: token
data: { "text": "The Model Context Protocol" }

event: token
data: { "text": " is a standard" }

... (one event per Groq token)

event: done
data: {
  "message_id": "<uuid>",
  "conversation_id": "<uuid>",
  "follow_up_questions": [
    "How does MCP compare to function calling?",
    "Which AI models support MCP natively?",
    "How do you build an MCP server?"
  ]
}
```

**Error responses (before stream starts):**
```
HTTP 401 — missing or invalid JWT
HTTP 429 — { "detail": "Daily search limit reached" }
HTTP 422 — validation error (malformed body)
```

**Error mid-stream (after headers sent):**
```
event: error
data: { "code": "groq_error", "message": "Model unavailable, please retry" }
```

---

### GET /api/history
Returns paginated list of conversations.

**Query params:** `page` (default 1), `limit` (default 20)

**Response 200:**
```json
{
  "conversations": [
    {
      "id": "<uuid>",
      "title": "What is the Model Context...",
      "snippet": "The Model Context Protocol is...",
      "turn_count": 3,
      "created_at": "2026-11-29T10:00:00Z",
      "updated_at": "2026-11-29T10:05:00Z"
    }
  ],
  "total": 42,
  "page": 1,
  "has_more": true
}
```

---

### GET /api/history/:conversation_id
Returns full conversation with all messages.

**Response 200:**
```json
{
  "id": "<uuid>",
  "title": "What is the Model Context...",
  "messages": [
    {
      "id": "<uuid>",
      "role": "user",
      "content": "What is the Model Context Protocol?",
      "sources": null,
      "created_at": "..."
    },
    {
      "id": "<uuid>",
      "role": "assistant",
      "content": "The Model Context Protocol (MCP) is... [1][2]",
      "sources": [
        { "title": "...", "url": "...", "snippet": "...", "favicon": "..." }
      ],
      "created_at": "..."
    }
  ]
}
```

**Response 404:** conversation not found or not owned by user.

---

### DELETE /api/history/:conversation_id
Deletes conversation and all its messages (cascade).

**Response 204:** no content
**Response 404:** not found or not owned by user

---

## Data Shapes

Language-neutral field tables. The backend models these with its validation library of
choice; the frontend models them in `types.ts` (`03-frontend.md`). All UUIDs are
strings; all timestamps are ISO 8601.

### `Source`
| Field | Type | Required | Notes |
|---|---|---|---|
| `title` | string | yes | |
| `url` | string | yes | Absolute URL |
| `snippet` | string | yes | ≤ 800 chars |
| `favicon` | string? | no | Absolute URL. Prefer Tavily's `favicon`; if absent, backend fills with `https://www.google.com/s2/favicons?domain={host}` so the frontend always has one. |

### `SearchRequest`
| Field | Type | Required | Notes |
|---|---|---|---|
| `query` | string | yes | 1 ≤ len ≤ 500 |
| `conversation_id` | string? | no | Null/absent = new conversation |

### `Message`
| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | yes | UUID |
| `role` | enum | yes | `user` \| `assistant` |
| `content` | string | yes | Markdown for assistant |
| `sources` | Source[] \| null | yes | Null for user messages |
| `created_at` | string | yes | ISO 8601 |

### `ConversationSummary`
| Field | Type | Notes |
|---|---|---|
| `id` | string | UUID |
| `title` | string | First 80 chars of first query |
| `snippet` | string | 2-line preview of first answer |
| `turn_count` | int | |
| `created_at` | string | ISO 8601 |
| `updated_at` | string | ISO 8601 |

### `ConversationDetail`
| Field | Type |
|---|---|
| `id` | string |
| `title` | string |
| `messages` | Message[] |

### `HistoryListResponse`
| Field | Type |
|---|---|
| `conversations` | ConversationSummary[] |
| `total` | int |
| `page` | int |
| `has_more` | bool |
