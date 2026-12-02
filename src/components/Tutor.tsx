"use client";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import type { AppState, SourceLite } from "@/lib/types";
import type { TutorSeed } from "@/app/page";

type Meta = { sources?: SourceLite[]; query?: string };

function Message({ m }: { m: UIMessage }) {
  const [open, setOpen] = useState<number | null>(null);
  const text = m.parts.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("");
  const meta = (m.metadata ?? {}) as Meta;
  const md = text.replace(/\[(\d+)\]/g, "[$1](#cite-$1)");

  if (m.role === "user") return <div className="ml-auto max-w-[85%] rounded-xl bg-ink px-4 py-2 text-white">{text}</div>;
  const src = meta.sources?.find((s) => s.n === open);
  return (
    <div className="max-w-[92%] rounded-xl border border-line bg-white px-4 py-3">
      <div className="md">
        <ReactMarkdown
          components={{
            a: ({ href, children }) =>
              href?.startsWith("#cite-") ? (
                <button type="button" className="cite" onClick={() => setOpen(open === Number(href.slice(6)) ? null : Number(href.slice(6)))}>{children}</button>
              ) : <a href={href} className="underline">{children}</a>,
          }}
        >{md}</ReactMarkdown>
      </div>
      {src && <p className="mt-2 rounded-md border border-ink bg-mark/30 p-3 text-sm"><span className="mb-1 block text-xs font-semibold">{src.title}, p.{src.page}</span>{src.content}</p>}
      {meta.query && <p className="mt-2 text-xs text-ink-soft">Searched your notes for: {meta.query}</p>}
    </div>
  );
}

export default function Tutor({ ws, state, seed }: { ws: string; state: AppState | null; seed: TutorSeed }) {
  const [topicId, setTopicId] = useState<number | null>(seed?.topicId ?? null);
  const [input, setInput] = useState("");
  const topicRef = useRef(topicId);
  topicRef.current = topicId;
  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/chat", body: () => ({ workspace: ws, topicId: topicRef.current }) }), [ws]);
  const { messages, sendMessage, status, error } = useChat({ transport });
  const sent = useRef<number | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (seed && sent.current !== seed.nonce) {
      sent.current = seed.nonce;
      setTopicId(seed.topicId);
      topicRef.current = seed.topicId;
      void sendMessage({ text: seed.text });
    }
  }, [seed, sendMessage]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const weak = [...(state?.topics ?? [])].filter((t) => t.missing.length).sort((a, b) => (a.mastery ?? 100) - (b.mastery ?? 100))[0];
  const busy = status === "submitted" || status === "streaming";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label htmlFor="focus" className="font-medium">Focus on</label>
        <select id="focus" value={topicId ?? ""} onChange={(e) => setTopicId(e.target.value ? +e.target.value : null)} className="rounded-md border border-line bg-white px-2 py-1">
          <option value="">All my notes</option>
          {state?.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <span className="text-ink-soft">The tutor answers only from your notes and knows which ideas you missed.</span>
      </div>

      <div className="min-h-[300px] space-y-3 rounded-xl border border-line bg-paper/60 p-3">
        {messages.length === 0 && (
          <div className="space-y-2 p-2 text-sm">
            <p className="text-ink-soft">Ask anything about your material, or start here:</p>
            {weak && <button onClick={() => { setTopicId(weak.id); topicRef.current = weak.id; sendMessage({ text: `Help me understand ${weak.name}. I keep missing: ${weak.missing.join("; ")}.` }); }} className="block rounded-lg border border-ink bg-white px-3 py-2 text-left hover:bg-ink hover:text-white">Explain my weakest area: {weak.name}</button>}
            {["Give me a one-page summary of my notes", "What are the most commonly confused concepts here?"].map((s) => <button key={s} onClick={() => sendMessage({ text: s })} className="block rounded-lg border border-line bg-white px-3 py-2 text-left hover:border-ink">{s}</button>)}
          </div>
        )}
        {messages.map((m) => <Message key={m.id} m={m} />)}
        {status === "submitted" && <p className="text-sm text-ink-soft">Searching your notes…</p>}
        {error && <p role="alert" className="text-sm text-pencil">Something went wrong: {error.message}</p>}
        <div ref={bottom} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); if (input.trim() && !busy) { sendMessage({ text: input }); setInput(""); } }} className="flex gap-2">
        <label htmlFor="q" className="sr-only">Ask the tutor</label>
        <input id="q" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about something you don't get…" className="flex-1 rounded-lg border border-line bg-white px-3 py-2" />
        <button disabled={busy || !input.trim()} className="rounded-lg bg-exam px-5 py-2 font-medium text-white disabled:opacity-40">Ask</button>
      </form>
    </div>
  );
}
