"use client";

// ============================================
// Humanize (Premium) — makes stiff or AI-sounding text read naturally, in a chosen voice.
// ============================================

import React, { useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { apiClient, ApiError } from "@/lib/api-client";
import type { HumanizeVoice } from "@/lib/api-types";
import { useT, type MessageKey } from "@/lib/i18n";
import { markPaywallTrigger, track } from "@/lib/analytics";
import type { FeedbackTarget } from "@/lib/feedback";
import { FeedbackThumbs } from "@/components/feedback/FeedbackThumbs";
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

const VOICES: { value: HumanizeVoice; label: MessageKey; hint: MessageKey }[] = [
  { value: "natural", label: "editor.voice.natural", hint: "editor.voice.natural.hint" },
  { value: "scholar", label: "editor.voice.scholar", hint: "editor.voice.scholar.hint" },
  { value: "storyteller", label: "editor.voice.storyteller", hint: "editor.voice.storyteller.hint" },
  { value: "concise", label: "editor.voice.concise", hint: "editor.voice.concise.hint" },
  { value: "custom", label: "editor.voice.custom", hint: "editor.voice.custom.hint" },
];

/** Backend limits for the text and the style sample. */
const HUMANIZE_MAX_CHARS = 3000;
const MIN_SAMPLE = 50;
const MAX_SAMPLE = 1500;
const SAMPLE_KEY = "yigly.voiceSample";

interface Result {
  scope: Scope;
  text: string;
  voice: HumanizeVoice;
  call: Pick<FeedbackTarget, "requestId" | "model" | "provider" | "language">;
}

function loadSample(): string {
  try {
    return localStorage.getItem(SAMPLE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function HumanizePanel({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const { editor, scope, maxChars, planLabel, isPremium } = ctx;
  const [voice, setVoice] = useState<HumanizeVoice>("natural");
  const [sample, setSample] = useState<string>(() => ctx.prefs.voiceSample ?? loadSample());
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
      cache.current.set(askedKey, {
        scope: asked,
        text: res.humanized ?? "",
        voice,
        call: { requestId: res.requestId, model: res.meta?.model, provider: res.meta?.provider, language: res.language },
      });
      ctx.onRunFinished();
    } catch (e) {
      setError(toApiError(e, t("editor.failed")));
    } finally {
      setLoading(false);
    }
  };

  if (!isPremium) {
    return (
      <div>
        <p className="yg-hint">{t("editor.humanize.introShort")}</p>
        <div className="yg-premium">
          <b>{t("plan.premium")}</b>
          <p style={{ margin: "6px 0 10px" }}>{t("editor.humanize.premium")}</p>
          <Link className="yg-btn pri" href="/#pricing" onClick={() => markPaywallTrigger("feature")}>
            {t("editor.seePlans")}
          </Link>
        </div>
        <div className="yg-chips" aria-hidden>
          {VOICES.map((v) => (
            <span key={v.value} className="yg-chip">
              {t(v.label)}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="yg-hint">{t("editor.humanize.intro")}</p>
      <ScopeNote scope={scope} limit={limit} planLabel={planLabel} canUpgrade={false} />
      <div className="yg-chips" role="group" aria-label={t("editor.voice")}>
        {VOICES.map((v) => (
          <button key={v.value} type="button" className="yg-chip" aria-pressed={voice === v.value} title={t(v.hint)} onClick={() => {
              setVoice(v.value);
              track("humanize_voice_selected", { voice: v.value });
            }}>
            {t(v.label)}
          </button>
        ))}
      </div>
      {voice === "custom" && (
        <div style={{ marginBottom: 12 }}>
          <label className="yg-label" htmlFor="voice-sample">
            {t("editor.voice.sampleLabel")}
          </label>
          <textarea
            id="voice-sample"
            className="yg-textarea"
            rows={5}
            maxLength={MAX_SAMPLE}
            value={sample}
            placeholder={t("editor.voice.samplePlaceholder")}
            onChange={(e) => {
              setSample(e.target.value);
              try {
                localStorage.setItem(SAMPLE_KEY, e.target.value);
              } catch {
                /* private mode: keep it for this visit only */
              }
            }}
            onBlur={() => sample !== (ctx.prefs.voiceSample ?? "") && ctx.savePrefs({ voiceSample: sample })}
          />
          <p className="yg-hint">{t("editor.voice.sampleCount", { n: sample.trim().length, max: MAX_SAMPLE })}</p>
        </div>
      )}
      <button type="button" className="yg-btn pri block" disabled={!scope.text || tooLong || needsSample || loading || !!result} onClick={run}>
        {loading ? t("editor.humanize.running") : result ? t("editor.humanize.done") : t("editor.humanize.run")}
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
                  toast.error(t("editor.textChanged"));
                  return;
                }
                replaceScope(editor, result.scope, result.text);
              }}
            >
              {t("editor.replace")}
            </button>
            <CopyButton text={result.text} feature="humanize" />
            <span className="yg-spacer" />
            <FeedbackThumbs
              target={{ feature: "humanize", ...result.call, voice: result.voice, inputText: result.scope.text, outputText: result.text }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
