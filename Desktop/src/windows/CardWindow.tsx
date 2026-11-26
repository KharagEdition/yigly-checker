// The suggestion card opened from the pill: cards, Accept / Accept all, Undo, thumbs feedback and
// "Report a problem with this check". Same behaviour as the Android assistant sheet.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SuggestionCard } from "../components/SuggestionCard";
import { FeedbackForm } from "../components/FeedbackForm";
import { HumanizePanel, RewritePanel, TABS, type Tab, TranslatePanel } from "../components/Tools";
import { errorText, ipc } from "../lib/ipc";
import { draftRating, type Draft, FEEDBACK_NOTICE, openDraft, payload } from "../lib/feedback";
import type { View } from "../lib/types";

/** Space around the panel inside the window (see `.panel` in styles.css). */
const PANEL_INSET = 6;
/** Pixels added to the body's measured height (see contentHeight). */
const BODY_SLACK = 6;
/** Same as CARD_MAX_HEIGHT in assistant.rs: past this the card stops growing and its body scrolls. */
export const CARD_MAX_HEIGHT = 560;

/**
 * The window height that shows the whole panel without scrolling: the natural height of each
 * part. The scrolling body counts its items (plus padding and gaps), not its scroll height:
 * that never drops below the space the body has now, so the card could grow but never shrink.
 */
export function wantedHeight(panel: HTMLElement): number {
  let h = 2; // the panel's border
  for (const part of Array.from(panel.children) as HTMLElement[]) {
    h += part.classList.contains("panel-body") ? contentHeight(part) : part.getBoundingClientRect().height;
  }
  return Math.ceil(h + PANEL_INSET * 2);
}

/** The body's natural height: measured for a moment unclamped (no flex sizing, no scrolling). */
function contentHeight(body: HTMLElement): number {
  const saved = body.style.cssText;
  body.style.flex = "none";
  body.style.height = "auto";
  body.style.overflow = "visible";
  const h = body.getBoundingClientRect().height;
  body.style.cssText = saved;
  // A little slack: at 125–150 % scaling, rounding can leave the content a few pixels taller.
  return h + BODY_SLACK;
}

/** How long the window gets to take a new height before the card checks for cut-off content. */
export const CUT_CHECK_MS = 300;

/** True when the body's content is taller than the space it has (more than a rounding pixel). */
export function isCut(body: HTMLElement): boolean {
  return body.scrollHeight > body.clientHeight + 1;
}

