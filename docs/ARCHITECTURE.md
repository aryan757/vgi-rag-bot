# VGI Doc Inspector — Architecture & Project Flow

A multi-tenant **RAG (Retrieval-Augmented Generation) SaaS**: users sign up, upload
their own documents, and chat with an AI that answers **only** from their documents,
with citations. Each user's data is fully isolated. Built on the Vercel AI Chatbot
template (Next.js 16 / AI SDK 6).

This document has two halves:
- **Part A – High level**: what the system does and how data flows, for explaining to anyone.
- **Part B – Low level**: file-by-file map, data model, API reference, env vars.

---

# PART A — HIGH LEVEL

## 1. What it is, in one paragraph

A company (you) runs one web app. Anyone can sign up and get a **private knowledge
base**. They upload PDFs/DOCX/images/CSV/text; the app reads each file, splits it into
small pieces, converts those pieces into vectors (numerical meaning), and stores them.
When the user asks a question, the app finds the most relevant pieces of **their** files
and feeds them to GPT-4o, which writes an answer grounded in those pieces and cites the
source. Free users have usage limits; paying users (via Stripe) get unlimited use.

## 2. The technology, and why each piece exists

| Layer | Technology | Why it's here |
|---|---|---|
| Web framework | **Next.js 16** (App Router) | UI + API routes in one app |
| AI orchestration | **Vercel AI SDK 6** | Streams the chat response |
| LLM | **OpenAI GPT-4o / GPT-4o-mini** | Generates answers; mini rewrites queries |
| Embeddings | **OpenAI text-embedding-3-large** (1024-dim) | Turns text into vectors for search |
| Vector database | **Qdrant** (local, Docker) | Stores & searches document vectors (HNSW) |
| Relational database | **Postgres** (local, Docker) + **Drizzle ORM** | Users, chat, KBs, doc metadata, usage, billing, quizzes |
| Auth | **Auth.js (NextAuth v5)** | Login/sessions; gives each user an ID |
| Billing | **Stripe** | Free vs Pro subscription |
| Doc parsing | **pdf-parse, mammoth, sharp** | Extract text from PDF/DOCX/images |

## 3. The big picture

```
                          ┌──────────────────────────────────────────┐
                          │              VGI Doc Inspector            │
                          │              (Next.js 16 app)             │
                          └──────────────────────────────────────────┘
        Browser                         │
   ┌──────────────┐                     │
   │  /dashboard  │── upload file ──────▶  /api/ingest ──┐
   │ (knowledge   │                     │                │ 1. parse (pdf/docx/img)
   │   base UI)   │◀── list/delete ─────│                │ 2. chunk (512 tokens)
   ├──────────────┤                     │                │ 3. embed (OpenAI 1024-dim)
   │   /  (chat)  │── question ─────────▶  /api/chat      │ 4. upsert → Qdrant (ns filter)
   │              │◀── streamed answer  │      │          │ 5. record row in Postgres
   └──────────────┘   + Sources         │      │          └────────────┐
                                         │      │                       ▼
                                         │      │   ┌───────────┐  ┌───────────┐
                                         │      └──▶│  Qdrant   │  │ Postgres  │
                                         │  hybrid  │ collection│  │  (local,  │
                                         │  search  │  "rag"    │  │  Drizzle) │
   ┌──────────────┐                     │          │ns=usr::kb │  └───────────┘
   │  /pricing    │── upgrade ──────────▶ /api/stripe/* ──────────▶  Stripe
   └──────────────┘                     │  ◀── webhook updates plan ──┘
                                         └──────────────────────────────────────
```

## 4. The four core flows

### Flow 1 — Sign up / sign in
1. Visitor hits any page → middleware (`proxy.ts`) issues a temporary **guest** session.
2. They register at `/register` → Auth.js creates a **real user** with a unique ID.
3. That **user ID** is the key to everything: combined with a knowledge-base ID it
   forms the Qdrant namespace (`userId::kbId`), and it's the foreign key in every
   Postgres row. Guests are blocked from uploading.

### Flow 2 — Ingestion (uploading a document)
```
User drops file on /dashboard
   → POST /api/ingest
       1. Auth check (must be a real user, not guest)
       2. Quota check (Free = max 5 docs)
       3. Insert a `documents` row (status: processing)
       4. processDocument(): extract text → detect tables → chunk into ~512-token pieces
          (images/scanned pages → GPT-4o Vision writes a description, then we embed THAT)
       5. embedAndUpsert(): OpenAI embeds each chunk (1024-dim) →
          upsert vectors into Qdrant with payload namespace = userId::kbId (batches of 100)
       6. Update `documents` row (status: ready, chunkCount)
       7. Increment the user's doc_count
   → returns { success, chunks }
```

