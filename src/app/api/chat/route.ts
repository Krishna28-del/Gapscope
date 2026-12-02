import { convertToModelMessages, generateText, streamText, type UIMessage } from "ai";
import { chatModel } from "@/lib/ai";
import { ensureSchema, pool } from "@/lib/db";
import { formatSources, retrieve } from "@/lib/rag";

export const runtime = "nodejs";
export const maxDuration = 60;

const textOf = (m: UIMessage) => m.parts.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join(" ");

export async function POST(req: Request) {
  await ensureSchema();
  const { messages, workspace, topicId }: { messages: UIMessage[]; workspace: string; topicId?: number | null } = await req.json();
  const question = textOf([...messages].reverse().find((m) => m.role === "user")!);

  // 1. Query rewriting: "why?" is useless as a search query, so turn follow-ups into standalone ones.
  let query = question;
  if (messages.length > 1) {
    const history = messages.slice(-5, -1).map((m) => `${m.role}: ${textOf(m).slice(0, 400)}`).join("\n");
    const { text } = await generateText({
      model: chatModel,
      prompt: `Rewrite the final student message as a standalone search query for their study notes. Output only the query.\n\nCONVERSATION:\n${history}\n\nFINAL MESSAGE: ${question}`,
    });
    query = text.trim() || question;
  }

  // 2. Retrieve from the student's notes.
  const sources = await retrieve(workspace, query, 6);

  // 3. Personalise: feed the student's diagnosed gaps into the tutor.
  const gaps = await pool.query(
    `SELECT DISTINCT unnest(missing) AS m FROM attempts WHERE workspace=$1 AND score<75 ${topicId ? "AND topic_id=$2" : ""} LIMIT 8`,
    topicId ? [workspace, topicId] : [workspace]
  );
  const gapList = gaps.rows.map((r) => r.m);

  const system = `You are a patient tutor helping a student fix gaps in their understanding. 
Answer using ONLY the numbered SOURCES (the student's own notes). Cite claims with [n] right after them.
If the sources do not cover the question, say so plainly, then give a brief general explanation clearly labelled "Outside your notes:".
Explain simply, use a short analogy or example when it helps, and keep it under 180 words.
${gapList.length ? `The student has been diagnosed with these gaps — connect your explanation to them when relevant: ${gapList.join("; ")}.` : ""}
Finish with ONE short check-for-understanding question that makes the student answer in their own words.

SOURCES:
${formatSources(sources)}`;

  const result = streamText({ model: chatModel, system, messages: await convertToModelMessages(messages) });
  const lite = sources.map((s, i) => ({ n: i + 1, page: s.page, title: s.title, content: s.content }));

  return result.toUIMessageStreamResponse({
    messageMetadata: ({ part }) => (part.type === "start" ? { sources: lite, query } : undefined),
  });
}
