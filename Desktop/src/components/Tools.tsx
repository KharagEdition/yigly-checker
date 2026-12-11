// The card's Rewrite, Humanize and Translate tabs, like the Android assistant sheet
// (Review · Rewrite · Humanize · Translate). Each makes versions of the field's whole text;
// "Use this" puts the chosen one into the app (one Undo step).

import { useState } from "react";
import { errorText, ipc } from "../lib/ipc";
import type { Versions } from "../lib/types";
import { InFooter } from "./FooterSlot";
import { BetaBadge } from "./Beta";
import { LanguagePicker } from "./LanguagePicker";
import { type MessageKey, useT } from "../lib/i18n";

export type Tab = "review" | "rewrite" | "humanize" | "translate";

/** A choice and the key of its name (lib/i18n). */
export interface Item<T extends string = string> {
  id: T;
  label: MessageKey;
}

export const TABS: Item<Tab>[] = [
  { id: "review", label: "tab.review" },
  { id: "rewrite", label: "tab.rewrite" },
  { id: "humanize", label: "tab.humanize" },
  { id: "translate", label: "tab.translate" },
];

/** The Rewrite styles, in the Android grid's order (Improve is the Review tab here). */
export const TONES: Item[] = ["formal", "simple", "friendly", "shorter", "longer", "academic", "funny", "standard"].map((id) => ({
  id,
  label: `tone.${id}` as MessageKey,
}));

export const VOICES: Item[] = ["natural", "scholar", "storyteller", "concise"].map((id) => ({ id, label: `voice.${id}` as MessageKey }));

const TIBETAN = /[ༀ-࿿]/;

/** Tibetan text goes to English by default, anything else to Tibetan (as on Android). A code of
 *  the shared language list (lib/languages). */
export function defaultTarget(text: string): string {
  return TIBETAN.test(text) ? "english" : "tibetan";
}

type Run = () => Promise<Versions>;

/** Loading, the versions, the chosen one, and "Use this". */
function useVersions() {
  const t = useT();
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
      setNote(t("tools.done"));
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
      setNote(t("tools.copied"));
    } catch (e) {
      setNote(errorText(e));
    }
  };

  return { loading, error, result, chosen, setChosen, note, run, use, copy };
}

export function Chips({ items, value, onPick, disabled }: { items: Item[]; value: string | null; onPick: (id: string) => void; disabled?: boolean }) {
  const t = useT();
  return (
    <div className="opts" role="group">
      {items.map((i) => (
        <button key={i.id} type="button" className="chip-btn" aria-pressed={value === i.id} disabled={disabled} onClick={() => onPick(i.id)}>
          {t(i.label)}
        </button>
      ))}
    </div>
  );
}

function Results({ v, onMore }: { v: ReturnType<typeof useVersions>; onMore?: () => void }) {
  const t = useT();
  if (v.loading) return <p className="empty muted">{t("tools.writing")}</p>;
  if (v.error) return <p className="empty error">{t.core(v.error)}</p>;
  if (!v.result) return null;
  return (
    <div className="stack">
      {/* Radios, not buttons: the chosen version scrolls inside its own box (a button can't). */}
      <div className="stack" role="radiogroup" aria-label={t("tools.versions")}>
        {v.result.versions.map((text, i) => (
          <div
            key={i}
            role="radio"
            tabIndex={0}
            className="version"
            aria-checked={v.chosen === i}
            title={v.chosen === i ? undefined : t("tools.showVersion")}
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
            {t("tools.useThis")}
          </button>
          <button type="button" className="btn" onClick={() => void v.copy()}>
            {t("tools.copy")}
          </button>
          {onMore && (
            <button type="button" className="link right" onClick={onMore}>
              {t("tools.more")}
            </button>
          )}
        </div>
      </InFooter>
      {v.note && <p className="note">{t.core(v.note)}</p>}
    </div>
  );
}

export function RewritePanel() {
  const t = useT();
  const [tone, setTone] = useState<string | null>(null);
  const v = useVersions();
  const pick = (t: string, fresh = false) => {
    setTone(t);
    void v.run(() => ipc.rewrite(t, fresh));
  };
  return (
    <div className="stack">
      <p className="muted">
        <BetaBadge /> {t("tools.rewriteIntro")}
      </p>
      <Chips items={TONES} value={tone} onPick={(id) => pick(id)} disabled={v.loading} />
      <Results v={v} onMore={tone ? () => pick(tone, true) : undefined} />
    </div>
  );
}

export function HumanizePanel() {
  const t = useT();
  const [voice, setVoice] = useState("natural");
  const v = useVersions();
  return (
    <div className="stack">
      <p className="muted">
        <BetaBadge /> {t("tools.humanizeIntro")}
      </p>
      <Chips items={VOICES} value={voice} onPick={setVoice} disabled={v.loading} />
      <div className="row">
        <button type="button" className="btn pri" disabled={v.loading} onClick={() => void v.run(() => ipc.humanize(voice))}>
          {t("tools.humanize")}
        </button>
      </div>
      <Results v={v} />
    </div>
  );
}

export function TranslatePanel({ text }: { text: string }) {
  const t = useT();
  const [target, setTarget] = useState(() => defaultTarget(text));
  const v = useVersions();
  const go = (code: string) => {
    setTarget(code);
    void v.run(() => ipc.translate("auto", code));
  };
  return (
    <div className="stack">
      <p className="muted">
        <BetaBadge /> {t("tools.translateIntro")}
      </p>
      <LanguagePicker picked={target} onPick={go} disabled={v.loading} onKeyboard={(on) => ipc.setKeyboard("card", on)} />
      {!v.result && !v.loading && !v.error && (
        <div className="row">
          <button type="button" className="btn pri" onClick={() => go(target)}>
            {t("tools.translate")}
          </button>
        </div>
      )}
      <Results v={v} />
    </div>
  );
}
