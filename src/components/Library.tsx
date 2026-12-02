"use client";
import { useRef, useState } from "react";
import type { AppState } from "@/lib/types";
import { SAMPLE_TEXT, SAMPLE_TITLE } from "@/lib/sample";

const STEPS = ["Reading the file", "Splitting into passages and embedding them", "Building your syllabus"];

export default function Library({ ws, state, refresh, onReady }: { ws: string; state: AppState | null; refresh: () => Promise<void>; onReady: () => void }) {
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function send(fd: FormData) {
    setError("");
    setBusy(true);
    setStep(0);
    const timers = [setTimeout(() => setStep(1), 1200), setTimeout(() => setStep(2), 6000)];
    try {
      fd.set("workspace", ws);
      const r = await fetch("/api/ingest", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Upload failed");
      await refresh();
      setText("");
      onReady();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      timers.forEach(clearTimeout);
      setBusy(false);
    }
  }

  const onFile = (f?: File) => {
    if (!f) return;
    if (f.size > 4 * 1024 * 1024) return setError("File is over 4 MB. Split it or paste the key chapters.");
    const fd = new FormData();
    fd.set("file", f);
    send(fd);
  };

  const remove = async (id: number) => {
    await fetch(`/api/state?workspace=${ws}&documentId=${id}`, { method: "DELETE" });
    refresh();
  };

  return (
    <div className="grid gap-6 md:grid-cols-5">
      <section className="space-y-4 md:col-span-3">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onFile(e.dataTransfer.files[0]);
          }}
          className="rounded-xl border-2 border-dashed border-ink/30 bg-white p-8 text-center"
        >
          <p className="font-display text-xl font-semibold">Drop your notes here</p>
          <p className="mt-1 text-sm text-ink-soft">PDF, TXT or Markdown, up to 4 MB</p>
          <input ref={fileRef} type="file" accept=".pdf,.txt,.md" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <button disabled={busy} onClick={() => fileRef.current?.click()} className="rounded-lg bg-exam px-4 py-2 font-medium text-white hover:brightness-110 disabled:opacity-50">
              Choose a file
            </button>
            <button
              disabled={busy}
              onClick={() => {
                const fd = new FormData();
                fd.set("text", SAMPLE_TEXT);
                fd.set("title", SAMPLE_TITLE);
                send(fd);
              }}
              className="rounded-lg border border-ink px-4 py-2 font-medium hover:bg-ink hover:text-white disabled:opacity-50"
            >
              Try sample notes (Operating Systems)
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-white p-4">
          <label htmlFor="paste" className="text-sm font-medium">
            Or paste text
          </label>
          <textarea id="paste" value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="Paste a chapter, lecture transcript or your own summary…" className="mt-2 w-full rounded-md border border-line p-3 text-sm" />
          <button
            disabled={busy || text.trim().length < 100}
            onClick={() => {
              const fd = new FormData();
              fd.set("text", text);
              send(fd);
            }}
            className="mt-2 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            Add pasted notes
          </button>
        </div>

        {busy && (
          <ol className="space-y-1 rounded-lg border border-line bg-white p-4 text-sm" aria-live="polite">
            {STEPS.map((s, i) => (
              <li key={s} className={i <= step ? "font-medium" : "text-ink-soft/60"}>
                {i < step ? "Done: " : i === step ? "Now: " : ""}
                {s}
              </li>
            ))}
          </ol>
        )}
        {error && <p role="alert" className="rounded-lg border border-pencil bg-white p-3 text-sm text-pencil">{error}</p>}
      </section>

      <aside className="md:col-span-2">
        <h2 className="mb-2 font-display text-lg font-semibold">Your library</h2>
        {state?.documents.length ? (
          <ul className="space-y-2">
            {state.documents.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{d.title}</p>
                  <p className="text-xs text-ink-soft">{d.chunks} passages indexed</p>
                </div>
                <button onClick={() => remove(d.id)} className="text-xs text-pencil underline">
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-line bg-white p-4 text-sm text-ink-soft">
            Nothing here yet. Add notes and GapScope will turn them into a syllabus, then test you on each topic using only what your notes say.
          </p>
        )}
        <div className="mt-6 rounded-lg border border-line bg-white p-4 text-sm text-ink-soft">
          <p className="mb-1 font-semibold text-ink">How it works</p>
          <p>1. Questions are written from passages retrieved from your notes.</p>
          <p>2. Your written answer is graded against the passages retrieved for it.</p>
          <p>3. Missed ideas become your gap map and steer the next quiz and the tutor.</p>
        </div>
      </aside>
    </div>
  );
}
