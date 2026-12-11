// Selection assist's popup (docs/engineering/SELECTION-ASSIST.md §1.2): Fix, Rewrite, Translate and
// Humanize on the selected text only. The core (src-tauri/src/popup.rs) holds the results, the
// range and Undo; this window shows them. It never takes the keyboard, so the app keeps its
// selection: Escape and outside clicks are watched by the core.

import { useEffect, useRef, useState } from "react";
import { FooterSlot, InFooter } from "../components/FooterSlot";
import { SuggestionCard } from "../components/SuggestionCard";
import { BetaBadge, tabAriaLabel } from "../components/Beta";
import { LanguagePicker } from "../components/LanguagePicker";
import { defaultTarget, type Item, TONES, VOICES } from "../components/Tools";
import { errorText, ipc } from "../lib/ipc";
import { problemText } from "../lib/dictionary";
import type { PopupView, SelectionTab, TabState, VersionsView } from "../lib/types";
import { useFitWindow } from "../lib/useFitWindow";
import { type T, useT } from "../lib/i18n";

/** A dictionary command in the popup: its refusal (a problem code) as a sentence. The fixes on the word go by themselves. */
const dictionaryCall = (p: Promise<unknown>, t: T): Promise<void> =>
  p.then(
    () => undefined,
    (e: unknown) => Promise.reject(problemText(e, t.locale)),
  );

export const SELECTION_TABS: Item<SelectionTab>[] = [
  { id: "fix", label: "tab.fix" },
  { id: "rewrite", label: "tab.rewrite" },
  { id: "translate", label: "tab.translate" },
  { id: "humanize", label: "tab.humanize" },
];

/** Same as POPUP_MAX_HEIGHT in assistant.rs. */
const POPUP_MAX_HEIGHT = 560;

export function Crown({ size = 12 }: { size?: number }) {
  return (
    <svg className="crown" width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M2 12h12l1-8-4 3-3-5-3 5-4-3z" fill="currentColor" />
    </svg>
  );
}

/** Provides the footer the tool tabs show their result buttons in (see components/FooterSlot). */
export function SelectionPopup({ view }: { view: PopupView | null }) {
  const [toolFooter, setToolFooter] = useState<HTMLElement | null>(null);
  return (
    <FooterSlot.Provider value={toolFooter}>
      <PopupPanel view={view} setToolFooter={setToolFooter} />
    </FooterSlot.Provider>
  );
}

