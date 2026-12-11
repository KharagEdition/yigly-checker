"use client";

// ============================================
// FreeTryWidget - the live tool on each tool page (no sign-in, short text)
// ============================================

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Copy, Sparkles } from "lucide-react";
import {
  freeTry,
  FreeTryError,
  FREE_TRY_MAX_CHARS,
  type TryGrammarResult,
  type TryTranslateResult,
  type TryToneResult,
} from "@/lib/free-try";
import type { ToolWidget } from "@/data/tools";
import type { AiCall, FeedbackFeature } from "@/lib/api-types";
import { track } from "@/lib/analytics";
import type { FeedbackTarget } from "@/lib/feedback";
import { FeedbackThumbs } from "@/components/feedback/FeedbackThumbs";
import BetaBadge from "@/components/BetaBadge";
import { useLocale, useT, type MessageKey } from "@/lib/i18n";
import { localNumber } from "@/lib/numbers";
import { failureMessageKey } from "@/lib/ai-retry";

/** Our own text for the errors we know; the server's (English) message otherwise. */
const ERROR_KEYS: Record<string, MessageKey> = {
  FREE_TRY_LIMIT: "try.err.limit",
  FREE_TRY_BUSY: "try.err.busy",
  ERROR: "try.err.generic",
};

/** No answer, or the AI was slow (after the silent repeat); then the codes above; else the server's text. */
function errorKey(error: FreeTryError): MessageKey | undefined {
  return failureMessageKey(error) ?? ERROR_KEYS[error.code];
}

const TIBETAN = /[ༀ-࿿]/;

type Result = { input: string } & (
  | { kind: "grammar"; data: TryGrammarResult & AiCall }
  | { kind: "translate"; data: TryTranslateResult & AiCall }
  | { kind: "tone"; data: TryToneResult & AiCall }
);

const FEATURE: Record<Result["kind"], FeedbackFeature> = { grammar: "grammar", translate: "translation", tone: "tone" };

function textClass(text: string): string {
  return TIBETAN.test(text) ? "font-tibetan text-xl leading-loose" : "text-base leading-relaxed";
}

function CopyButton({ text, feature }: { text: string; feature: FeedbackFeature }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(text);
        track("text_copied", { feature });
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-border bg-surface hover:bg-surface-hover text-foreground-secondary"
    >
      <Copy size={14} />
      {copied ? t("editor.copied") : t("editor.copy")}
    </button>
  );
}

/** "add ་", "remove …" or "old → new"; Tibetan isn't struck through (hard to read). */
function CorrectionChange({ original, replacement }: { original: string; replacement: string }) {
  const t = useT();
  const strike = TIBETAN.test(original) ? "" : "line-through";
  if (!original) {
    return (
      <>
        <span className="text-foreground-tertiary">{t("try.add")}</span>
        <span className={`${textClass(replacement)} text-success font-semibold`}>{replacement}</span>
      </>
    );
  }
  if (!replacement) {
    return (
      <>
        <span className="text-foreground-tertiary">{t("try.remove")}</span>
        <span className={`${textClass(original)} text-error`}>{original}</span>
      </>
    );
  }
  return (
    <>
      <span className={`${textClass(original)} text-error ${strike}`}>{original}</span>
      <span className="text-foreground-tertiary">→</span>
      <span className={`${textClass(replacement)} text-success font-semibold`}>{replacement}</span>
    </>
  );
}

/** What feedback on a free-try result needs (the text, the result, the request id, the languages). */
function feedbackTarget(r: Result, widget: Exclude<ToolWidget, { kind: "none" }>, output: string): FeedbackTarget {
  const base = { feature: FEATURE[r.kind], requestId: r.data.requestId, inputText: r.input, outputText: output };
  if (r.kind === "grammar") return { ...base, language: r.data.language };
  if (widget.kind === "translate") return { ...base, sourceLanguage: widget.source, targetLanguage: widget.target };
  if (widget.kind === "tone") return { ...base, tone: widget.tone };
  return base;
}

/** "old → new" lines: what the visitor saw for a grammar check, for a reviewer. */
function grammarOutput(d: TryGrammarResult): string {
  if (!d.corrections.length) return "(no issues found)";
  return [d.corrected, ...d.corrections.map((c) => `${c.type}: "${c.original}" → "${c.replacement}"`)].join("\n");
}

