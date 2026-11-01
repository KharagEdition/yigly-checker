"use client";

// ============================================
// Write — drafts new text from a short description and puts it in the document.
// ============================================

import React, { useState } from "react";
import { apiClient, ApiError } from "@/lib/api-client";
import type { ContentStyle } from "@/lib/api-types";
import { countWords, formatNumber, TIBETAN_WORD_WEIGHT } from "@/lib/words";
import { insertAtCursor } from "./doc-text";
import { CopyButton, ErrorNote, isTibetan, scopeLimit, Skeleton, toApiError, type PanelContext } from "./common";

const STYLES: { value: ContentStyle; label: string }[] = [
  { value: "standard", label: "Standard" },
  { value: "formal", label: "Formal" },
  { value: "simple", label: "Simple" },
  { value: "academic", label: "Academic" },
  { value: "creative", label: "Creative" },
];

/** Target length in characters (the backend's unit for generated text). */
const LENGTHS = [
  { label: "Short", chars: 400 },
  { label: "Medium", chars: 800 },
  { label: "Long", chars: 1600 },
];

const LANGS = [
  { value: "tibetan", label: "Tibetan" },
  { value: "english", label: "English" },
];

/** Backend limit for the description. */
const PROMPT_MAX = 1000;

/** Same estimate the backend charges: prompt words + about 6 characters per word (5 per Tibetan syllable × 3). */
function estimateWords(prompt: string, chars: number, language: string): number {
  return countWords(prompt).billable + (language === "tibetan" ? Math.ceil(chars / 5) * TIBETAN_WORD_WEIGHT : Math.ceil(chars / 6));
}

export function WritePanel({ ctx }: { ctx: PanelContext }) {
  const { editor, maxChars } = ctx;
  const [prompt, setPrompt] = useState("");
  const [language, setLanguage] = useState("tibetan");
  const [style, setStyle] = useState<ContentStyle>("standard");
  const [length, setLength] = useState(800);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [draft, setDraft] = useState("");
  const limit = scopeLimit(maxChars, PROMPT_MAX);
  const cost = estimateWords(prompt, length, language);

  const run = async () => {
    if (!prompt.trim() || prompt.length > limit || loading) return;
    setLoading(true);
    setError(null);
    setDraft("");
    try {
      const res = await apiClient.generateContent({ prompt: prompt.trim(), language, style, maxLength: length });
      ctx.onCharged(cost);
      setDraft(res.generated_content ?? "");
      ctx.onRunFinished();
    } catch (e) {
      setError(toApiError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <p className="yg-hint">Describe what you need. The draft goes into your document where the cursor is.</p>
      <textarea
        className="yg-textarea"
        rows={4}
        value={prompt}
        maxLength={limit}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="e.g. A short Losar greeting to my teacher"
        aria-label="What should we write?"
      />
      <p className="yg-hint">
        {prompt.length} / {formatNumber(limit)} characters
      </p>

      <p className="yg-label">Language</p>
      <div className="yg-chips" role="group" aria-label="Language">
        {LANGS.map((l) => (
          <button key={l.value} type="button" className="yg-chip" aria-pressed={language === l.value} onClick={() => setLanguage(l.value)}>
            {l.label}
          </button>
        ))}
      </div>
      <p className="yg-label">Style</p>
      <div className="yg-chips" role="group" aria-label="Style">
        {STYLES.map((s) => (
          <button key={s.value} type="button" className="yg-chip" aria-pressed={style === s.value} onClick={() => setStyle(s.value)}>
            {s.label}
          </button>
        ))}
      </div>
      <p className="yg-label">Length</p>
      <div className="yg-chips" role="group" aria-label="Length">
        {LENGTHS.map((l) => (
          <button key={l.chars} type="button" className="yg-chip" aria-pressed={length === l.chars} onClick={() => setLength(l.chars)}>
            {l.label}
          </button>
        ))}
      </div>

      <button type="button" className="yg-btn pri block" disabled={!prompt.trim() || loading} onClick={run}>
        {loading ? "Writing…" : "Write it"}
      </button>
      <p className="yg-hint" style={{ marginTop: 6 }}>
        Uses about {formatNumber(cost)} words of your plan.
      </p>
      <ErrorNote error={error} />
      {loading && <Skeleton lines={4} />}
      {draft && (
        <div className="yg-result">
          <p className={isTibetan(draft) ? "bo" : undefined}>{draft}</p>
          <div className="yg-row">
            <button type="button" className="yg-btn pri" onClick={() => insertAtCursor(editor, draft)}>
              Insert
            </button>
            <CopyButton text={draft} />
          </div>
        </div>
      )}
    </div>
  );
}
