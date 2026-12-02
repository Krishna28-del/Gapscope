import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GapScope – find what you don't know you don't know",
  description: "Upload your notes. GapScope quizzes you from them, grades you against them, and shows exactly where your understanding breaks.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
