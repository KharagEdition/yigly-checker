"use client";

// ============================================
// Rewrite — pick a style and the versions appear; each style's result is kept,
// so switching back does not run (or charge) again.
// ============================================

import React, { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { RefreshCw } from "lucide-react";
import { apiClient, ApiError } from "@/lib/api-client";
import type { ToneType } from "@/lib/api-types";
import { useT } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import type { FeedbackTarget } from "@/lib/feedback";
import { FeedbackThumbs } from "@/components/feedback/FeedbackThumbs";
import { countWords } from "@/lib/words";
import { replaceScope, type Scope } from "./doc-text";
import {
  CopyButton,
  ErrorNote,
  ExtrasLeft,
  isExtrasExhausted,
  isTibetan,
  LockedNote,
  scopeLimit,
  scopeStillValid,
  ScopeNote,
  Skeleton,
  toApiError,
  type PanelContext,
} from "./common";
import { TONE_KEY } from "./ReviewPanel";

const TONES: ToneType[] = ["formal", "simple", "standard", "friendly", "shorter", "longer", "academic", "funny"];

interface Result {
  scope: Scope;
  versions: string[];
  /** The request that made them, for feedback. */
  call: Pick<FeedbackTarget, "requestId" | "model" | "provider" | "language">;
}

/** A tone picked elsewhere (Review's "Try a tone"); the nonce makes the same tone run again. */
export interface ToneRequest {
  tone: ToneType;
  nonce: number;
}

export function RewritePanel({
  ctx,
  request,
  onRequestHandled,
}: {
  ctx: PanelContext;
  request: ToneRequest | null;
  /** Clears the request so reopening the tab doesn't run it again. */
  onRequestHandled: () => void;
}) {
  const t = useT();
  const { editor, scope, maxChars, planLabel, isPremium, extras } = ctx;
  // Simple is selected to start with; nothing runs until a style is clicked.
  const [tone, setTone] = useState<ToneType>(ctx.prefs.rewriteStyle ?? "simple");
  const [loading, setLoading] = useState<ToneType | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const cache = useRef(new Map<string, Result>());
  const limit = scopeLimit(maxChars);
  const tooLong = scope.text.length > limit;
  const locked = !!extras?.isExceeded;

  const key = (tn: ToneType) => `${tn}\u0000${scope.text}`;
  const result = cache.current.get(key(tone));

  /** Run a style. Results are kept per style; `again` asks for 3 new versions of the same style. */
  const pick = async (next: ToneType, again = false) => {
    setTone(next);
    setError(null);
    if (locked || !scope.text || tooLong || loading) return;
    if (!again && cache.current.has(key(next))) return;
    const asked = scope;
    setLoading(next);
    try {
      const res = await apiClient.adjustTone({ text: asked.text, tone: next, language: "auto", variations: 3, fresh: again });
      ctx.onCharged(countWords(asked.text).billable);
      cache.current.set(`${next}\u0000${asked.text}`, {
        scope: asked,
        versions: res.variations ?? [],
        call: { requestId: res.requestId, model: res.meta?.model, provider: res.meta?.provider, language: res.language },
      });
      ctx.onRunFinished();
    } catch (e) {
      const err = toApiError(e, t("editor.failed"));
      setError(err);
      if (isExtrasExhausted(err)) ctx.onRunFinished();
    } finally {
      setLoading(null);
    }
  };

  // Run the tone chosen from Review once this panel is showing.
  const lastNonce = useRef<number | null>(null);
  useEffect(() => {
    if (request && request.nonce !== lastNonce.current) {
      lastNonce.current = request.nonce;
      onRequestHandled();
      pick(request.tone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per request
  }, [request]);

  const use = (r: Result, version: string) => {
    if (!scopeStillValid(editor, r.scope)) {
      toast.error(t("editor.textChanged"));
      return;
    }
    replaceScope(editor, r.scope, version);
  };

  return (
    <div>
      <p className="yg-hint">{t("editor.rewrite.intro")}</p>
      {locked && extras ? (
        <LockedNote limit={extras.limit} />
      ) : (
        <>
          <ScopeNote scope={scope} limit={limit} planLabel={planLabel} canUpgrade={!isPremium} />
          <ExtrasLeft extras={extras} />
        </>
      )}
      <div className="yg-chips" role="group" aria-label={t("editor.style")}>
        {TONES.map((v) => (
          <button
            key={v}
            type="button"
            className="yg-chip"
            aria-pressed={tone === v}
            disabled={locked || !scope.text || tooLong}
            onClick={() => {
              track("tone_selected", { tone: v });
              pick(v);
            }}
          >
            {t(TONE_KEY[v])}
          </button>
        ))}
      </div>
      {(!isExtrasExhausted(error) || !extras) && <ErrorNote error={error} />}
      {!result && !loading && !locked && scope.text && !tooLong && (
        <p className="yg-hint">{t("editor.rewrite.clickToRun", { tone: t(TONE_KEY[tone]) })}</p>
      )}
      {loading && loading === tone && (
        <>
          <Skeleton />
          <Skeleton />
        </>
      )}
      {!loading && result && result.versions.length === 0 && <p className="yg-hint">{t("editor.rewrite.none")}</p>}
      {!loading && result?.versions.map((v, i) => (
        <div key={i} className="yg-result">
          <p className={isTibetan(v) ? "bo" : undefined}>{v}</p>
          <div className="yg-row">
            <button type="button" className="yg-btn pri" onClick={() => use(result, v)}>
              {t("editor.replace")}
            </button>
            <CopyButton text={v} feature="tone" />
            <span className="yg-spacer" />
            <FeedbackThumbs target={{ feature: "tone", ...result.call, tone, inputText: result.scope.text, outputText: v }} />
          </div>
        </div>
      ))}
      {result && !loading && !locked && (
        <button type="button" className="yg-btn sm" onClick={() => pick(tone, true)}>
          <RefreshCw size={13} aria-hidden /> {t("editor.rewrite.again", { tone: t(TONE_KEY[tone]) })}
        </button>
      )}
      {!locked && <p className="yg-hint" style={{ marginTop: 12 }}>{t("editor.rewrite.selectHint")}</p>}
    </div>
  );
}
