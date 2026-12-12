"use client";

// ============================================
// Small pieces shared by the editor panels.
// ============================================

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { ApiError } from "@/lib/api-client";
import { failureMessageKey } from "@/lib/ai-retry";
import type { ProfilePreferences, WordUsage } from "@/lib/api-types";
import { useLocale, useT, type Locale } from "@/lib/i18n";
import { TIBETAN_CHAR } from "@/lib/words";
import { localDigits, localNumber } from "@/lib/numbers";
import { editorMessages } from "@/lib/i18n/messages/editor";
import { markPaywallTrigger, track } from "@/lib/analytics";
import type { FeedbackFeature } from "@/lib/api-types";
import type { Scope } from "./doc-text";

export interface PanelContext {
  editor: Editor;
  scope: Scope;
  /** Characters per request for the plan; null = no plan cap. */
  maxChars: number | null;
  isPremium: boolean;
  /** "Free", "Starter" or "Premium" in the interface language. */
  planLabel: string;
  /** Free plan's shared allowance for Rewrite, Translate and Write (absent on other plans). */
  extras: WordUsage["extras"];
  onCharged: (words: number) => void;
  onRunFinished: () => void;
  /** The user's writing preferences (from the profile, shared across devices). */
  prefs: ProfilePreferences;
  savePrefs: (p: Partial<ProfilePreferences>) => void;
}

/** The tone (Rewrite) and translate endpoints' own maximum (backend tone.schema / translation.schema). */
export const ENDPOINT_MAX_CHARS = 3000;

export function scopeLimit(maxChars: number | null, endpointMax = ENDPOINT_MAX_CHARS): number {
  return Math.min(maxChars ?? endpointMax, endpointMax);
}

export function isTibetan(text: string): boolean {
  return TIBETAN_CHAR.test(text);
}

/** "Using your selection · 320 / 500 characters", with a warning when too long. */
export function ScopeNote({ scope, limit, planLabel, canUpgrade }: { scope: Scope; limit: number; planLabel: string; canUpgrade: boolean }) {
  const { t, locale } = useLocale();
  const len = scope.text.length;
  if (!len) return <div className="yg-scope">{t("editor.scope.empty")}</div>;
  const where = scope.range ? t("editor.scope.selection") : t("editor.scope.document");
  if (len > limit) {
    return (
      <div className="yg-scope warn" role="status">
        {t("editor.scope.tooLong", { plan: planLabel, limit: localNumber(locale, limit), where, length: localNumber(locale, len) })}{" "}
        {scope.range ? t("editor.scope.selectShorter") : t("editor.scope.selectPart")}
        {canUpgrade && (
          <>
            {" "}
            <Link className="yg-link" href="/#pricing" onClick={() => markPaywallTrigger("limit")}>
              {t("editor.upgrade")}
            </Link>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="yg-scope">
      {t("editor.scope.using", { where, length: localNumber(locale, len) })}
      {limit < ENDPOINT_MAX_CHARS ? ` / ${localNumber(locale, limit)}` : ""} {t("editor.scope.characters")}
    </div>
  );
}

const UPGRADE_CODES = ["WORD_LIMIT_REACHED", "TOKEN_QUOTA_EXCEEDED", "TEXT_TOO_LONG_FOR_PLAN", "PREMIUM_REQUIRED"];

/**
 * Premium's fair-use pause (WORD_LIMIT_REACHED with `details.scope = "fair-use"`): AI is back at
 * `details.resetAt`. The user is already on the top plan, so no upgrade link.
 */
export function isFairUsePause(error: ApiError | null): boolean {
  return !!error && error.code === "WORD_LIMIT_REACHED" && error.details?.scope === "fair-use";
}

const DEFAULT_TITLES = new Set([editorMessages.en["editor.untitled"], editorMessages.bo["editor.untitled"]]);

/**
 * A document title to show: the default title ("Untitled document" in any interface language) is
 * shown in the current one. A new document is saved with the default of the language at that moment,
 * so a Tibetan reader would otherwise see "Untitled document".
 */
export function shownTitle(title: string, untitled: string): string {
  return !title.trim() || DEFAULT_TITLES.has(title) ? untitled : title;
}

/**
 * The title field's value: a saved default title in the interface language, anything else as typed.
 * An empty field stays empty, so a user who deletes the title can type a new one.
 */
export function titleFieldValue(title: string, untitled: string): string {
  return title.trim() ? shownTitle(title, untitled) : title;
}

/** "18:40" in the user's own clock, or "" when the time is missing or broken. Tibetan: always 24-hour (no AM/PM), Tibetan digits. */
export function localTime(iso: unknown, locale: Locale = "en"): string {
  if (typeof iso !== "string") return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return locale === "bo"
    ? localDigits(locale, d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }))
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** A failed request, in plain words, with the way forward. */
export function ErrorNote({ error }: { error: ApiError | null }) {
  const { t, locale } = useLocale();
  useEffect(() => {
    if (error) track("error_shown", { code: error.code }, "editor");
  }, [error]);
  if (!error) return null;
  const fairUse = isFairUsePause(error);
  // The server says "in about 2 h 10 min" (it does not know the user's clock); add the local time.
  const backAt = fairUse ? localTime(error.details?.resetAt, locale) : "";
  // No answer, or the AI was slow, even after the silent repeat (lib/ai-retry.ts): our own text.
  const kindKey = failureMessageKey(error);
  return (
    <div className="yg-error" role="alert">
      {kindKey ? t(kindKey) : error.message}
      {backAt && ` (${backAt})`}
      {UPGRADE_CODES.includes(error.code) && !fairUse && (
        <>
          {" "}
          <Link className="yg-link" href="/#pricing" onClick={() => markPaywallTrigger("limit")}>
            {t("editor.seePlans")}
          </Link>
        </>
      )}
    </div>
  );
}

/** True when an error means the Free plan's Rewrite/Translate/Write words are used up. */
export function isExtrasExhausted(error: ApiError | null): boolean {
  return !!error && error.code === "WORD_LIMIT_REACHED" && error.details?.scope === "extras";
}

/** Rewrite, Translate and Write when the Free plan's daily allowance for them is used up. */
export function LockedNote({ limit }: { limit: number }) {
  const { t, locale } = useLocale();
  return (
    <div className="yg-premium" role="status">
      <b className="yg-row" style={{ gap: 6 }}>
        <Lock size={15} aria-hidden /> {t("editor.locked.title")}
      </b>
      <p style={{ margin: "6px 0 10px" }}>{t("editor.locked.body", { limit: localNumber(locale, limit) })}</p>
      <Link className="yg-btn pri" href="/#pricing" onClick={() => markPaywallTrigger("limit")}>
        {t("editor.locked.cta")}
      </Link>
    </div>
  );
}

/** "160 of 200 words left today for Rewrite, Translate and Write" (Free plan only). */
export function ExtrasLeft({ extras }: { extras: PanelContext["extras"] }) {
  const { t, locale } = useLocale();
  if (!extras) return null;
  return <p className="yg-hint">{t("editor.extras.left", { remaining: localNumber(locale, extras.remaining), limit: localNumber(locale, extras.limit) })}</p>;
}

export function toApiError(e: unknown, fallback: string): ApiError {
  return e instanceof ApiError ? e : new ApiError(fallback, "ERROR", 0);
}

export function CopyButton({ text, feature }: { text: string; feature: FeedbackFeature }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="yg-btn"
      onClick={() => {
        navigator.clipboard.writeText(text);
        track("text_copied", { feature });
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? t("editor.copied") : t("editor.copy")}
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
