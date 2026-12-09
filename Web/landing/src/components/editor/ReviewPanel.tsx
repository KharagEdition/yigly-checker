"use client";

// ============================================
// Review — suggestions found while the user writes, honest scores, and tones to try.
// ============================================

import React, { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { ToneType } from "@/lib/api-types";
import { useLocale, useT, type MessageKey } from "@/lib/i18n";
import { toneHint } from "@/lib/tone-hint";
import { scoreWriting } from "@/lib/writing-scores";
import { localNumber } from "@/lib/numbers";
import { FeedbackThumbs, ReportCheck, WrongSuggestion } from "@/components/feedback/FeedbackThumbs";
import type { FeedbackTarget } from "@/lib/feedback";
import type { Dictionary, Rejected } from "@/lib/dictionary-store";
import { DICTIONARY_LIMITS, shouldOffer, wordFromSpan } from "../../../../../shared/basic-check/dictionary";
import { ErrorNote, isTibetan, localTime } from "./common";
import { pendingOutputText, type ReviewIssue, type useReview } from "./useReview";

type Review = ReturnType<typeof useReview>;

/** What the line above the cards says after an add: "Added X · Undo", or why X was not added. */
type DictionaryNote = { kind: "added"; word: string; dropped: ReviewIssue[] } | { kind: "refused"; word: string; problem: Rejected["problem"] };
type Filter = "all" | "correctness" | "clarity";

const TYPE_KEY: Record<ReviewIssue["type"], MessageKey> = {
  spelling: "editor.type.spelling",
  grammar: "editor.type.grammar",
  punctuation: "editor.type.punctuation",
  honorific: "editor.type.honorific",
  word_choice: "editor.type.wordChoice",
};

export const TONE_KEY: Record<ToneType, MessageKey> = {
  formal: "editor.tone.formal",
  simple: "editor.tone.simple",
  standard: "editor.tone.standard",
  friendly: "editor.tone.friendly",
  shorter: "editor.tone.shorter",
  longer: "editor.tone.longer",
  academic: "editor.tone.academic",
  funny: "editor.tone.funny",
};

/** "teh → the", "Add …" or "Remove …" (also used by selection assist's Fix cards). */
export function Change({ issue }: { issue: Pick<ReviewIssue, "original" | "suggestion"> }) {
  const t = useT();
  const bo = isTibetan(issue.original + issue.suggestion);
  if (!issue.original) {
    return (
      <p className="yg-diff">
        <span className="yg-card-t" style={{ marginLeft: 0 }}>{t("editor.add")}</span>
        <span className={`yg-ins${bo ? " yg-bo" : ""}`}>{issue.suggestion}</span>
      </p>
    );
  }
  if (!issue.suggestion) {
    return (
      <p className="yg-diff">
        <span className="yg-card-t" style={{ marginLeft: 0 }}>{t("editor.remove")}</span>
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

export function ReviewPanel({
  review,
  docText,
  onTryTone,
  autoOff = false,
  documentId,
  documentTitle,
  dictionary,
}: {
  review: Review;
  docText: string;
  onTryTone: (tone: ToneType) => void;
  /** "Check while I type" is off. */
  autoOff?: boolean;
  /** The saved document being edited, for the full report (1.5). */
  documentId?: string | null;
  documentTitle?: string;
  /** The personal dictionary: "Add to dictionary" on cards, and the offer after repeated Dismiss. */
  dictionary?: Dictionary;
}) {
  const { t, locale } = useLocale();
  const { issues, activeId, setActiveId, status, error, tooLong, checkedAt, aiUnavailable, aiBackAt, lastCheck, accept, acceptAll, dismiss, checkNow, paragraphOf, reportedSuggestions, dropTouching, restore } = review;
  const [filter, setFilter] = useState<Filter>("all");
  const [note, setNote] = useState<DictionaryNote | null>(null);
  // Dismissals are counted per document (its id, never its text); an unsaved draft is one "document".
  const textKey = documentId ? `doc:${documentId}` : "draft";

  /** The word a card would add, or null (not one word, or no dictionary here). */
  const wordOf = (issue: ReviewIssue) => (dictionary ? wordFromSpan(issue.original) : null);

  const addWord = (word: string, viaOffer = false) => {
    if (!dictionary) return;
    const rejected = viaOffer ? dictionary.answerOffer(word, "add") : dictionary.add([word]);
    if (rejected.length) {
      setNote({ kind: "refused", word, problem: rejected[0].problem });
      return;
    }
    setNote({ kind: "added", word, dropped: dropTouching([word]) });
  };

  const undoAdd = () => {
    if (note?.kind !== "added" || !dictionary) return;
    dictionary.remove([note.word]);
    restore(note.dropped);
    setNote(null);
  };

  /** Dismiss and "Wrong suggestion" count towards the offer to add the word; Accept never does. */
  const noteDismissed = (issue: ReviewIssue) => {
    const word = wordOf(issue);
    if (word && dictionary) dictionary.noteDismissal(word, textKey);
  };
  const [, tick] = useState(0);
  const activeRef = useRef<HTMLDivElement | null>(null);

  // Refresh "Checked 2 min ago".
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeId]);

  const scores = useMemo(() => scoreWriting(docText, issues), [docText, issues]);
  const hint = useMemo(() => toneHint(docText), [docText]);
  const counts = {
    all: issues.length,
    correctness: issues.filter((i) => i.kind === "correctness").length,
    clarity: issues.filter((i) => i.kind === "clarity").length,
  };
  const shown = filter === "all" ? issues : issues.filter((i) => i.kind === filter);
  /** What "Accept all" applies: possible issues are left for the user to decide one by one. */
  const sure = shown.filter((i) => !i.possible);

  const since = () => {
    if (!checkedAt) return "";
    const s = Math.round((Date.now() - checkedAt.getTime()) / 1000);
    if (s < 45) return t("editor.checkedNow");
    return t("editor.checkedAgo", { n: Math.round(s / 60) });
  };
  const statusText =
    status === "checking"
      ? t("editor.checking")
      : status === "waiting"
        ? t("editor.waiting")
        : aiUnavailable
          ? aiBackAt && localTime(aiBackAt, locale)
            ? t("editor.fairUseRules", { time: localTime(aiBackAt, locale) })
            : t("editor.aiUnavailable")
          : since() || (autoOff ? t("editor.autoOff") : "");
  const tibetan = isTibetan(docText);
  // Feedback on the check, whatever it found — also "No suggestions", after Accept all, and
  // after Check now when nothing new was sent (then there is no request id).
  // Instant (rules) suggestions are not the AI's output: left out of the feedback (pendingOutputText).
  const pendingText = pendingOutputText(issues);
  const document = { documentId: documentId ?? undefined, documentTitle: documentTitle || undefined };
  const thumbsTarget: FeedbackTarget = { feature: "grammar", inputText: docText, outputText: pendingText, ...lastCheck, ...document };
  const reportTarget: FeedbackTarget = { ...thumbsTarget, inputText: docText };
  const feedbackRow =
    checkedAt && status !== "checking" ? (
      <span className="yg-row fb-row">
        <FeedbackThumbs target={thumbsTarget} />
        <ReportCheck className="yg-link" target={reportTarget} suggestions={reportedSuggestions} />
      </span>
    ) : null;

  return (
    <div>
      <div className="yg-scores" aria-label={t("editor.scores")}>
        <div className="yg-score" title={t("editor.correctness.help")}>
          <b>{scores.correctness === null ? "—" : localNumber(locale, scores.correctness)}</b>
          <span>{t("editor.correctness")}</span>
        </div>
        <div className="yg-score" title={t("editor.clarity.help")}>
          <b>{scores.clarity === null ? "—" : localNumber(locale, scores.clarity)}</b>
          <span>{t("editor.clarity")}</span>
        </div>
      </div>
      <p className="yg-read">
        {scores.note
          ? t(tibetan ? "editor.scores.shortBo" : "editor.scores.short")
          : scores.readability && (
              <>
                {t("editor.readability")}: <strong>{t(`editor.read.${scores.readability.level}` as MessageKey)}</strong> ·{" "}
                {t(scores.readability.kind === "flesch" ? "editor.read.flesch" : "editor.read.syllables", { n: scores.readability.value })}
              </>
            )}
      </p>

      <div className="yg-bar">
        <span aria-live="polite">{statusText}</span>
        <button type="button" className="yg-btn sm" onClick={checkNow} disabled={status === "checking" || !docText.trim()}>
          <RefreshCw size={13} aria-hidden className={status === "checking" ? "yg-spin" : undefined} />
          {t("editor.checkNow")}
        </button>
      </div>

      <ErrorNote error={error} />
      {tooLong > 0 && <p className="yg-scope warn">{t("editor.paragraphTooLong", { n: localNumber(locale, tooLong) })}</p>}
      {note && (
        <p className={`yg-scope${note.kind === "refused" ? " warn" : ""}`} role="status">
          {note.kind === "added" ? (
            <>
              {t("dictionary.added", { word: note.word })} ·{" "}
              <button type="button" className="yg-link" onClick={undoAdd}>
                {t("dictionary.undo")}
              </button>
            </>
          ) : (
            t("dictionary.notAdded", { word: note.word, problem: t(`dictionary.problem.${note.problem}` as MessageKey, { max: localNumber(locale, dictionary?.limit ?? DICTIONARY_LIMITS.defaultMaxWords) }) })
          )}
        </p>
      )}

      {issues.length === 0 ? (
        <div className="yg-good">
          {docText.trim() ? (
            checkedAt ? (
              <>
                <b>{t("editor.noSuggestions")}</b>
                {t("editor.keepWriting")}
                {feedbackRow && <div style={{ marginTop: 8 }}>{feedbackRow}</div>}
              </>
            ) : (
              t("editor.suggestionsAppear")
            )
          ) : (
            t("editor.startWriting")
          )}
        </div>
      ) : (
        <>
          <div className="yg-chips" role="group" aria-label={t("editor.filter")}>
            {(["all", "correctness", "clarity"] as Filter[]).map((f) => (
              <button key={f} type="button" className="yg-chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {t(f === "all" ? "editor.all" : f === "correctness" ? "editor.correctness" : "editor.clarity")} <span className="n">{localNumber(locale, counts[f])}</span>
              </button>
            ))}
          </div>
          <div className="yg-bar">
            <span className="yg-row">
              {t("editor.suggestionCount", { n: shown.length })}
              {feedbackRow}
            </span>
            {sure.length > 1 && (
              <button type="button" className="yg-btn sm pri" onClick={() => acceptAll(sure.map((i) => i.id))}>
                {t("editor.acceptAll", { n: sure.length })}
              </button>
            )}
          </div>
          {shown.map((issue) => {
            const open = issue.id === activeId;
            const word = wordOf(issue);
            const offer = !!word && !!dictionary && shouldOffer(dictionary.offers, word);
            const title = !issue.original
              ? t("editor.addQuoted", { text: issue.suggestion })
              : issue.original.length > 40
                ? `${issue.original.slice(0, 40)}…`
                : issue.original;
            return (
              <div key={issue.id} ref={open ? activeRef : undefined} className={`yg-card${open ? " open" : ""}`}>
                <button type="button" className="yg-card-h" aria-expanded={open} onClick={() => setActiveId(open ? null : issue.id)}>
                  <span className={`yg-dot${issue.kind === "clarity" ? " clarity" : ""}`} aria-hidden />
                  <span className={`yg-card-w${isTibetan(issue.original) ? " yg-bo" : ""}`}>{title}</span>
                  <span className="yg-card-t">{issue.possible ? t("editor.possible") : t(TYPE_KEY[issue.type] ?? "editor.type.grammar")}</span>
                </button>
                {open && (
                  <div className="yg-card-x">
                    {!issue.possible && <Change issue={issue} />}
                    {issue.explanation && <p className="yg-why">{issue.explanation}</p>}
                    {offer && word && dictionary && (
                      <div className="yg-offer" role="group" aria-label={t("dictionary.add")}>
                        <p className="yg-why">{t("dictionary.offer", { word })}</p>
                        <div className="yg-row">
                          <button type="button" className="yg-btn sm pri" onClick={() => addWord(word, true)}>
                            {t("dictionary.offer.add")}
                          </button>
                          <button type="button" className="yg-btn sm" onClick={() => dictionary.answerOffer(word, "not_now")}>
                            {t("dictionary.offer.notNow")}
                          </button>
                          <button type="button" className="yg-btn sm" onClick={() => dictionary.answerOffer(word, "never")}>
                            {t("dictionary.offer.never")}
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="yg-row">
                      {issue.possible ? (
                        // A rule is unsure: one button per option; the text changes only if the user picks one.
                        (issue.options ?? []).map((option) => (
                          <button key={option} type="button" className={`yg-btn${isTibetan(option) ? " yg-bo" : ""}`} onClick={() => accept(issue.id, option)}>
                            {option}
                          </button>
                        ))
                      ) : (
                        <button type="button" className="yg-btn pri" onClick={() => accept(issue.id)}>
                          {t("editor.accept")}
                        </button>
                      )}
                      <button
                        type="button"
                        className="yg-btn"
                        onClick={() => {
                          noteDismissed(issue);
                          dismiss(issue.id);
                        }}
                      >
                        {issue.possible ? t("editor.keep") : t("editor.dismiss")}
                      </button>
                      {word && !offer && (
                        <button type="button" className="yg-btn" onClick={() => addWord(word)}>
                          {t("dictionary.add")}
                        </button>
                      )}
                      <span className="yg-spacer" />
                      <WrongSuggestion
                        className="yg-link"
                        target={{ feature: "grammar", ...issue.check, inputText: paragraphOf(issue.id) }}
                        suggestion={{ original: issue.original, replacement: issue.suggestion, type: issue.type }}
                        onSent={() => noteDismissed(issue)}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {docText.trim().length > 20 && (
        <div className="yg-tonehint">
          <p className="yg-label" style={{ marginTop: 0 }}>
            {t("editor.tryTone")}
          </p>
          {hint.guess && (
            <p className="yg-hint" title={t("editor.toneGuess.help")}>
              {t("editor.toneGuess", { tone: t(`editor.guess.${hint.guess}` as MessageKey) })}
            </p>
          )}
          <div className="yg-chips" style={{ marginBottom: 0 }}>
            {hint.suggestions.map((tone) => (
              <button key={tone} type="button" className="yg-chip" onClick={() => onTryTone(tone)}>
                {t(TONE_KEY[tone])} →
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="yg-hint" style={{ marginTop: 16 }}>
        {t("editor.scores.footer")}
      </p>
    </div>
  );
}
