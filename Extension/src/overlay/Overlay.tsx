// In-page overlay: pill, underline bars and the card (plan §5.2, §9). Everything is rendered as
// text by Preact (never as HTML), inside a closed shadow root owned by the content script.

import { useLayoutEffect, useRef } from "preact/hooks";
import type { Card, PillKind } from "../core/types";
import { getLang, num, t } from "../i18n";
import { keepFocus, PossibleCard, SuggestionCard, typeLabel, type WordActions } from "./Cards";
import { SelectionLayer } from "./SelectionPopup";
import type { AssistActions, AssistView } from "../content/assist";
import type { Point } from "../core/placement";
import type { Draft } from "../core/feedback";
import { FeedbackForm } from "./FeedbackForm";
import type { OfferAnswer } from "../dictionary";
import { isTibetan } from "../core/labels";
import { HumanizePanel, RewritePanel, Tabs, TranslatePanel, type Tab, type ToolActions, type ToolState, type ToolTab } from "./Tools";

export interface MarkBox {
  id: number;
  left: number;
  top: number;
  width: number;
  style: boolean;
  /** From the basic check (local rules): drawn dashed. */
  basic?: boolean;
}

export interface CardView {
  at: Point;
  cards: Card[];
  /** Opened by hovering this fix: only it is shown. */
  focus: number | null;
  message: string | null;
  planLimit: boolean;
  signedOut: boolean;
  canUndo: boolean;
  /** An Undo can be put back (Desktop's Redo). */
  canRedo?: boolean;
  busy: boolean;
  tab: Tab;
  tools: Record<ToolTab, ToolState>;
  /** The open feedback form, if any. */
  draft: Draft | null;
  /** This check's 👍/👎, once given. */
  rating: "up" | "down" | null;
  /** A finished check that feedback can point at. */
  canRate: boolean;
  thanks: boolean;
  fbNote: string | null;
  /** A word just added to the dictionary from a card: "Added X · Undo". */
  added?: string | null;
}

export { typeLabel };

export interface OverlayView {
  pill: { at: Point; kind: PillKind; count: number; open: boolean } | null;
  marks: MarkBox[];
  card: CardView | null;
  /** The page behind the field is dark. */
  dark: boolean;
  /** Family name of the bundled Tibetan font, once loaded into this page. */
  boFace?: string | null;
  /** Selection assist: its button, the highlight on the selection, its popup. */
  assist?: AssistView;
}

export interface OverlayActions {
  pillClick: (e: MouseEvent) => void;
  /** `choice`: the option picked on a possible issue. */
  accept: (id: number, e: MouseEvent, choice?: string) => Promise<void>;
  dismiss: (id: number) => void;
  acceptAll: (e: MouseEvent) => Promise<void>;
  undo: (e: MouseEvent) => Promise<void>;
  redo?: (e: MouseEvent) => Promise<void>;
  close: () => void;
  signIn: (e: MouseEvent) => void;
  plans: () => void;
  cardEnter: () => void;
  cardLeave: () => void;
  tools: ToolActions;
  thumbsUp: (e: MouseEvent) => void;
  thumbsDown: (e: MouseEvent) => void;
  wrong: (id: number, e: MouseEvent) => void;
  report: (e: MouseEvent) => void;
  draftChange: (d: Draft) => void;
  draftSend: (e: MouseEvent) => void;
  draftClose: () => void;
  assist?: AssistActions;
  /** "Add to dictionary" on a card. */
  addWord?: (id: number, e: MouseEvent) => void;
  /** The answer to "You often keep X. Add it to your dictionary?". */
  offer?: (id: number, answer: OfferAnswer, e: MouseEvent) => void;
  /** Undo of the last word added from a card. */
  undoAdd?: (e: MouseEvent) => void;
}

/** What the pill says (Desktop labels.ts pillLabel, in the UI language). */
export function pillText(kind: PillKind, count: number): string {
  switch (kind) {
    case "checking":
      return t("pill.checking");
    case "found":
      return count === 1 ? t("pill.fix") : t("pill.fixes", { n: count });
    case "all_good":
      return t("pill.allGood");
    case "error":
      return t("pill.retry");
    case "signed_out":
      return t("pill.signIn");
    default:
      return t("pill.check");
  }
}

