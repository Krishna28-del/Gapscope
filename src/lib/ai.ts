import { google } from "@ai-sdk/google";

export const chatModel = google(process.env.CHAT_MODEL ?? "gemini-3.5-flash-lite");
export const embeddingModel = google.embedding("gemini-embedding-001");
export const embeddingDimensions = 1536;
