"use client";
import { useEffect, useState } from "react";
import type { AppState, Grade, Question } from "@/lib/types";

export default function Practice({
  ws, state, initialTopic, refresh, onTutor, onGapMap,
}: {
  ws: string; state: AppState | null; initialTopic: number | null; refresh: () => Promise<void>;
  onTutor: (text: string, topicId: number | null) => void; onGapMap: () => void;
}) {
  const topics = state?.topics ?? [];
  const [topicId, setTopicId] = useState<number | null>(initialTopic);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [adaptive, setAdaptive] = useState(false);
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState("");
  const [confidence, setConfidence] = useState(50);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [results, setResults] = useState<{ q: string; score: number; missing: string[] }[]>([]);
  const [loading, setLoading] = useState<"" | "quiz" | "grade">("");
  const [error, setError] = useState("");
  const [showSources, setShowSources] = useState(false);

  useEffect(() => {
    if (initialTopic) {
      setTopicId(initialTopic);
      start(initialTopic);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTopic]);

  async function start(id: number) {
    setTopicId(id); setQuestions([]); setIdx(0); setGrade(null); setResults([]); setAnswer(""); setError(""); setLoading("quiz");
    try {
      const r = await fetch("/api/quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspace: ws, topicId: id, count: 3 }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setQuestions(j.questions); setAdaptive(j.adaptive);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create questions");
    } finally { setLoading(""); }
  }

  async function submit() {
    setError(""); setLoading("grade");
    try {
      const r = await fetch("/api/grade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspace: ws, topicId, question: questions[idx].question, answer, confidence }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setGrade(j); setShowSources(false);
      setResults((p) => [...p, { q: questions[idx].question, score: j.score, missing: j.missing }]);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Grading failed");
    } finally { setLoading(""); }
  }

  const next = () => { setIdx((i) => i + 1); setGrade(null); setAnswer(""); setConfidence(50); };
  const topic = topics.find((t) => t.id === topicId);
  const finished = questions.length > 0 && idx >= questions.length;

  if (!topicId || (!loading && !questions.length && !error)) {
    return (
      <div>
        <h2 className="mb-1 font-display text-xl font-semibold">Pick a topic to be tested on</h2>
        <p className="mb-4 text-sm text-ink-soft">You will write answers in your own words. Pick before you look at your notes.</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {topics.map((t) => (
            <li key={t.id}>
              <button onClick={() => start(t.id)} className="w-full rounded-xl border border-line bg-white p-4 text-left hover:border-ink">
                <span className="block font-semibold">{t.name}</span>
                <span className="block text-sm text-ink-soft">{t.mastery === null ? "Not tested yet" : `Current mastery ${t.mastery}%`}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (loading === "quiz") return <p className="rounded-lg border border-line bg-white p-6" aria-live="polite">Reading passages from your notes about {topic?.name} and writing questions…</p>;
  if (error && !questions.length) return <p role="alert" className="rounded-lg border border-pencil bg-white p-4 text-pencil">{error} <button className="underline" onClick={() => topicId && start(topicId)}>Try again</button></p>;

  if (finished) {
    const avg = Math.round(results.reduce((s, r) => s + r.score, 0) / results.length);
    const missed = Array.from(new Set(results.flatMap((r) => r.missing)));
    return (
      <div className="space-y-4 rounded-xl border border-line bg-white p-6">
        <h2 className="font-display text-2xl font-semibold">{topic?.name}: {avg}%</h2>
        {missed.length ? (
          <>
            <p>Ideas to revisit:</p>
            <ul className="flex flex-wrap gap-1.5">{missed.map((m) => <li key={m} className="rounded border-b-2 border-pencil bg-mark/50 px-2 py-0.5 text-sm">{m}</li>)}</ul>
          </>
        ) : <p>No missed ideas this round. Try another topic.</p>}
        <div className="flex flex-wrap gap-2">
          {missed.length > 0 && <button onClick={() => onTutor(`Teach me these ideas from ${topic?.name} that I missed: ${missed.join("; ")}.`, topicId)} className="rounded-lg bg-exam px-4 py-2 font-medium text-white">Fix these with the tutor</button>}
          <button onClick={() => topicId && start(topicId)} className="rounded-lg border border-ink px-4 py-2 font-medium">New questions on this topic</button>
          <button onClick={onGapMap} className="rounded-lg border border-line px-4 py-2">See gap map</button>
        </div>
      </div>
    );
  }

  const q = questions[idx];
  const confLabel = confidence < 34 ? "Guessing" : confidence < 67 ? "Fairly sure" : "Certain";
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-sm text-ink-soft">
        <span>{topic?.name} · question {idx + 1} of {questions.length}</span>
        {adaptive && <span className="rounded bg-mark px-2 py-0.5 text-ink">Includes ideas you missed before</span>}
      </div>
      <div className="rounded-xl border border-line bg-white p-5">
        <p className="font-display text-xl leading-snug">{q.question}</p>

        {!grade ? (
          <>
            <label htmlFor="ans" className="sr-only">Your answer</label>
            <textarea id="ans" value={answer} onChange={(e) => setAnswer(e.target.value)} rows={5} placeholder="Explain in your own words. Don't look at your notes yet." className="mt-4 w-full rounded-md border border-line p-3" />
            <div className="mt-3">
              <label htmlFor="conf" className="text-sm font-medium">How sure are you that this is right? <span className="text-ink-soft">{confidence}% · {confLabel}</span></label>
              <input id="conf" type="range" min={0} max={100} step={5} value={confidence} onChange={(e) => setConfidence(+e.target.value)} className="mt-1 block w-full accent-exam" />
            </div>
            <button onClick={submit} disabled={loading === "grade" || answer.trim().length < 3} className="mt-4 rounded-lg bg-exam px-5 py-2 font-medium text-white disabled:opacity-40">
              {loading === "grade" ? "Checking against your notes…" : "Check my answer"}
            </button>
            {error && <p role="alert" className="mt-2 text-sm text-pencil">{error}</p>}
          </>
        ) : (
          <div className="mt-4 space-y-4" aria-live="polite">
            <div className="flex items-center gap-4">
              <p className={`font-display text-4xl font-bold tabular-nums ${grade.score < 50 ? "text-pencil" : grade.score < 75 ? "text-warn" : "text-pass"}`}>{grade.score}%</p>
              <p className="text-sm">
                {confidence - grade.score >= 25 ? <>You were {confidence}% sure. <strong>That confidence was not earned.</strong></> :
                 grade.score - confidence >= 25 ? <>You were only {confidence}% sure but knew this. Trust yourself more.</> :
                 <>You were {confidence}% sure. Your self-assessment was accurate.</>}
              </p>
            </div>
            {grade.gotRight.length > 0 && <div><p className="text-sm font-semibold text-pass">What you got right</p><ul className="ml-5 list-disc text-sm">{grade.gotRight.map((g) => <li key={g}>{g}</li>)}</ul></div>}
            {grade.missing.length > 0 && <div><p className="text-sm font-semibold text-pencil">What was missing or wrong</p><ul className="ml-5 list-disc text-sm">{grade.missing.map((g) => <li key={g}>{g}</li>)}</ul></div>}
            {grade.misconception && <p className="rounded-md border-l-4 border-pencil bg-pencil/5 p-2 text-sm"><strong>Possible misconception:</strong> {grade.misconception}</p>}
            <div className="rounded-md bg-paper p-3 text-sm"><p className="mb-1 font-semibold">Answer based on your notes</p>{grade.modelAnswer} {grade.citations.map((n) => <span key={n} className="cite">{n}</span>)}</div>
            <button onClick={() => setShowSources((s) => !s)} className="text-sm underline">{showSources ? "Hide" : "Show"} the passages used to grade you ({grade.sources.length})</button>
            {showSources && (
              <ul className="space-y-2">
                {grade.sources.map((s) => (
                  <li key={s.n} className={`rounded-md border p-3 text-sm ${grade.citations.includes(s.n) ? "border-ink bg-mark/30" : "border-line"}`}>
                    <p className="mb-1 text-xs font-semibold"><span className="cite">{s.n}</span> {s.title}, p.{s.page}</p>
                    {s.content}
                  </li>
                ))}
              </ul>
            )}
            <button onClick={next} className="rounded-lg bg-ink px-5 py-2 font-medium text-white">{idx + 1 < questions.length ? "Next question" : "Finish"}</button>
          </div>
        )}
      </div>
    </div>
  );
}