function badge(kind: PillKind, count: number): string | null {
  if (kind === "found") return count > 99 ? `${num(99)}+` : num(count);
  if (kind === "all_good") return "✓";
  if (kind === "error" || kind === "signed_out") return "!";
  return null;
}

function Thumbs({ v, a }: { v: CardView; a: OverlayActions }) {
  if (v.thanks) return <span class="muted">{t("fb.thanks")}</span>;
  return (
    <span class="thumbs">
      <button type="button" class="icon" aria-label={t("fb.good")} aria-pressed={v.rating === "up"} onClick={a.thumbsUp}>
        👍
      </button>
      <button type="button" class="icon" aria-label={t("fb.bad")} aria-pressed={v.rating === "down"} onClick={a.thumbsDown}>
        👎
      </button>
    </span>
  );
}

/** A card's dictionary actions, bound to its id. */
function wordActions(a: OverlayActions, id: number): WordActions {
  const { addWord, offer } = a;
  return {
    onAddWord: addWord ? (e) => addWord(id, e) : undefined,
    onOffer: offer ? (e, answer) => offer(id, answer, e) : undefined,
  };
}

/**
 * The card is placed before it is drawn, from a guess at its height, and grows afterwards (the
 * feedback form, rewrite versions). Moves it up as far as needed to keep all of it in the window.
 */
function useKeptInWindow(top: number) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.top = `${Math.max(0, Math.min(top, Math.floor(window.innerHeight - el.getBoundingClientRect().height)))}px`;
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  });
  return ref;
}