### Flow 3 — Chat (asking a question)
```
User sends a message in /
   → POST /api/chat
       1. Auth check → get userId
       2. Daily question quota check (Free = 50/day; over → HTTP 402)
       3. Resolve the KB: the chat's locked kbId → else the header-picker selection
          (cookie) → else fall back to the user's most recent KB. A new chat is then
          locked to that kbId. (No KB at all → retrieval is skipped.)
       4. rewriteQuery(): GPT-4o-mini rewrites follow-ups into a standalone question
          (e.g. "and its price?" → "What is the price of the Pro plan?")
       5. hybridRetrieve(searchQuery, userId::kbId):
            • vectorSearch  — HNSW search in Qdrant (filtered to namespace=userId::kbId), top 20
            • bm25Search    — keyword search over the same namespace, top 20
            • reciprocalRankFusion — merge both rankings into the best 10
       6. Build a system prompt that embeds those 10 chunks as the ONLY allowed context
       7. streamText() with GPT-4o → answer streams back, ending with "Sources:"
       8. after(): increment the user's daily question count
```
The model is instructed: *answer only from the provided context; if it's not there,
say "I don't have information about that in your knowledge base."* So an empty (or
unselected) knowledge base returns that exact line — working as designed.

### Flow 4 — Billing (Free → Pro)
```
User clicks "Upgrade to Pro" (/pricing or /dashboard)
   → POST /api/stripe/checkout → Stripe Checkout page → user pays (test card 4242…)
   → Stripe fires `checkout.session.completed` → POST /api/stripe/webhook
        → set user_profiles.plan = 'pro', save stripeCustomerId
   → quota checks now return "unlimited" for that user
Cancel/downgrade → Stripe billing portal (/api/stripe/portal)
   → `customer.subscription.deleted` webhook → plan back to 'free'
```

## 5. Multi-tenancy — how users stay isolated (the key concept)

There is **one** Qdrant collection (`rag`). Every point carries a `namespace`
field in its payload, and **every query filters on it**. A namespace is
`userId::kbId` — so isolation holds both across users *and* across one user's own
knowledge bases.

```
Qdrant collection "rag"  (single collection; namespace is a payload field)
├── namespace = userA::kb1   → only user A's "kb1" vectors
├── namespace = userA::kb2   → only user A's "kb2" vectors
└── namespace = userB::kb1   → only user B's "kb1" vectors
```

- Upload writes points with `payload.namespace = userId::kbId`.
- Chat / MCQ read with a filter `namespace == userId::kbId` (a keyword-indexed field).
- Because reads always filter on the namespace, you only ever get that knowledge
  base's docs — it is impossible to read another KB's or another user's.

This is the **payload-based multi-tenancy** pattern Qdrant recommends — one
collection + a filtered tenant field — **not** a collection per KB (which doesn't
scale). Qdrant indexes vectors with **HNSW** by default, so approximate-NN search
is efficient even with the filter applied.

---

# PART B — LOW LEVEL

## 6. Directory map (the code that was added/changed)

```
rag-saas/
├── app/
│   ├── (chat)/api/chat/route.ts   ★ MODIFIED — quota gate + RAG retrieval + system prompt
│   ├── dashboard/
│   │   ├── layout.tsx             — server guard: redirect guests → /register
│   │   └── page.tsx               — knowledge-base UI (upload, meters, list, delete)
│   ├── pricing/page.tsx           — Free vs Pro pricing + upgrade button
│   └── api/
│       ├── ingest/route.ts        — upload → process → embed → store
│       ├── usage/route.ts         — returns plan + usage meters (for dashboard)
│       ├── documents/route.ts     — list this user's documents
│       ├── documents/[id]/delete/route.ts — delete a doc (Qdrant + DB)
│       └── stripe/
│           ├── checkout/route.ts  — create Stripe Checkout session
│           ├── portal/route.ts    — open Stripe billing portal
│           └── webhook/route.ts   — Stripe events → update plan in DB
├── lib/
│   ├── ingestion/
│   │   ├── processor.ts           — parse PDF/DOCX/TXT/CSV/image → typed chunks
│   │   ├── captioner.ts           — GPT-4o Vision describes images/tables
│   │   ├── chunker.ts             — split text into ~512-token chunks (50 overlap)
│   │   └── embedder.ts            — embed chunks (1024-dim) → upsert to Qdrant
│   ├── rag/
│   │   ├── vectorSearch.ts        — HNSW search (Qdrant query, namespace filter)
│   │   ├── bm25Search.ts          — in-memory BM25 keyword search
│   │   ├── rrf.ts                 — Reciprocal Rank Fusion (merge rankings)
│   │   ├── retriever.ts           — orchestrates hybrid search
│   │   └── queryRewriter.ts       — GPT-4o-mini standalone-question rewriter
│   ├── saas/
│   │   ├── quota.ts               — plan + doc/question limits, usage counters
│   │   └── stripe.ts              — Stripe client + checkout/portal helpers
│   ├── db/
│   │   ├── index.ts               ★ ADDED — schema-aware Drizzle client (db.query.*)
│   │   └── schema.ts              ★ MODIFIED — added 3 SaaS tables
│   └── ai/
│       ├── providers.ts           ★ MODIFIED — direct OpenAI instead of AI Gateway
│       └── models.ts              ★ MODIFIED — gpt-4o / gpt-4o-mini
├── components/chat/app-sidebar.tsx ★ MODIFIED — added "Knowledge Base" link
├── scripts/
│   ├── ingest.ts                  — bulk-ingest a ./docs folder (CLI)
│   ├── admin-ingest.ts            — load a file into a specific user (CLI)
│   └── smoke.ts                   — end-to-end pipeline test (CLI)
└── proxy.ts                       ★ MODIFIED — exclude /logo from auth redirect
```

