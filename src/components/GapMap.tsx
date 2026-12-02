"use client";
import type { AppState, TopicState } from "@/lib/types";

const tone = (m: number | null) => (m === null ? "bg-ink-soft/40" : m < 50 ? "bg-pencil" : m < 75 ? "bg-warn" : "bg-pass");

function TopicCard({ t, onPractice, onTutor }: { t: TopicState; onPractice: (id: number) => void; onTutor: (text: string, id: number) => void }) {
  return (
    <li className="rounded-xl border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold leading-tight">{t.name}</h3>
          <p className="mt-0.5 text-sm text-ink-soft">{t.description}</p>
        </div>
        <p className="shrink-0 text-right font-display text-2xl font-bold tabular-nums">{t.mastery === null ? "–" : `${t.mastery}%`}</p>
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper" role="img" aria-label={`Mastery ${t.mastery ?? 0} percent`}>
        <div className={`bar h-full ${tone(t.mastery)}`} style={{ width: `${t.mastery ?? 0}%` }} />
      </div>
      <p className="mt-1 text-xs text-ink-soft">
        {t.attempts === 0 ? "Not tested yet" : `${t.attempts} answer${t.attempts > 1 ? "s" : ""} graded · you felt ${t.confidence}% sure`}
      </p>

      {t.overconfident && (
        <p className="mt-3 rounded-md border-l-4 border-pencil bg-pencil/5 p-2 text-sm">
          <strong>Illusion of knowing.</strong> You rated yourself {t.confidence}% sure but scored {t.mastery}%. Topics like this feel familiar, and that is the trap.
        </p>
      )}

      {t.missing.length > 0 && (
        <div className="mt-3">
          <p className="text-sm font-medium">Missed in your answers</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {t.missing.map((m) => (
              <li key={m} className="rounded border-b-2 border-pencil bg-mark/50 px-2 py-0.5 text-xs">
                {m}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button onClick={() => onPractice(t.id)} className="rounded-lg bg-exam px-3 py-1.5 text-sm font-medium text-white hover:brightness-110">
          {t.attempts ? "Practice again" : "Test me"}
        </button>
        <button
          onClick={() =>
            onTutor(
              t.missing.length
                ? `Help me understand ${t.name}. I keep missing: ${t.missing.join("; ")}.`
                : `Explain ${t.name} to me from my notes.`,
              t.id
            )
          }
          className="rounded-lg border border-ink px-3 py-1.5 text-sm font-medium hover:bg-ink hover:text-white"
        >
          Explain from my notes
        </button>
      </div>
    </li>
  );
}

export default function GapMap({ state, onPractice, onTutor }: { state: AppState | null; onPractice: (id: number) => void; onTutor: (text: string, id: number) => void }) {
  if (!state) return <p className="text-ink-soft">Loading…</p>;
  if (!state.topics.length) return <p className="rounded-lg border border-line bg-white p-4">Add notes first and your topics will appear here.</p>;

  const sorted = [...state.topics].sort((a, b) => (a.mastery ?? 55) - (b.mastery ?? 55));
  const weakest = sorted.find((t) => t.mastery !== null && t.mastery < 75);
  const untested = state.topics.filter((t) => t.attempts === 0).length;

  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-ink p-5 text-white">
        {state.attempts === 0 ? (
          <>
            <h2 className="font-display text-xl font-semibold">No evidence yet</h2>
            <p className="mt-1 text-white/80">You have {state.topics.length} topics and zero graded answers. Answer a few questions and this page will show where you really stand.</p>
            <button onClick={() => onPractice(state.topics[0].id)} className="mt-3 rounded-lg bg-mark px-4 py-2 font-semibold text-ink">
              Start with {state.topics[0].name}
            </button>
          </>
        ) : (
          <>
            <h2 className="font-display text-xl font-semibold">
              {weakest ? `Start here: ${weakest.name}` : untested ? "Nothing weak so far, but some topics are untested" : "Strong across the board"}
            </h2>
            <p className="mt-1 text-white/80">
              {state.calibration !== null && state.calibration >= 15
                ? `You tend to overrate yourself by about ${state.calibration} points. Trust your scores over your feeling of familiarity.`
                : state.calibration !== null && state.calibration <= -15
                ? `You tend to underrate yourself by about ${Math.abs(state.calibration)} points. You know more than you think.`
                : "Your confidence matches your results well, so your self-assessment is reliable."}
            </p>
            {weakest && (
              <button onClick={() => onPractice(weakest.id)} className="mt-3 rounded-lg bg-mark px-4 py-2 font-semibold text-ink">
                Practice {weakest.name}
              </button>
            )}
          </>
        )}
      </section>

      <ul className="grid gap-4 md:grid-cols-2">
        {sorted.map((t) => (
          <TopicCard key={t.id} t={t} onPractice={onPractice} onTutor={onTutor} />
        ))}
      </ul>
    </div>
  );
}
