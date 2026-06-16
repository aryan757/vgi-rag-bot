import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// The base template instantiates its own client privately inside queries.ts.
// The SaaS layer needs the relational query API (`db.query.*`), which requires
// passing the schema to drizzle — so we expose a separate, schema-aware client
// here under `@/lib/db`.
const client = postgres(process.env.POSTGRES_URL ?? "");

export const db = drizzle(client, { schema });
