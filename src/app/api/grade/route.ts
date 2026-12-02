import { generateObject } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { chatModel } from "@/lib/ai";
import { ensureSchema, pool } from "@/lib/db";
import { formatSources, mergeSources, retrieve } from "@/lib/rag";
import type { Grade } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    await ensureSchema();
    const { workspace, topicId, question, answer, confidence } = await req.json();
    if (!answer || String(answer).trim().length < 3) return NextResponse.json({ error: "Write an answer first." }, { status: 400 });

    // Dual-query retrieval: the question finds the ground truth; the answer finds what the student is
    // *talking about* (surfaces the exact passage they confused or ignored).
    const [byQuestion, byAnswer] = await Promise.all([retrieve(workspace, question, 5), retrieve(workspace, answer, 3)]);
    const sources = mergeSources(byQuestion, byAnswer).slice(0, 6);

    const { object } = await generateObject({
      model: chatModel,
      schema: z.object({
        score: z.number().describe("0-100 for how completely and correctly the answer matches the sources"),
        verdict: z.enum(["correct", "partial", "incorrect"]),
        gotRight: z.array(z.string()).describe("specific ideas the student got right"),
        missing: z.array(z.string()).describe("short concept names (3-8 words) from the sources that the student missed or got wrong"),
        misconception: z.string().describe("one sentence describing a wrong belief, or empty string if none"),
        modelAnswer: z.string().describe("ideal 2-4 sentence answer written from the sources"),
        citations: z.array(z.number()).describe("source numbers that support the model answer"),
      }),
      system:
        "You are a strict but fair examiner. Grade ONLY against the numbered source passages, which are the student's own notes. " +
        "Do not reward vague answers or restating the question. Do not penalise for things the notes do not cover. Be specific about what is missing.",
      prompt: `QUESTION: ${question}\n\nSTUDENT ANSWER: ${answer}\n\nSOURCES:\n${formatSources(sources)}`,
    });

    const score = Math.max(0, Math.min(100, Math.round(object.score)));
    await pool.query(
      `INSERT INTO attempts (workspace, topic_id, question, answer, score, confidence, missing) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [workspace, topicId, question, answer, score, Math.round(confidence ?? 50), object.missing]
    );

    const result: Grade = {
      score,
      verdict: object.verdict,
      gotRight: object.gotRight,
      missing: object.missing,
      misconception: object.misconception || null,
      modelAnswer: object.modelAnswer,
      citations: object.citations,
      sources: sources.map((s, i) => ({ n: i + 1, page: s.page, title: s.title, content: s.content })),
    };
    return NextResponse.json(result);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Grading failed" }, { status: 500 });
  }
}
