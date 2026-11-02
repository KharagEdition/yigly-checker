"use client";

// ============================================
// FeedbackSheet — "What went wrong?" after a thumbs down (or "Wrong suggestion?"), and the
// "Report a problem" form. A small dialog on wide screens, a bottom sheet on phones.
// docs/design/FEEDBACK-AND-TRACKING.md, 1.1–1.4.
// ============================================

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FeedbackFeature, FeedbackIssue } from "@/lib/api-types";
import { track } from "@/lib/analytics";
import { ISSUES_BY_FEATURE, MAX_COMMENT } from "@/lib/feedback";
import { useT, type MessageKey } from "@/lib/i18n";
import "./feedback.css";

export interface SheetValues {
  feature: FeedbackFeature;
  issues: FeedbackIssue[];
  comment: string;
  /** Report a problem: the user ticked "Include the text I'm working on". */
  includeText: boolean;
}

const REPORT_FEATURES: FeedbackFeature[] = ["grammar", "tone", "humanize", "translation", "content", "keyboard", "general"];

export function FeedbackSheet({
  mode,
  feature: initialFeature,
  initialIssues = [],
  canIncludeText = false,
  onSend,
  onCancel,
}: {
  /** "rating" = after 👎 / "Wrong suggestion?"; "report" = Report a problem. */
  mode: "rating" | "report";
  feature: FeedbackFeature;
  initialIssues?: FeedbackIssue[];
  /** Report a problem: offer "Include the text I'm working on". */
  canIncludeText?: boolean;
  /** Sends; throws to keep the sheet open with "Couldn't send". */
  onSend: (values: SheetValues) => Promise<void>;
  /** Closed without sending (Cancel, Escape, a click outside). */
  onCancel: () => void;
}) {
  const t = useT();
  const titleId = useId();
  const [feature, setFeature] = useState<FeedbackFeature>(initialFeature);
  const [issues, setIssues] = useState<FeedbackIssue[]>(initialIssues);
  const [comment, setComment] = useState("");
  const [includeText, setIncludeText] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [mounted, setMounted] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const report = mode === "report";
  const options = report ? ISSUES_BY_FEATURE.general : ISSUES_BY_FEATURE[feature];

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (mounted) first.current?.focus();
  }, [mounted]);

  const cancel = () => {
    if (!sending) onCancel();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const toggle = (i: FeedbackIssue) => setIssues((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]));

  const send = async () => {
    if (sending) return;
    if (report && !comment.trim()) {
      setError("feedback.report.commentRequired");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSend({ feature, issues: issues.filter((i) => options.includes(i)), comment, includeText });
    } catch {
      setError("feedback.error");
      track("error_shown", { code: "FEEDBACK_SEND_FAILED" });
      setSending(false);
    }
  };

  if (!mounted) return null;
  return createPortal(
    <div className="fb-overlay" onMouseDown={(e) => e.target === e.currentTarget && cancel()}>
      <div className="fb-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{t(report ? "feedback.report" : "feedback.title")}</h2>

        {report && (
          <>
            <p className="fb-label">{t("feedback.report.about")}</p>
            <div className="fb-chips" role="radiogroup" aria-label={t("feedback.report.about")}>
              {REPORT_FEATURES.map((f, i) => (
                <button
                  key={f}
                  ref={i === 0 ? first : undefined}
                  type="button"
                  role="radio"
                  className="fb-chip"
                  aria-checked={feature === f}
                  onClick={() => setFeature(f)}
                >
                  {t(`feedback.report.feature.${f}` as MessageKey)}
                </button>
              ))}
            </div>
            <p className="fb-label">{t("feedback.title")}</p>
          </>
        )}

        <div className="fb-chips" role="group" aria-label={t("feedback.issues")}>
          {options.map((i, idx) => (
            <button
              key={i}
              ref={!report && idx === 0 ? first : undefined}
              type="button"
              className="fb-chip"
              aria-pressed={issues.includes(i)}
              onClick={() => toggle(i)}
            >
              {t(`feedback.issue.${i}` as MessageKey)}
            </button>
          ))}
        </div>

        {report && (
          <label className="fb-label" htmlFor={`${titleId}-c`}>
            {t("feedback.report.comment")}
          </label>
        )}
        <textarea
          id={`${titleId}-c`}
          className="fb-textarea"
          style={report ? { marginTop: 0 } : undefined}
          value={comment}
          maxLength={MAX_COMMENT}
          required={report}
          aria-label={report ? undefined : t("feedback.commentPlaceholder")}
          placeholder={t(report ? "feedback.report.commentPlaceholder" : "feedback.commentPlaceholder")}
          onChange={(e) => {
            setComment(e.target.value);
            if (error === "feedback.report.commentRequired") setError(null);
          }}
        />
        <div className="fb-count" aria-hidden>
          {comment.length} / {MAX_COMMENT}
        </div>

        {report && canIncludeText && (
          <label className="fb-check">
            <input type="checkbox" checked={includeText} onChange={(e) => setIncludeText(e.target.checked)} />
            {t("feedback.report.includeText")}
          </label>
        )}

        <p className="fb-notice">{t(report ? "feedback.report.notice" : "feedback.notice")}</p>
        {error && (
          <p className="fb-error" role="alert">
            {t(error)}
          </p>
        )}

        <div className="fb-actions">
          <button type="button" className="fb-btn" onClick={cancel} disabled={sending}>
            {t("feedback.cancel")}
          </button>
          <button type="button" className="fb-btn pri" onClick={send} disabled={sending}>
            {sending ? t("feedback.sending") : t("feedback.send")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
