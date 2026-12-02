import { NextResponse } from "next/server";
import { ensureSchema, pool } from "@/lib/db";
import type { AppState } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const workspace = new URL(req.url).searchParams.get("workspace") ?? "";
  if (workspace.length < 8) return NextResponse.json({ error: "Missing workspace" }, { status: 400 });
  await ensureSchema();

  const docs = await pool.query(
    `SELECT d.id, d.title, (SELECT count(*)::int FROM chunks c WHERE c.document_id=d.id) AS chunks
     FROM documents d WHERE d.workspace=$1 ORDER BY d.id`,
    [workspace]
  );
  const topics = await pool.query(
    `SELECT t.id, t.name, t.description, d.title AS document FROM topics t JOIN documents d ON d.id=t.document_id
     WHERE t.workspace=$1 ORDER BY t.id`,
    [workspace]
  );
  const attempts = await pool.query(
    `SELECT topic_id, score, confidence, missing FROM attempts WHERE workspace=$1 ORDER BY created_at ASC`,
    [workspace]
  );

  const byTopic = new Map<number, { score: number; confidence: number; missing: string[] }[]>();
  for (const a of attempts.rows) byTopic.set(a.topic_id, [...(byTopic.get(a.topic_id) ?? []), a]);

  const out: AppState["topics"] = topics.rows.map((t) => {
    const list = byTopic.get(t.id) ?? [];
    const recent = list.slice(-8);
    // recency-weighted mastery: newer attempts count more, so improvement shows up quickly
    const w = recent.map((_, i) => i + 1);
    const wsum = w.reduce((a, b) => a + b, 0);
    const mastery = recent.length ? Math.round(recent.reduce((s, a, i) => s + a.score * w[i], 0) / wsum) : null;
    const confidence = recent.length ? Math.round(recent.reduce((s, a) => s + a.confidence, 0) / recent.length) : null;
    const missing = Array.from(new Set(recent.filter((a) => a.score < 75).flatMap((a) => a.missing).reverse())).slice(0, 5);
    return {
      ...t,
      attempts: list.length,
      mastery,
      confidence,
      overconfident: mastery !== null && confidence !== null && recent.length >= 2 && confidence - mastery >= 25,
      missing,
    };
  });

  const all = attempts.rows;
  const calibration = all.length
    ? Math.round(all.reduce((s, a) => s + a.confidence, 0) / all.length - all.reduce((s, a) => s + a.score, 0) / all.length)
    : null;

  const body: AppState = { documents: docs.rows, topics: out, attempts: all.length, calibration };
  return NextResponse.json(body);
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const workspace = url.searchParams.get("workspace") ?? "";
  const documentId = Number(url.searchParams.get("documentId"));
  if (workspace.length < 8 || !documentId) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await pool.query(`DELETE FROM documents WHERE id=$1 AND workspace=$2`, [documentId, workspace]);
  return NextResponse.json({ ok: true });
}
