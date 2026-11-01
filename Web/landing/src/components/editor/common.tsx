"use client";

// ============================================
// Small pieces shared by the editor panels.
// ============================================

import React, { useState } from "react";
import Link from "next/link";
import type { Editor } from "@tiptap/react";
import { ApiError } from "@/lib/api-client";
import { formatNumber, TIBETAN_CHAR } from "@/lib/words";
import type { Scope } from "./doc-text";

export interface PanelContext {
  editor: Editor;
  scope: Scope;
  /** Characters per request for the plan; null = no plan cap. */
  maxChars: number | null;
  isPremium: boolean;
  planLabel: string;
  onCharged: (words: number) => void;
  onRunFinished: () => void;
}

/** The grammar/tone/translate endpoints' own maximum. */
export const ENDPOINT_MAX_CHARS = 5000;

export function scopeLimit(maxChars: number | null, endpointMax = ENDPOINT_MAX_CHARS): number {
  return Math.min(maxChars ?? endpointMax, endpointMax);
}

export function isTibetan(text: string): boolean {
  return TIBETAN_CHAR.test(text);
}

/** "Using your selection · 320 / 500 characters", with a warning when too long. */
export function ScopeNote({ scope, limit, planLabel, verb }: { scope: Scope; limit: number; planLabel: string; verb: string }) {
  const len = scope.text.length;
  if (!len) return <div className="yg-scope">Write or paste some text first.</div>;
  const where = scope.range ? "your selection" : "the whole document";
  if (len > limit) {
    return (
      <div className="yg-scope warn" role="status">
        {planLabel} {verb} up to {formatNumber(limit)} characters at a time; {where} has {formatNumber(len)}.{" "}
        {scope.range ? "Select a shorter part" : "Select a part of your text"}
        {planLabel === "Free" || planLabel === "Starter" ? (
          <>
            {" "}or <Link className="yg-link" href="/#pricing">upgrade</Link>.
          </>
        ) : (
          "."
        )}
      </div>
    );
  }
  return (
    <div className="yg-scope">
      Using {where} · {formatNumber(len)}
      {limit < ENDPOINT_MAX_CHARS ? ` / ${formatNumber(limit)}` : ""} characters
    </div>
  );
}

/** A failed request, in plain words, with the way forward. */
export function ErrorNote({ error }: { error: ApiError | null }) {
  if (!error) return null;
  const upgrade = ["WORD_LIMIT_REACHED", "TOKEN_QUOTA_EXCEEDED", "TEXT_TOO_LONG_FOR_PLAN", "PREMIUM_REQUIRED"].includes(error.code);
  return (
    <div className="yg-error" role="alert">
      {error.message}
      {upgrade && (
        <>
          {" "}
          <Link className="yg-link" href="/#pricing">
            See plans
          </Link>
        </>
      )}
    </div>
  );
}

export function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError("Something went wrong. Please try again.", "ERROR", 0);
}

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="yg-btn"
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export function Skeleton({ lines = 2 }: { lines?: number }) {
  return (
    <div className="yg-result" aria-busy="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="yg-skel" style={{ width: i === lines - 1 ? "65%" : "100%" }} />
      ))}
    </div>
  );
}

/** True if the scope's text is still what it was when the result was made. */
export function scopeStillValid(editor: Editor, scope: Scope): boolean {
  if (scope.range) {
    const { from, to } = scope.range;
    if (to > editor.state.doc.content.size) return false;
    return editor.state.doc.textBetween(from, to, "\n\n").trim() === scope.text;
  }
  return editor.getText({ blockSeparator: "\n\n" }).trim() === scope.text;
}
