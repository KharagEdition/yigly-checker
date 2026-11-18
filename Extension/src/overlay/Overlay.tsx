// In-page overlay: pill, underline bars and the card (plan §5.2, §9). Everything is rendered as
// text by Preact (never as HTML), inside a closed shadow root owned by the content script.

import type { Card, PillKind } from "../core/types";
import { changeKind, isTibetan } from "../core/labels";
import { t, type MessageKey } from "../i18n";
import type { Point } from "../core/placement";
import type { Draft } from "../core/feedback";
import { FeedbackForm } from "./FeedbackForm";
import { RewritePanel, Tabs, TranslatePanel, type Tab, type ToolActions, type ToolState, type ToolTab } from "./Tools";

export interface MarkBox {
  id: number;
  left: number;
  top: number;
  width: number;
  style: boolean;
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
}

export interface OverlayView {
  pill: { at: Point; kind: PillKind; count: number; open: boolean } | null;
  marks: MarkBox[];
  card: CardView | null;
  /** The page behind the field is dark. */
  dark: boolean;
  /** Family name of the bundled Tibetan font, once loaded into this page. */
  boFace?: string | null;
}

export interface OverlayActions {
  pillClick: (e: MouseEvent) => void;
  /** `choice`: the option picked on a possible issue. */
  accept: (id: number, e: MouseEvent, choice?: string) => Promise<void>;
  dismiss: (id: number) => void;
  acceptAll: (e: MouseEvent) => Promise<void>;
  undo: (e: MouseEvent) => Promise<void>;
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
}

/**
 * Keeps focus (and the caret, and any selection) in the field when the overlay is clicked. The
 * feedback form's own text boxes are the exception: they must take focus to be typed in.
 */
const keepFocus = (e: MouseEvent) => {
  const target = e.target as Element | null;
  if (target?.closest?.("textarea, input, select")) return;
  e.preventDefault();
};

export function typeLabel(type: string): string {
  return t(`type.${type}` as MessageKey);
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
  if (kind === "found") return count > 99 ? "99+" : String(count);
  if (kind === "all_good") return "✓";
  if (kind === "error" || kind === "signed_out") return "!";
  return null;
}

/**
 * A possible issue (a Tibetan rule is unsure), as on the web editor: the words, why, one button per
 * option and "Keep as is". Nothing changes unless the user picks an option.
 */
function PossibleCard({ card, busy, onPick, onKeep, onWrong }: { card: Card; busy: boolean; onPick: (e: MouseEvent, option: string) => void; onKeep: () => void; onWrong: (e: MouseEvent) => void }) {
  const bo = isTibetan(card.original + (card.options ?? []).join("")) ? "bo" : "";
  return (
    <article class="card card-possible" aria-label={t("card.possibleAria")}>
      <header class="card-head">
        <span class="chip chip-possible">{t("card.possible")}</span>
      </header>
      <p class="diff">
        <span class={`flag ${bo}`}>{card.word.before}</span>
      </p>
      {card.explanation ? <p class={`why ${bo}`}>{card.explanation}</p> : null}
      <div class="row">
        {(card.options ?? []).map((option) => (
          <button key={option} type="button" class={`btn ${isTibetan(option) ? "bo" : ""}`} disabled={busy} onMouseDown={keepFocus} onClick={(e) => onPick(e, option)}>
            {option}
          </button>
        ))}
        <button type="button" class="btn" disabled={busy} onMouseDown={keepFocus} onClick={onKeep}>
          {t("card.keep")}
        </button>
        <button type="button" class="link right" onMouseDown={keepFocus} onClick={onWrong}>
          {t("fb.wrong")}
        </button>
      </div>
    </article>
  );
}

function SuggestionCard({ card, busy, onAccept, onDismiss, onWrong }: { card: Card; busy: boolean; onAccept: (e: MouseEvent) => void; onDismiss: () => void; onWrong: (e: MouseEvent) => void }) {
  const bo = isTibetan(card.word.before + card.word.after) ? "bo" : "";
  const kind = changeKind(card);
  return (
    <article class="card" aria-label={t("card.aria", { type: typeLabel(card.type) })}>
      <header class="card-head">
        <span class={`chip chip-${card.type}`}>{typeLabel(card.type)}</span>
        {card.basic ? (
          <span class="muted basic" title={t("card.basicHint")}>
            {t("card.basic")}
          </span>
        ) : null}
      </header>
      <p class="diff">
        {kind === "add" ? (
          <>
            <span class="muted">{t("card.add")}</span> <ins class={bo}>{card.replacement}</ins>
          </>
        ) : kind === "remove" ? (
          <>
            <span class="muted">{t("card.remove")}</span> <del class={bo}>{card.word.before}</del>
          </>
        ) : (
          <>
            <del class={bo}>{card.word.before}</del>
            <span aria-hidden="true"> → </span>
            <ins class={bo}>{card.word.after}</ins>
          </>
        )}
      </p>
      {card.explanation ? <p class={`why ${bo}`}>{card.explanation}</p> : null}
      <div class="row">
        <button type="button" class="btn pri" disabled={busy} onMouseDown={keepFocus} onClick={onAccept}>
          {t("card.accept")}
        </button>
        <button type="button" class="btn" disabled={busy} onMouseDown={keepFocus} onClick={onDismiss}>
          {t("card.dismiss")}
        </button>
        {card.basic ? null : (
          // Feedback is about the full check's answer; a basic-check fix never reached the server.
          <button type="button" class="link right" onMouseDown={keepFocus} onClick={onWrong}>
            {t("fb.wrong")}
          </button>
        )}
      </div>
    </article>
  );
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

function Panel({ v, a }: { v: CardView; a: OverlayActions }) {
  const shown = v.focus === null ? v.cards : v.cards.filter((c) => c.id === v.focus);
  // Tabs and feedback belong to the card opened from the pill, not to a word's hover card.
  const full = v.focus === null && !v.signedOut;
  const tab: Tab = full ? v.tab : "review";
  // What Accept all applies: possible issues are left for the user to decide one by one.
  const sure = v.cards.filter((c) => !c.options).length;
  return (
    <section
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
                <PossibleCard key={c.id} card={c} busy={v.busy} onPick={(e, option) => void a.accept(c.id, e, option)} onKeep={() => a.dismiss(c.id)} onWrong={(e) => a.wrong(c.id, e)} />
              ) : (
                <SuggestionCard key={c.id} card={c} busy={v.busy} onAccept={(e) => void a.accept(c.id, e)} onDismiss={() => a.dismiss(c.id)} onWrong={(e) => a.wrong(c.id, e)} />
              ),
            )
          : null}
        {!v.draft && tab === "review" && v.fbNote ? <p class="note">{v.fbNote}</p> : null}
      </div>
      {full && !v.draft && tab === "review" && (sure > 1 || v.canUndo || v.canRate) ? (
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
    <div class={v.dark ? "root dark" : "root"} style={v.boFace ? { "--yigly-bo-face": `"${v.boFace}"` } : undefined}>
      {v.marks.map((m) => (
        <div
          key={`${m.id}-${m.left}-${m.top}`}
          class={m.style ? "mark mark-style" : "mark"}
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
    </div>
  );
}
