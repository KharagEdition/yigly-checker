// "What went wrong?" (after 👎 or "Wrong suggestion?") and "Report a problem with this check".

import { canSend, commentRequired, type Draft, ISSUE_LABEL, issueChoices, MAX_COMMENT, toggleIssue } from "../lib/feedback";

export function FeedbackForm({
  draft,
  onChange,
  onSend,
  onClose,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  onSend: () => void;
  onClose: () => void;
}) {
  const check = draft.entry === "check";
  return (
    <div className="sheet" role="dialog" aria-label={check ? "Report a problem with this check" : "What went wrong?"}>
      <h2>{check ? "Report a problem with this check" : "What went wrong?"}</h2>
      <div className="chips" role="group" aria-label="Problems">
        {issueChoices(draft.entry).map((i) => (
          <button key={i} type="button" className="chip-btn" aria-pressed={draft.issues.includes(i)} onClick={() => onChange(toggleIssue(draft, i))}>
            {ISSUE_LABEL[i]}
          </button>
        ))}
      </div>
      <label className="field">
        <span>{check ? "What happened?" : "Tell us more (optional)"}</span>
        <textarea
          rows={3}
          maxLength={MAX_COMMENT}
          value={draft.comment}
          placeholder={check ? "Tell us what went wrong" : ""}
          onChange={(e) => onChange({ ...draft, comment: e.target.value, failed: false })}
        />
      </label>
      <label className="field">
        <span>What should it be? (optional)</span>
        <textarea rows={3} value={draft.expected} placeholder="Type the correct text" onChange={(e) => onChange({ ...draft, expected: e.target.value, failed: false })} />
      </label>
      <p className="notice">
        {check
          ? "Your text, every suggestion of this check and what you did with it will be sent to the Yigly team. Don't include private information."
          : "Your text and the result will be sent to the Yigly team so we can improve. Don't include private information."}
      </p>
      {draft.failed && <p className="error">Couldn't send — try again</p>}
      {commentRequired(draft) && !draft.comment.trim() && <p className="hint">Tell us what happened.</p>}
      <div className="row">
        <button type="button" className="btn pri" disabled={!canSend(draft)} onClick={onSend}>
          {draft.sending ? "Sending…" : "Send"}
        </button>
        <button type="button" className="btn" disabled={draft.sending} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
