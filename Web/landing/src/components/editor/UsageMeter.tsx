"use client";

// ============================================
// The top bar's plan meter: "Free · 4,670 words left today" and a bar. Clicking it opens a
// popover with what is left (English words, Tibetan syllables, AI tools) and when it resets.
// Beside it, a short notice while the AI tools are stopped (Free's daily AI words used up, or
// Premium's fair-use pause). Everything comes from GET /v1/user/quota (lib/usage-breakdown.ts).
// ============================================

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { Allowance, Plan, QuotaResponse, WordUsage } from "@/lib/api-types";
import { useLocale } from "@/lib/i18n";
import { allowanceLeftText, allowanceShare, planName, usedShare, wordsLeftText } from "@/lib/plan-display";
import { aiToolsNotice, usageBreakdown } from "@/lib/usage-breakdown";
import { markPaywallTrigger } from "@/lib/analytics";

interface Props {
  plan: Plan;
  quota: QuotaResponse | null;
  usage: WordUsage | null;
  /** Already checked with validAllowance; null while the server sends none. */
  allowance: Allowance | null;
}

export function AiToolsNotice({ usage }: { usage: WordUsage | null }) {
  const { t, locale } = useLocale();
  const notice = aiToolsNotice(usage, t, locale);
  if (!notice) return null;
  return (
    <span className={`yg-ainote ${notice.kind}`} role="status" data-testid="ai-notice">
      <span className="txt" title={notice.text}>
        {notice.text}
      </span>
      {notice.upgrade && (
        <Link href="/#pricing" className="yg-ainote-cta" onClick={() => markPaywallTrigger("limit")}>
          {t("plan.ai.upgrade")}
        </Link>
      )}
    </span>
  );
}

export function UsageMeter({ plan, quota, usage, allowance }: Props) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const popId = useId();

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const share = allowance ? allowanceShare(allowance) : usedShare(usage);
  const breakdown = open ? usageBreakdown(quota, usage, allowance, t, locale) : null;

  return (
    <div className="yg-usage" ref={box}>
      <button
        type="button"
        className="yg-plan"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        aria-haspopup="dialog"
        title={t("plan.usage.open")}
        onClick={() => setOpen((o) => !o)}
      >
        <span>
          {planName(plan, t)}
          <span className="txt" data-testid="plan-left"> · {allowance ? allowanceLeftText(allowance, t, locale) : wordsLeftText(usage, t, locale)}</span>
        </span>
        {(allowance || (usage?.limit !== null && usage)) && (
          <span className={`yg-meter${share > 0.8 ? " low" : ""}`} aria-hidden>
            <i style={{ width: `${Math.round(share * 100)}%` }} />
          </span>
        )}
      </button>
      {breakdown && (
        <div className="yg-pop yg-pop-right yg-usage-pop" id={popId} role="dialog" aria-label={t("plan.usage.title")} data-testid="usage-popover">
          <b className="yg-usage-title">
            {t("plan.usage.title")} · {planName(plan, t)}
          </b>
          <dl className="yg-stats">
            {breakdown.rows.map((r) => (
              <React.Fragment key={r.id}>
                <dt>{r.label}</dt>
                <dd className={r.out ? "out" : undefined}>{r.value}</dd>
              </React.Fragment>
            ))}
          </dl>
          {breakdown.notes.map((n) => (
            <p key={n} className="yg-hint">
              {n}
            </p>
          ))}
          {breakdown.resets.map((r) => (
            <p key={r} className="yg-hint yg-usage-reset">
              {r}
            </p>
          ))}
          {breakdown.canUpgrade && (
            <Link
              className="yg-btn sm pri yg-usage-cta"
              href="/#pricing"
              onClick={() => {
                markPaywallTrigger("menu");
                setOpen(false);
              }}
            >
              {t("plan.usage.seePlans")}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
