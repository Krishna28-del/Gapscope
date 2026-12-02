# Interview defence notes (not for the README)

**Why RAG and not just prompting the LLM with the whole PDF?**
Notes can exceed context; whole-doc prompts are costly per call and the model drifts to general knowledge. Retrieval gives a small, citable evidence set per question, and makes grading auditable (the student can open the exact passage).

**Why hybrid retrieval?** Dense embeddings miss exact terms/acronyms; BM25-style full text misses paraphrases. RRF fuses ranks without normalising scores.

**Why dual-query retrieval in grading?** Question-query finds the truth. Answer-query finds the passage the student is *talking about*, so a confusion between two similar concepts is caught.

**Why is the grader not fooled by hallucinated student answers?** It only sees the retrieved notes + the answer, and is told to grade against the notes, not world knowledge.

**Chunk size choice?** ~900 chars ≈ one paragraph-concept; too small loses context, too large blurs embeddings and hurts precision. Overlap protects boundaries.

**Why pgvector, not an in-memory store?** Vercel functions are stateless, so in-memory state would vanish between requests. Postgres gives persistence, SQL filtering by workspace, and keeps vectors, text search and app data in one place.

**Why 1536 dims / small model?** Cost/latency; domain is plain educational text. Could use `dimensions` param to shrink for scale.

**How do you evaluate it?** Not built yet: I would label 50 (question, expected passage) pairs for recall@k, and compare LLM grades with human grades (agreement/Cohen's kappa).

**What breaks first at scale?** Per-request embedding of queries is fine; ingestion latency (do it in a queue), HNSW memory, and LLM cost for grading. Add caching and rate limiting.

**Hallucination controls?** Source-only prompts, explicit "Outside your notes" label, citations the user can expand, structured output validated by Zod.

**Why confidence slider?** The product insight: students' main failure is miscalibration. Showing "you were 85% sure, scored 30%" is more persuasive than the score alone.
