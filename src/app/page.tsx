"use client";
import { useCallback, useEffect, useState } from "react";
import { useWorkspace } from "@/lib/workspace";
import type { AppState } from "@/lib/types";
import Library from "@/components/Library";
import GapMap from "@/components/GapMap";
import Practice from "@/components/Practice";
import Tutor from "@/components/Tutor";

type Tab = "library" | "gaps" | "practice" | "tutor";
export type TutorSeed = { text: string; topicId: number | null; nonce: number } | null;

export default function Home() {
  const ws = useWorkspace();
  const [tab, setTab] = useState<Tab>("library");
  const [state, setState] = useState<AppState | null>(null);
  const [practiceTopic, setPracticeTopic] = useState<number | null>(null);
  const [seed, setSeed] = useState<TutorSeed>(null);

  const refresh = useCallback(async () => {
    if (!ws) return;
    const r = await fetch(`/api/state?workspace=${ws}`);
    if (r.ok) setState(await r.json());
  }, [ws]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (state && state.documents.length > 0 && tab === "library" && state.attempts > 0) setTab("gaps");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state === null]);

  const hasNotes = (state?.documents.length ?? 0) > 0;
  const tabs: { id: Tab; label: string; hint: string; disabled?: boolean }[] = [
    { id: "library", label: "Notes", hint: "Add material" },
    { id: "practice", label: "Practice", hint: "Get tested", disabled: !hasNotes },
    { id: "gaps", label: "Gap map", hint: "See what's weak", disabled: !hasNotes },
    { id: "tutor", label: "Tutor", hint: "Fix it", disabled: !hasNotes },
  ];

  const goPractice = (topicId: number) => {
    setPracticeTopic(topicId);
    setTab("practice");
  };
  const askTutor = (text: string, topicId: number | null) => {
    setSeed({ text, topicId, nonce: Date.now() });
    setTab("tutor");
  };

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight">
            GapScope
          </h1>
          <p className="mt-1 max-w-xl text-ink-soft">
            Reading your notes again feels like learning. Being tested on them shows what you actually know.
          </p>
        </div>
        {state && state.attempts > 0 && (
          <p className="rounded-md border border-line bg-white px-3 py-2 text-sm">
            {state.attempts} answers graded
          </p>
        )}
      </header>

      <nav className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            disabled={t.disabled}
            onClick={() => setTab(t.id)}
            className={`rounded-lg border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
              tab === t.id ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink"
            }`}
          >
            <span className="block font-semibold">{t.label}</span>
            <span className={`block text-xs ${tab === t.id ? "text-white/70" : "text-ink-soft"}`}>{t.hint}</span>
          </button>
        ))}
      </nav>

      {!ws ? null : (
        <main>
          {tab === "library" && <Library ws={ws} state={state} refresh={refresh} onReady={() => setTab("practice")} />}
          {tab === "gaps" && <GapMap state={state} onPractice={goPractice} onTutor={askTutor} />}
          {tab === "practice" && (
            <Practice ws={ws} state={state} initialTopic={practiceTopic} refresh={refresh} onTutor={askTutor} onGapMap={() => setTab("gaps")} />
          )}
          {tab === "tutor" && <Tutor ws={ws} state={state} seed={seed} />}
        </main>
      )}
    </div>
  );
}
