// The suggestion card opened from the pill: cards, Accept / Accept all, Undo, thumbs feedback and
// "Report a problem with this check". Same behaviour as the Android assistant sheet.

import { useEffect, useRef, useState } from "react";
import { SuggestionCard } from "../components/SuggestionCard";
import { FeedbackForm } from "../components/FeedbackForm";
import { FooterSlot } from "../components/FooterSlot";
import { tabAriaLabel } from "../components/Beta";
import { HumanizePanel, RewritePanel, TABS, type Tab, TranslatePanel } from "../components/Tools";
import { errorText, ipc } from "../lib/ipc";
import { problemText } from "../lib/dictionary";
import { isTibetan } from "../lib/labels";
import { type Locale, translate, useT } from "../lib/i18n";
import { draftRating, type Draft, openDraft, payload } from "../lib/feedback";
import type { Card, OfferAnswer, View } from "../lib/types";
import { CUT_CHECK_MS, isCut, useFitWindow, wantedHeight } from "../lib/useFitWindow";

// The window fitting lives in lib/useFitWindow (shared with the selection popup).
export { CUT_CHECK_MS, isCut, wantedHeight };

/** Same as CARD_MAX_HEIGHT in assistant.rs: past this the card stops growing and its body scrolls. */
export const CARD_MAX_HEIGHT = 560;

/** Provides the footer the tool tabs show their result buttons in (see components/FooterSlot). */
export function CardWindow({ view }: { view: View | null }) {
  const [toolFooter, setToolFooter] = useState<HTMLElement | null>(null);
  return (
    <FooterSlot.Provider value={toolFooter}>
      <CardPanel view={view} setToolFooter={setToolFooter} />
    </FooterSlot.Provider>
  );
}

