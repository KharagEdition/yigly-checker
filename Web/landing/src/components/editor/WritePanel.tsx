"use client";

// ============================================
// Write — drafts new text from a short description and puts it in the document.
// ============================================

import React, { useState } from "react";
import { apiClient, ApiError } from "@/lib/api-client";
import type { ContentStyle } from "@/lib/api-types";
import { useLocale, type MessageKey } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import type { FeedbackTarget } from "@/lib/feedback";
import { FeedbackThumbs } from "@/components/feedback/FeedbackThumbs";
import { countWords, TIBETAN_WORD_WEIGHT } from "@/lib/words";
import { localNumber } from "@/lib/numbers";
import { insertAtCursor } from "./doc-text";
import {
  CopyButton,
  ErrorNote,
  ExtrasLeft,
  isExtrasExhausted,
  isTibetan,
  LockedNote,
  scopeLimit,
  Skeleton,
  toApiError,
  type PanelContext,
} from "./common";

const STYLES: { value: ContentStyle; label: MessageKey }[] = [
  { value: "standard", label: "editor.tone.standard" },
  { value: "formal", label: "editor.tone.formal" },
  { value: "simple", label: "editor.tone.simple" },
  { value: "academic", label: "editor.tone.academic" },
  { value: "creative", label: "editor.write.creative" },
];

/** Target length in characters (the backend's unit for generated text). */
const LENGTHS: { label: MessageKey; chars: number }[] = [
  { label: "editor.write.short", chars: 400 },
  { label: "editor.write.medium", chars: 800 },
  { label: "editor.write.long", chars: 1600 },
];

const LANGS: { value: string; label: MessageKey }[] = [
  { value: "tibetan", label: "editor.write.tibetan" },
  { value: "english", label: "editor.write.english" },
];

/** Backend limit for the description. */
const PROMPT_MAX = 1000;

/** Same estimate the backend charges: prompt words + about 6 characters per word (5 per Tibetan syllable × 3). */
function estimateWords(prompt: string, chars: number, language: string): number {
  return countWords(prompt).billable + (language === "tibetan" ? Math.ceil(chars / 5) * TIBETAN_WORD_WEIGHT : Math.ceil(chars / 6));
}

export function WritePanel({ ctx }: { ctx: PanelContext }) {
  const { t, locale } = useLocale();
  const { editor, maxChars, extras } = ctx;
  const [prompt, setPrompt] = useState("");
  const [language, setLanguage] = useState("tibetan");
  const [style, setStyle] = useState<ContentStyle>("standard");
  const [length, setLength] = useState(800);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [draft, setDraft] = useState("");
  /** The finished draft's request, for feedback (unset while it streams). */
  const [done, setDone] = useState<FeedbackTarget | null>(null);
  const limit = scopeLimit(maxChars, PROMPT_MAX);
  const cost = estimateWords(prompt, length, language);
  const locked = !!extras?.isExceeded;

  const run = async () => {
    if (locked || !prompt.trim() || prompt.length > limit || loading) return;
    setLoading(true);
    setError(null);
    setDraft("");
    setDone(null);
    try {
      // The text streams in; show it as it arrives.
      const asked = prompt.trim();
      const res = await apiClient.generateContent({ prompt: asked, language, style, maxLength: length }, setDraft);
      ctx.onCharged(cost);
      setDraft(res.text);
      setDone({
        feature: "content",
        requestId: res.requestId,
        model: res.meta?.model,
        provider: res.meta?.provider,
        language,
        tone: style,
        inputText: asked,
        outputText: res.text,
      });
      ctx.onRunFinished();
    } catch (e) {
      const err = toApiError(e, t("editor.failed"));
      setError(err);
      if (isExtrasExhausted(err)) ctx.onRunFinished();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <p className="yg-hint">{t("editor.write.intro")}</p>
      {locked && extras ? <LockedNote limit={extras.limit} /> : <ExtrasLeft extras={extras} />}
      <textarea
        className="yg-textarea"
        rows={4}
        value={prompt}
        maxLength={limit}
        disabled={locked}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder={t("editor.write.placeholder")}
        aria-label={t("editor.write.prompt")}
      />
      <p className="yg-hint">
        {localNumber(locale, prompt.length)} / {localNumber(locale, limit)} {t("editor.scope.characters")}
      </p>

      <p className="yg-label">{t("editor.write.language")}</p>
      <div className="yg-chips" role="group" aria-label={t("editor.write.language")}>
        {LANGS.map((l) => (
          <button key={l.value} type="button" className="yg-chip" aria-pressed={language === l.value} onClick={() => {
              setLanguage(l.value);
              track("writing_language_selected", { language: l.value });
            }}>
            {t(l.label)}
          </button>
        ))}
      </div>
      <p className="yg-label">{t("editor.style")}</p>
      <div className="yg-chips" role="group" aria-label={t("editor.style")}>
        {STYLES.map((s) => (
          <button key={s.value} type="button" className="yg-chip" aria-pressed={style === s.value} onClick={() => setStyle(s.value)}>
            {t(s.label)}
          </button>
        ))}
      </div>
      <p className="yg-label">{t("editor.write.length")}</p>
      <div className="yg-chips" role="group" aria-label={t("editor.write.length")}>
        {LENGTHS.map((l) => (
          <button key={l.chars} type="button" className="yg-chip" aria-pressed={length === l.chars} onClick={() => setLength(l.chars)}>
            {t(l.label)}
          </button>
        ))}
      </div>

      <button type="button" className="yg-btn pri block" disabled={locked || !prompt.trim() || loading} onClick={run}>
        {loading ? t("editor.write.running") : t("editor.write.run")}
      </button>
      <p className="yg-hint" style={{ marginTop: 6 }}>
        {t("editor.write.cost", { n: localNumber(locale, cost) })}
      </p>
      {(!isExtrasExhausted(error) || !extras) && <ErrorNote error={error} />}
      {loading && !draft && <Skeleton lines={4} />}
      {draft && (
        <div className="yg-result">
          <p className={isTibetan(draft) ? "bo" : undefined}>{draft}</p>
          <div className="yg-row">
            <button type="button" className="yg-btn pri" disabled={loading} onClick={() => insertAtCursor(editor, draft)}>
              {t("editor.insert")}
            </button>
            <CopyButton text={draft} feature="content" />
            {done && !loading && (
              <>
                <span className="yg-spacer" />
                <FeedbackThumbs target={done} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
