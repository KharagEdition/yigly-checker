"use client";

// ============================================
// HeroProofreadDemo - Looping "type → check → fix" animation for the hero editor,
// cycling through Tibetan and English examples
// ============================================

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { graphemes, usePrefersReducedMotion } from "@/lib/demo-animation";
import { useT, type MessageKey } from "@/lib/i18n";

type Segment =
  | { kind: "text"; text: string }
  | { kind: "error"; wrong: string; right: string; label: MessageKey };

interface Scenario {
  language: MessageKey;
  tibetan: boolean;
  segments: Segment[];
}

// Tibetan samples need a native speaker's review before launch.
const SCENARIOS: Scenario[] = [
  {
    language: "demo.lang.tibetan",
    tibetan: true,
    segments: [
      { kind: "text", text: "འདི་ནི་" },
      { kind: "error", wrong: "བོདཡིག་", right: "བོད་ཡིག་", label: "editor.type.punctuation" },
      { kind: "text", text: "བརྡ་སྤྲོད་ཞིབ་བཤེར་མཉེན་ཆས་ཤིག་ཡིན། " },
      { kind: "error", wrong: "ང་", right: "ངས་", label: "editor.type.grammar" },
      { kind: "text", text: "ཡིག་ཆ་ཞིག་བྲིས་སོང་།" },
    ],
  },
  {
    language: "demo.lang.english",
    tibetan: false,
    segments: [
      { kind: "error", wrong: "Their", right: "They're", label: "editor.type.grammar" },
      { kind: "text", text: " going to the meeting " },
      { kind: "error", wrong: "tomorow", right: "tomorrow", label: "editor.type.spelling" },
      { kind: "text", text: " and will bring " },
      { kind: "error", wrong: "there", right: "their", label: "editor.type.grammar" },
      { kind: "text", text: " notes." },
    ],
  },
  {
    language: "demo.lang.tibetan",
    tibetan: true,
    segments: [
      { kind: "error", wrong: "ཁྱེདརང་", right: "ཁྱེད་རང་", label: "editor.type.punctuation" },
      { kind: "text", text: "ག་པར་" },
      { kind: "error", wrong: "འགྲོ་གི་", right: "ཕེབས་ཀྱི་", label: "editor.type.honorific" },
      { kind: "text", text: "ཡོད།" },
    ],
  },
];

const TYPE_MS = 28; // per grapheme
const CHECK_MS = 650;
const FLAG_MS = 850;
const FIX_MS = 650; // between fixes
const HOLD_MS = 2200;

type Phase = "typing" | "checking" | "flagged" | "fixing" | "done";

export default function HeroProofreadDemo() {
  const t = useT();
  const reducedMotion = usePrefersReducedMotion();
  const [scenarioIndex, setScenarioIndex] = useState(0);
  const scenario = SCENARIOS[scenarioIndex];
  const errorCount = scenario.segments.filter((s) => s.kind === "error").length;

  // The text as first typed (with the mistakes), split for typing.
  const typedUnits = useMemo(
    () => scenario.segments.map((s) => graphemes(s.kind === "text" ? s.text : s.wrong)),
    [scenario],
  );
  const totalUnits = typedUnits.reduce((n, u) => n + u.length, 0);

  const [phase, setPhase] = useState<Phase>("typing");
  const [typed, setTyped] = useState(0);
  const [fixed, setFixed] = useState(0);

  useEffect(() => {
    if (reducedMotion) {
      // Show the first example, finished, and stop.
      setScenarioIndex(0);
      setTyped(Number.MAX_SAFE_INTEGER);
      setFixed(Number.MAX_SAFE_INTEGER);
      setPhase("done");
      return;
    }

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
        fixed < errorCount
          ? setTimeout(() => setFixed((f) => f + 1), FIX_MS)
          : setTimeout(() => setPhase("done"), 300);
    } else {
      timer = setTimeout(() => {
        setScenarioIndex((i) => (i + 1) % SCENARIOS.length);
        setTyped(0);
        setFixed(0);
        setPhase("typing");
      }, HOLD_MS);
    }
    return () => clearTimeout(timer);
  }, [phase, typed, fixed, totalUnits, errorCount, reducedMotion]);

  const showFlags = phase === "flagged" || phase === "fixing" || phase === "done";
  const fixedCount = Math.min(fixed, errorCount);
  const issuesLeft = showFlags ? errorCount - fixedCount : 0;

  // Render segments up to the typed position.
  let remaining = typed;
  let errorIndex = 0;
  const rendered = scenario.segments.map((seg, i) => {
    const units = typedUnits[i];
    const shown = Math.max(0, Math.min(units.length, remaining));
    remaining -= shown;
    if (shown === 0) return null;
    const partial = units.slice(0, shown).join("");

    if (seg.kind === "text") return <span key={i}>{partial}</span>;

    const thisError = errorIndex++;
    if (!showFlags || shown < units.length) return <span key={i}>{partial}</span>;

    if (thisError < fixedCount) {
      return (
        <span key={i}>
          <span className="line-through decoration-error/70 text-error/60 text-[0.8em] mr-0.5">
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

  const errors = scenario.segments.filter(
    (s): s is Extract<Segment, { kind: "error" }> => s.kind === "error",
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-foreground-tertiary">{t("demo.example", { n: scenarioIndex + 1, total: SCENARIOS.length })}</span>
        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary-subtle text-primary">
          {t(scenario.language)}
        </span>
      </div>

      <div
        className={`bg-background border border-border-subtle rounded-lg p-4 min-h-[150px] ${
          scenario.tibetan ? "font-tibetan text-xl" : "text-lg"
        }`}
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
            {t("demo.checking")}
          </div>
        )}

        {(phase === "flagged" || phase === "fixing") && (
          <div className="flex flex-wrap gap-2 animate-fade-in">
            {errors.map((e, i) => (
              <span
                key={`${e.label}-${i}`}
                className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-md text-xs font-medium border transition-all ${
                  i < fixedCount
                    ? "bg-success-subtle text-success border-success/30"
                    : "bg-error-subtle text-error border-error/30"
                }`}
              >
                {i < fixedCount && <CheckCircle2 size={14} />}
                {t(e.label)}
                <span className={scenario.tibetan ? "font-tibetan text-sm" : ""}>
                  {e.wrong} → {e.right}
                </span>
              </span>
            ))}
            <span className="text-xs text-foreground-tertiary self-center">
              {t(issuesLeft === 1 ? "demo.issueLeft" : "demo.issuesLeft", { n: issuesLeft })}
            </span>
          </div>
        )}

        {phase === "done" && (
          <div className="flex items-center gap-2 text-sm font-medium text-success animate-fade-in">
            <CheckCircle2 size={18} />
            {t(errorCount === 1 ? "demo.doneOne" : "demo.done", { n: errorCount })}
          </div>
        )}
      </div>
    </div>
  );
}
