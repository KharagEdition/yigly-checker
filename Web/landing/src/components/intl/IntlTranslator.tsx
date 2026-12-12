"use client";

// The translator on the /<locale>/tibetan-translator pages: one free-try widget and a swap control
// for the direction (<language> → Tibetan, Tibetan → <language>). Labels come from src/data/intl-pages.ts.

import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import FreeTryWidget from "@/components/tools/FreeTryWidget";
import type { ToolWidget } from "@/data/tools";

export interface IntlTranslatorProps {
  /** The value the translator API takes for this page's language ("japanese", "zh-cn", …). */
  apiLanguage: string;
  labels: { toTibetan: string; fromTibetan: string; swap: string };
  placeholders: { toTibetan: string; fromTibetan: string };
  samples: { toTibetan: string; fromTibetan: string };
  /** Analytics name of the page ("ja/tibetan-translator"). */
  slug: string;
}

/** The widget for one direction (exported for tests). */
export function translatorWidget(p: IntlTranslatorProps, toTibetan: boolean): Extract<ToolWidget, { kind: "translate" }> {
  return toTibetan
    ? { kind: "translate", source: p.apiLanguage, target: "bo", placeholder: p.placeholders.toTibetan, sample: p.samples.toTibetan }
    : { kind: "translate", source: "bo", target: p.apiLanguage, placeholder: p.placeholders.fromTibetan, sample: p.samples.fromTibetan };
}

export default function IntlTranslator(props: IntlTranslatorProps) {
  const [toTibetan, setToTibetan] = useState(true);
  const direction = toTibetan ? props.labels.toTibetan : props.labels.fromTibetan;
  const other = toTibetan ? props.labels.fromTibetan : props.labels.toTibetan;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <span className="text-base font-semibold text-foreground" aria-live="polite">
          {direction}
        </span>
        <button
          type="button"
          onClick={() => setToTibetan((v) => !v)}
          // The spoken name keeps the text on the button (the direction it switches to).
          aria-label={`${props.labels.swap}: ${other}`}
          title={props.labels.swap}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm text-foreground-secondary"
        >
          <ArrowLeftRight size={16} aria-hidden />
          {other}
        </button>
      </div>
      {/* A new widget per direction, so the text and result of the other direction are cleared. */}
      <FreeTryWidget key={toTibetan ? "to" : "from"} widget={translatorWidget(props, toTibetan)} slug={props.slug} />
    </div>
  );
}
