// The small round Yigly button at the end of a selection (docs/engineering/SELECTION-ASSIST.md §1.1).
// Showing it reads and sends nothing; clicking it opens the popup. Free and Starter see a crown.

import { ipc, useSelectionView } from "../lib/ipc";
import { Crown } from "./SelectionPopup";

export function SelectionButton({ premium }: { premium: boolean | null }) {
  const crown = premium === false;
  return (
    <button
      type="button"
      className="selbtn"
      aria-label={crown ? "Yigly for the selection (Premium)" : "Yigly for the selection"}
      title={crown ? "Fix, rewrite or translate the selection (Premium)" : "Fix, rewrite or translate the selection"}
      onClick={() => void ipc.selectionOpen().catch(() => {})}
    >
      <span className="pill-y" aria-hidden>
        Y
      </span>
      {crown && (
        <span className="selbtn-crown">
          <Crown size={10} />
        </span>
      )}
    </button>
  );
}

export function SelectionButtonWindow() {
  const view = useSelectionView();
  return <SelectionButton premium={view?.premium ?? null} />;
}
