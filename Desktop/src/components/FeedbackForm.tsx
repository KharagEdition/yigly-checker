// "What went wrong?" (after 👎 or "Wrong suggestion?") and "Report a problem with this check".

import { canSend, commentRequired, type Draft, issueChoices, MAX_COMMENT, toggleIssue } from "../lib/feedback";
import { useT } from "../lib/i18n";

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
  const t = useT();
  const check = draft.entry === "check";
  const title = check ? t("fb.checkTitle") : t("fb.title");
  return (
    <div className="sheet" role="dialog" aria-label={title}>
      <h2>{title}</h2>
      <div className="chips" role="group" aria-label={t("fb.problems")}>
        {issueChoices(draft.entry).map((i) => (
          <button key={i} type="button" className="chip-btn" aria-pressed={draft.issues.includes(i)} onClick={() => onChange(toggleIssue(draft, i))}>
            {t(`fb.issue.${i}`)}
          </button>
        ))}
      </div>
      <label className="field">
        <span>{check ? t("fb.checkComment") : t("fb.comment")}</span>
        <textarea
          rows={3}
          maxLength={MAX_COMMENT}
          value={draft.comment}
          placeholder={check ? t("fb.checkPlaceholder") : ""}
          onChange={(e) => onChange({ ...draft, comment: e.target.value, failed: false })}
        />
      </label>
      <label className="field">
        <span>{t("fb.expected")}</span>
        <textarea rows={3} value={draft.expected} placeholder={t("fb.expectedPlaceholder")} onChange={(e) => onChange({ ...draft, expected: e.target.value, failed: false })} />
      </label>
      <p className="notice">
        {check ? t("fb.checkNotice") : t("fb.notice")}
      </p>
      {draft.failed && <p className="error">{t("fb.failed")}</p>}
      {commentRequired(draft) && !draft.comment.trim() && <p className="hint">{t("fb.commentRequired")}</p>}
      <div className="row">
        <button type="button" className="btn pri" disabled={!canSend(draft)} onClick={onSend}>
          {draft.sending ? t("fb.sending") : t("fb.send")}
        </button>
        <button type="button" className="btn" disabled={draft.sending} onClick={onClose}>
          {t("fb.cancel")}
        </button>
      </div>
    </div>
  );
}
