// The small round Yigly button at the end of a selection (docs/engineering/SELECTION-ASSIST.md §1.1).
// Showing it reads and sends nothing; clicking it opens the popup. Free and Starter see a crown.

import { ipc, useSelectionView } from "../lib/ipc";
import { Crown } from "./SelectionPopup";
import { useT } from "../lib/i18n";

export function SelectionButton({ premium }: { premium: boolean | null }) {
  const crown = premium === false;
  const t = useT();
  return (
    <button
      type="button"
      className="selbtn"
      aria-label={crown ? t("sel.ariaPremium") : t("sel.aria")}
      title={crown ? t("sel.titlePremium") : t("sel.title")}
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
