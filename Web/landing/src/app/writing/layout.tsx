import type { CSSProperties } from "react";
import type { Metadata } from "next";

// One sans face across Yigly (docs/design/COLORS.md): the editor uses the site's Geist for both
// the interface and the writing. Tibetan text falls back to Noto Serif Tibetan (--font-tibetan,
// set in the root layout).
const fonts = { "--font-ui": "var(--font-geist-sans)", "--font-doc": "var(--font-geist-sans)" } as CSSProperties;

export const metadata: Metadata = {
  title: "Tibetan Grammar & Writing Editor",
  description:
    "Write in Tibetan or English and fix it in one place: grammar and spelling checks, honorific tone suggestions, translation and an AI humanizer.",
  alternates: { canonical: "/writing" },
  openGraph: { url: "/writing" },
};

export default function WritingLayout({ children }: { children: React.ReactNode }) {
  return <div style={fonts}>{children}</div>;
}
