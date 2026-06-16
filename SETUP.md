# RAG SaaS — Setup & Run Guide

A multi-tenant RAG chatbot SaaS built on the Vercel AI Chatbot template
(Next.js 16 / AI SDK 6), using **OpenAI GPT-4o** for answers, **OpenAI
`text-embedding-3-large`** (1024-dim, to match the `vgi` index) for embeddings,
**Pinecone** for vector search, **Neon Postgres** for data, and **Stripe** for billing.

Each signed-up user gets an isolated knowledge base: every Pinecone query is
scoped to `namespace = userId`, so one user can never read another's documents.

---

## 1. Fill in credentials

Open `.env.local` and replace every `<...>` placeholder. You need:

| Variable | Where to get it |
|---|---|
| `AUTH_SECRET` | https://generate-secret.vercel.app/32 |
| `OPENAI_API_KEY` | https://platform.openai.com/api-keys |
| `PINECONE_API_KEY` | https://app.pinecone.io |
| `PINECONE_ENVIRONMENT` | the region shown on your index (e.g. `us-east-1`) |
| `POSTGRES_URL` | Neon connection string + `?sslmode=require` |
| `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY` | Stripe → Developers → API keys |
| `STRIPE_PRO_PRICE_ID` | Stripe → Products → Pro Plan → Price ID (`price_...`) |
| `STRIPE_WEBHOOK_SECRET` | printed by `stripe listen` (step 4) |
| `NEXT_PUBLIC_COMPANY_NAME` | your product name |
| `EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | `text-embedding-3-large` / `1024` — must equal the index dimension |

> **Pinecone index for this project:** name `vgi`, dimensions **1024**, metric
> `cosine` (region `us-east-1`, aws). `EMBEDDING_DIMENSIONS` must equal the
> index's dimension — a mismatch breaks every upsert. If you create a new index
> at a different size, update `EMBEDDING_DIMENSIONS` to match.

## 2. Replace the logo

A placeholder lives at `public/logo/company-logo.png`. Drop your real logo there
(same path/filename, roughly 480×136 or any wide aspect).

## 3. Run database migrations

```bash
pnpm db:migrate
```

This creates the SaaS tables (`user_profiles`, `documents`, `daily_usage`)
alongside the template's existing tables.

## 4. Run locally

```bash
# Terminal 1 — app
pnpm dev

# Terminal 2 — Stripe webhooks (install once: brew install stripe/stripe-cli/stripe)
stripe listen --forward-to localhost:3000/api/stripe/webhook
# copy the printed whsec_... into STRIPE_WEBHOOK_SECRET in .env.local, then restart `pnpm dev`
```

Test flow:
1. Visit http://localhost:3000 → register an account.
2. Go to `/dashboard` → upload a PDF → see "X chunks" once processed.
3. Chat at `/` → ask about the PDF → answer cites source + page.
4. Upload past 5 docs or ask past 50 questions → blocked with an upgrade prompt.
5. `/pricing` → Upgrade to Pro → test card `4242 4242 4242 4242` → returns to
   dashboard as **Pro** (webhook flips the plan).

## 5. Bulk ingest (optional, CLI)

Two CLI ingest paths exist (both run via `node --env-file=.env.local`):

```bash
# A) Bulk: ingest every file in ./docs/ into one namespace (no DB rows)
pnpm ingest --namespace=<a-user-id>

# B) Single file into a specific user's account, with the documents row +
#    doc_count update (mirrors /api/ingest, no auth needed):
node --env-file=.env.local --import tsx scripts/admin-ingest.ts <userId> <filePath> [email]
```

Use **A** for seeding a namespace quickly; use **B** when you want the file to
appear in that user's dashboard (it writes the `documents` row and bumps the count).

## 6. Deploy to Vercel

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

- BM25 keyword search loads up to 1000 vectors per namespace into memory via a
  zero-vector query. Fine for modest corpora; move to Postgres full-text for scale.
- The landing page at `/` is the chat UI (template default). Add a marketing
  page there if you want a separate public landing.
- Switch Stripe to live keys only when you're ready to charge real customers.
