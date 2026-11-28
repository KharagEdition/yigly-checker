"use client";

// ============================================
// 👍 / 👎 under an AI result, "Wrong suggestion?" for one grammar suggestion, and
// "Report a problem". docs/design/FEEDBACK-AND-TRACKING.md, Part 1.
//
// 👍 sends at once. 👎 opens "What went wrong?"; Send sends the 👎 with the issues and
// comment, Cancel still sends the bare 👎 — one record per result either way.
// A bare rating never carries the user's text (ratingFields); Send on the form keeps it,
// as the form says.
// ============================================

import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import type { FeedbackRating, ReportedSuggestion } from "@/lib/api-types";
import { track } from "@/lib/analytics";
import { ratingFields, sendFeedback, targetFields, type FeedbackTarget } from "@/lib/feedback";
import { useT } from "@/lib/i18n";
import { FeedbackSheet, type SheetValues } from "./FeedbackSheet";
import "./feedback.css";

/** Ratings sent this visit, by result, so the pair stays filled when a panel re-opens. */
const rated = new Map<string, FeedbackRating>();
/** Results whose pair was already reported as shown (feedback_prompt_shown once per result). */
const prompted = new Set<string>();

export function FeedbackThumbs({ target, className = "" }: { target: FeedbackTarget; className?: string }) {
  const t = useT();
  // One request can give several results (Rewrite's versions), so the text is part of the key.
  const key = `${target.requestId ?? target.feature}:${target.outputText ?? ""}`;
  const [rating, setRating] = useState<FeedbackRating | null>(() => rated.get(key) ?? null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<"thanks" | "error" | null>(null);

  useEffect(() => {
    setRating(rated.get(key) ?? null);
    setNote(null);
    if (!prompted.has(key)) {
      prompted.add(key);
      track("feedback_prompt_shown", { feature: target.feature });
    }
  }, [key, target.feature]);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 2000);
    return () => clearTimeout(timer);
  }, [note]);

  const done = rated.has(key);

  const up = () => {
    if (done || open) return;
    rated.set(key, "up");
    setRating("up");
    setNote("thanks");
    sendFeedback({ ...ratingFields(target), rating: "up" }).catch(() => {
      // Not saved: let the user try again.
      rated.delete(key);
      setRating(null);
      setNote("error");
    });
  };

  const down = () => {
    if (done || open) return;
    setRating("down");
    setOpen(true);
    track("feedback_opened", { feature: target.feature, entry: "thumbs_down" });
  };

  const send = async (v: SheetValues) => {
    await sendFeedback({ ...targetFields(target), rating: "down", issues: v.issues, comment: v.comment, expectedText: v.expectedText });
    rated.set(key, "down");
    setOpen(false);
    setNote("thanks");
  };

  const cancel = () => {
    setOpen(false);
    track("feedback_dismissed", { feature: target.feature });
    // The 👎 itself still counts.
    rated.set(key, "down");
    setNote("thanks");
    sendFeedback({ ...ratingFields(target), rating: "down" }).catch(() => {
      /* the bare 👎 is best effort */
    });
  };

  return (
    <span className={`fb-thumbs ${className}`}>
      <button type="button" aria-label={t("feedback.up")} title={t("feedback.up")} aria-pressed={rating === "up"} disabled={done && rating !== "up"} onClick={up}>
        <ThumbsUp size={15} fill={rating === "up" ? "currentColor" : "none"} aria-hidden />
      </button>
      <button type="button" aria-label={t("feedback.down")} title={t("feedback.down")} aria-pressed={rating === "down"} disabled={done && rating !== "down"} onClick={down}>
        <ThumbsDown size={15} fill={rating === "down" ? "currentColor" : "none"} aria-hidden />
      </button>
      {note && (
        <span className="fb-note" role="status">
          {t(note === "thanks" ? "feedback.thanks" : "feedback.error")}
        </span>
      )}
      {open && <FeedbackSheet mode="rating" feature={target.feature} onSend={send} onCancel={cancel} />}
    </span>
  );
}

