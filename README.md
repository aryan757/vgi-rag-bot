# VGI Doc Inspector

A multi-tenant **RAG chatbot SaaS**. Users sign up, upload their own documents, and chat
with an AI (GPT-4o) that answers **only from their documents**, with citations. Each
user's data is fully isolated. Free and Pro (Stripe) plans.

- **Deep dive / how it works:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Detailed setup & deploy:** [`SETUP.md`](SETUP.md)

## What a user does

1. **Sign up** at `/register`.
2. **Upload documents** at `/dashboard` (the "Knowledge Base" link in the chat sidebar) —
   PDF, DOCX, TXT, CSV, PNG, JPG.
3. **Ask questions** in the chat at `/` — answers cite the source document + page.
4. **Upgrade to Pro** at `/pricing` for unlimited use.

## Tech stack

Next.js 16 · Vercel AI SDK 6 · OpenAI GPT-4o + `text-embedding-3-large` · Qdrant
(local, Docker) · Postgres (local, Docker; Drizzle) · Auth.js · Stripe.

## Run it locally

> Requires Node 22+. `pnpm` is installed at `~/Library/pnpm` — if `pnpm` isn't found,
> run `export PNPM_HOME="$HOME/Library/pnpm"; export PATH="$PNPM_HOME/bin:$PATH"`.

> Also requires Docker (for the local Qdrant vector database).

```bash
# 1. Install dependencies (already done once)
pnpm install

# 2. Fill in credentials — see .env.local (already populated for this project)

# 3. Start the local Qdrant vector database (data persists in ./qdrant_storage)
docker compose up -d

# 4. Apply the database schema to local Postgres
pnpm db:migrate

# 5. Start the app
pnpm dev
#    → http://localhost:3000

# 6. (Optional) for the Stripe "Upgrade to Pro" flow, in a second terminal:
stripe listen --forward-to localhost:3000/api/stripe/webhook
#    paste the printed whsec_... into STRIPE_WEBHOOK_SECRET in .env.local, then restart `pnpm dev`
```

### First run checklist
- [ ] `docker compose up -d` → Qdrant (`:6333`) and Postgres (`:5433`) both running.
- [ ] `http://localhost:3000` loads with the "VGI Doc Inspector" branding.
- [ ] Register a fresh account → land in the chat.
- [ ] Sidebar → **Knowledge Bases** → create a KB → upload a PDF → it shows a chunk count.
- [ ] Chat → ask about the doc → answer ends with **Sources:** (it auto-uses your
      most recent KB if you haven't explicitly picked one in the header).
- [ ] **MCQ Generator** → generate a quiz from the KB; **Insights** → see your score.

## Inspect your data

Both data stores have a web UI:

- **Qdrant (embeddings):** open **http://localhost:6333/dashboard** → collection `rag`
  → Points. Each vector's payload shows `namespace` (= `userId::kbId`), `source`,
  `page`, and `text`. Data lives on disk in `./qdrant_storage`.
- **Postgres (users, chat, KBs, quizzes):** run `pnpm db:studio` → open
  **https://local.drizzle.studio**. Browse `Chat` / `Message_v2` for chat history,
  `knowledge_bases` / `documents`, `quizzes` / `quiz_questions`, etc. Data lives in
  `./postgres_storage`. (Or connect any GUI to `localhost:5433`, db `ragsaas`,
  user `raguser`, password `ragpass`.)

## Useful scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app (Turbopack) |
| `pnpm build` | Migrate + production build |
| `pnpm db:migrate` | Apply DB schema to local Postgres |
| `pnpm db:studio` | Browse the DB in Drizzle Studio (Postgres UI) |
| `pnpm ingest --namespace=<userId::kbId>` | Bulk-ingest files from `./docs/` into a namespace |
| `node --env-file=.env.local --import tsx scripts/admin-ingest.ts <userId> <kbId> <file> [email]` | Load one file into a knowledge base (writes the `documents` row + doc count) |
| `pnpm smoke [file] [question]` | End-to-end pipeline test (ingest → retrieve) |
| `node --env-file=.env.local --import tsx scripts/smoke-qdrant.ts` | Qdrant-only check (no OpenAI): upsert/search/scroll/delete + isolation |
| `node --env-file=.env.local --import tsx scripts/smoke-mcq.ts <userId> <file>` | Full pipeline incl. MCQ generation |

## Configuration

| Knob | Where |
|---|---|
| Free limits (per-KB docs / KBs / daily questions) | `FREE_DOC_LIMIT`, `FREE_KB_LIMIT`, `FREE_DAILY_QUESTION_LIMIT` in `.env.local` |
| Models | `lib/ai/models.ts` |
| Chunk size / overlap | `lib/ingestion/processor.ts` |
| Retrieval depth | `lib/rag/retriever.ts` |
| Vector store (Qdrant) | `QDRANT_URL`, `QDRANT_COLLECTION` in `.env.local`; `lib/qdrant/store.ts` |

## Deployment

Deploys to Vercel via the CLI. Full steps in [`SETUP.md`](SETUP.md#6-deploy-to-vercel):
`npx vercel login` → `npx vercel link` → add all `.env.local` variables as Production
env vars → `npx vercel --prod`, then set `NEXT_PUBLIC_APP_URL` to the live URL and create
a production Stripe webhook.

> Status: builds green and runs locally; production deploy pending the interactive `vercel login`.
