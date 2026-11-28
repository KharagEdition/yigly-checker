// Selection assist's popup (docs/engineering/SELECTION-ASSIST.md §1.2): Fix, Rewrite, Translate and
// Humanize on the selected text only. The core (src-tauri/src/popup.rs) holds the results, the
// range and Undo; this window shows them. It never takes the keyboard, so the app keeps its
// selection: Escape and outside clicks are watched by the core.

import { useEffect, useRef, useState } from "react";
import { FooterSlot, InFooter } from "../components/FooterSlot";
import { SuggestionCard } from "../components/SuggestionCard";
import { LanguagePicker } from "../components/LanguagePicker";
import { defaultTarget, TONES, VOICES } from "../components/Tools";
import { errorText, ipc } from "../lib/ipc";
import { problemText } from "../lib/dictionary";
import type { PopupView, SelectionTab, TabState, VersionsView } from "../lib/types";
import { useFitWindow } from "../lib/useFitWindow";

/** A dictionary command in the popup: its refusal (a problem code) as a sentence. The fixes on the word go by themselves. */
const dictionaryCall = (p: Promise<unknown>): Promise<void> =>
  p.then(
    () => undefined,
    (e: unknown) => Promise.reject(problemText(e)),
  );

export const SELECTION_TABS: { id: SelectionTab; label: string }[] = [
  { id: "fix", label: "Fix" },
  { id: "rewrite", label: "Rewrite" },
  { id: "translate", label: "Translate" },
  { id: "humanize", label: "Humanize" },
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
          {SELECTION_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={!view.upgrade && tab === t.id}
              disabled={view.upgrade}
              onClick={() => void ipc.selectionTab(t.id).catch(() => {})}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <button type="button" className="icon" aria-label="Close" onClick={() => void ipc.selectionClose()}>
          ×
        </button>
      </header>

      {view.upgrade ? (
        <div className="panel-body">
          <div className="empty upgrade">
            <p>
              <Crown size={14} /> <b>Selection assist is part of Premium.</b>
            </p>
            <button type="button" className="btn pri" onClick={() => void ipc.openLink("pricing").catch(() => {})}>
              See plans
            </button>
          </div>
        </div>
      ) : (
        <div className="panel-body">
          {view.stale && (
            <div className="undo stale" role="status">
              <span>The text changed.</span>
              <button type="button" className="link" onClick={() => void ipc.selectionFix()}>
                Check again
              </button>
            </div>
          )}
          {undoHere && (
            <div className="undo" role="status">
              <span>Applied</span>
              <button type="button" className="link" disabled={busy || !undoHere.enabled} title={undoHere.hint ?? undefined} onClick={() => act(ipc.selectionUndo)}>
                Undo
              </button>
              {!undoHere.enabled && undoHere.hint && <span className="muted">{undoHere.hint}</span>}
            </div>
          )}
          {(error ?? view.note) && <p className="note">{error ?? view.note}</p>}

          {tab === "fix" && <FixTab view={view} busy={busy} act={act} />}
          {tab === "rewrite" && (
            <ToolTab key={`r${generation}`} tab="rewrite" intro="Rewrite the selection in a style:" items={TONES} state={view.rewrite} view={view} busy={busy} act={act} more />
          )}
          {tab === "translate" && (
            <ToolTab
              key={`t${generation}`}
              tab="translate"
              intro="Translate the selection to:"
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
            <ToolTab key={`h${generation}`} tab="humanize" intro="Make the selection read like a person wrote it. Voice:" items={VOICES} state={view.humanize} view={view} busy={busy} act={act} />
          )}
        </div>
      )}

      {/* The tool tabs' result buttons, below the scrolling body (empty, so hidden, until there are some). */}
      {!view.upgrade && tab !== "fix" && <footer className="panel-foot tool-foot" ref={setToolFooter} />}

      {!view.upgrade && tab === "fix" && view.fix.state === "ready" && view.fix.value.sure > 1 && (
        <footer className="panel-foot">
          <button type="button" className="btn pri" disabled={busy || view.stale} onClick={() => act(ipc.selectionAcceptAll)}>
            Accept all {view.fix.value.sure}
          </button>
        </footer>
      )}
    </div>
  );
}

type Act = (f: () => Promise<void>) => Promise<void>;

function FixTab({ view, busy, act }: { view: PopupView; busy: boolean; act: Act }) {
  const fix = view.fix;
  switch (fix.state) {
    case "empty":
    case "loading":
      return view.stale ? null : <p className="empty muted">Checking the selection…</p>;
    case "applied":
      return null;
    case "error":
      return <TabError message={fix.message} retry={fix.retry} onRetry={() => void ipc.selectionFix()} />;
    case "ready":
      if (fix.value.cards.length === 0) {
        return view.undo?.tab === "fix" ? null : (
          <div className="empty">
            <p>
              <b>No mistakes in the selection.</b>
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
              onAddWord={(word) => act(() => dictionaryCall(ipc.dictionaryAdd(word)))}
              onOffer={(word, answer) => act(() => dictionaryCall(ipc.dictionaryOfferAnswer(word, answer)))}
            />
          ))}
        </>
      );
  }
}

function TabError({ message, retry, onRetry }: { message: string; retry: boolean; onRetry: () => void }) {
  return (
    <div className="empty">
      <p className="error">{message}</p>
      {retry && (
        <button type="button" className="btn" onClick={onRetry}>
          Try again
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
  items: { id: string; label: string }[];
  state: TabState<VersionsView>;
  view: PopupView;
  busy: boolean;
  act: Act;
  more?: boolean;
  copy?: boolean;
  /** The chip shown as chosen before any is clicked (Translate's default language). */
  suggested?: string;
}) {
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
      <p className="muted">{intro}</p>
      {tab === "translate" ? (
        <LanguagePicker picked={picked} disabled={loading || busy || view.stale} onPick={run} onKeyboard={(on) => ipc.setKeyboard("popup", on)} />
      ) : (
        <div className="opts" role="group">
          {items.map((i) => (
            <button key={i.id} type="button" className="chip-btn" aria-pressed={picked === i.id} disabled={loading || busy || view.stale} onClick={() => run(i.id)}>
              {i.label}
            </button>
          ))}
        </div>
      )}
      {loading && <p className="empty muted">Writing…</p>}
      {state.state === "error" && <TabError message={state.message} retry={state.retry} onRetry={() => picked && run(picked)} />}
      {value && (
        <div className="stack">
          <div className="stack" role="radiogroup" aria-label="Versions">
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
                Replace
              </button>
              {copy && (
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void ipc
                      .copyText(value.versions[chosen])
                      .then(() => setCopied("Copied."))
                      .catch((e) => setCopied(errorText(e)))
                  }
                >
                  Copy
                </button>
              )}
              {more && (
                <button type="button" className="link right" disabled={busy} onClick={() => run(value.option, true)}>
                  3 more
                </button>
              )}
            </div>
          </InFooter>
          {copied && <p className="note">{copied}</p>}
        </div>
      )}
    </div>
  );
}