function Panel({ v, a }: { v: CardView; a: OverlayActions }) {
  const shown = v.focus === null ? v.cards : v.cards.filter((c) => c.id === v.focus);
  // Tabs and feedback belong to the card opened from the pill, not to a word's hover card.
  const full = v.focus === null && !v.signedOut;
  const tab: Tab = full ? v.tab : "review";
  // What Accept all applies: possible issues are left for the user to decide one by one.
  const sure = v.cards.filter((c) => !c.options).length;
  const ref = useKeptInWindow(v.at.y);
  return (
    <section
      ref={ref}
      class="panel"
      role="dialog"
      aria-label={t("card.panelAria")}
      style={{ left: `${v.at.x}px`, top: `${v.at.y}px` }}
      onMouseDown={keepFocus}
      onMouseEnter={a.cardEnter}
      onMouseLeave={a.cardLeave}
    >
      <header class="panel-head">
        <span>Yigly</span>
        {full && !v.draft ? <Tabs tab={tab} onPick={a.tools.setTab} /> : null}
        <button type="button" class="icon" aria-label={t("card.close")} onClick={a.close}>
          ×
        </button>
      </header>
      <div class="panel-body">
        {v.draft ? (
          <FeedbackForm draft={v.draft} onChange={a.draftChange} onSend={a.draftSend} onClose={a.draftClose} />
        ) : tab === "rewrite" ? (
          <RewritePanel s={v.tools.rewrite} a={a.tools} />
        ) : tab === "humanize" ? (
          <HumanizePanel s={v.tools.humanize} a={a.tools} text={{ intro: t("tools.humanizeIntro") }} />
        ) : tab === "translate" ? (
          <TranslatePanel s={v.tools.translate} a={a.tools} />
        ) : v.signedOut ? (
          <>
            <p class="empty">{t("card.signInToCheck")}</p>
            <div class="row">
              <button type="button" class="btn pri" onClick={a.signIn}>
                {t("card.signIn")}
              </button>
            </div>
          </>
        ) : v.message ? (
          <>
            <p class="note" role="alert">
              {v.message}
            </p>
            {v.planLimit ? (
              // A real button: reachable with Tab and works with Enter and Space (audit EXT-20).
              <button type="button" class="link" onMouseDown={keepFocus} onClick={a.plans}>
                {t("card.seePlans")}
              </button>
            ) : null}
          </>
        ) : null}
        {!v.draft && tab === "review"
          ? shown.map((c) =>
              c.options ? (
                <PossibleCard key={c.id} card={c} busy={v.busy} onPick={(e, option) => void a.accept(c.id, e, option)} onKeep={() => a.dismiss(c.id)} onWrong={(e) => a.wrong(c.id, e)} words={wordActions(a, c.id)} />
              ) : (
                <SuggestionCard key={c.id} card={c} busy={v.busy} onAccept={(e) => void a.accept(c.id, e)} onDismiss={() => a.dismiss(c.id)} onWrong={(e) => a.wrong(c.id, e)} words={wordActions(a, c.id)} />
              ),
            )
          : null}
        {!v.draft && tab === "review" && v.added ? (
          <p class="note added" role="status">
            <span class={isTibetan(v.added) ? "bo" : ""}>{t("dict.added", { word: v.added })}</span>
            {a.undoAdd ? (
              <>
                <span aria-hidden="true"> · </span>
                <button type="button" class="link" onMouseDown={keepFocus} onClick={a.undoAdd}>
                  {t("card.undo")}
                </button>
              </>
            ) : null}
          </p>
        ) : null}
        {!v.draft && tab === "review" && v.fbNote ? <p class="note">{v.fbNote}</p> : null}
      </div>
      {full && !v.draft && tab === "review" && (sure > 1 || v.canUndo || v.canRedo || v.canRate) ? (
        <footer class="panel-foot">
          {sure > 1 ? (
            <button type="button" class="btn pri" disabled={v.busy} onClick={(e) => void a.acceptAll(e)}>
              {t("card.acceptAll", { n: sure })}
            </button>
          ) : null}
          {v.canUndo ? (
            <button type="button" class="btn" disabled={v.busy} onClick={(e) => void a.undo(e)}>
              {t("card.undo")}
            </button>
          ) : null}
          {v.canRedo && a.redo ? (
            <button type="button" class="btn" disabled={v.busy} onClick={(e) => void a.redo!(e)}>
              {t("card.redo")}
            </button>
          ) : null}
          {v.canRate ? (
            <>
              <Thumbs v={v} a={a} />
              <button type="button" class="link" onClick={a.report}>
                {t("fb.report")}
              </button>
            </>
          ) : null}
        </footer>
      ) : null}
    </section>
  );
}

export function Overlay({ v, a }: { v: OverlayView; a: OverlayActions }) {
  const b = v.pill ? badge(v.pill.kind, v.pill.count) : null;
  return (
    // `lang` carries the UI language, so a Tibetan interface gets the typography rule's tokens (css.ts).
    <div lang={getLang()} class={v.dark ? "root dark" : "root"} style={v.boFace ? { "--yigly-bo-face": `"${v.boFace}"` } : undefined}>
      {v.marks.map((m) => (
        <div
          key={`${m.id}-${m.left}-${m.top}`}
          class={`mark${m.style ? " mark-style" : ""}${m.basic ? " mark-basic" : ""}`}
          data-mark={m.id}
          style={{ left: `${m.left}px`, top: `${m.top}px`, width: `${m.width}px` }}
        />
      ))}
      {v.pill ? (
        <button
          type="button"
          class={`pill pill-${v.pill.kind}${v.pill.open ? " open" : ""}`}
          style={{ left: `${v.pill.at.x}px`, top: `${v.pill.at.y}px` }}
          aria-label={t("pill.aria", { label: pillText(v.pill.kind, v.pill.count) })}
          title={pillText(v.pill.kind, v.pill.count)}
          onMouseDown={keepFocus}
          onClick={a.pillClick}
        >
          <span class="pill-y">Y</span>
          {b ? <span class="pill-badge">{b}</span> : null}
        </button>
      ) : null}
      {v.card ? <Panel v={v.card} a={a} /> : null}
      {v.assist && a.assist ? <SelectionLayer v={v.assist} a={a.assist} /> : null}
    </div>
  );
}
