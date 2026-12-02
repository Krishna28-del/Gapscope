# GapScope

**Reading your notes again feels like learning. Being tested on them shows what you actually know.**

GapScope turns a student's own study material into a diagnostic tool. It quizzes them from their notes, grades their written answers *against* their notes, shows exactly which ideas are missing, and then teaches those ideas back, with citations to the page they came from.

- Live app: `<your-vercel-url>`
- Stack: Next.js 15 (App Router) · Vercel AI SDK v5 · Google Gemini (`gemini-3.5-flash-lite`, `gemini-embedding-001`) · Postgres + pgvector

---

## 1. The problem and the user

**User:** a university or exam-prep student with a stack of PDFs/lecture notes and a date.

**Real problem:** students don't lack material, they lack *feedback*. The dominant study methods (re-reading, highlighting) create an *illusion of knowing*: familiarity gets mistaken for understanding. The student finds out they didn't understand a topic in the exam hall.

So "what should I study?" is the wrong thing to answer. The right one is **"what do I think I know that I don't?"** That needs three things:

1. **Retrieval practice**: be forced to produce answers, not recognise them (free-text answers, no multiple choice).
2. **Grounded grading**: judge answers against *their* course material, not the model's general knowledge. This is where RAG is essential, not decorative.
3. **Metacognition**: capture confidence *before* showing the score. Confident-but-wrong is the most valuable signal in the app (shown as "Illusion of knowing").

**Core loop:** Add notes → Practice (3 questions per topic) → Gap map (mastery, missed ideas, overconfidence) → Tutor fixes the gaps → Practice again (the quiz now targets what was missed).

## 2. RAG pipeline: every stage and why

RAG is used in **four** places, not one. Remove retrieval and the product stops working.

| Feature | What is retrieved | Why RAG is essential |
|---|---|---|
| Quiz generation | Passages for the topic (+ previously missed ideas) | Questions only test what *this student's* course covers |
| Answer grading | Passages for the question **and** for the student's answer (dual query) | Ground truth is the student's notes; also surfaces the passage they ignored or confused |
| Tutor chat | Passages for a standalone rewrite of the user message | Answers cite the student's own pages; says so when notes don't cover something |
| Syllabus | Even sample of all chunks | Topics reflect the material, not a generic curriculum |

**Ingestion.** PDFs are parsed per page with `unpdf` (serverless-safe, no native deps); TXT/MD/pasted text also accepted. Page numbers are kept so every citation is checkable.

**Chunking.** Custom paragraph-aware packer: ~900 chars with ~150 char word-aligned overlap. Paragraphs are the natural unit of an idea in lecture notes; sentence split and hard-wrap are fallbacks only for oversized paragraphs. Chunks do not cross page boundaries (keeps citations exact). ~900 chars is small enough that a retrieved chunk is about one concept (precise grading), large enough to keep a definition with its explanation.

**Embeddings.** Google's `gemini-embedding-001`, requested at 1536 dimensions to match the Neon `vector(1536)` column. Ingestion uses `RETRIEVAL_DOCUMENT` task embeddings and questions use `RETRIEVAL_QUERY`, aligning vectors for retrieval. The app batches embedding requests to respect Google's 100-item batch limit.

