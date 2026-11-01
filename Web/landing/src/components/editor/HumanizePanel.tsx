"use client";

// ============================================
// Humanize (Premium) — makes stiff or AI-sounding text read naturally, in a chosen voice.
// ============================================

import React, { useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { apiClient, ApiError } from "@/lib/api-client";
import type { HumanizeVoice } from "@/lib/api-types";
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

const VOICES: { value: HumanizeVoice; label: string; hint: string }[] = [
  { value: "natural", label: "Natural", hint: "Warm, everyday" },
  { value: "scholar", label: "Scholar", hint: "Precise, formal" },
  { value: "storyteller", label: "Storyteller", hint: "Vivid, flowing" },
  { value: "concise", label: "Concise", hint: "Short, direct" },
  { value: "custom", label: "My voice", hint: "Learns from your sample" },
];

/** Backend limits for the text and the style sample. */
const HUMANIZE_MAX_CHARS = 3000;
const MIN_SAMPLE = 50;
const MAX_SAMPLE = 1500;
const SAMPLE_KEY = "yigly.voiceSample";

interface Result {
  scope: Scope;
  text: string;
}

function loadSample(): string {
  try {
    return localStorage.getItem(SAMPLE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function HumanizePanel({ ctx }: { ctx: PanelContext }) {
  const { editor, scope, maxChars, planLabel, isPremium } = ctx;
  const [voice, setVoice] = useState<HumanizeVoice>("natural");
  const [sample, setSample] = useState<string>(loadSample);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const cache = useRef(new Map<string, Result>());
  const limit = scopeLimit(maxChars, HUMANIZE_MAX_CHARS);
  const tooLong = scope.text.length > limit;
  const needsSample = voice === "custom" && sample.trim().length < MIN_SAMPLE;

  const key = `${voice}\u0000${voice === "custom" ? sample.trim() : ""}\u0000${scope.text}`;
  const result = cache.current.get(key);

  const run = async () => {
    if (!scope.text || tooLong || needsSample || loading || result) return;
    const asked = scope;
    const askedKey = key;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.humanize({
        text: asked.text,
        voice,
        voiceSample: voice === "custom" ? sample.trim() : undefined,
        language: "auto",
      });
      ctx.onCharged(countWords(asked.text).billable);
      cache.current.set(askedKey, { scope: asked, text: res.humanized ?? "" });
      ctx.onRunFinished();
    } catch (e) {
      setError(toApiError(e));
    } finally {
      setLoading(false);
    }
  };

  if (!isPremium) {
    return (
      <div>
        <p className="yg-hint">Rewrites stiff or AI-sounding text so it reads like you wrote it — in Tibetan or English.</p>
        <div className="yg-premium">
          <b>Premium</b>
          <br />
          Humanize comes with Premium: unlimited words and no limit on text length.{" "}
          <Link className="yg-link" href="/#pricing">
            See plans
          </Link>
        </div>
        <div className="yg-chips" aria-hidden>
          {VOICES.map((v) => (
            <span key={v.value} className="yg-chip">
              {v.label}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="yg-hint">Rewrites stiff or AI-sounding text so it reads like you wrote it. Your meaning and facts stay the same.</p>
      <ScopeNote scope={scope} limit={limit} planLabel={planLabel} verb="humanizes" />
      <div className="yg-chips" role="group" aria-label="Voice">
        {VOICES.map((v) => (
          <button key={v.value} type="button" className="yg-chip" aria-pressed={voice === v.value} title={v.hint} onClick={() => setVoice(v.value)}>
            {v.label}
          </button>
        ))}
      </div>
      {voice === "custom" && (
        <div style={{ marginBottom: 12 }}>
          <label className="yg-label" htmlFor="voice-sample">
            A sample of your own writing
          </label>
          <textarea
            id="voice-sample"
            className="yg-textarea"
            rows={5}
            maxLength={MAX_SAMPLE}
            value={sample}
            placeholder="Paste a paragraph you wrote yourself (at least 50 characters)."
            onChange={(e) => {
              setSample(e.target.value);
              try {
                localStorage.setItem(SAMPLE_KEY, e.target.value);
              } catch {
                /* private mode: keep it for this visit only */
              }
            }}
          />
          <p className="yg-hint">
            {sample.trim().length} / {MAX_SAMPLE} · kept on this device
          </p>
        </div>
      )}
      <button type="button" className="yg-btn pri block" disabled={!scope.text || tooLong || needsSample || loading || !!result} onClick={run}>
        {loading ? "Humanizing…" : result ? "Done — see below" : "Humanize"}
      </button>
      <div style={{ height: 12 }} />
      <ErrorNote error={error} />
      {loading && <Skeleton lines={3} />}
      {result && (
        <div className="yg-result">
          <p className={isTibetan(result.text) ? "bo" : undefined}>{result.text}</p>
          <div className="yg-row">
            <button
              type="button"
              className="yg-btn pri"
              onClick={() => {
                if (!scopeStillValid(editor, result.scope)) {
                  toast.error("Your text changed since this was written. Humanize again.");
                  return;
                }
                replaceScope(editor, result.scope, result.text);
              }}
            >
              Replace
            </button>
            <CopyButton text={result.text} />
          </div>
        </div>
      )}
    </div>
  );
}
