import { useEffect, useState } from "react";
import type { RevealedText } from "../../../shared/analytics-contract";
import { useAuth } from "../auth/AuthContext";
import { formatDay } from "../lib/format";
import { REASON_MAX, segmentText, validateReason } from "../lib/users";
import { ErrorBox } from "./Section";

const TIBETAN = /[ༀ-࿿]/;

/**
 * "View text": owner/admin give a reason, the backend logs the read (safety.text_access_log and
 * audit_log) and returns the decrypted text. The text lives only in this component's state: not in
 * the query cache, not in the URL, gone when the dialog closes.
 */
export function RevealText({ uid, requestId, onClose }: { uid: string; requestId: string; onClose: () => void }) {
  const { provider } = useAuth();
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [text, setText] = useState<RevealedText | null>(null);
  const problem = validateReason(reason);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (problem || busy) return;
    setBusy(true);
    setError(null);
    try {
      setText((await provider.revealText(uid, requestId, reason.trim())).data);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="reveal-h">
        <h2 id="reveal-h">User's text</h2>
        {!text ? (
          <form onSubmit={submit} noValidate>
            <p className="muted">
              This text is private. Your name, the time and your reason are written to the access log, and the owner can see every read.
            </p>
            <label className="field">
              Why do you need to read it?
              <textarea autoFocus rows={3} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)}
                onBlur={() => setTouched(true)} aria-invalid={touched && !!problem} aria-describedby="reveal-why" />
            </label>
            {touched && problem && <p id="reveal-why" className="hint" role="alert">{problem}</p>}
            {error != null && <ErrorBox error={error} />}
            <div className="actions">
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Logging and opening…" : "Log and read text"}
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="hint">
              Request {text.requestId} · {formatDay(text.ts)} · read logged as {text.accessLogId}
            </p>
            <p className={`revealed${TIBETAN.test(text.input) ? " bo" : ""}`}>
              {segmentText(text.input, text.fixes).map((s, i) =>
                s.kind === "plain" ? (
                  <span key={i}>{s.text}</span>
                ) : (
                  <span key={i} className="fix" title={`${s.fix.source === "rules" ? `Rule ${s.fix.ruleId ?? ""}` : "AI"} fix`}>
                    <del>{s.text}</del>
                    <ins>{s.fix.replacement}</ins>
                    <sup>{s.fix.source === "rules" ? "R" : "AI"}</sup>
                  </span>
                ),
              )}
            </p>
            <p className="hint">Red: what the user wrote. Green: the suggested fix. R = rule, AI = model.</p>
            {text.output && (
              <>
                <h3>Output</h3>
                <p className={`revealed${TIBETAN.test(text.output) ? " bo" : ""}`}>{text.output}</p>
              </>
            )}
            <div className="actions">
              <button className="btn btn-primary" onClick={onClose} autoFocus>
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