function CardPanel({ view, setToolFooter }: { view: View | null; setToolFooter: (el: HTMLElement | null) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const t = useT();
  // The window follows the content's height (the core clamps it and keeps it on screen), and
  // content it cannot show scrolls.
  const { forgetCut } = useFitWindow(panel, CARD_MAX_HEIGHT, ipc.setCardHeight);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** Ratings by request id: once rated, the pair stays filled. */
  const [rated, setRated] = useState<Record<string, "up" | "down">>({});
  const [thanks, setThanks] = useState(false);
  const [confirmUp, setConfirmUp] = useState(false);
  const [tab, setTab] = useState<Tab>("review");
  /** The word just added to the dictionary: "Added X · Undo". */
  const [added, setAdded] = useState<string | null>(null);
  /** A word's card added its word: the core keeps the card open (its fix is gone) to say so. */
  const [wordAdd, setWordAdd] = useState(false);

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
      forgetCut();
      setNote(null);
      setAdded(null);
      setWordAdd(false);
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
  // Another word's card: the last word's "Added X" is not about it, nor is what the window
  // fitting remembers of its height.
  useEffect(() => {
    forgetCut();
    if (focusId === null) return;
    setWordAdd(false);
    setAdded(null);
  }, [focusId]);
  const focusGone = focusId !== null && !(view?.cards ?? []).some((c) => c.id === focusId);
  useEffect(() => {
    if (focusGone) void ipc.closeCard().catch(() => {});
  }, [focusGone]);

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

  /** A dictionary command: its refusal (a problem code) is said as a sentence. */
  const dictionary = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setNote(null);
    try {
      const word = await action();
      if (word) setAdded(word);
      else setWordAdd(false);
    } catch (e) {
      setWordAdd(false);
      setNote(problemText(e, t.locale));
    } finally {
      setBusy(false);
    }
  };
  const addWord = (word: string) => dictionary(() => ipc.dictionaryAdd(word));
  const answerOffer = (word: string, answer: OfferAnswer) => dictionary(() => ipc.dictionaryOfferAnswer(word, answer));
  const undoAdd = (word: string) => {
    setAdded(null);
    void ipc.dictionaryRemove(word).catch((e) => setNote(problemText(e, t.locale)));
    // A word's card has nothing left to show.
    if (wordAdd) {
      setWordAdd(false);
      void ipc.closeCard().catch(() => {});
    }
  };
  /** From a word's card: it stays open to say "Added X · Undo" (see wordAdd). */
  const addWordHere = (word: string) => {
    setWordAdd(true);
    void addWord(word);
  };
  const answerOfferHere = (word: string, answer: OfferAnswer) => {
    if (answer === "add") setWordAdd(true);
    void answerOffer(word, answer);
  };
  const seeAll = () => {
    setWordAdd(false);
    void ipc.showAllSuggestions().catch(() => {});
  };
  /** "Wrong suggestion?": the form opens, and the word is counted as kept. */
  const wrong = (c: Card) => {
    void ipc.wrongSuggestion(c.id).catch(() => {});
    setDraft(openDraft("suggestion", session, c));
  };
  // Same words as the website's editor: Added “X” to your dictionary · Undo.
  const addedNote = added && (
    <p className="note added" role="status">
      {t("dict.addedBefore")}
      <span className={isTibetan(added) ? "bo" : undefined}>{added}</span>
      {t("dict.addedAfter")} ·{" "}
      <button type="button" className="link" onClick={() => undoAdd(added)}>
        {t("dict.undo")}
      </button>
    </p>
  );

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
      setNote(t("panel.feedbackSent"));
    } else {
      setDraft({ ...d, sending: false, failed: true });
    }
  };

  // Possible issues wait for the user's pick: Accept all leaves them (as on the website).
  const sure = cards.filter((c) => c.options === null);
  const checking = session.status === "checking";
  const checked = session.status === "ready";
  // "Check again": a fresh check of the text as it is now (an error has its own Try again).
  const canRecheck = view.signedIn && !checking && session.status !== "error" && session.text.trim() !== "";

  // Opened by hovering an underlined word: just that fix (Grammarly-style), and "See all".
  const word = focusId !== null && !draft ? cards.find((c) => c.id === focusId) : undefined;
  const seeAllLabel = cards.length > 1 ? t("panel.seeAll", { n: t.num(cards.length) }) : t("panel.open");

  // A word's card whose word was just added: it says so, with Undo, and leads on to the rest.
  if (!word && !draft && wordAdd) {
    return (
      <div className="panel word" ref={panel}>
        <div className="panel-body">
          {note && <p className="note">{t.core(note)}</p>}
          {addedNote}
        </div>
        <footer className="panel-foot">
          <button type="button" className="link" onClick={seeAll}>
            {seeAllLabel}
          </button>
        </footer>
      </div>
    );
  }

  if (word) {
    return (
      <div className="panel word" ref={panel}>
        <div className="panel-body">
          {note && <p className="note">{t.core(note)}</p>}
          {addedNote}
          <SuggestionCard
            key={`${session.requestId}-${word.id}`}
            card={word}
            busy={busy}
            onAccept={(choice) => run(() => ipc.accept(word.id, choice))}
            onDismiss={() => ipc.dismiss(word.id)}
            onWrong={() => wrong(word)}
            onAddWord={addWordHere}
            onOffer={answerOfferHere}
          />
        </div>
        <footer className="panel-foot">
          <button type="button" className="link" onClick={seeAll}>
            {seeAllLabel}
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
          {checking
            ? t("panel.checking")
            : checked || cards.length
              ? cards.length
                ? cards.length === 1
                  ? t("panel.count1")
                  : t("panel.countN", { n: t.num(cards.length) })
                : t("panel.none")
              : ""}
        </span>
        <button type="button" className="icon" aria-label={t("panel.close")} onClick={() => ipc.closeCard()}>
          ×
        </button>
      </header>

      {!draft && view.signedIn && (
        <nav className="tabs card-tabs" role="tablist">
          {TABS.map((tb) => (
            <button key={tb.id} type="button" role="tab" aria-label={tabAriaLabel(t, tb.id, tb.label)} aria-selected={tab === tb.id} onClick={() => setTab(tb.id)}>
              {t(tb.label)}
            </button>
          ))}
        </nav>
      )}

      {/* Outside the scrolling list, so it is seen however far the list is scrolled. */}
      {!draft && tab === "review" && addedNote && <div className="panel-notice">{addedNote}</div>}

      {draft ? (
        // In the measured body, so the window grows to the whole form (and the form scrolls only
        // when the screen has no more room).
        <div className="panel-body">
          <FeedbackForm draft={draft} onChange={setDraft} onSend={submit} onClose={closeForm} />
        </div>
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
              <p>{t("panel.signInPrompt")}</p>
              <button type="button" className="btn pri" onClick={() => ipc.openSettings()}>
                {t("panel.signIn")}
              </button>
            </div>
          )}

          {(session.undoText !== null || session.redoText !== null) && (
            <div className="undo">
              <span>{t("panel.changed")}</span>
              <button type="button" className="link" disabled={busy || session.undoText === null} onClick={() => run(ipc.undo)}>
                {t("panel.undo")}
              </button>
              <button type="button" className="link" disabled={busy || session.redoText === null} onClick={() => run(ipc.redo)}>
                {t("panel.redo")}
              </button>
            </div>
          )}

          {note && <p className="note">{t.core(note)}</p>}

          {session.status === "error" && (
            <div className="empty">
              <p className="error">{t.core(session.error, session.errorCode)}</p>
              {session.planLimit ? (
                // Out of words, or the text is longer than the plan checks: the way to more.
                <button type="button" className="btn pri" onClick={() => void ipc.openLink("pricing").catch(() => {})}>
                  {t("panel.seePlans")}
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => ipc.recheck()}>
                  {t("panel.tryAgain")}
                </button>
              )}
            </div>
          )}

          {session.fallback && <p className="note">{fallbackNote(session.aiBackAt, t.locale)}</p>}
          {checking && cards.length === 0 && <p className="empty muted">{t("panel.checkingText")}</p>}
          {/* Instant (rules) fixes show before any AI check: then there is nothing to wait for. */}
          {session.status === "idle" && !session.fallback && view.signedIn && cards.length === 0 && (
            <p className="empty muted">{t("panel.idle")}</p>
          )}
          {checked && cards.length === 0 && (
            <div className="empty">
              <p>
                <b>{t("panel.noSuggestions")}</b> {view.autoCheck ? t("panel.keepWritingAuto") : t("panel.keepWritingClick")}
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
              onWrong={() => wrong(c)}
              onAddWord={addWord}
              onOffer={answerOffer}
            />
          ))}
        </div>
      )}

      {/* The tool tabs' result buttons, below the scrolling body (empty, so hidden, until there are some). */}
      {!draft && view.signedIn && tab !== "review" && <footer className="panel-foot tool-foot" ref={setToolFooter} />}

      {!draft && (checked || canRecheck) && tab === "review" && (
        <footer className="panel-foot">
          {checked && sure.length > 1 && (
            <button type="button" className="btn pri" disabled={busy} onClick={() => run(ipc.acceptAll)}>
              {t("panel.acceptAll", { n: t.num(sure.length) })}
            </button>
          )}
          {canRecheck && (
            <button type="button" className="btn" disabled={busy} onClick={() => run(ipc.recheck)}>
              {t("panel.checkAgain")}
            </button>
          )}
          {checked && (
          <span className="thumbs">
            {thanks ? (
              <span className="muted">{t("panel.thanks")}</span>
            ) : (
              <>
                <button type="button" className="icon" aria-label={t("panel.good")} aria-pressed={rating === "up"} onClick={thumbsUp}>
                  👍
                </button>
                <button type="button" className="icon" aria-label={t("panel.bad")} aria-pressed={rating === "down"} onClick={thumbsDown}>
                  👎
                </button>
              </>
            )}
          </span>
          )}
          {checked && (
          <button type="button" className="link" onClick={() => setDraft(openDraft("check", session))}>
            {t("panel.report")}
          </button>
          )}
          {checked && confirmUp && (
            <div className="stack" role="group" aria-label={t("panel.sendUpAria")}>
              <p className="notice">{t("fb.notice")}</p>
              <div className="row">
                <button type="button" className="btn pri" onClick={sendThumbsUp}>
                  {t("panel.sendUp")}
                </button>
                <button type="button" className="btn" onClick={() => setConfirmUp(false)}>
                  {t("panel.cancel")}
                </button>
              </div>
            </div>
          )}
        </footer>
      )}
    </div>
  );
}

/**
 * The card's note on a rules answer: past Premium's fair-use limit it says when AI is back, in the
 * user's own clock (owner's request 2026-11-26); otherwise the AI was down.
 */
export function fallbackNote(aiBackAt: string | null | undefined, locale: Locale = "en"): string {
  const d = aiBackAt ? new Date(aiBackAt) : null;
  if (!d || Number.isNaN(d.getTime())) return translate(locale, "panel.fallback");
  return translate(locale, "panel.fairUse", { time: d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
}
