import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tibetan Grammar & Writing Editor",
  description:
    "Write in Tibetan or English and fix it in one place: grammar and spelling checks, honorific tone suggestions, translation and an AI humanizer.",
  alternates: { canonical: "/writing" },
  openGraph: { url: "/writing" },
};

export default function WritingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
