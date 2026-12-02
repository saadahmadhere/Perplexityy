# Database Specification — Supabase (Postgres)

## Setup Steps
1. Create a new project at supabase.com
2. Go to **Settings → API** and copy:
   - Project URL → `SUPABASE_URL`
   - `anon` public key → `SUPABASE_ANON_KEY` (and `VITE_SUPABASE_ANON_KEY`)
   - `service_role` secret key → `SUPABASE_SERVICE_ROLE_KEY` (backend only, never frontend)
   - JWT Secret → `SUPABASE_JWT_SECRET` (backend only)
3. Run `supabase/migrations/001_initial_schema.sql` in the Supabase SQL editor

---

## Full SQL Migration

```sql
-- ============================================================
-- 001_initial_schema.sql
-- Run once in Supabase SQL Editor
-- ============================================================

-- Auto-create profile row on new user signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.email),
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Conversations: one row per chat thread
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index conversations_user_updated_idx
  on public.conversations (user_id, updated_at desc);

-- Enum types
create type message_role as enum ('user', 'assistant');
create type message_status as enum ('pending', 'complete', 'partial', 'failed');

-- Messages: user + assistant turns
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role message_role not null,
  content text not null default '',
  sources jsonb,                  -- [{title,url,snippet,favicon}] for assistant msgs
  status message_status not null default 'complete',
  quality_score jsonb,            -- {"relevance": 4, "groundedness": 5} or null (from LLM-as-judge)
  rewritten_query text,           -- the query Tavily actually searched (may differ from user's input)
  created_at timestamptz not null default now()
);

create index messages_conversation_idx
  on public.messages (conversation_id, created_at asc);

-- Keep conversation.updated_at current when new messages arrive
create or replace function public.touch_conversation()
returns trigger language plpgsql as $$
begin
  update public.conversations set updated_at = now()
  where id = new.conversation_id;
  return new;
end;
$$;

create trigger messages_touch_conversation
  after insert on public.messages
  for each row execute function public.touch_conversation();

-- Rate limits: per-user per-day counter
create table public.rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date,
  count int not null default 0,
  primary key (user_id, day)
);

-- Atomic increment — called via RPC from backend using service_role key
create or replace function public.increment_rate_limit(p_user_id uuid, p_limit int)
returns int language plpgsql security definer as $$
declare new_count int;
begin
  insert into public.rate_limits (user_id, day, count)
  values (p_user_id, current_date, 1)
  on conflict (user_id, day)
  do update set count = rate_limits.count + 1
  returning count into new_count;

  if new_count > p_limit then
    update public.rate_limits set count = count - 1
    where user_id = p_user_id and day = current_date;
    raise exception 'rate_limit_exceeded' using errcode = 'P0001';
  end if;

  return new_count;
end;
$$;

-- ============================================================
-- Row Level Security — users see only their own data
-- ============================================================

alter table public.profiles      enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;
alter table public.rate_limits   enable row level security;

create policy "own" on public.profiles      for all using (auth.uid() = id);
create policy "own" on public.conversations for all using (auth.uid() = user_id);
create policy "own" on public.messages      for all using (auth.uid() = user_id);
create policy "own" on public.rate_limits   for select using (auth.uid() = user_id);
-- rate_limits inserts/updates only via service_role or SECURITY DEFINER function
```

---

## Key Design Decisions

**Why `conversations` + `messages` instead of one `searches` table?**
Multi-turn follow-ups are cleaner as message threads. History page shows one row per conversation (not per turn). Context injection for Groq is straightforward: select last N messages from the conversation.

**Why atomic RPC for rate limiting?**
Render free tier may spin up multiple workers. In-memory counters don't share across processes. The `increment_rate_limit` function uses Postgres's atomic `INSERT ... ON CONFLICT ... DO UPDATE` to avoid race conditions.

**Why service_role for the RPC?**
The rate limit table has no insert/update RLS policy — it's write-protected from frontend. The backend calls the SECURITY DEFINER function via service_role, so RLS is bypassed at the function level. Normal reads/writes to conversations/messages use the user's JWT (anon key + RLS enforces ownership).

**No refund on downstream failure.**
The counter is incremented *before* the pipeline runs (to prevent concurrent requests racing past the cap). If a downstream step fails (Tavily 5xx, Groq error, mid-stream disconnect, guardrails block), the user is still charged one of their 10 daily searches. This is intentional — refunding introduces race conditions and complicates partial-success cases. Acceptable trade-off at this scale.

---

## sources JSONB Schema (per message)
```json
[
  {
    "title": "What is MCP? — Anthropic",
    "url": "https://anthropic.com/mcp",
    "snippet": "MCP is an open protocol that...",
    "favicon": "https://anthropic.com/favicon.ico"
  }
]
```
Citation numbers are positional: `sources[0]` = `[1]`, `sources[1]` = `[2]`, etc.
