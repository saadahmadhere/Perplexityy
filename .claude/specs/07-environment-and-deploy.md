# Environment Variables & Deployment

## Backend .env (never commit)

```env
# Supabase
SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_JWT_SECRET=your-supabase-jwt-secret

# APIs
GROQ_API_KEY=gsk_...
TAVILY_API_KEY=tvly-...
MEM0_API_KEY=m0-...

# LangSmith / LangChain tracing (LANGCHAIN_* prefix required for LCEL auto-tracing)
LANGCHAIN_TRACING_V2=true
LANGCHAIN_API_KEY=lsv2_...
LANGCHAIN_PROJECT=perplexity-clone-dev
LANGCHAIN_ENDPOINT=https://api.smith.langchain.com

# App config
CORS_ORIGINS=http://localhost:5173,https://your-app.vercel.app
RATE_LIMIT_PER_DAY=10
MAX_CONVERSATION_TURNS=6
GROQ_MODEL=llama-3.1-8b-instant
TAVILY_MAX_RESULTS=5
CACHE_DISABLED=false
ENV=development
```

**Where to get each value:**
- `SUPABASE_URL` + `SUPABASE_ANON_KEY` + `SUPABASE_SERVICE_ROLE_KEY`: Supabase dashboard → Settings → API
- `SUPABASE_JWT_SECRET`: Supabase dashboard → Settings → API → JWT Settings → JWT Secret
- `GROQ_API_KEY`: console.groq.com → API Keys
- `TAVILY_API_KEY`: app.tavily.com → API Keys
- `MEM0_API_KEY`: app.mem0.ai → Settings → API Keys

## Frontend .env.local (never commit)

```env
VITE_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
VITE_API_BASE_URL=http://localhost:8000
```

**NEVER put these in frontend:**
- `SUPABASE_SERVICE_ROLE_KEY` — Vite inlines all `VITE_*` into the JS bundle
- `GROQ_API_KEY`
- `TAVILY_API_KEY`
- `SUPABASE_JWT_SECRET`

---

## Deployment: Backend → Render.com

1. Push `backend/` to GitHub
2. Create a new **Web Service** on render.com, connect GitHub repo
3. Set:
   - Build command: `pip install -r requirements.txt`
   - Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Root directory: `backend`
4. Add all backend env vars in Render dashboard → Environment
5. Update `CORS_ORIGINS` to include `https://your-app.vercel.app`

**render.yaml** (alternative: code-based config):
```yaml
services:
  - type: web
    name: perplexity-clone-api
    env: python
    rootDir: backend
    buildCommand: pip install -r requirements.txt
    startCommand: uvicorn app.main:app --host 0.0.0.0 --port $PORT
    envVars:
      - key: ENV
        value: production
      - key: GROQ_API_KEY
        sync: false       # filled in Render dashboard
      - key: TAVILY_API_KEY
        sync: false
      - key: SUPABASE_URL
        sync: false
      - key: SUPABASE_ANON_KEY
        sync: false
      - key: SUPABASE_SERVICE_ROLE_KEY
        sync: false
      - key: SUPABASE_JWT_SECRET
        sync: false
      - key: CORS_ORIGINS
        sync: false
```

**Render free tier notes:**
- Spins down after 15 min of inactivity (~30s cold start)
- 750 free compute hours/month (enough for one always-on service if you keep it active)
- Use cron-job.org to ping `/health` every 14 min to prevent sleep during demos

---

## Deployment: Frontend → Vercel

1. Push `frontend/` to GitHub
2. Create new project on vercel.com, connect GitHub repo
3. Set framework to **Vite**
4. Root directory: `frontend`
5. Add env vars in Vercel dashboard:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_API_BASE_URL` = `https://your-app.onrender.com`
6. Deploy

**vercel.json** (SPA routing):
```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

---

## Supabase: Google OAuth Setup

1. Supabase dashboard → Authentication → Providers → Google → Enable
2. Copy the **Callback URL** shown (e.g. `https://xxxx.supabase.co/auth/v1/callback`)
3. Go to Google Cloud Console → APIs & Services → Credentials → Create OAuth 2.0 Client
4. Add authorized redirect URIs:
   - `https://xxxx.supabase.co/auth/v1/callback`
5. Copy Client ID + Secret back to Supabase Google provider settings
6. In Supabase → Authentication → URL Configuration, add:
   - Site URL: `https://your-app.vercel.app`
   - Redirect URLs: `https://your-app.vercel.app/auth/callback`, `http://localhost:5173/auth/callback`

---

## .gitignore (root)
```
.env
.env.local
*.env
__pycache__/
.venv/
node_modules/
dist/
.DS_Store
```