**Retrieval: hybrid search with Reciprocal Rank Fusion.** One SQL query runs (a) pgvector cosine top-20 and (b) Postgres full-text (`ts_rank_cd`) top-20, then fuses with RRF (`1/(60+rank)` per list). Why hybrid: dense vectors handle paraphrase ("process vs thread isolation"), but are weak on exact technical terms and acronyms (*Belady's anomaly*, *TLB*, *PCB*), which is exactly what exam questions hinge on. Keyword search covers that. RRF needs no score normalisation between the two systems. Everything is scoped by `workspace`.

**Query rewriting (tutor).** A follow-up like "why does that happen?" is a useless search query. A small LLM call rewrites it into a standalone query using recent history. The rewritten query is shown to the user ("Searched your notes for: …") for transparency.

**Generation.**
- Vercel AI SDK `generateObject` + Zod for questions, grades and topics, so output is structured and validated, never regex-parsed.
- `streamText` + `useChat` for the tutor, with retrieved sources sent as message metadata so the UI renders clickable `[n]` citations that expand to the exact passage.
- Prompts instruct the model to use *only* the numbered sources and to say so when notes don't cover a question (labelled "Outside your notes").
- **Personalisation:** missed concepts from past attempts are injected into both the quiz prompt (adaptive follow-up) and the tutor prompt.

**Mastery model.** Recency-weighted mean of the last 8 scores per topic (newer attempts weigh more, so progress shows quickly). Calibration = mean confidence − mean score.

## 3. Architecture

```
Browser (Next.js client)                Next.js route handlers (Node runtime)            Postgres + pgvector
 ├─ Notes   ── multipart ────────────▶  /api/ingest   parse → chunk → embedMany → insert ─▶ documents, chunks
 │                                                     → generateObject (topics) ──────────▶ topics
 ├─ Practice ─ topicId ──────────────▶  /api/quiz     retrieve(topic + weak ideas) → generateObject (questions)
 │           ─ answer+confidence ────▶  /api/grade    retrieve(question) ∪ retrieve(answer) → generateObject (grade) ─▶ attempts
 ├─ Gap map ─ GET ───────────────────▶  /api/state    aggregate attempts → mastery, calibration, missed ideas
 └─ Tutor ──── useChat (stream) ─────▶  /api/chat     rewrite query → retrieve → streamText (+ student's gaps in prompt)
```

- **No login.** Each browser gets a random workspace UUID; all rows are scoped by it. Fastest path to a usable demo.
- **No migrations step.** `ensureSchema()` creates the extension, tables and indexes idempotently on first request.
- **Single provider/model family** keeps the surface area small and the system explainable.

## 4. Trade-offs, limitations, next steps

| Decision | Trade-off |
|---|---|
| Workspace-id instead of auth | Anyone with the id can read the data; not suitable for production. Next: Clerk/NextAuth + row-level security. |
| LLM-as-grader | Can be lenient/harsh and is non-deterministic. Mitigated by grounding in retrieved passages and a strict rubric prompt; next: per-question rubrics extracted at generation time, grader calibration set, and a second-pass check on borderline scores. |
| Topics from a 30-chunk sample | Fast and cheap, but long documents may be under-covered. Next: cluster all embeddings (k-means/HDBSCAN) and label clusters. |
| Chunks don't cross pages | Exact citations, but ideas spanning a page break are split. Next: parent-document retrieval (retrieve small, expand to neighbours). |
| Plain PDF text extraction | Scanned PDFs, tables, equations and diagrams are lost. Next: OCR / layout-aware parsing. |
| 4 MB upload cap, 400-chunk cap | Vercel body limit + cost guard. Next: direct-to-blob upload and background ingestion queue. |
| No reranker | RRF is good but a cross-encoder rerank of the top 20 would raise precision. |
| No automated eval | Next: a labelled question set to measure retrieval recall@k and grader agreement with human grades. |
| Prompt injection via uploaded notes | Notes are treated as data in the prompt, but there is no dedicated defence. Next: input sanitising and output checks. |
| Spaced repetition | Mastery is recency-weighted, not scheduled. Next: SM-2-style resurfacing of weak topics. |

## 5. Run it

```bash
npm install
copy .env.example .env.local   # add GOOGLE_GENERATIVE_AI_API_KEY and DATABASE_URL
npm run dev
```

`DATABASE_URL` must point to Postgres with the `vector` extension available (Neon, Supabase and Vercel's Neon integration all work; the app runs `CREATE EXTENSION IF NOT EXISTS vector` itself).

**Deploy:** push to GitHub → import in Vercel → set `GOOGLE_GENERATIVE_AI_API_KEY` and `DATABASE_URL` → deploy.
