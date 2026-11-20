// One suggestion: the word before → after, why, Accept / Dismiss, "Wrong suggestion?".
// A possible issue (a Tibetan rule is unsure) shows the words, why, one button per option and
// "Keep as is": the text changes only if the user picks an option (as on the website).

import { changeKind, isTibetan, TYPE_LABEL } from "../lib/labels";
import type { Card } from "../lib/types";

export function SuggestionCard({
  card,
  busy,
  onAccept,
  onDismiss,
  onWrong,
}: {
  card: Card;
  busy: boolean;
  /** `choice`: the option picked on a possible issue. */
  onAccept: (choice?: string) => void;
  onDismiss: () => void;
  /** "Wrong suggestion?" (left out where there is no feedback form: the selection popup). */
  onWrong?: () => void;
}) {
  const bo = isTibetan(card.word.before + card.word.after) ? " bo" : "";
  if (card.options) {
    return (
      <article className="card possible" aria-label="Possible issue">
        <header className="card-head">
          <span className="chip chip-possible">Possible issue</span>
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
      </article>
    );
  }
  const kind = changeKind(card);
  return (
    <article className="card" aria-label={`${TYPE_LABEL[card.type]} suggestion`}>
      <header className="card-head">
        <span className={`chip chip-${card.type}`}>{TYPE_LABEL[card.type]}</span>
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
    </article>
  );
}
