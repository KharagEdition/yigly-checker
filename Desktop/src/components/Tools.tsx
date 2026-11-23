// The card's Rewrite, Humanize and Translate tabs, like the Android assistant sheet
// (Review · Rewrite · Humanize · Translate). Each makes versions of the field's whole text;
// "Use this" puts the chosen one into the app (one Undo step).

import { useState } from "react";
import { errorText, ipc } from "../lib/ipc";
import type { Versions } from "../lib/types";
import { InFooter } from "./FooterSlot";

export type Tab = "review" | "rewrite" | "humanize" | "translate";

export const TABS: { id: Tab; label: string }[] = [
  { id: "review", label: "Review" },
  { id: "rewrite", label: "Rewrite" },
  { id: "humanize", label: "Humanize" },
  { id: "translate", label: "Translate" },
];

/** The Rewrite styles, in the Android grid's order (Improve is the Review tab here). */
export const TONES = [
  { id: "formal", label: "Formal" },
  { id: "simple", label: "Simple" },
  { id: "shorter", label: "Shorter" },
  { id: "longer", label: "Longer" },
  { id: "academic", label: "Academic" },
  { id: "funny", label: "Funny" },
  { id: "standard", label: "Standard" },
];

export const VOICES = [
  { id: "natural", label: "Natural" },
  { id: "scholar", label: "Scholar" },
  { id: "storyteller", label: "Storyteller" },
  { id: "concise", label: "Concise" },
];

/** Translation targets offered as chips (codes the backend accepts). */
export const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "bo", label: "Tibetan" },
  { id: "zh", label: "Chinese" },
  { id: "hi", label: "Hindi" },
  { id: "ne", label: "Nepali" },
  { id: "dz", label: "Dzongkha" },
];

const TIBETAN = /[ༀ-࿿]/;

/** Tibetan text goes to English by default, anything else to Tibetan (as on Android). */
export function defaultTarget(text: string): string {
  return TIBETAN.test(text) ? "en" : "bo";
}

type Run = () => Promise<Versions>;

/** Loading, the versions, the chosen one, and "Use this". */
function useVersions() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Versions | null>(null);
  const [chosen, setChosen] = useState(0);
  const [note, setNote] = useState<string | null>(null);

  const run = async (call: Run) => {
    setLoading(true);
    setError(null);
    setNote(null);
    try {
      setResult(await call());
      setChosen(0);
    } catch (e) {
      setResult(null);
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  const use = async () => {
    const text = result?.versions[chosen];
    if (!result || !text) return;
    setNote(null);
    try {
      // The versions were made from source: the core refuses them if the text changed since.
      await ipc.useVersion(text, result.source);
      setNote("Done. Undo is on the Review tab.");
    } catch (e) {
      setNote(errorText(e));
    }
  };

  /** Through the core: the card never has focus, and a webview without focus can't write the clipboard. */
  const copy = async () => {
    const text = result?.versions[chosen];
    if (!text) return;
    try {
      await ipc.copyText(text);
      setNote("Copied.");
    } catch (e) {
      setNote(errorText(e));
    }
  };

  return { loading, error, result, chosen, setChosen, note, run, use, copy };
}

function Chips({ items, value, onPick, disabled }: { items: { id: string; label: string }[]; value: string | null; onPick: (id: string) => void; disabled?: boolean }) {
  return (
    <div className="opts" role="group">
      {items.map((i) => (
        <button key={i.id} type="button" className="chip-btn" aria-pressed={value === i.id} disabled={disabled} onClick={() => onPick(i.id)}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

function Results({ v, onMore }: { v: ReturnType<typeof useVersions>; onMore?: () => void }) {
  if (v.loading) return <p className="empty muted">Writing…</p>;
  if (v.error) return <p className="empty error">{v.error}</p>;
  if (!v.result) return null;
  return (
    <div className="stack">
      {/* Radios, not buttons: the chosen version scrolls inside its own box (a button can't). */}
      <div className="stack" role="radiogroup" aria-label="Versions">
        {v.result.versions.map((text, i) => (
          <div
            key={i}
            role="radio"
            tabIndex={0}
            className="version"
            aria-checked={v.chosen === i}
            title={v.chosen === i ? undefined : "Show this version"}
            onClick={() => v.setChosen(i)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                v.setChosen(i);
              }
            }}
          >
            <span className="version-text">{text}</span>
          </div>
        ))}
      </div>
      <InFooter>
        <div className="row version-actions">
          <button type="button" className="btn pri" onClick={() => void v.use()}>
            Use this
          </button>
          <button type="button" className="btn" onClick={() => void v.copy()}>
            Copy
          </button>
          {onMore && (
            <button type="button" className="link right" onClick={onMore}>
              3 more
            </button>
          )}
        </div>
      </InFooter>
      {v.note && <p className="note">{v.note}</p>}
    </div>
  );
}

export function RewritePanel() {
  const [tone, setTone] = useState<string | null>(null);
  const v = useVersions();
  const pick = (t: string, fresh = false) => {
    setTone(t);
    void v.run(() => ipc.rewrite(t, fresh));
  };
  return (
    <div className="stack">
      <p className="muted">Rewrite the whole text in a style:</p>
      <Chips items={TONES} value={tone} onPick={(t) => pick(t)} disabled={v.loading} />
      <Results v={v} onMore={tone ? () => pick(tone, true) : undefined} />
    </div>
  );
}

export function HumanizePanel() {
  const [voice, setVoice] = useState("natural");
  const v = useVersions();
  return (
    <div className="stack">
      <p className="muted">Make AI-sounding text read like a person wrote it. Voice:</p>
      <Chips items={VOICES} value={voice} onPick={setVoice} disabled={v.loading} />
      <div className="row">
        <button type="button" className="btn pri" disabled={v.loading} onClick={() => void v.run(() => ipc.humanize(voice))}>
          Humanize
        </button>
      </div>
      <Results v={v} />
    </div>
  );
}

export function TranslatePanel({ text }: { text: string }) {
  const [target, setTarget] = useState(() => defaultTarget(text));
  const v = useVersions();
  const go = (t: string) => {
    setTarget(t);
    void v.run(() => ipc.translate("auto", t));
  };
  return (
    <div className="stack">
      <p className="muted">Translate the whole text to:</p>
      <Chips items={LANGUAGES} value={target} onPick={go} disabled={v.loading} />
      {!v.result && !v.loading && !v.error && (
        <div className="row">
          <button type="button" className="btn pri" onClick={() => go(target)}>
            Translate
          </button>
        </div>
      )}
      <Results v={v} />
    </div>
  );
}
