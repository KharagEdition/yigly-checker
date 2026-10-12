"use client";

// ============================================
// HeroProofreadDemo - Looping "type → check → fix" animation for the hero editor
// ============================================

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";

type Segment =
  | { kind: "text"; text: string }
  | { kind: "error"; wrong: string; right: string; label: string };

/** Two sentences, each with one common mistake (missing tsheg, missing ergative). */
const SEGMENTS: Segment[] = [
  { kind: "text", text: "འདི་ནི་" },
  { kind: "error", wrong: "བོདཡིག་", right: "བོད་ཡིག་", label: "Punctuation" },
  { kind: "text", text: "བརྡ་སྤྲོད་ཞིབ་བཤེར་མཉེན་ཆས་ཤིག་ཡིན། " },
  { kind: "error", wrong: "ང་", right: "ངས་", label: "Grammar" },
  { kind: "text", text: "ཡིག་ཆ་ཞིག་བྲིས་སོང་།" },
];

const ERROR_COUNT = SEGMENTS.filter((s) => s.kind === "error").length;

const TYPE_MS = 30; // per grapheme
const CHECK_MS = 700;
const FLAG_MS = 900;
const FIX_MS = 700; // between fixes
const HOLD_MS = 2600;

type Phase = "typing" | "checking" | "flagged" | "fixing" | "done";

/** Split into grapheme clusters so stacked Tibetan letters appear whole. */
function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter("bo", { granularity: "grapheme" });
    return Array.from(seg.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

export default function HeroProofreadDemo() {
  // The text as first typed (with the mistakes), split for typing.
  const typedUnits = useMemo(
    () => SEGMENTS.map((s) => graphemes(s.kind === "text" ? s.text : s.wrong)),
    [],
  );
  const totalUnits = typedUnits.reduce((n, u) => n + u.length, 0);

  const [phase, setPhase] = useState<Phase>("typing");
  const [typed, setTyped] = useState(0);
  const [fixed, setFixed] = useState(0);

  // Reduced motion: show the finished state, no loop.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTyped(totalUnits);
      setFixed(ERROR_COUNT);
      setPhase("done");
    }
  }, [totalUnits]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let timer: ReturnType<typeof setTimeout>;
    if (phase === "typing") {
      timer =
        typed < totalUnits
          ? setTimeout(() => setTyped((t) => t + 1), TYPE_MS)
          : setTimeout(() => setPhase("checking"), 250);
    } else if (phase === "checking") {
      timer = setTimeout(() => setPhase("flagged"), CHECK_MS);
    } else if (phase === "flagged") {
      timer = setTimeout(() => setPhase("fixing"), FLAG_MS);
    } else if (phase === "fixing") {
      timer =
        fixed < ERROR_COUNT
          ? setTimeout(() => setFixed((f) => f + 1), FIX_MS)
          : setTimeout(() => setPhase("done"), 300);
    } else {
      timer = setTimeout(() => {
        setTyped(0);
        setFixed(0);
        setPhase("typing");
      }, HOLD_MS);
    }
    return () => clearTimeout(timer);
  }, [phase, typed, fixed, totalUnits]);

  const showFlags = phase === "flagged" || phase === "fixing" || phase === "done";
  const issuesLeft = showFlags ? ERROR_COUNT - fixed : 0;

  // Render segments up to the typed position.
  let remaining = typed;
  let errorIndex = 0;
  const rendered = SEGMENTS.map((seg, i) => {
    const units = typedUnits[i];
    const shown = Math.max(0, Math.min(units.length, remaining));
    remaining -= shown;
    if (shown === 0) return null;
    const partial = units.slice(0, shown).join("");

    if (seg.kind === "text") return <span key={i}>{partial}</span>;

    const thisError = errorIndex++;
    const isFixed = thisError < fixed;
    if (!showFlags || shown < units.length) return <span key={i}>{partial}</span>;

    if (isFixed) {
      return (
        <span key={i} className="relative inline-block">
          <span className="line-through decoration-error/70 text-error/60 text-[0.8em] mr-0.5 align-baseline">
            {seg.wrong}
          </span>
          <span className="text-success font-semibold bg-success-subtle rounded px-0.5 animate-fade-in">
            {seg.right}
          </span>
        </span>
      );
    }
    return (
      <span
        key={i}
        className="bg-error-subtle rounded px-0.5 underline decoration-wavy decoration-error underline-offset-[6px] decoration-2"
      >
        {seg.wrong}
      </span>
    );
  });

  const errors = SEGMENTS.filter((s): s is Extract<Segment, { kind: "error" }> => s.kind === "error");

  return (
    <div>
      <div
        className="bg-background border border-border-subtle rounded-lg p-4 font-tibetan text-xl min-h-[150px]"
        aria-hidden="true"
      >
        <p className="text-foreground leading-loose">
          {rendered}
          {phase === "typing" && (
            <span className="inline-block w-0.5 h-6 bg-primary animate-pulse ml-0.5 align-middle" />
          )}
        </p>
      </div>

      {/* Status row */}
      <div className="mt-4 min-h-[56px]" aria-live="polite">
        {phase === "checking" && (
          <div className="flex items-center gap-2 text-sm text-foreground-secondary">
            <span className="h-4 w-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            Checking your text…
          </div>
        )}

        {(phase === "flagged" || phase === "fixing") && (
          <div className="flex flex-wrap gap-2 animate-fade-in">
            {errors.map((e, i) => (
              <span
                key={e.label}
                className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-md text-xs font-medium border transition-all ${
                  i < fixed
                    ? "bg-success-subtle text-success border-success/30"
                    : "bg-error-subtle text-error border-error/30"
                }`}
              >
                {i < fixed && <CheckCircle2 size={14} />}
                {e.label}
                <span className="font-tibetan text-sm">
                  {e.wrong} → {e.right}
                </span>
              </span>
            ))}
            <span className="text-xs text-foreground-tertiary self-center">
              {issuesLeft} {issuesLeft === 1 ? "issue" : "issues"} left
            </span>
          </div>
        )}

        {phase === "done" && (
          <div className="flex items-center gap-2 text-sm font-medium text-success animate-fade-in">
            <CheckCircle2 size={18} />
            No issues found — {ERROR_COUNT} fixes applied
          </div>
        )}
      </div>
    </div>
  );
}