## 7. Data model (Postgres)

Three tables were added alongside the template's existing tables (`User`, `Chat`, etc.):

| Table | Key columns | Purpose |
|---|---|---|
| `user_profiles` | `id` (=Auth user id), `email`, `plan` (free/pro), `stripe_customer_id`, `doc_count` | Plan + billing + doc counter, one row per user |
| `documents` | `id`, `user_id`, `filename`, `file_type`, `chunk_count`, `status` (processing/ready/error) | One row per uploaded file |
| `daily_usage` | `id`, `user_id`, `date` (UTC), `question_count` | Per-user daily question counter (quota) |

The **document chunks themselves live in Qdrant**, not Postgres. Postgres stores
*metadata about* documents; Qdrant stores the searchable vectors (with the chunk
text + source/page in each point's payload).

## 8. API reference

| Method & path | Auth | What it does |
|---|---|---|
| `POST /api/ingest` | user | Upload + process + embed + store one file |
| `GET  /api/documents` | user | List the current user's documents |
| `DELETE /api/documents/[id]/delete` | user | Delete a doc from Qdrant + Postgres |
| `GET  /api/usage` | user | Plan + doc/question usage (dashboard meters) |
| `POST /api/chat` | user | Quota → retrieve → stream grounded answer |
| `POST /api/stripe/checkout` | user | Start Pro subscription checkout |
| `POST /api/stripe/portal` | user | Open billing portal (manage/cancel) |
| `POST /api/stripe/webhook` | Stripe sig | Apply plan changes from Stripe events |

"user" = requires a signed-in, non-guest session.

## 9. Environment variables

| Variable | Purpose |
|---|---|
| `AUTH_SECRET` | Signs Auth.js sessions |
| `OPENAI_API_KEY` | Chat answers + embeddings + image captions |
| `QDRANT_URL` / `QDRANT_COLLECTION` | Vector store (local Qdrant, collection `rag`) |
| `QDRANT_API_KEY` | Only for a remote/cloud Qdrant (blank locally) |
| `POSTGRES_URL` | Postgres connection string (local Docker by default) |
| `EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | `text-embedding-3-large` / **1024** (must match the index) |
| `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY` | Stripe API |
| `STRIPE_PRO_PRICE_ID` | The $29/mo price to sell |
| `STRIPE_WEBHOOK_SECRET` | Verifies Stripe webhook calls |
| `NEXT_PUBLIC_COMPANY_NAME` | Branding ("VGI Doc Inspector") |
| `NEXT_PUBLIC_APP_URL` | Base URL for Stripe redirects |
| `FREE_DOC_LIMIT` / `FREE_DAILY_QUESTION_LIMIT` | Free-plan caps (5 / 50) |

## 10. Configuration knobs

- **Plan limits:** `FREE_DOC_LIMIT`, `FREE_DAILY_QUESTION_LIMIT` in `.env.local`.
  Raise them, or set very high to effectively disable limits.
- **Models:** `lib/ai/models.ts` (`gpt-4o`, `gpt-4o-mini`).
- **Chunk size / overlap:** `lib/ingestion/processor.ts` (`chunkText(text, 512, 50)`).
- **Retrieval depth:** `lib/rag/retriever.ts` (top-20 each, fused to top-10).
- **Embedding dimensions:** `EMBEDDING_DIMENSIONS` — must equal the Qdrant collection's vector size (1024).

## 11. Key design decisions (deviations from the base template)

- **Direct OpenAI** instead of the template's Vercel AI Gateway, so answers are truly
  "GPT-4o powered" and only the OpenAI key is needed.
- **`POSTGRES_URL`** is the DB variable (template convention), not `DATABASE_URL`.
- **Postgres runs locally in Docker** (migrated off Neon) on host port `5433`, data
  in `./postgres_storage`. Started by the same `docker compose up -d`. For production,
  point `POSTGRES_URL` at a managed Postgres (e.g. Neon) — no code change.
- **pdf-parse pinned to 1.1.1** — v2 is an incompatible rewrite.
- **1024-dim embeddings** — the Qdrant collection is created with a 1024-d cosine
  vector, so `text-embedding-3-large` is asked to emit 1024 dimensions (OpenAI
  supports this natively).
- **Qdrant (local, Docker)** for vectors — migrated off Pinecone. Single collection
  with a `namespace` payload filter for multi-tenancy; HNSW index by default. The
  retrieval algorithm (vector + BM25 + RRF) is unchanged — only the storage backend
  differs. Embeddings persist to `./qdrant_storage` on local disk.
- **Template tools disabled** (weather/artifacts) — a focused RAG assistant.

See `SETUP.md` for how to run, and `README.md` for the quick start.
