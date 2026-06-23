import { QdrantClient } from "@qdrant/js-client-rest";

// Single collection, multi-tenant: every point carries a `namespace` payload
// field (= `userId::kbId`) and every read/write filters on it. Qdrant indexes
// vectors with HNSW by default, so approximate-NN search uses HNSW out of the box.

const COLLECTION = process.env.QDRANT_COLLECTION || "rag";
const VECTOR_SIZE = Number.parseInt(
  process.env.EMBEDDING_DIMENSIONS || "1024",
  10
);

let client: QdrantClient | null = null;

export function getQdrant(): QdrantClient {
  if (!client) {
    client = new QdrantClient({
      url: process.env.QDRANT_URL || "http://localhost:6333",
      apiKey: process.env.QDRANT_API_KEY || undefined,
    });
  }
  return client;
}

let ensured = false;

// Create the collection (1024-dim / cosine) and the payload indexes on first
// use. Idempotent and cached for the process lifetime.
export async function ensureCollection(): Promise<void> {
  if (ensured) {
    return;
  }
  const qd = getQdrant();

  try {
    await qd.getCollection(COLLECTION);
  } catch {
    await qd.createCollection(COLLECTION, {
      vectors: { size: VECTOR_SIZE, distance: "Cosine" },
    });
  }

  // Keyword indexes make tenant + filename filtering efficient.
  for (const field of ["namespace", "source"]) {
    try {
      await qd.createPayloadIndex(COLLECTION, {
        field_name: field,
        field_schema: "keyword",
      });
    } catch {
      // Index already exists — ignore.
    }
  }

  ensured = true;
}

export interface QdrantPoint {
  id: string; // UUID
  vector: number[];
  payload: Record<string, unknown>;
}

export interface QdrantHit {
  id: string | number;
  score: number;
  payload: Record<string, unknown>;
}

function namespaceFilter(namespace: string, source?: string) {
  const must: Array<Record<string, unknown>> = [
    { key: "namespace", match: { value: namespace } },
  ];
  if (source) {
    must.push({ key: "source", match: { value: source } });
  }
  return { must };
}

export async function upsertPoints(points: QdrantPoint[]): Promise<void> {
  if (points.length === 0) {
    return;
  }
  await ensureCollection();
  await getQdrant().upsert(COLLECTION, { wait: true, points });
}

// Vector (HNSW) search scoped to a namespace.
export async function searchPoints(
  namespace: string,
  vector: number[],
  topK: number
): Promise<QdrantHit[]> {
  await ensureCollection();
  const res = await getQdrant().search(COLLECTION, {
    vector,
    limit: topK,
    filter: namespaceFilter(namespace),
    with_payload: true,
  });
  return res.map((r) => ({
    id: r.id,
    score: r.score ?? 0,
    payload: (r.payload ?? {}) as Record<string, unknown>,
  }));
}

// Fetch up to `limit` points for a namespace (used to build the BM25 corpus
// and to sample source material for MCQ generation).
export async function scrollNamespace(
  namespace: string,
  limit: number
): Promise<QdrantHit[]> {
  await ensureCollection();
  const res = await getQdrant().scroll(COLLECTION, {
    filter: namespaceFilter(namespace),
    limit,
    with_payload: true,
    with_vector: false,
  });
  return (res.points ?? []).map((p) => ({
    id: p.id,
    score: 0,
    payload: (p.payload ?? {}) as Record<string, unknown>,
  }));
}

// Delete every point in a namespace (used when deleting a knowledge base).
export async function deleteNamespace(namespace: string): Promise<void> {
  await ensureCollection();
  await getQdrant().delete(COLLECTION, {
    wait: true,
    filter: namespaceFilter(namespace),
  });
}

// Delete one document's points within a namespace (matched by filename).
export async function deleteBySource(
  namespace: string,
  source: string
): Promise<void> {
  await ensureCollection();
  await getQdrant().delete(COLLECTION, {
    wait: true,
    filter: namespaceFilter(namespace, source),
  });
}
