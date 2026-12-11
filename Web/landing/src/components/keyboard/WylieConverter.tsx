"use client";

// The Wylie → Tibetan converter on /wylie-to-tibetan. Converts as you type, in the browser
// (src/lib/wylie): no request is made, so no text leaves the page.

import { useMemo, useState } from "react";
import { Copy, Eraser, Lock } from "lucide-react";
import { useLocale } from "@/lib/i18n";
import { localNumber } from "@/lib/numbers";
import { wylieToTibetanWithWarnings } from "@/lib/wylie/wylie";

const SAMPLE = "bkra shis bde legs/_thugs rje che/";

/** The doubtful syllables, without the converter's "line N:" prefix. "No Tibetan" is left out. */
export function converterNotes(warnings: string[]): string[] {
  return warnings.filter((w) => !w.startsWith("No Tibetan characters")).map((w) => w.replace(/^line \d+: /, ""));
}

export default function WylieConverter() {
  const { t, locale } = useLocale();
  const [wylie, setWylie] = useState("");
  const [copied, setCopied] = useState(false);
  const result = useMemo(() => wylieToTibetanWithWarnings(wylie), [wylie]);
  const notes = wylie.trim() ? converterNotes(result.warnings) : [];
  const button =
    "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-border bg-surface hover:bg-surface-hover text-foreground-secondary disabled:opacity-50";

  return (
    <div className="bg-surface-elevated border border-border rounded-2xl shadow-lg overflow-hidden">
      <div className="p-5 md:p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <label htmlFor="wylie-input" className="block text-xs font-semibold uppercase tracking-wide text-foreground-tertiary mb-2">
            {t("wylie.input")}
          </label>
          <textarea
            id="wylie-input"
            value={wylie}
            onChange={(e) => setWylie(e.target.value)}
            placeholder={t("wylie.placeholder")}
            rows={6}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="w-full resize-y bg-background border border-border rounded-xl p-4 font-mono text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:border-primary"
          />
          <div className="flex flex-wrap gap-2 mt-2">
            <button type="button" className={button} onClick={() => setWylie(SAMPLE)}>
              {t("try.insertExample")}
            </button>
            <button type="button" className={button} onClick={() => setWylie("")} disabled={!wylie}>
              <Eraser size={14} aria-hidden /> {t("wylie.clear")}
            </button>
          </div>
        </div>
        <div>
          <label htmlFor="wylie-output" className="block text-xs font-semibold uppercase tracking-wide text-foreground-tertiary mb-2">
            {t("wylie.output")}
          </label>
          <textarea
            id="wylie-output"
            value={result.text}
            readOnly
            rows={6}
            lang="bo"
            className="w-full resize-y bg-background border border-border rounded-xl p-4 font-tibetan text-2xl leading-loose text-foreground focus:outline-none focus:border-primary"
          />
          <div className="flex flex-wrap gap-2 mt-2">
            <button
              type="button"
              className={button}
              disabled={!result.text}
              onClick={() => {
                navigator.clipboard.writeText(result.text);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              <Copy size={14} aria-hidden /> {copied ? t("editor.copied") : t("editor.copy")}
            </button>
          </div>
        </div>
      </div>
      <div className="border-t border-border bg-surface px-5 md:px-6 py-3 text-xs text-foreground-secondary" aria-live="polite">
        {notes.length > 0 ? (
          <details>
            <summary className="cursor-pointer text-warning font-medium">{t("wylie.check", { n: localNumber(locale, notes.length) })}</summary>
            <ul className="mt-2 space-y-1 font-mono">
              {notes.slice(0, 20).map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </details>
        ) : (
          <p className="flex items-center gap-1.5">
            <Lock size={12} aria-hidden /> {t("wylie.private")}
          </p>
        )}
      </div>
    </div>
  );
}
