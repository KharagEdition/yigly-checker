import type { Metadata } from "next";
import { Literata, Source_Sans_3 } from "next/font/google";

// Editor fonts: Literata for the writing (a book face), Source Sans 3 for the interface.
// Tibetan text falls back to Noto Serif Tibetan (--font-tibetan, set in the root layout).
const literata = Literata({ variable: "--font-doc", subsets: ["latin"], weight: ["400", "500"], style: ["normal", "italic"] });
const sourceSans = Source_Sans_3({ variable: "--font-ui", subsets: ["latin"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "Tibetan Grammar & Writing Editor",
  description:
    "Write in Tibetan or English and fix it in one place: grammar and spelling checks, honorific tone suggestions, translation and an AI humanizer.",
  alternates: { canonical: "/writing" },
  openGraph: { url: "/writing" },
};

export default function WritingLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${literata.variable} ${sourceSans.variable}`}>{children}</div>;
}