function PopupPanel({ view, setToolFooter }: { view: PopupView | null; setToolFooter: (el: HTMLElement | null) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  // The window follows the content's height (the core clamps it and keeps it on screen), also when
  // only something inside a tab changes (a result arriving, a version chosen), and content it
  // cannot show scrolls instead of being cut off.
  const { forgetCut } = useFitWindow(panel, POPUP_MAX_HEIGHT, ipc.setPopupHeight);

  // A new selection (or a new opening) starts without the last one's message.
  const generation = view?.generation ?? 0;
  useEffect(() => {
    setError(null);
    forgetCut();
  }, [generation]);

  if (!view || !view.open) return <div className="panel" ref={panel} />;

  const act = async (f: () => Promise<void>) => {
    setActing(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setActing(false);
    }
  };
  const busy = acting || view.busy;
  const tab = view.tab;
  const undoHere = view.undo && view.undo.tab === tab ? view.undo : null;

  return (
    <div className="panel selpopup" ref={panel}>
      <header className="panel-head">
        <nav className="tabs card-tabs sel-tabs" role="tablist">
          {SELECTION_TABS.map((tb) => (
            <button
              key={tb.id}
              type="button"
              role="tab"
              aria-label={tabAriaLabel(t, tb.id, tb.label)}
              aria-selected={!view.upgrade && tab === tb.id}
              disabled={view.upgrade}
              onClick={() => void ipc.selectionTab(tb.id).catch(() => {})}
            >
              {t(tb.label)}
            </button>
          ))}
        </nav>
        <button type="button" className="icon" aria-label={t("panel.close")} onClick={() => void ipc.selectionClose()}>
          ×
        </button>
      </header>

      {view.upgrade ? (
        <div className="panel-body">
          <div className="empty upgrade">
            <p>
              <Crown size={14} /> <b>{t("sel.premium")}</b>
            </p>
            <button type="button" className="btn pri" onClick={() => void ipc.openLink("pricing").catch(() => {})}>
              {t("sel.seePlans")}
            </button>
          </div>
        </div>
      ) : (
        <div className="panel-body">
          {view.stale && (
            <div className="undo stale" role="status">
              <span>{t("sel.changed")}</span>
              <button type="button" className="link" onClick={() => void ipc.selectionFix()}>
                {t("sel.checkAgain")}
              </button>
            </div>
          )}
          {undoHere && (
            <div className="undo" role="status">
              <span>{t("sel.applied")}</span>
              <button type="button" className="link" disabled={busy || !undoHere.enabled} title={undoHere.hint ? t.core(undoHere.hint) : undefined} onClick={() => act(ipc.selectionUndo)}>
                {t("sel.undo")}
              </button>
              {!undoHere.enabled && undoHere.hint && <span className="muted">{t.core(undoHere.hint)}</span>}
            </div>
          )}
          {(error ?? view.note) && <p className="note">{t.core(error ?? view.note)}</p>}

          {tab === "fix" && <FixTab view={view} busy={busy} act={act} />}
          {tab === "rewrite" && (
            <ToolTab key={`r${generation}`} tab="rewrite" intro={t("sel.rewriteIntro")} items={TONES} state={view.rewrite} view={view} busy={busy} act={act} more />
          )}
          {tab === "translate" && (
            <ToolTab
              key={`t${generation}`}
              tab="translate"
              intro={t("sel.translateIntro")}
              items={[]}
              state={view.translate}
              view={view}
              busy={busy}
              act={act}
              copy
              suggested={defaultTarget(view.selected)}
            />
          )}
          {tab === "humanize" && (
            <ToolTab key={`h${generation}`} tab="humanize" intro={t("sel.humanizeIntro")} items={VOICES} state={view.humanize} view={view} busy={busy} act={act} />
          )}
        </div>
      )}

      {/* The tool tabs' result buttons, below the scrolling body (empty, so hidden, until there are some). */}
      {!view.upgrade && tab !== "fix" && <footer className="panel-foot tool-foot" ref={setToolFooter} />}

      {!view.upgrade && tab === "fix" && view.fix.state === "ready" && view.fix.value.sure > 1 && (
        <footer className="panel-foot">
          <button type="button" className="btn pri" disabled={busy || view.stale} onClick={() => act(ipc.selectionAcceptAll)}>
            {t("panel.acceptAll", { n: t.num(view.fix.value.sure) })}
          </button>
        </footer>
      )}
    </div>
  );
}

type Act = (f: () => Promise<void>) => Promise<void>;

function FixTab({ view, busy, act }: { view: PopupView; busy: boolean; act: Act }) {
  const t = useT();
  const fix = view.fix;
  switch (fix.state) {
    case "empty":
    case "loading":
      return view.stale ? null : <p className="empty muted">{t("sel.checking")}</p>;
    case "applied":
      return null;
    case "error":
      return <TabError message={fix.message} retry={fix.retry} onRetry={() => void ipc.selectionFix()} />;
    case "ready":
      if (fix.value.cards.length === 0) {
        return view.undo?.tab === "fix" ? null : (
          <div className="empty">
            <p>
              <b>{t("sel.noMistakes")}</b>
            </p>
          </div>
        );
      }
      return (
        <>
          {fix.value.cards.map((c) => (
            <SuggestionCard
              key={`${view.generation}-${c.id}`}
              card={c}
              busy={busy || view.stale}
              onAccept={(choice) => act(() => ipc.selectionAccept(c.id, choice))}
              onDismiss={() => void ipc.selectionDismiss(c.id)}
              onAddWord={(word) => act(() => dictionaryCall(ipc.dictionaryAdd(word), t))}
              onOffer={(word, answer) => act(() => dictionaryCall(ipc.dictionaryOfferAnswer(word, answer), t))}
            />
          ))}
        </>
      );
  }
}

function TabError({ message, retry, onRetry }: { message: string; retry: boolean; onRetry: () => void }) {
  const t = useT();
  return (
    <div className="empty">
      <p className="error">{t.core(message)}</p>
      {retry && (
        <button type="button" className="btn" onClick={onRetry}>
          {t("panel.tryAgain")}
        </button>
      )}
    </div>
  );
}

function ToolTab({
  tab,
  intro,
  items,
  state,
  view,
  busy,
  act,
  more,
  copy,
  suggested,
}: {
  tab: SelectionTab;
  intro: string;
  items: Item[];
  state: TabState<VersionsView>;
  view: PopupView;
  busy: boolean;
  act: Act;
  more?: boolean;
  copy?: boolean;
  /** The chip shown as chosen before any is clicked (Translate's default language). */
  suggested?: string;
}) {
  const t = useT();
  const [chosen, setChosen] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  const loading = state.state === "loading";
  const value = state.state === "ready" ? state.value : null;
  const picked = state.state === "loading" ? state.option : value?.option ?? suggested ?? null;
  // New versions: the first one is chosen.
  const versionsKey = value ? value.versions.join("\u0000") : "";
  useEffect(() => setChosen(0), [versionsKey]);

  const run = (option: string, fresh = false) => {
    setCopied(null);
    void act(() => ipc.selectionRun(tab, option, fresh));
  };

  return (
    <div className="stack">
      <p className="muted">
        <BetaBadge /> {intro}
      </p>
      {tab === "translate" ? (
        <LanguagePicker picked={picked} disabled={loading || busy || view.stale} onPick={run} onKeyboard={(on) => ipc.setKeyboard("popup", on)} />
      ) : (
        <div className="opts" role="group">
          {items.map((i) => (
            <button key={i.id} type="button" className="chip-btn" aria-pressed={picked === i.id} disabled={loading || busy || view.stale} onClick={() => run(i.id)}>
              {t(i.label)}
            </button>
          ))}
        </div>
      )}
      {loading && <p className="empty muted">{t("tools.writing")}</p>}
      {state.state === "error" && <TabError message={state.message} retry={state.retry} onRetry={() => picked && run(picked)} />}
      {value && (
        <div className="stack">
          <div className="stack" role="radiogroup" aria-label={t("tools.versions")}>
            {value.versions.map((text, i) => (
              <div
                key={i}
                role="radio"
                tabIndex={0}
                className="version"
                aria-checked={chosen === i}
                onClick={() => setChosen(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setChosen(i);
                  }
                }}
              >
                {/* Word and Notepad end lines with a lone CR, which a page would not show as a break. */}
                <span className="version-text">{text.replace(/\r\n?/g, "\n")}</span>
              </div>
            ))}
          </div>
          <InFooter>
            <div className="row version-actions">
              <button type="button" className="btn pri" disabled={busy || view.stale} onClick={() => act(() => ipc.selectionReplace(tab, chosen))}>
                {t("sel.replace")}
              </button>
              {copy && (
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void ipc
                      .copyText(value.versions[chosen])
                      .then(() => setCopied(t("tools.copied")))
                      .catch((e) => setCopied(errorText(e)))
                  }
                >
                  {t("tools.copy")}
                </button>
              )}
              {more && (
                <button type="button" className="link right" disabled={busy} onClick={() => run(value.option, true)}>
                  {t("tools.more")}
                </button>
              )}
            </div>
          </InFooter>
          {copied && <p className="note">{t.core(copied)}</p>}
        </div>
      )}
    </div>
  );
}
