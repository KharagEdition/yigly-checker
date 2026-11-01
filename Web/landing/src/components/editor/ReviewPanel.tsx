"use client";

// ============================================
// Review — suggestions found while the user writes, plus honest scores.
// ============================================

import React, { useEffect, useMemo, useRef, useState } from "react";
import { scoreWriting } from "@/lib/writing-scores";
import { formatNumber } from "@/lib/words";
import { ErrorNote, isTibetan } from "./common";
import type { ReviewIssue, useReview } from "./useReview";

type Review = ReturnType<typeof useReview>;
type Filter = "all" | "correctness" | "clarity";

const TYPE_LABEL: Record<ReviewIssue["type"], string> = {
  spelling: "Spelling",
  grammar: "Grammar",
  punctuation: "Punctuation",
  honorific: "Honorific",
  word_choice: "Word choice",
};

function since(date: Date | null): string {
  if (!date) return "";
  const s = Math.round((Date.now() - date.getTime()) / 1000);
  if (s < 45) return "Checked just now";
  const m = Math.round(s / 60);
  return m < 60 ? `Checked ${m} min ago` : `Checked at ${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
}

function Change({ issue }: { issue: ReviewIssue }) {
  const bo = isTibetan(issue.original + issue.suggestion);
  if (!issue.original) {
    return (
      <p className="yg-diff">
        <span className="yg-card-t" style={{ marginLeft: 0 }}>Add</span>
        <span className={`yg-ins${bo ? " yg-bo" : ""}`}>{issue.suggestion}</span>
      </p>
    );
  }
  if (!issue.suggestion) {
    return (
      <p className="yg-diff">
        <span className="yg-card-t" style={{ marginLeft: 0 }}>Remove</span>
        <span className={`yg-del${bo ? " bo yg-bo" : ""}`}>{issue.original}</span>
      </p>
    );
  }
  return (
    <p className="yg-diff">
      <span className={`yg-del${bo ? " bo yg-bo" : ""}`}>{issue.original}</span>
      <span aria-hidden>→</span>
      <span className={`yg-ins${bo ? " yg-bo" : ""}`}>{issue.suggestion}</span>
    </p>
  );
}

function cardTitle(issue: ReviewIssue): string {
  if (!issue.original) return `Add “${issue.suggestion}”`;
  return issue.original.length > 40 ? `${issue.original.slice(0, 40)}…` : issue.original;
}

export function ReviewPanel({ review, docText }: { review: Review; docText: string }) {
  const { issues, activeId, setActiveId, status, error, tooLong, checkedAt, accept, acceptAll, dismiss, checkNow } = review;
  const [filter, setFilter] = useState<Filter>("all");
  const [, tick] = useState(0);
  const activeRef = useRef<HTMLDivElement | null>(null);

  // Refresh "Checked 2 min ago".
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeId]);

  const scores = useMemo(() => scoreWriting(docText, issues), [docText, issues]);
  const counts = {
    all: issues.length,
    correctness: issues.filter((i) => i.kind === "correctness").length,
    clarity: issues.filter((i) => i.kind === "clarity").length,
  };
  const shown = filter === "all" ? issues : issues.filter((i) => i.kind === filter);

  const statusText =
    status === "checking"
      ? "Checking…"
      : status === "waiting"
        ? "Checks when you finish a sentence"
        : since(checkedAt);

  return (
    <div>
      <div className="yg-scores" aria-label="Writing scores">
        <div className="yg-score" title="Based on spelling, grammar, punctuation and honorific issues found per 100 words.">
          <b>{scores.correctness ?? "—"}</b>
          <span>Correctness</span>
        </div>
        <div className="yg-score" title="Based on word-choice suggestions and how many sentences are very long.">
          <b>{scores.clarity ?? "—"}</b>
          <span>Clarity</span>
        </div>
      </div>
      <p className="yg-read">
        {scores.note ??
          (scores.readability ? (
            <>
              Readability: <strong>{scores.readability.label}</strong> · {scores.readability.detail}
            </>
          ) : null)}
      </p>

      <div className="yg-bar">
        <span aria-live="polite">{statusText}</span>
        <button type="button" className="yg-link" onClick={checkNow} disabled={status === "checking" || !docText.trim()}>
          Check now
        </button>
      </div>

      <ErrorNote error={error} />
      {tooLong > 0 && (
        <p className="yg-scope warn">
          {tooLong === 1 ? "One paragraph is" : `${formatNumber(tooLong)} paragraphs are`} longer than your plan checks at once.
          Split it into shorter paragraphs to check it.
        </p>
      )}

      {issues.length === 0 ? (
        <div className="yg-good">
          {docText.trim() ? (
            checkedAt ? (
              <>
                <b>No suggestions</b>Keep writing — new sentences are checked as you go.
              </>
            ) : (
              <>Suggestions will appear here as you write.</>
            )
          ) : (
            <>Start writing, or paste your text. Mistakes are underlined as you go.</>
          )}
        </div>
      ) : (
        <>
          <div className="yg-chips" role="group" aria-label="Filter suggestions">
            {(["all", "correctness", "clarity"] as Filter[]).map((f) => (
              <button key={f} type="button" className="yg-chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : f === "correctness" ? "Correctness" : "Clarity"} <span className="n">{counts[f]}</span>
              </button>
            ))}
          </div>
          {shown.length > 1 && (
            <div className="yg-bar">
              <span>
                {shown.length} suggestion{shown.length === 1 ? "" : "s"}
              </span>
              <button type="button" className="yg-link" onClick={() => acceptAll(shown.map((i) => i.id))}>
                Accept all {shown.length}
              </button>
            </div>
          )}
          {shown.map((issue) => {
            const open = issue.id === activeId;
            return (
              <div key={issue.id} ref={open ? activeRef : undefined} className={`yg-card${open ? " open" : ""}`}>
                <button
                  type="button"
                  className="yg-card-h"
                  aria-expanded={open}
                  onClick={() => setActiveId(open ? null : issue.id)}
                >
                  <span className={`yg-dot${issue.kind === "clarity" ? " clarity" : ""}`} aria-hidden />
                  <span className={`yg-card-w${isTibetan(issue.original) ? " yg-bo" : ""}`}>{cardTitle(issue)}</span>
                  <span className="yg-card-t">{TYPE_LABEL[issue.type] ?? "Grammar"}</span>
                </button>
                {open && (
                  <div className="yg-card-x">
                    <Change issue={issue} />
                    {issue.explanation && <p className="yg-why">{issue.explanation}</p>}
                    <div className="yg-row">
                      <button type="button" className="yg-btn pri" onClick={() => accept(issue.id)}>
                        Accept
                      </button>
                      <button type="button" className="yg-btn" onClick={() => dismiss(issue.id)}>
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
      <p className="yg-hint" style={{ marginTop: 16 }}>
        Scores come from the issues found. They don’t judge your ideas, and AI suggestions can be wrong.
      </p>
    </div>
  );
}
