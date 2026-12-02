import { Pool } from "pg";

const g = globalThis as unknown as { __pool?: Pool; __schema?: Promise<void> };

export const pool: Pool =
  g.__pool ?? (g.__pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 }));

/** Idempotent schema bootstrap – runs once per server instance, so there is no manual migration step. */
export function ensureSchema(): Promise<void> {
  if (!g.__schema) {
    g.__schema = pool
      .query(
        `
      CREATE EXTENSION IF NOT EXISTS vector;

      CREATE TABLE IF NOT EXISTS documents (
        id         SERIAL PRIMARY KEY,
        workspace  TEXT NOT NULL,
        title      TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS chunks (
        id          SERIAL PRIMARY KEY,
        document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        workspace   TEXT NOT NULL,
        page        INT NOT NULL DEFAULT 1,
        content     TEXT NOT NULL,
        embedding   vector(1536) NOT NULL
      );

      CREATE TABLE IF NOT EXISTS topics (
        id          SERIAL PRIMARY KEY,
        document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        workspace   TEXT NOT NULL,
        name        TEXT NOT NULL,
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS attempts (
        id         SERIAL PRIMARY KEY,
        workspace  TEXT NOT NULL,
        topic_id   INT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
        question   TEXT NOT NULL,
        answer     TEXT NOT NULL,
        score      INT NOT NULL,
        confidence INT NOT NULL,
        missing    TEXT[] NOT NULL DEFAULT '{}',
        created_at TIMESTAMPTZ DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS chunks_ws_idx  ON chunks (workspace);
      CREATE INDEX IF NOT EXISTS chunks_emb_idx ON chunks USING hnsw (embedding vector_cosine_ops);
      CREATE INDEX IF NOT EXISTS chunks_fts_idx ON chunks USING gin (to_tsvector('english', content));
    `
      )
      .then(() => undefined);
    g.__schema.catch(() => {
      g.__schema = undefined;
    });
  }
  return g.__schema;
}
