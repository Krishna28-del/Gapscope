import { generateObject } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { chatModel } from "@/lib/ai";
import { ensureSchema, pool } from "@/lib/db";
import { formatSources, retrieve } from "@/lib/rag";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    await ensureSchema();
    const { workspace, topicId, count = 3 } = await req.json();
    const t = await pool.query(`SELECT name, description FROM topics WHERE id=$1 AND workspace=$2`, [topicId, workspace]);
    if (!t.rows[0]) return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    const { name, description } = t.rows[0];

    // Adaptive: concepts this student previously missed on this topic get priority.
    const prev = await pool.query(
      `SELECT DISTINCT unnest(missing) AS m FROM attempts WHERE topic_id=$1 AND score<75 LIMIT 5`,
      [topicId]
    );
    const weak: string[] = prev.rows.map((r) => r.m);

    // RAG step: questions are generated ONLY from retrieved passages of the student's own notes.
    const sources = await retrieve(workspace, `${name}: ${description} ${weak.join(" ")}`, 7);

    const { object } = await generateObject({
      model: chatModel,
      schema: z.object({
        questions: z.array(
          z.object({
            question: z.string(),
            kind: z.enum(["recall", "explain", "apply"]),
          })
        ),
      }),
      system:
        "You write exam questions that test real understanding, not recognition. Use ONLY the numbered source passages. " +
        "Questions must need a written answer of 2-4 sentences (no yes/no, no multiple choice). Mix kinds: 'explain' (why/how), 'apply' (a small scenario or comparison), and at most one 'recall'. " +
        "Never mention 'the sources' or passage numbers in a question.",
      prompt: `Topic: ${name}\n${description}\n\n${
        weak.length ? `This student previously missed these ideas; make at least one question probe them: ${weak.join("; ")}\n\n` : ""
      }SOURCES:\n${formatSources(sources)}\n\nWrite exactly ${count} questions.`,
    });

    return NextResponse.json({ questions: object.questions.slice(0, count), adaptive: weak.length > 0 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Quiz generation failed" }, { status: 500 });
  }
}
