import { embed, embedMany, generateObject } from "ai";
import { z } from "zod";
import { pool } from "./db";
import { chatModel, embeddingDimensions, embeddingModel } from "./ai";

/* ------------------------------------------------------------------ */
/* 1. CHUNKING – paragraph-aware packing with overlap                  */
/* ------------------------------------------------------------------ */
export function chunkText(text: string, size = 900, overlap = 150): string[] {
  const clean = text
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Split on paragraphs first; fall back to sentences, then hard-wrap, only when a unit is too long.
  const units = clean.split(/\n\n/).flatMap((p) =>
    p.length <= size
      ? [p]
      : p.split(/(?<=[.!?])\s+/).flatMap((s) => (s.length <= size ? [s] : s.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) ?? []))
  );

  const chunks: string[] = [];
  let cur = "";
  for (const u of units) {
    if (cur && cur.length + u.length + 2 > size) {
      chunks.push(cur);
      // carry a word-aligned tail into the next chunk so ideas spanning a boundary are not lost
      cur = cur.slice(-overlap).replace(/^\S*\s/, "");
    }
    cur = cur ? cur + "\n\n" + u : u;
  }
  if (cur.trim().length > 40) chunks.push(cur);
  return chunks.filter((c) => c.trim().length > 40);
}

/* ------------------------------------------------------------------ */
/* 2. INGESTION – chunk → embed → store                                */
/* ------------------------------------------------------------------ */
const vec = (e: number[]) => `[${e.join(",")}]`;

export async function ingestPages(workspace: string, title: string, pages: string[]) {
  const pieces: { page: number; content: string }[] = [];
  pages.forEach((p, i) => chunkText(p).forEach((content) => pieces.push({ page: i + 1, content })));
  const capped = pieces.slice(0, 400); // cost / latency guard
  if (capped.length === 0) throw new Error("No readable text found in this file.");

  const embeddings: number[][] = [];
  for (let i = 0; i < capped.length; i += 100) {
    const batch = capped.slice(i, i + 100);
    const result = await embedMany({
      model: embeddingModel,
      values: batch.map((c) => c.content),
      providerOptions: {
        google: {
          outputDimensionality: embeddingDimensions,
          taskType: "RETRIEVAL_DOCUMENT",
        },
      },
    });
    embeddings.push(...result.embeddings);
  }

  const doc = await pool.query(`INSERT INTO documents (workspace, title) VALUES ($1,$2) RETURNING id`, [workspace, title]);
  const documentId: number = doc.rows[0].id;

  for (let i = 0; i < capped.length; i += 100) {
    const batch = capped.slice(i, i + 100);
    const params: unknown[] = [];
    const rows = batch.map((c, j) => {
      const o = params.length;
      params.push(documentId, workspace, c.page, c.content, vec(embeddings[i + j]));
      return `($${o + 1},$${o + 2},$${o + 3},$${o + 4},$${o + 5}::vector)`;
    });
    await pool.query(`INSERT INTO chunks (document_id, workspace, page, content, embedding) VALUES ${rows.join(",")}`, params);
  }
  return { documentId, chunkCount: capped.length };
}

/** Builds the "syllabus" – an LLM reads an even sample of the chunks and proposes testable topics. */
export async function extractTopics(workspace: string, documentId: number) {
  const { rows } = await pool.query(`SELECT content FROM chunks WHERE document_id=$1 ORDER BY id`, [documentId]);
  const step = Math.max(1, Math.floor(rows.length / 30));
  const sample = rows.filter((_, i) => i % step === 0).slice(0, 30).map((r) => r.content.slice(0, 500));

  const { object } = await generateObject({
    model: chatModel,
    schema: z.object({
      topics: z
        .array(z.object({ name: z.string().describe("2-5 word topic name"), description: z.string().describe("one sentence on what this topic covers") }))
        .min(3)
        .max(10),
    }),
    prompt: `You are building a syllabus from a student's study notes. Propose 4-9 distinct, examinable topics that together cover the material. Use only what appears in the excerpts.\n\nEXCERPTS:\n${sample.map((s, i) => `(${i + 1}) ${s}`).join("\n\n")}`,
  });

  for (const t of object.topics) {
    await pool.query(`INSERT INTO topics (document_id, workspace, name, description) VALUES ($1,$2,$3,$4)`, [documentId, workspace, t.name, t.description]);
  }
  return object.topics.length;
}

/* ------------------------------------------------------------------ */
/* 3. RETRIEVAL – hybrid (pgvector cosine + Postgres full-text) fused  */
/*    with Reciprocal Rank Fusion                                      */
/* ------------------------------------------------------------------ */
export type Source = { id: number; page: number; title: string; content: string; score: number };

const HYBRID_SQL = `
WITH vec AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY d) AS r
  FROM (SELECT id, embedding <=> $1::vector AS d FROM chunks WHERE workspace = $2 ORDER BY d LIMIT 20) s
),
fts AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY rank DESC) AS r
  FROM (
    SELECT id, ts_rank_cd(to_tsvector('english', content), to_tsquery('english', $3)) AS rank
    FROM chunks
    WHERE workspace = $2 AND to_tsvector('english', content) @@ to_tsquery('english', $3)
    ORDER BY rank DESC LIMIT 20
  ) s
)
SELECT c.id, c.page, c.content, d.title,
       COALESCE(1.0/(60+vec.r),0) + COALESCE(1.0/(60+fts.r),0) AS score
FROM chunks c
JOIN documents d ON d.id = c.document_id
LEFT JOIN vec ON vec.id = c.id
LEFT JOIN fts ON fts.id = c.id
WHERE vec.id IS NOT NULL OR fts.id IS NOT NULL
ORDER BY score DESC
LIMIT $4`;

export async function retrieve(workspace: string, query: string, k = 6): Promise<Source[]> {
  const { embedding } = await embed({
    model: embeddingModel,
    value: query,
    providerOptions: {
      google: {
        outputDimensionality: embeddingDimensions,
        taskType: "RETRIEVAL_QUERY",
      },
    },
  });
  const words = Array.from(new Set(query.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])).slice(0, 12);
  const tsq = words.length ? words.join(" | ") : "zzzzzz";
  const { rows } = await pool.query(HYBRID_SQL, [vec(embedding), workspace, tsq, k]);
  return rows.map((r) => ({ id: r.id, page: r.page, title: r.title, content: r.content, score: Number(r.score) }));
}

/** Merge several retrievals, de-duplicating by chunk id (keeps best score). */
export function mergeSources(...lists: Source[][]): Source[] {
  const m = new Map<number, Source>();
  for (const s of lists.flat()) if (!m.has(s.id) || m.get(s.id)!.score < s.score) m.set(s.id, s);
  return [...m.values()].sort((a, b) => b.score - a.score);
}

export const formatSources = (sources: Source[]) =>
  sources.map((s, i) => `[${i + 1}] (${s.title}, p.${s.page})\n${s.content}`).join("\n\n---\n\n");
