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

Next.js 16 · Vercel AI SDK 6 · OpenAI GPT-4o + `text-embedding-3-large` · Pinecone ·
Neon Postgres (Drizzle) · Auth.js · Stripe.

## Run it locally

> Requires Node 22+. `pnpm` is installed at `~/Library/pnpm` — if `pnpm` isn't found,
> run `export PNPM_HOME="$HOME/Library/pnpm"; export PATH="$PNPM_HOME/bin:$PATH"`.

```bash
# 1. Install dependencies (already done once)
pnpm install

# 2. Fill in credentials — see .env.local (already populated for this project)

# 3. Apply the database schema to Neon
pnpm db:migrate

# 4. Start the app
pnpm dev
#    → http://localhost:3000

# 5. (Optional) for the Stripe "Upgrade to Pro" flow, in a second terminal:
stripe listen --forward-to localhost:3000/api/stripe/webhook
#    paste the printed whsec_... into STRIPE_WEBHOOK_SECRET in .env.local, then restart `pnpm dev`
```

### First run checklist
- [ ] `http://localhost:3000` loads with the "VGI Doc Inspector" branding.
- [ ] Register → land in the chat; sidebar shows **Knowledge Base**.
- [ ] Knowledge Base → upload a PDF → it appears with a chunk count.
- [ ] Ask a question about it in the chat → answer ends with **Sources:**.

## Useful scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app (Turbopack) |
| `pnpm build` | Migrate + production build |
| `pnpm db:migrate` | Apply DB schema to Neon |
| `pnpm db:studio` | Browse the DB in Drizzle Studio |
| `pnpm ingest --namespace=<userId>` | Bulk-ingest files from `./docs/` into a namespace |
| `node --env-file=.env.local --import tsx scripts/admin-ingest.ts <userId> <file> [email]` | Load one file into a user's account (writes the `documents` row + doc count) |
| `pnpm smoke [file] [question]` | End-to-end pipeline test |

## Configuration

| Knob | Where |
|---|---|
| Free limits (5 docs / 50 questions) | `FREE_DOC_LIMIT`, `FREE_DAILY_QUESTION_LIMIT` in `.env.local` |
| Models | `lib/ai/models.ts` |
| Chunk size / overlap | `lib/ingestion/processor.ts` |
| Retrieval depth | `lib/rag/retriever.ts` |

## Deployment

Deploys to Vercel via the CLI. Full steps in [`SETUP.md`](SETUP.md#6-deploy-to-vercel):
`npx vercel login` → `npx vercel link` → add all `.env.local` variables as Production
env vars → `npx vercel --prod`, then set `NEXT_PUBLIC_APP_URL` to the live URL and create
a production Stripe webhook.

> Status: builds green and runs locally; production deploy pending the interactive `vercel login`.