export function CardWindow({ view }: { view: View | null }) {
  const panel = useRef<HTMLDivElement>(null);
  const lastHeight = useRef(0);
  /** The height at which the content was seen cut off (see checkCut); a new opening starts clean. */
  const cutAt = useRef<number | null>(null);
  const cutTimer = useRef<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** Ratings by request id: once rated, the pair stays filled. */
  const [rated, setRated] = useState<Record<string, "up" | "down">>({});
  const [thanks, setThanks] = useState(false);
  const [confirmUp, setConfirmUp] = useState(false);
  const [tab, setTab] = useState<Tab>("review");

  // The form needs the keyboard; otherwise the card must leave focus in the app being written in.
  const formOpen = draft !== null;
  useEffect(() => {
    ipc.setCardFocusable(formOpen).catch(() => {});
  }, [formOpen]);

  // A note belongs to the card it was shown on: start clean every time the card opens.
  const open = view?.cardOpen ?? false;
  // Each opening starts clean, on Review (what the pill's count is about).
  useEffect(() => {
    if (open) {
      cutAt.current = null;
      setNote(null);
      setTab("review");
    }
  }, [open]);
  // A different app starts on Review. Clicking outside the field (no app for a while) and coming
  // back keeps the tab: the card stays open with its results meanwhile.
  const fieldApp = view?.app?.id;
  const lastApp = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (fieldApp === undefined) return;
    if (lastApp.current !== undefined && lastApp.current !== fieldApp) setTab("review");
    lastApp.current = fieldApp;
  }, [fieldApp]);

  // A hovered word's card closes once its fix is accepted or dismissed.
  const focusId = view?.focusIssue ?? null;
  const focusGone = focusId !== null && !(view?.cards ?? []).some((c) => c.id === focusId);
  useEffect(() => {
    if (focusGone) void ipc.closeCard().catch(() => {});
  }, [focusGone]);

  // The window follows the content's height (the core clamps it and keeps it on screen): after
  // each render, and again when a part changes size on its own (fonts loading, text wrapping).
  const fit = () => {
    if (!panel.current) return;
    const h = wantedHeight(panel.current);
    // Scroll only when the card can't grow any more (the core's CARD_MAX_HEIGHT), and never
    // hide the scrollbar at a height that was seen cutting the content (see checkCut).
    panel.current.classList.toggle("fits", h <= CARD_MAX_HEIGHT && h !== cutAt.current);
    // Sent even when unchanged here: the window may have been sized meanwhile (a word's card
    // opens at its own starting height). The core skips a size it already has.
    lastHeight.current = h;
    ipc.setCardHeight(h).catch(() => {});
    window.clearTimeout(cutTimer.current);
    cutTimer.current = window.setTimeout(checkCut, CUT_CHECK_MS);
  };
  // Safety net: once the window has had time to take its size, content that is still cut off
  // must scroll, whatever the measurement said (a missed resize event, a window that could not
  // grow). The height is sent again too, in case the window never got it.
  const checkCut = () => {
    const p = panel.current;
    const body = p?.querySelector<HTMLElement>(".panel-body");
    if (!p || !body || !p.classList.contains("fits")) return;
    if (!isCut(body)) return;
    const h = wantedHeight(p);
    if (h !== lastHeight.current) return fit(); // the content changed unnoticed: measure again
    cutAt.current = h;
    p.classList.remove("fits");
    ipc.setCardHeight(h).catch(() => {});
  };
  useLayoutEffect(fit);
  useEffect(() => {
    if (!panel.current || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    for (const part of Array.from(panel.current.children)) ro.observe(part);
    for (const part of Array.from(panel.current.querySelectorAll(".panel-body > *"))) ro.observe(part);
    // Content can change without this component rendering (a tool's results arriving): fit then too.
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(fit);
    mo?.observe(panel.current, { childList: true, subtree: true, characterData: true });
    return () => {
      ro.disconnect();
      mo?.disconnect();
    };
  });
  useEffect(() => () => window.clearTimeout(cutTimer.current), []);

  // The card takes keys only while the feedback form is open (it is focusable then, and never
  // otherwise, so the app being written in keeps the caret): Escape closes the form. The card
  // itself closes with × or the pill.
  useEffect(() => {
    if (!draft) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeForm();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!view) return <div className="panel" />;
  const { session, cards } = view;
  const ratingKey = session.requestId ?? "";
  const rating = rated[ratingKey];

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await action();
    } catch (e) {
      setNote(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const send = async (body: Record<string, unknown>) => {
    try {
      await ipc.sendFeedback(body);
      return true;
    } catch {
      return false;
    }
  };

  /** 👍 first says what it sends (like the 👎 form); nothing goes out until "Send". */
  const thumbsUp = () => {
    if (rating) return;
    setConfirmUp(true);
  };

  const sendThumbsUp = () => {
    if (rating) return;
    setConfirmUp(false);
    setRated({ ...rated, [ratingKey]: "up" });
    setThanks(true);
    window.setTimeout(() => setThanks(false), 2000);
    void send(payload(session, cards, "up"));
  };

  const thumbsDown = () => {
    if (rating) return;
    setRated({ ...rated, [ratingKey]: "down" });
    setDraft(openDraft("thumbs_down", session));
  };

  /** Cancel: after 👎 the bare 👎 is still sent, once. */
  const closeForm = () => {
    if (draft?.entry === "thumbs_down") void send(payload(session, cards, "down"));
    setDraft(null);
  };

  const submit = async () => {
    if (!draft) return;
    const d = { ...draft, sending: true, failed: false };
    setDraft(d);
    const suggestions = d.entry === "check" ? await ipc.suggestionReport().catch(() => []) : undefined;
    const ok = await send(payload(session, cards, draftRating(d), d, suggestions));
    if (ok) {
      if (d.entry === "suggestion") setRated({ ...rated, [ratingKey]: "down" });
      setDraft(null);
      setNote("Thanks — we got your feedback.");
    } else {
      setDraft({ ...d, sending: false, failed: true });
    }
  };

  // Possible issues wait for the user's pick: Accept all leaves them (as on the website).
  const sure = cards.filter((c) => c.options === null);
  const checking = session.status === "checking";
  const checked = session.status === "ready";

  // Opened by hovering an underlined word: just that fix (Grammarly-style), and "See all".
  const word = focusId !== null && !draft ? cards.find((c) => c.id === focusId) : undefined;
  if (word) {
    return (
      <div className="panel word" ref={panel}>
        <div className="panel-body">
          {note && <p className="note">{note}</p>}
          <SuggestionCard
            key={`${session.requestId}-${word.id}`}
            card={word}
            busy={busy}
            onAccept={(choice) => run(() => ipc.accept(word.id, choice))}
            onDismiss={() => ipc.dismiss(word.id)}
            onWrong={() => setDraft(openDraft("suggestion", session, word))}
          />
        </div>
        <footer className="panel-foot">
          <button type="button" className="link" onClick={() => ipc.showAllSuggestions()}>
            {cards.length > 1 ? `See all ${cards.length} suggestions` : "Open Yigly"}
          </button>
        </footer>
      </div>
    );
  }

  return (
    <div className="panel" ref={panel}>
      <header className="panel-head" data-tauri-drag-region>
        <strong data-tauri-drag-region>Yigly</strong>
        <span className="muted" data-tauri-drag-region>
          {checking ? "Checking…" : checked ? (cards.length ? `${cards.length} suggestion${cards.length === 1 ? "" : "s"}` : "No suggestions") : ""}
        </span>
        <button type="button" className="icon" aria-label="Close" onClick={() => ipc.closeCard()}>
          ×
        </button>
      </header>

      {!draft && view.signedIn && (
        <nav className="tabs card-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      )}

      {draft ? (
        <FeedbackForm draft={draft} onChange={setDraft} onSend={submit} onClose={closeForm} />
      ) : view.signedIn && tab !== "review" ? (
        <div className="panel-body">
          {tab === "rewrite" && <RewritePanel />}
          {tab === "humanize" && <HumanizePanel />}
          {tab === "translate" && <TranslatePanel text={session.text} />}
        </div>
      ) : (
        <div className="panel-body">
          {!view.signedIn && (
            <div className="empty">
              <p>Sign in to Yigly to check your writing.</p>
              <button type="button" className="btn pri" onClick={() => ipc.openSettings()}>
                Sign in
              </button>
            </div>
          )}

          {(session.undoText !== null || session.redoText !== null) && (
            <div className="undo">
              <span>Changed</span>
              <button type="button" className="link" disabled={busy || session.undoText === null} onClick={() => run(ipc.undo)}>
                Undo
              </button>
              <button type="button" className="link" disabled={busy || session.redoText === null} onClick={() => run(ipc.redo)}>
                Redo
              </button>
            </div>
          )}

          {note && <p className="note">{note}</p>}

          {session.status === "error" && (
            <div className="empty">
              <p className="error">{session.error}</p>
              {!session.planLimit && (
                <button type="button" className="btn" onClick={() => ipc.recheck()}>
                  Try again
                </button>
              )}
            </div>
          )}

          {session.fallback && <p className="note">AI check unavailable — showing basic fixes.</p>}
          {checking && cards.length === 0 && <p className="empty muted">Checking your text…</p>}
          {session.status === "idle" && !session.fallback && view.signedIn && <p className="empty muted">Type a little more, then click the pill to check.</p>}
          {checked && cards.length === 0 && (
            <div className="empty">
              <p>
                <b>No suggestions.</b>{" "}
                {view.autoCheck ? "Keep writing — Yigly checks as you go." : "Keep writing, then click the pill to check again."}
              </p>
            </div>
          )}

          {cards.map((c) => (
            <SuggestionCard
              key={`${session.requestId}-${c.id}`}
              card={c}
              busy={busy}
              onAccept={(choice) => run(() => ipc.accept(c.id, choice))}
              onDismiss={() => ipc.dismiss(c.id)}
              onWrong={() => setDraft(openDraft("suggestion", session, c))}
            />
          ))}
        </div>
      )}

      {!draft && checked && tab === "review" && (
        <footer className="panel-foot">
          {sure.length > 1 && (
            <button type="button" className="btn pri" disabled={busy} onClick={() => run(ipc.acceptAll)}>
              Accept all {sure.length}
            </button>
          )}
          <span className="thumbs">
            {thanks ? (
              <span className="muted">Thanks!</span>
            ) : (
              <>
                <button type="button" className="icon" aria-label="Good result" aria-pressed={rating === "up"} onClick={thumbsUp}>
                  👍
                </button>
                <button type="button" className="icon" aria-label="Bad result" aria-pressed={rating === "down"} onClick={thumbsDown}>
                  👎
                </button>
              </>
            )}
          </span>
          <button type="button" className="link" onClick={() => setDraft(openDraft("check", session))}>
            Report a problem with this check
          </button>
          {confirmUp && (
            <div className="stack" role="group" aria-label="Send a good rating">
              <p className="notice">{FEEDBACK_NOTICE}</p>
              <div className="row">
                <button type="button" className="btn pri" onClick={sendThumbsUp}>
                  Send 👍
                </button>
                <button type="button" className="btn" onClick={() => setConfirmUp(false)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </footer>
      )}
    </div>
  );
}
