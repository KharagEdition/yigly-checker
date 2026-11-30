// One suggestion: the word before → after, why, Accept / Dismiss, "Wrong suggestion?".
// A possible issue (a Tibetan rule is unsure) shows the words, why, one button per option and
// "Keep as is": the text changes only if the user picks an option (as on the website).
// A card on one word also offers "Add to dictionary", and after the user kept the word 3 times
// asks "You often keep X. Add it to your dictionary?" (plan PERSONAL-DICTIONARY-PLAN.md §3.4).

import { changeKind, isTibetan, TYPE_LABEL } from "../lib/labels";
import type { Card, OfferAnswer } from "../lib/types";

export function SuggestionCard({
  card,
  busy,
  onAccept,
  onDismiss,
  onWrong,
  onAddWord,
  onOffer,
}: {
  card: Card;
  busy: boolean;
  /** `choice`: the option picked on a possible issue. */
  onAccept: (choice?: string) => void;
  onDismiss: () => void;
  /** "Wrong suggestion?" (left out where there is no feedback form: the selection popup). */
  onWrong?: () => void;
  /** "Add to dictionary" (left out: no such action). */
  onAddWord?: (word: string) => void;
  /** The answer to "Add it to your dictionary?". */
  onOffer?: (word: string, answer: OfferAnswer) => void;
}) {
  const bo = isTibetan(card.word.before + card.word.after) ? " bo" : "";
  const dictionary = <DictionaryAction card={card} busy={busy} onAddWord={onAddWord} onOffer={onOffer} />;
  if (card.options) {
    return (
      <article className="card possible" aria-label="Possible issue">
        <header className="card-head">
          <span className="chip chip-possible">Possible issue</span>
          <BasicBadge card={card} />
        </header>
        <p className="diff">
          <span className={`flag${bo}`}>{card.original}</span>
        </p>
        {card.explanation && <p className={`why${bo}`}>{card.explanation}</p>}
        <div className="row">
          {card.options.map((option) => (
            <button key={option} type="button" className={`btn${isTibetan(option) ? " bo" : ""}`} disabled={busy} onClick={() => onAccept(option)}>
              {option}
            </button>
          ))}
          <button type="button" className="btn" disabled={busy} onClick={onDismiss}>
            Keep as is
          </button>
          {onWrong && (
            <button type="button" className="link right" onClick={onWrong}>
              Wrong suggestion?
            </button>
          )}
        </div>
        {dictionary}
      </article>
    );
  }
  const kind = changeKind(card);
  return (
    <article className="card" aria-label={`${TYPE_LABEL[card.type]} suggestion`}>
      <header className="card-head">
        <span className={`chip chip-${card.type}`}>{TYPE_LABEL[card.type]}</span>
        <BasicBadge card={card} />
      </header>
      <p className="diff">
        {kind === "add" ? (
          <>
            <span className="muted">Add</span> <ins className={bo}>{card.replacement}</ins>
          </>
        ) : kind === "remove" ? (
          <>
            <span className="muted">Remove</span> <del className={bo}>{card.word.before}</del>
          </>
        ) : (
          <>
            <del className={bo}>{card.word.before}</del>
            <span aria-hidden> → </span>
            <ins className={bo}>{card.word.after}</ins>
          </>
        )}
      </p>
      {card.explanation && <p className={`why${bo}`}>{card.explanation}</p>}
      <div className="row">
        <button type="button" className="btn pri" disabled={busy} onClick={() => onAccept()}>
          Accept
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onDismiss}>
          Dismiss
        </button>
        {onWrong && (
          <button type="button" className="link right" onClick={onWrong}>
            Wrong suggestion?
          </button>
        )}
      </div>
      {dictionary}
    </article>
  );
}

/**
 * "Basic check" on a fix the instant rules found on this device (no AI), as the extension shows it:
 * without it the rule fixes look exactly like the AI's, and the AI answer replaces them a few seconds
 * later, so the user cannot tell the instant check ran.
 */
function BasicBadge({ card }: { card: Card }) {
  if (!card.basic) return null;
  return (
    <span className="chip chip-basic" title="Found on this device without AI. The AI check follows when you pause.">
      Basic check
    </span>
  );
}

/** "Add to dictionary", or the question once the user has kept the word 3 times. */
function DictionaryAction({
  card,
  busy,
  onAddWord,
  onOffer,
}: {
  card: Card;
  busy: boolean;
  onAddWord?: (word: string) => void;
  onOffer?: (word: string, answer: OfferAnswer) => void;
}) {
  const word = card.dictionaryWord;
  if (!word || !onAddWord) return null;
  const bo = isTibetan(word) ? "bo" : undefined;
  if (card.offerAdd && onOffer) {
    return (
      <div className="offer" role="group" aria-label="Add to your dictionary?">
        <p>
          You often keep <b className={bo}>{word}</b>. Add it to your dictionary?
        </p>
        <div className="row">
          <button type="button" className="btn pri" disabled={busy} onClick={() => onOffer(word, "add")}>
            Add
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => onOffer(word, "not_now")}>
            Not now
          </button>
          <button type="button" className="link" disabled={busy} onClick={() => onOffer(word, "never")}>
            Never for this word
          </button>
        </div>
      </div>
    );
  }
  return (
    <button type="button" className="link dict-add" disabled={busy} aria-label={`Add ${word} to your dictionary`} onClick={() => onAddWord(word)}>
      Add to dictionary
    </button>
  );
}
