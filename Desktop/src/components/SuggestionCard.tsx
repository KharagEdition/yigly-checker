// One suggestion: the word before → after, why, Accept / Dismiss, "Wrong suggestion?".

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
  onAccept: () => void;
  onDismiss: () => void;
  onWrong: () => void;
}) {
  const bo = isTibetan(card.word.before + card.word.after) ? " bo" : "";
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
        <button type="button" className="btn pri" disabled={busy} onClick={onAccept}>
          Accept
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onDismiss}>
          Dismiss
        </button>
        <button type="button" className="link right" onClick={onWrong}>
          Wrong suggestion?
        </button>
      </div>
    </article>
  );
}
