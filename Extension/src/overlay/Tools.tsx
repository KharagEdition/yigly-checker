// The card's Rewrite and Translate tabs (plan §3; Desktop components/Tools.tsx). Each makes
// versions of the field's text (or the selected part); "Use this" puts the chosen one in (one
// Undo step). State lives in the content-script controller; these only draw it.

import { isTibetan } from "../core/labels";
import { TONES, VOICES } from "../bg/wire";
import { t, type MessageKey } from "../i18n";
import { BetaPill, betaName, isBeta } from "./Beta";
import { LanguagePicker } from "./LanguagePicker";

export type Tab = "review" | "rewrite" | "humanize" | "translate";
export type ToolTab = Exclude<Tab, "review">;

export interface ToolState {
  /** The chosen tone or target language. */
  pick: string | null;
  loading: boolean;
  error: string | null;
  versions: string[];
  chosen: number;
  note: string | null;
  /** True when the versions were made from a selection, not the whole text. */
  selection: boolean;
  /** The error is "this is part of Premium": the panel offers "See plans". */
  upgrade?: boolean;
}

export const emptyTool = (pick: string | null = null): ToolState => ({ pick, loading: false, error: null, versions: [], chosen: 0, note: null, selection: false });

/** What a tool panel can do; `T` names its tab (the card's, or the selection popup's). */
export interface PanelActions<T extends string = ToolTab> {
  run: (tab: T, pick: string, fresh: boolean, e: MouseEvent) => void;
  choose: (tab: T, i: number) => void;
  use: (tab: T, e: MouseEvent) => void;
  copy: (tab: T, e: MouseEvent) => void;
  /** Opens the plans page (shown with a Premium-only refusal). */
  plans?: () => void;
}

export interface ToolActions extends PanelActions<ToolTab> {
  setTab: (tab: Tab) => void;
}

/** Wording a panel can change: the selection popup says "Replace" and talks about the selection. */
export interface PanelText {
  intro?: string;
  use?: string;
}

/** Tibetan text goes to English by default, anything else to Tibetan (Desktop and Android). */
export function defaultTarget(text: string): string {
  return isTibetan(text) ? "english" : "tibetan";
}

export function Tabs({ tab, onPick }: { tab: Tab; onPick: (t: Tab) => void }) {
  // Desktop's order (components/Tools.tsx TABS).
  const tabs: Tab[] = ["review", "rewrite", "humanize", "translate"];
  return (
    <div class="tabs" role="tablist" aria-label={t("tab.aria")}>
      {tabs.map((id) => {
        const name = t(`tab.${id}` as MessageKey);
        return (
          <button key={id} type="button" role="tab" class="tab" aria-selected={tab === id} aria-label={isBeta(id) ? betaName(name) : undefined} onClick={() => onPick(id)}>
            {name}
          </button>
        );
      })}
    </div>
  );
}

function Chips({ items, value, onPick, disabled }: { items: { id: string; label: string }[]; value: string | null; onPick: (id: string, e: MouseEvent) => void; disabled?: boolean }) {
  return (
    <div class="opts" role="group">
      {items.map((i) => (
        <button key={i.id} type="button" class="chip-btn" aria-pressed={value === i.id} disabled={disabled} onClick={(e) => onPick(i.id, e)}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

function Results<T extends string>({ tab, s, a, more, use }: { tab: T; s: ToolState; a: PanelActions<T>; more: boolean; use?: string }) {
  if (s.loading) return <p class="empty muted">{t("tools.writing")}</p>;
  if (s.error)
    return (
      <>
        <p class="note" role="alert">
          {s.error}
        </p>
        {s.upgrade && a.plans ? (
          <button type="button" class="link" onClick={a.plans}>
            {t("card.seePlans")}
          </button>
        ) : null}
      </>
    );
  if (s.versions.length === 0) return s.note ? <p class="note">{s.note}</p> : null;
  return (
    <div class="stack">
      {s.selection ? <p class="muted small">{t("tools.selectionOnly")}</p> : null}
      <div class="stack" role="group" aria-label={t("tools.versionsAria")}>
        {s.versions.map((text, i) => (
          <button key={i} type="button" class={isTibetan(text) ? "version bo" : "version"} aria-pressed={s.chosen === i} onClick={() => a.choose(tab, i)}>
            {text}
          </button>
        ))}
      </div>
      <div class="row">
        <button type="button" class="btn pri" onClick={(e) => a.use(tab, e)}>
          {use ?? t("tools.use")}
        </button>
        <button type="button" class="btn" onClick={(e) => a.copy(tab, e)}>
          {t("tools.copy")}
        </button>
        {more && s.pick ? (
          <button type="button" class="link right" onClick={(e) => a.run(tab, s.pick!, true, e)}>
            {t("tools.more")}
          </button>
        ) : null}
      </div>
      {s.note ? <p class="note">{s.note}</p> : null}
    </div>
  );
}

interface PanelProps<T extends string> {
  s: ToolState;
  a: PanelActions<T>;
  text?: PanelText;
  /** Chips cannot be used (the text changed and must be checked again). */
  locked?: boolean;
}

export function RewritePanel<T extends string>({ s, a, text, locked }: PanelProps<T>) {
  const tones = TONES.map((id) => ({ id, label: t(`tone.${id}` as MessageKey) }));
  const tab = "rewrite" as T;
  return (
    <div class="stack">
      <p class="muted">
        <BetaPill /> {text?.intro ?? t("tools.rewriteIntro")}
      </p>
      <Chips items={tones} value={s.pick} disabled={s.loading || locked} onPick={(id, e) => a.run(tab, id, false, e)} />
      <Results tab={tab} s={s} a={a} more use={text?.use} />
    </div>
  );
}

export function TranslatePanel<T extends string>({ s, a, text, locked }: PanelProps<T>) {
  const tab = "translate" as T;
  return (
    <div class="stack">
      <p class="muted">
        <BetaPill /> {text?.intro ?? t("tools.translateIntro")}
      </p>
      <LanguagePicker value={s.pick} disabled={s.loading || locked} onPick={(code, e) => a.run(tab, code, false, e as MouseEvent)} />
      {s.versions.length === 0 && !s.loading && !s.error && s.pick && !locked ? (
        <div class="row">
          <button type="button" class="btn pri" onClick={(e) => a.run(tab, s.pick!, false, e)}>
            {t("tools.translate")}
          </button>
        </div>
      ) : null}
      <Results tab={tab} s={s} a={a} more={false} use={text?.use} />
    </div>
  );
}

/** Humanize (Premium): the voices the website offers without a voice sample. */
export function HumanizePanel<T extends string>({ s, a, text, locked }: PanelProps<T>) {
  const voices = VOICES.map((id) => ({ id, label: t(`voice.${id}` as MessageKey) }));
  const tab = "humanize" as T;
  return (
    <div class="stack">
      <p class="muted">
        <BetaPill /> {text?.intro ?? t("assist.humanizeIntro")}
      </p>
      <Chips items={voices} value={s.pick} disabled={s.loading || locked} onPick={(id, e) => a.run(tab, id, false, e)} />
      <Results tab={tab} s={s} a={a} more={false} use={text?.use} />
    </div>
  );
}
