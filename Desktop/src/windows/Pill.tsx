// The floating pill beside the field: issue count, click for the suggestion card.

import { useEffect, useRef, useState } from "react";
import { ipc, useView } from "../lib/ipc";
import { pillLabel } from "../lib/labels";
import type { PillKind } from "../lib/types";

/** The green "All good" shows this long after a clean check, then the pill goes quiet. */
const ALL_GOOD_MS = 2000;

export function Pill() {
  const view = useView();
  const kind = useShownKind(view?.pill ?? "idle");
  const count = view?.count ?? 0;
  const label = pillLabel(kind, count);
  return (
    <button
      type="button"
      className={`pill pill-${kind}${view?.cardOpen ? " open" : ""}`}
      onClick={() => ipc.pillClicked()}
      title={kind === "found" ? `Yigly found ${label}` : "Yigly"}
      aria-label={`Yigly: ${label}`}
    >
      <span className="pill-dot" aria-hidden>
        {kind === "found" ? count : kind === "all_good" ? "✓" : kind === "error" ? "!" : kind === "checking" ? "" : "Y"}
      </span>
      <span className="pill-text">{label}</span>
    </button>
  );
}

/** "All good" fades back to idle after a moment, like the Android pill. */
function useShownKind(kind: PillKind): PillKind {
  const [quiet, setQuiet] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    window.clearTimeout(timer.current);
    setQuiet(false);
    if (kind === "all_good") timer.current = window.setTimeout(() => setQuiet(true), ALL_GOOD_MS);
    return () => window.clearTimeout(timer.current);
  }, [kind]);
  return kind === "all_good" && quiet ? "idle" : kind;
}
