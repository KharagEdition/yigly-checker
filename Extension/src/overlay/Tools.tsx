// The card's Rewrite and Translate tabs (plan §3; Desktop components/Tools.tsx). Each makes
// versions of the field's text (or the selected part); "Use this" puts the chosen one in (one
// Undo step). State lives in the content-script controller; these only draw it.

import { isTibetan } from "../core/labels";
import { TARGETS, TONES } from "../bg/wire";
import { t, type MessageKey } from "../i18n";

export type Tab = "review" | "rewrite" | "translate";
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
}

export const emptyTool = (pick: string | null = null): ToolState => ({ pick, loading: false, error: null, versions: [], chosen: 0, note: null, selection: false });

export interface ToolActions {
  setTab: (tab: Tab) => void;
  run: (tab: ToolTab, pick: string, fresh: boolean, e: MouseEvent) => void;
  choose: (tab: ToolTab, i: number) => void;
  use: (tab: ToolTab, e: MouseEvent) => void;
  copy: (tab: ToolTab, e: MouseEvent) => void;
}

/** Tibetan text goes to English by default, anything else to Tibetan (Desktop and Android). */
export function defaultTarget(text: string): string {
  return isTibetan(text) ? "en" : "bo";
}

export function Tabs({ tab, onPick }: { tab: Tab; onPick: (t: Tab) => void }) {
  const tabs: Tab[] = ["review", "rewrite", "translate"];
  return (
    <div class="tabs" role="tablist" aria-label={t("tab.aria")}>
      {tabs.map((id) => (
        <button key={id} type="button" role="tab" class="tab" aria-selected={tab === id} onClick={() => onPick(id)}>
          {t(`tab.${id}` as MessageKey)}
        </button>
      ))}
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

function Results({ tab, s, a, more }: { tab: ToolTab; s: ToolState; a: ToolActions; more: boolean }) {
  if (s.loading) return <p class="empty muted">{t("tools.writing")}</p>;
  if (s.error)
    return (
      <p class="note" role="alert">
        {s.error}
      </p>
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
          {t("tools.use")}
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

export function RewritePanel({ s, a }: { s: ToolState; a: ToolActions }) {
  const tones = TONES.map((id) => ({ id, label: t(`tone.${id}` as MessageKey) }));
  return (
    <div class="stack">
      <p class="muted">{t("tools.rewriteIntro")}</p>
      <Chips items={tones} value={s.pick} disabled={s.loading} onPick={(id, e) => a.run("rewrite", id, false, e)} />
      <Results tab="rewrite" s={s} a={a} more />
    </div>
  );
}

export function TranslatePanel({ s, a }: { s: ToolState; a: ToolActions }) {
  const langs = TARGETS.map((id) => ({ id, label: t(`lang.${id}` as MessageKey) }));
  return (
    <div class="stack">
      <p class="muted">{t("tools.translateIntro")}</p>
      <Chips items={langs} value={s.pick} disabled={s.loading} onPick={(id, e) => a.run("translate", id, false, e)} />
      {s.versions.length === 0 && !s.loading && !s.error && s.pick ? (
        <div class="row">
          <button type="button" class="btn pri" onClick={(e) => a.run("translate", s.pick!, false, e)}>
            {t("tools.translate")}
          </button>
        </div>
      ) : null}
      <Results tab="translate" s={s} a={a} more={false} />
    </div>
  );
}
