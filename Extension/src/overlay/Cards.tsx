// The issue cards (a fix, a possible issue) and the focus rule shared by the card and the
// selection popup (SelectionPopup.tsx). Rendered as text by Preact, never as HTML.

import type { Card } from "../core/types";
import { changeKind, isTibetan } from "../core/labels";
import { t, type MessageKey } from "../i18n";
import type { OfferAnswer } from "../dictionary";

/**
 * Keeps focus (and the caret, and any selection) in the field when the overlay is clicked. The
 * feedback form's own text boxes are the exception: they must take focus to be typed in.
 */
export const keepFocus = (e: MouseEvent) => {
  const target = e.target as Element | null;
  if (target?.closest?.("textarea, input, select")) return;
  e.preventDefault();
};

export function typeLabel(type: string): string {
  return t(`type.${type}` as MessageKey);
}

/** The card's dictionary actions (plan §3.4). */
export interface WordActions {
  onAddWord?: (e: MouseEvent) => void;
  onOffer?: (e: MouseEvent, answer: OfferAnswer) => void;
}

/**
 * "Add to dictionary" on a card whose words are one valid entry, or, when the user keeps dismissing
 * that word, the question "You often keep X. Add it to your dictionary?" with Add / Not now / Never.
 */
function DictionaryRow({ card, busy, a }: { card: Card; busy: boolean; a: WordActions }) {
  const word = card.dictWord;
  if (!word || !a.onAddWord) return null;
  const bo = isTibetan(word) ? "bo" : "";
  if (card.offer && a.onOffer) {
    const answer = a.onOffer;
    return (
      <div class="offer" role="group" aria-label={t("dict.offerAria")}>
        <p class={`why ${bo}`}>{t("dict.offer", { word })}</p>
        <div class="row">
          <button type="button" class="btn" disabled={busy} onMouseDown={keepFocus} onClick={(e) => answer(e, "add")}>
            {t("dict.offerAdd")}
          </button>
          <button type="button" class="btn" disabled={busy} onMouseDown={keepFocus} onClick={(e) => answer(e, "not_now")}>
            {t("dict.offerNotNow")}
          </button>
          <button type="button" class="link" disabled={busy} onMouseDown={keepFocus} onClick={(e) => answer(e, "never")}>
            {t("dict.offerNever")}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div class="row">
      <button type="button" class="link add-word" disabled={busy} onMouseDown={keepFocus} onClick={a.onAddWord}>
        {t("dict.add")}
      </button>
    </div>
  );
}

/**
 * A possible issue (a Tibetan rule is unsure), as on the web editor: the words, why, one button per
 * option and "Keep as is". Nothing changes unless the user picks an option.
 */
export function PossibleCard({ card, busy, onPick, onKeep, onWrong, words = {} }: { card: Card; busy: boolean; onPick: (e: MouseEvent, option: string) => void; onKeep: () => void; onWrong?: (e: MouseEvent) => void; words?: WordActions }) {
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
        {onWrong ? (
          <button type="button" class="link right" onMouseDown={keepFocus} onClick={onWrong}>
            {t("fb.wrong")}
          </button>
        ) : null}
      </div>
      <DictionaryRow card={card} busy={busy} a={words} />
    </article>
  );
}

export function SuggestionCard({ card, busy, onAccept, onDismiss, onWrong, words = {} }: { card: Card; busy: boolean; onAccept: (e: MouseEvent) => void; onDismiss: () => void; onWrong?: (e: MouseEvent) => void; words?: WordActions }) {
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
        {onWrong && !card.basic ? (
          // Feedback is about the full check's answer; a basic-check fix never reached the server.
          <button type="button" class="link right" onMouseDown={keepFocus} onClick={onWrong}>
            {t("fb.wrong")}
          </button>
        ) : null}
      </div>
      <DictionaryRow card={card} busy={busy} a={words} />
    </article>
  );
}

