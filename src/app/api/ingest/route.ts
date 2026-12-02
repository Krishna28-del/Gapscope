import { NextResponse } from "next/server";
import { extractText, getDocumentProxy } from "unpdf";
import { ensureSchema } from "@/lib/db";
import { extractTopics, ingestPages } from "@/lib/rag";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    await ensureSchema();
    const form = await req.formData();
    const workspace = String(form.get("workspace") ?? "");
    if (workspace.length < 8) return NextResponse.json({ error: "Missing workspace" }, { status: 400 });

    const file = form.get("file") as File | null;
    const pasted = String(form.get("text") ?? "");
    let title = String(form.get("title") ?? "").trim();
    let pages: string[];

    if (file && file.size > 0) {
      title = title || file.name;
      if (file.name.toLowerCase().endsWith(".pdf")) {
        const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
        const { text } = await extractText(pdf, { mergePages: false });
        pages = text;
      } else {
        pages = [await file.text()];
      }
    } else if (pasted.trim().length > 100) {
      title = title || "Pasted notes";
      pages = [pasted];
    } else {
      return NextResponse.json({ error: "Upload a PDF/TXT/MD file or paste at least a few paragraphs." }, { status: 400 });
    }

    const { documentId, chunkCount } = await ingestPages(workspace, title, pages);
    const topicCount = await extractTopics(workspace, documentId);
    return NextResponse.json({ documentId, chunkCount, topicCount });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Ingestion failed" }, { status: 500 });
  }
}
