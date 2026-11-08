// The underlines, drawn in a see-through window laid over the text field (clicks go through to
// the app). Resting the mouse on one opens that fix's card (the core watches the mouse).

import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type { IssueType } from "../lib/types";

export interface MarkRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Mark {
  id: number;
  kind: IssueType;
  rects: MarkRect[];
}

/** Red for mistakes, blue for style, purple for honorifics (like Grammarly's colours). */
export function markColor(kind: IssueType): string {
  switch (kind) {
    case "spelling":
    case "grammar":
      return "var(--mark-error)";
    case "honorific":
      return "var(--mark-honorific)";
    default:
      return "var(--mark-style)";
  }
}

export function Marks() {
  const [marks, setMarks] = useState<Mark[]>([]);
  useEffect(() => {
    const off = listen<{ marks: Mark[] }>("marks", (e) => setMarks(e.payload.marks));
    return () => {
      off.then((f) => f());
    };
  }, []);
  // Rectangles come in physical pixels; the page lays out in CSS pixels.
  const k = 1 / (window.devicePixelRatio || 1);
  return (
    <div className="marks" aria-hidden>
      {marks.flatMap((m) =>
        m.rects.map((r, i) => (
          <span
            key={`${m.id}-${i}`}
            className="mark"
            data-id={m.id}
            style={{ left: r.x * k, top: (r.y + r.height) * k - 3, width: r.width * k, background: markColor(m.kind) }}
          />
        )),
      )}
    </div>
  );
}
