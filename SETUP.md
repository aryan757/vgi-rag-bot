# RAG SaaS — Setup & Run Guide

A multi-tenant RAG chatbot SaaS built on the Vercel AI Chatbot template
(Next.js 16 / AI SDK 6), using **OpenAI GPT-4o** for answers, **OpenAI
`text-embedding-3-large`** (1024-dim, to match the Qdrant collection) for embeddings,
**Qdrant** (running locally via Docker) for vector search, **Postgres** (also local
via Docker) for relational data, and **Stripe** for billing.

Each user can create multiple named knowledge bases. Every Qdrant query is scoped
to `namespace = userId::kbId` (a payload filter), so one user can never read
another's documents — and a user's own knowledge bases stay isolated from each other.

---

## 1. Fill in credentials

Open `.env.local` and replace every `<...>` placeholder. You need:

| Variable | Where to get it |
|---|---|
| `AUTH_SECRET` | https://generate-secret.vercel.app/32 |
| `OPENAI_API_KEY` | https://platform.openai.com/api-keys |
| `QDRANT_URL` | `http://localhost:6333` for local Docker (default) |
| `QDRANT_COLLECTION` | collection name (default `rag`) |
| `POSTGRES_URL` | `postgresql://raguser:ragpass@localhost:5433/ragsaas` for local Docker (default) |
| `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY` | Stripe → Developers → API keys |
| `STRIPE_PRO_PRICE_ID` | Stripe → Products → Pro Plan → Price ID (`price_...`) |
| `STRIPE_WEBHOOK_SECRET` | printed by `stripe listen` (step 5) |
| `NEXT_PUBLIC_COMPANY_NAME` | your product name |
| `EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | `text-embedding-3-large` / `1024` — must equal the collection's vector size |

> **Qdrant** runs locally in Docker; embeddings persist to `./qdrant_storage`.
> The app auto-creates the collection (1024-dim, cosine) and a `namespace`
> payload index on first use — no manual setup. `EMBEDDING_DIMENSIONS` must match
> the collection's vector size (1024); changing it requires a fresh collection.

## 2. Replace the logo

A placeholder lives at `public/logo/company-logo.png`. Drop your real logo there
(same path/filename, roughly 480×136 or any wide aspect).

## 3. Start the local infrastructure (Docker)

```bash
docker compose up -d
# Qdrant   on :6333  → data in ./qdrant_storage
# Postgres on :5433  → data in ./postgres_storage
```

## 4. Run database migrations

```bash
pnpm db:migrate
```

This creates all tables in the local Postgres DB (`User`, `Chat`, `Message_v2`,
… plus `user_profiles`, `knowledge_bases`, `documents`, `daily_usage`, `quizzes`,
`quiz_questions`).

## 5. Run locally

```bash
# Terminal 1 — app (Qdrant must be running: docker compose up -d)
pnpm dev

# Terminal 2 — Stripe webhooks (install once: brew install stripe/stripe-cli/stripe)
stripe listen --forward-to localhost:3000/api/stripe/webhook
# copy the printed whsec_... into STRIPE_WEBHOOK_SECRET in .env.local, then restart `pnpm dev`
```

Test flow:
1. Visit http://localhost:3000 → register an account.
2. `/dashboard` → create a knowledge base → upload a PDF → see "X chunks".
3. Chat at `/` → pick the KB in the header → ask about the PDF → cited answer.
4. `/mcq` → generate a quiz from the KB → take it → see your score.
5. `/insights` → review scores and progress.
6. `/pricing` → Upgrade to Pro → test card `4242 4242 4242 4242` → returns as **Pro**.

## 6. Bulk ingest (optional, CLI)

```bash
# Single file into a specific knowledge base, with the documents row + doc_count
# update (mirrors /api/ingest, no auth needed). Qdrant must be running.
node --env-file=.env.local --import tsx scripts/admin-ingest.ts <userId> <kbId> <filePath> [email]
```

## 7. Deploy to Vercel

Deployed via the Vercel CLI (`npx vercel`). One time:

```bash
npx vercel login          # interactive — run this yourself
npx vercel link           # link the local dir to a Vercel project
```

Then for each variable in `.env.local`, add it to the project as a **Production**
env var, e.g.:

```bash
npx vercel env add OPENAI_API_KEY production
# …repeat for every key in .env.local
npx vercel --prod         # build + deploy
```

After the first deploy:
- Set `NEXT_PUBLIC_APP_URL` to the live URL (`https://<your-app>.vercel.app`), then redeploy.
- Create a **production** Stripe webhook → `https://<your-app>/api/stripe/webhook`
  for events `checkout.session.completed`, `customer.subscription.deleted`,
  `invoice.payment_failed` → put its signing secret in `STRIPE_WEBHOOK_SECRET`
  (Vercel env) → redeploy.

> Status: code builds green and runs locally; production deploy is pending the
> interactive `vercel login`.

> ⚠️ **Qdrant and Postgres are local-only.** `QDRANT_URL=http://localhost:6333` and
> `POSTGRES_URL=...localhost:5433...` work for local dev, but a Vercel deployment
> can't reach your laptop. For production, point them at network-reachable services:
> **Qdrant Cloud** (set `QDRANT_URL` + `QDRANT_API_KEY`) and a managed Postgres like
> **Neon** (the previous Neon URL is kept commented in `.env.local`). The code is
> unchanged — only the URLs/keys differ.

---

## What changed vs. the base template

- **Provider:** swapped the Vercel AI Gateway for direct OpenAI
  (`lib/ai/providers.ts`, `lib/ai/models.ts`) — models are `gpt-4o` / `gpt-4o-mini`.
- **Chat route** (`app/(chat)/api/chat/route.ts`): added daily-question quota,
  hybrid retrieval scoped to `userId`, a RAG system prompt, disabled the
  template's weather/document tools, and usage increment via `after()`.
- **New code:** `lib/ingestion/*`, `lib/rag/*`, `lib/saas/*`, `lib/db/index.ts`,
  the dashboard, pricing page, and API routes under `app/api/*`.
- **DB:** `POSTGRES_URL` is the connection var (not `DATABASE_URL`).
- **pdf-parse** is pinned to `1.1.1` (the v2 rewrite has an incompatible API).

## Notes / things to harden later

- BM25 keyword search scrolls up to 1000 points per namespace from Qdrant into
  memory. Fine for modest corpora; move to Postgres full-text for scale.
- The landing page at `/` is the chat UI (template default). Add a marketing
  page there if you want a separate public landing.
- Switch Stripe to live keys only when you're ready to charge real customers.
