// Loads shared/selection-fixtures (test vectors made from the server code) for the website's tests.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { JSONContent } from "@tiptap/core";

// Tests run from Web/landing (npm test); the fixtures are at the repository root.
const dir = resolve(process.cwd(), "../../shared/selection-fixtures");

export interface SnapCase {
  name: string;
  input: { text: string; selection: { start: number; end: number } };
  expected: { start: number; end: number };
}

export interface FilterCase {
  name: string;
  input: {
    text: string;
    selection: { start: number; end: number };
    corrections: { start_index: number; end_index: number; original: string; replacement: string }[];
  };
  expected: { kept: number[]; selection: { start: number; end: number; original: string; corrected: string }; corrected: string };
}

export const loadFixtures = <T>(name: "snap" | "filter"): T[] => JSON.parse(readFileSync(resolve(dir, `${name}.json`), "utf8")) as T[];

/** Editor content whose getText({ blockSeparator: "\n\n" }) is `text`: paragraphs on "\n\n", line breaks on "\n". */
export function docFor(text: string): JSONContent {
  return {
    type: "doc",
    content: text.split("\n\n").map((p) => ({
      type: "paragraph",
      content: p.split("\n").flatMap((line, i): JSONContent[] => [...(i ? [{ type: "hardBreak" }] : []), ...(line ? [{ type: "text", text: line }] : [])]),
    })),
  };
}
