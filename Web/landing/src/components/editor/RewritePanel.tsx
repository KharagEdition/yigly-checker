"use client";

// ============================================
// Rewrite — pick a style and the versions appear; each style's result is kept,
// so switching back does not run (or charge) again.
// ============================================

import React, { useRef, useState } from "react";
import toast from "react-hot-toast";
import { apiClient, ApiError } from "@/lib/api-client";
import type { ToneType } from "@/lib/api-types";
import { countWords } from "@/lib/words";
import { replaceScope, type Scope } from "./doc-text";
import {
  CopyButton,
  ErrorNote,
  isTibetan,
  scopeLimit,
  scopeStillValid,
  ScopeNote,
  Skeleton,
  toApiError,
  type PanelContext,
} from "./common";

const TONES: { value: ToneType; label: string }[] = [
  { value: "formal", label: "Formal" },
  { value: "simple", label: "Simple" },
  { value: "standard", label: "Standard" },
  { value: "shorter", label: "Shorter" },
  { value: "longer", label: "Longer" },
  { value: "academic", label: "Academic" },
  { value: "funny", label: "Funny" },
];

interface Result {
  scope: Scope;
  versions: string[];
}

export function RewritePanel({ ctx }: { ctx: PanelContext }) {
  const { editor, scope, maxChars, planLabel } = ctx;
  const [tone, setTone] = useState<ToneType | null>(null);
  const [loading, setLoading] = useState<ToneType | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const cache = useRef(new Map<string, Result>());
  const limit = scopeLimit(maxChars);
  const tooLong = scope.text.length > limit;

  const key = (t: ToneType) => `${t}\u0000${scope.text}`;
  const result = tone ? cache.current.get(key(tone)) : undefined;

  const pick = async (t: ToneType) => {
    setTone(t);
    setError(null);
    if (!scope.text || tooLong || cache.current.has(key(t)) || loading) return;
    const asked = scope;
    setLoading(t);
    try {
      const res = await apiClient.adjustTone({ text: asked.text, tone: t, language: "auto", variations: 3 });
      ctx.onCharged(countWords(asked.text).billable);
      cache.current.set(`${t}\u0000${asked.text}`, { scope: asked, versions: res.variations ?? [] });
      ctx.onRunFinished();
    } catch (e) {
      setError(toApiError(e));
    } finally {
      setLoading(null);
    }
  };

  const use = (r: Result, version: string) => {
    if (!scopeStillValid(editor, r.scope)) {
      toast.error("Your text changed since this was written. Pick the style again.");
      return;
    }
    replaceScope(editor, r.scope, version);
  };

  return (
    <div>
      <p className="yg-hint">Pick a style. Versions appear straight away; switching back to a style is instant.</p>
      <ScopeNote scope={scope} limit={limit} planLabel={planLabel} verb="rewrites" />
      <div className="yg-chips" role="group" aria-label="Style">
        {TONES.map((t) => (
          <button
            key={t.value}
            type="button"
            className="yg-chip"
            aria-pressed={tone === t.value}
            disabled={!scope.text || tooLong}
            onClick={() => pick(t.value)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <ErrorNote error={error} />
      {loading && loading === tone && (
        <>
          <Skeleton />
          <Skeleton />
        </>
      )}
      {!loading && tone && result && result.versions.length === 0 && <p className="yg-hint">No versions came back. Try another style.</p>}
      {result?.versions.map((v, i) => (
        <div key={i} className="yg-result">
          <p className={isTibetan(v) ? "bo" : undefined}>{v}</p>
          <div className="yg-row">
            <button type="button" className="yg-btn pri" onClick={() => use(result, v)}>
              Replace
            </button>
            <CopyButton text={v} />
          </div>
        </div>
      ))}
      {!tone && <p className="yg-hint">Select a sentence to rewrite just that part.</p>}
    </div>
  );
}
