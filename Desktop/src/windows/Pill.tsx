// The floating pill beside the field: issue count, click for the suggestion card. Drag it to dock
// it at a screen edge (like Grammarly's side button); Settings → General puts it back.

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ipc, useView } from "../lib/ipc";
import { pillLabel } from "../lib/labels";
import { useT } from "../lib/i18n";
import type { PillKind } from "../lib/types";

/** The green "All good" shows this long after a clean check, then the pill goes quiet. */
const ALL_GOOD_MS = 2000;
/** A press that moves further than this (CSS pixels) is a drag, not a click. */
export const DRAG_THRESHOLD = 4;

export function Pill() {
  const view = useView();
  const t = useT();
  const kind = useShownKind(view?.pill ?? "idle");
  const count = view?.count ?? 0;
  const label = pillLabel(kind, count, t.locale);
  const press = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    press.current = { x: e.screenX, y: e.screenY };
    dragged.current = false;
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = press.current;
    if (!p || dragged.current) return;
    if (Math.hypot(e.screenX - p.x, e.screenY - p.y) < DRAG_THRESHOLD) return;
    dragged.current = true;
    press.current = null;
    // The OS moves the window from here; the core docks it when the button comes up.
    void ipc.pillDragStarted().catch(() => {});
    void getCurrentWindow().startDragging().catch(() => {});
  };
  const onClick = () => {
    press.current = null;
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    void ipc.pillClicked();
  };

  const side = view?.docked ?? null;
  return (
    <button
      type="button"
      className={`pill pill-${kind}${view?.cardOpen ? " open" : ""}${side ? ` docked docked-${side}` : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onClick={onClick}
      title={t("pill.title", { label })}
      aria-label={t("pill.aria", { label })}
    >
      {/* Just the Y; a small badge says how many fixes (or ✓ / !). */}
      <span className="pill-y" aria-hidden>
        Y
      </span>
      {(kind === "found" || kind === "all_good" || kind === "error") && (
        <span className="pill-badge" aria-hidden>
          {kind === "found" ? (count > 99 ? "99+" : count) : kind === "all_good" ? "✓" : "!"}
        </span>
      )}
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