/** "Wrong suggestion?" in a grammar suggestion card: the sheet with wrong_correction ticked. */
export function WrongSuggestion({
  target,
  suggestion,
  className = "fb-quiet",
  onSent,
}: {
  target: FeedbackTarget;
  suggestion: { original: string; replacement: string; type: string };
  className?: string;
  /** After the report was sent (the editor counts it as a dismissal of the word). */
  onSent?: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          setOpen(true);
          track("feedback_opened", { feature: "grammar", entry: "suggestion" });
        }}
      >
        {t("feedback.wrongSuggestion")}
      </button>
      {open && (
        <FeedbackSheet
          mode="rating"
          feature="grammar"
          initialIssues={["wrong_correction"]}
          onSend={async (v) => {
            await sendFeedback({
              ...targetFields(target),
              feature: "grammar",
              rating: "down",
              issues: v.issues,
              comment: v.comment,
              expectedText: v.expectedText,
              suggestion: {
                original: suggestion.original.slice(0, 500),
                replacement: suggestion.replacement.slice(0, 500),
                type: suggestion.type.slice(0, 40),
              },
            });
            setOpen(false);
            toast.success(t("feedback.sent"));
            onSent?.();
          }}
          onCancel={() => {
            // Nothing was rated here, so closing sends nothing.
            setOpen(false);
            track("feedback_dismissed", { feature: "grammar" });
          }}
        />
      )}
    </>
  );
}

/**
 * "Report a problem with this check" (1.5): the full report — what happened, what the text
 * should be, the whole text, the document, and every suggestion with what the user did with it.
 */
export function ReportCheck({
  target,
  suggestions,
  className = "fb-quiet",
}: {
  target: FeedbackTarget;
  /** Read when the form is sent, so late accepts/dismisses are included. */
  suggestions: () => ReportedSuggestion[];
  className?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const current = (target.inputText ?? "").trim();
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          setOpen(true);
          track("feedback_opened", { feature: "grammar", entry: "check_report" });
        }}
      >
        {t("feedback.check")}
      </button>
      {open && (
        <FeedbackSheet
          mode="check"
          feature="grammar"
          initialExpected={target.inputText ?? ""}
          onSend={async (v) => {
            await sendFeedback({
              ...targetFields(target),
              feature: "grammar",
              issues: v.issues,
              comment: v.comment,
              // Only worth sending when the user changed something.
              expectedText: v.expectedText.trim() === current ? undefined : v.expectedText,
              suggestions: suggestions(),
            });
            setOpen(false);
            toast.success(t("feedback.sent"));
          }}
          onCancel={() => {
            setOpen(false);
            track("feedback_dismissed", { feature: "grammar" });
          }}
        />
      )}
    </>
  );
}

/** The "Report a problem" form. `currentText` = the text being worked on (offered, off by default). */
export function ReportProblemSheet({ currentText, onClose }: { currentText?: string; onClose: () => void }) {
  const t = useT();
  return (
    <FeedbackSheet
      mode="report"
      feature="general"
      canIncludeText={!!currentText?.trim()}
      onSend={async (v) => {
        await sendFeedback({
          feature: v.feature,
          issues: v.issues,
          comment: v.comment,
          expectedText: v.expectedText,
          inputText: v.includeText ? currentText : undefined,
        });
        onClose();
        toast.success(t("feedback.sent"));
      }}
      onCancel={() => {
        onClose();
        track("feedback_dismissed", { feature: "general" });
      }}
    />
  );
}

/** Opens "Report a problem" (reports feedback_opened). */
export function openReport(): void {
  track("feedback_opened", { feature: "general", entry: "report" });
}

/** A "Report a problem" button with its form. */
export function ReportProblem({ className, currentText }: { className?: string; currentText?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          setOpen(true);
          openReport();
        }}
      >
        {t("feedback.report")}
      </button>
      {open && <ReportProblemSheet currentText={currentText} onClose={() => setOpen(false)} />}
    </>
  );
}