export default function FreeTryWidget({ widget, slug }: { widget: Exclude<ToolWidget, { kind: "none" }>; slug: string }) {
  const { t, locale } = useLocale();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<FreeTryError | null>(null);

  const actionLabel =
    widget.kind === "grammar" ? t("try.check") : widget.kind === "translate" ? t("editor.translate") : t(widget.actionLabel);

  const run = async () => {
    const input = text.trim();
    if (!input || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      if (widget.kind === "grammar") {
        setResult({ kind: "grammar", input, data: await freeTry.grammar(input) });
      } else if (widget.kind === "translate") {
        setResult({ kind: "translate", input, data: await freeTry.translate(input, widget.source, widget.target) });
      } else {
        setResult({ kind: "tone", input, data: await freeTry.tone(input, widget.tone) });
      }
      track("free_try_used", { tool: slug });
    } catch (e) {
      const err = e instanceof FreeTryError ? e : new FreeTryError("ERROR", "Something went wrong. Please try again.");
      setError(err);
      if (err.code === "FREE_TRY_LIMIT") track("free_try_limit_hit", { tool: slug });
    } finally {
      setBusy(false);
    }
  };

  const limitReached = error?.code === "FREE_TRY_LIMIT" || error?.code === "FREE_TRY_BUSY";
  const errorKeyNow = error ? errorKey(error) : undefined;
  const errorText = errorKeyNow ? t(errorKeyNow) : (error?.message ?? "");
  useEffect(() => {
    if (error) track("error_shown", { code: error.code });
  }, [error]);

  return (
    <div className="bg-surface-elevated border border-border rounded-2xl shadow-lg overflow-hidden">
      <div className="p-5 md:p-6">
        <label htmlFor="free-try-input" className="sr-only">
          {t("try.yourText")}
        </label>
        <textarea
          id="free-try-input"
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, FREE_TRY_MAX_CHARS))}
          placeholder={locale === "en" ? widget.placeholder : t("try.placeholder")}
          rows={4}
          dir="auto"
          className={`w-full resize-none bg-background border border-border rounded-xl p-4 text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:border-primary ${textClass(text)}`}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
          <div className="flex items-center gap-3 text-xs text-foreground-tertiary">
            <span>
              {localNumber(locale, text.length)} / {localNumber(locale, FREE_TRY_MAX_CHARS)}
            </span>
            <button
              type="button"
              onClick={() => setText(widget.sample)}
              className="text-primary font-medium hover:underline"
            >
              {t("try.insertExample")}
            </button>
          </div>
          <div className="flex items-center gap-3">
          {widget.kind !== "grammar" && <BetaBadge />}
          <button
            type="button"
            onClick={run}
            disabled={busy || !text.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-on-primary font-medium hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? (
              <span className="h-4 w-4 border-2 border-on-primary border-t-transparent rounded-full animate-spin" />
            ) : (
              <Sparkles size={16} />
            )}
            {busy ? t("try.working") : actionLabel}
          </button>
          </div>
        </div>
      </div>

      {(result || error) && (
        <div className="border-t border-border bg-surface p-5 md:p-6" aria-live="polite">
          {error && (
            <div>
              <p className="text-sm text-foreground mb-3">{errorText}</p>
              {limitReached && (
                <Link
                  href="/writing"
                  data-cta="sign_in_to_continue"
                  data-cta-location="free_try"
                  className="inline-block px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover"
                >
                  {t("try.signInToContinue")}
                </Link>
              )}
            </div>
          )}

          {result?.kind === "grammar" && (
            <div>
              {result.data.corrections.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-success font-medium">
                    <CheckCircle2 size={18} /> {t("try.noIssues")}
                  </p>
                  <FeedbackThumbs target={feedbackTarget(result, widget, grammarOutput(result.data))} />
                </div>
              ) : (
                <>
                  <p className="text-xs font-semibold uppercase tracking-wide text-foreground-tertiary mb-2">
                    {t("try.corrected")}
                  </p>
                  <p className={`text-foreground mb-4 ${textClass(result.data.corrected)}`}>{result.data.corrected}</p>
                  <ul className="space-y-2 mb-4">
                    {result.data.corrections.map((c, i) => (
                      <li key={i} className="text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-primary-subtle text-primary text-xs font-medium capitalize">
                            {c.type.replace("_", " ")}
                          </span>
                          <CorrectionChange original={c.original} replacement={c.replacement} />
                        </div>
                        {c.explanation && (
                          <p className={`mt-1 text-xs text-foreground-secondary ${textClass(c.explanation)}`}>{c.explanation}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CopyButton text={result.data.corrected} feature="grammar" />
                    <FeedbackThumbs target={feedbackTarget(result, widget, grammarOutput(result.data))} />
                  </div>
                </>
              )}
            </div>
          )}

          {result?.kind === "translate" && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-foreground-tertiary mb-2">{t("login.translation")}</p>
              <p dir="auto" className={`text-foreground mb-4 ${textClass(result.data.translated)}`}>{result.data.translated}</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CopyButton text={result.data.translated} feature="translation" />
                <FeedbackThumbs target={feedbackTarget(result, widget, result.data.translated)} />
              </div>
            </div>
          )}

          {result?.kind === "tone" && (
            <div className="space-y-3">
              {result.data.variations.map((v, i) => (
                <div key={i} className="bg-background border border-border rounded-xl p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-foreground-tertiary mb-2">
                    {t("try.version", { n: i + 1 })}
                  </p>
                  <p className={`text-foreground mb-3 ${textClass(v)}`}>{v}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CopyButton text={v} feature="tone" />
                    <FeedbackThumbs target={feedbackTarget(result, widget, v)} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {result && (
            <p className="text-xs text-foreground-tertiary mt-4">
              {t("try.disclaimer")}{" "}
              <Link href="/writing" className="text-primary hover:underline">
                {t("try.openFullEditor")}
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
