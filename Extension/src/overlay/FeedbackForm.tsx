// "What went wrong?" (after 👎 or "Wrong suggestion?") and "Report a problem with this check"
// (Desktop components/FeedbackForm.tsx). Key and input events stop at the form, so the page's
// shortcuts (listeners in the bubble phase) do not react to typing here.
//
// This is not isolation (extension security review M2): key and input events are composed, so a
// page listening in the capture phase still sees each key, and could rebuild what is typed here.
// Real isolation needs the form in an extension-origin frame, which means exposing a file to pages
// (plan §18 chose not to). The form's notice already says not to include private information;
// plan §19 records the trade-off.

import { canSend, commentRequired, type Draft, issueChoices, MAX_COMMENT, toggleIssue } from "../core/feedback";
import { t, type MessageKey } from "../i18n";

const stop = (e: Event) => e.stopPropagation();

export function FeedbackForm({ draft, onChange, onSend, onClose }: { draft: Draft; onChange: (d: Draft) => void; onSend: (e: MouseEvent) => void; onClose: () => void }) {
  const check = draft.entry === "check";
  const title = check ? t("fb.report") : t("fb.whatWrong");
  return (
    <div class="sheet" role="group" aria-label={title} onKeyDown={stop} onKeyUp={stop} onKeyPress={stop} onInput={stop} onBeforeInput={stop} onPaste={stop}>
      <h2>{title}</h2>
      <div class="opts" role="group" aria-label={t("fb.problems")}>
        {issueChoices(draft.entry).map((i) => (
          <button key={i} type="button" class="chip-btn" aria-pressed={draft.issues.includes(i)} onClick={() => onChange(toggleIssue(draft, i))}>
            {t(`issue.${i}` as MessageKey)}
          </button>
        ))}
      </div>
      <label class="field">
        <span>{check ? t("fb.whatHappened") : t("fb.tellMore")}</span>
        <textarea
          rows={3}
          maxLength={MAX_COMMENT}
          value={draft.comment}
          placeholder={check ? t("fb.tellPlaceholder") : ""}
          onInput={(e) => onChange({ ...draft, comment: (e.currentTarget as HTMLTextAreaElement).value, failed: false })}
        />
      </label>
      <label class="field">
        <span>{t("fb.expected")}</span>
        <textarea
          rows={3}
          value={draft.expected}
          placeholder={t("fb.expectedPlaceholder")}
          onInput={(e) => onChange({ ...draft, expected: (e.currentTarget as HTMLTextAreaElement).value, failed: false })}
        />
      </label>
      <p class="notice muted">{check ? t("fb.noticeCheck") : t("fb.notice")}</p>
      {draft.failed ? (
        <p class="note" role="alert">
          {t("fb.failed")}
        </p>
      ) : null}
      {commentRequired(draft) && !draft.comment.trim() ? <p class="muted small">{t("fb.needComment")}</p> : null}
      <div class="row">
        <button type="button" class="btn pri" disabled={!canSend(draft)} onClick={onSend}>
          {draft.sending ? t("fb.sending") : t("fb.send")}
        </button>
        <button type="button" class="btn" disabled={draft.sending} onClick={onClose}>
          {t("fb.cancel")}
        </button>
      </div>
    </div>
  );
}
