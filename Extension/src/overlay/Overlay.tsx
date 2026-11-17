// In-page overlay: pill, underline bars and the card (plan §5.2, §9). Everything is rendered as
// text by Preact (never as HTML), inside a closed shadow root owned by the content script.

import type { Card, PillKind } from "../core/types";
import { changeKind, isTibetan } from "../core/labels";
import { t, type MessageKey } from "../i18n";
import type { Point } from "../core/placement";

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
}

export interface OverlayView {
  pill: { at: Point; kind: PillKind; count: number; open: boolean } | null;
  marks: MarkBox[];
  card: CardView | null;
  /** The page behind the field is dark. */
  dark: boolean;
}

export interface OverlayActions {
  pillClick: (e: MouseEvent) => void;
  accept: (id: number, e: MouseEvent) => Promise<void>;
  dismiss: (id: number) => void;
  acceptAll: (e: MouseEvent) => Promise<void>;
  undo: (e: MouseEvent) => Promise<void>;
  close: () => void;
  signIn: (e: MouseEvent) => void;
  plans: () => void;
  cardEnter: () => void;
  cardLeave: () => void;
}

/** Keeps focus (and the caret) in the field when the overlay is clicked. */
const keepFocus = (e: MouseEvent) => e.preventDefault();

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

function SuggestionCard({ card, busy, onAccept, onDismiss }: { card: Card; busy: boolean; onAccept: (e: MouseEvent) => void; onDismiss: () => void }) {
  const bo = isTibetan(card.word.before + card.word.after) ? "bo" : "";
  const kind = changeKind(card);
  return (
    <article class="card" aria-label={t("card.aria", { type: typeLabel(card.type) })}>
      <header class="card-head">
        <span class={`chip chip-${card.type}`}>{typeLabel(card.type)}</span>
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
      </div>
    </article>
  );
}

function Panel({ v, a }: { v: CardView; a: OverlayActions }) {
  const shown = v.focus === null ? v.cards : v.cards.filter((c) => c.id === v.focus);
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
        <button type="button" class="icon" aria-label={t("card.close")} onClick={a.close}>
          ×
        </button>
      </header>
      <div class="panel-body">
        {v.signedOut ? (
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
              <a class="link" role="link" tabIndex={0} onClick={a.plans}>
                {t("card.seePlans")}
              </a>
            ) : null}
          </>
        ) : null}
        {shown.map((c) => (
          <SuggestionCard key={c.id} card={c} busy={v.busy} onAccept={(e) => void a.accept(c.id, e)} onDismiss={() => a.dismiss(c.id)} />
        ))}
      </div>
      {v.focus === null && (v.cards.length > 1 || v.canUndo) ? (
        <footer class="panel-foot">
          {v.cards.length > 1 ? (
            <button type="button" class="btn pri" disabled={v.busy} onClick={(e) => void a.acceptAll(e)}>
              {t("card.acceptAll", { n: v.cards.length })}
            </button>
          ) : null}
          {v.canUndo ? (
            <button type="button" class="btn" disabled={v.busy} onClick={(e) => void a.undo(e)}>
              {t("card.undo")}
            </button>
          ) : null}
        </footer>
      ) : null}
    </section>
  );
}

export function Overlay({ v, a }: { v: OverlayView; a: OverlayActions }) {
  const b = v.pill ? badge(v.pill.kind, v.pill.count) : null;
  return (
    <div class={v.dark ? "root dark" : "root"}>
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
