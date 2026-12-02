export type TopicState = {
  id: number;
  name: string;
  description: string;
  document: string;
  attempts: number;
  mastery: number | null; // 0-100, recency-weighted
  confidence: number | null; // 0-100
  overconfident: boolean;
  missing: string[];
};
export type DocInfo = { id: number; title: string; chunks: number };
export type AppState = { documents: DocInfo[]; topics: TopicState[]; attempts: number; calibration: number | null };
export type SourceLite = { n: number; page: number; title: string; content: string };
export type Question = { question: string; kind: "recall" | "explain" | "apply" };
export type Grade = {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  gotRight: string[];
  missing: string[];
  misconception: string | null;
  modelAnswer: string;
  citations: number[];
  sources: SourceLite[];
};
