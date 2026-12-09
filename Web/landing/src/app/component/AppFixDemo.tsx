"use client";

// ============================================
// AppFixDemo - An app window where Yigly Checker selects a passage, suggests a
// fix in a card, "clicks" Accept, and types the fixed text in. Loops while
// on screen.
// ============================================

import React, { useEffect, useMemo, useState } from "react";
import { useInView } from "react-intersection-observer";
import { CheckCircle2, Sparkles, type LucideIcon } from "lucide-react";
import { graphemes, usePrefersReducedMotion } from "@/lib/demo-animation";
import { useT, type MessageKey } from "@/lib/i18n";

export interface AppFixDemoProps {
  appName: MessageKey;
  AppIcon: LucideIcon;
  /** Tailwind classes for the app icon tile (background + text color). */
  appIconClass: string;
  tibetan?: boolean;
  /** The text before the fix. */
  before: string;
  /** The text after the fix, split so changed parts can be highlighted. */
  after: { text: string; changed?: boolean }[];
  /** The suggestion card's title, e.g. "Fix grammar and spelling". */
  suggestionTitle: MessageKey;
}

type Phase = "idle" | "select" | "suggest" | "press" | "apply" | "hold";

const DURATIONS: Record<Exclude<Phase, "apply">, number> = {
  idle: 900,
  select: 800,
  suggest: 1700,
  press: 450,
  hold: 2400,
};
const TYPE_MS = 18;

function Cursor({ className = "" }: { className?: string }) {
  return (
    <svg
      width="20"
      height="22"
      viewBox="0 0 20 22"
      aria-hidden="true"
      className={`drop-shadow-sm ${className}`}
    >
      <path d="M2 1.5v16.2l4.4-4.1 3 6.9 2.9-1.3-3-6.8 6.1-.4z" fill="#111" stroke="#fff" strokeWidth="1.3" />
    </svg>
  );
}

export default function AppFixDemo({
  appName,
  AppIcon,
  appIconClass,
  tibetan = false,
  before,
  after,
  suggestionTitle,
}: AppFixDemoProps) {
  const t = useT();
  const reducedMotion = usePrefersReducedMotion();
  const { ref, inView } = useInView({ threshold: 0.35 });

  const afterText = useMemo(() => after.map((p) => p.text).join(""), [after]);
  const afterUnits = useMemo(() => graphemes(afterText), [afterText]);

  const [phase, setPhase] = useState<Phase>("idle");
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    if (reducedMotion) {
      setPhase("hold");
      setTyped(afterUnits.length);
      return;
    }
    if (!inView) return; // pause off screen

    let timer: ReturnType<typeof setTimeout>;
    if (phase === "apply") {
      timer =
        typed < afterUnits.length
          ? setTimeout(() => setTyped((t) => t + 1), TYPE_MS)
          : setTimeout(() => setPhase("hold"), 100);
    } else {
      const next: Record<Exclude<Phase, "apply">, () => void> = {
        idle: () => setPhase("select"),
        select: () => setPhase("suggest"),
        suggest: () => setPhase("press"),
        press: () => {
          setTyped(0);
          setPhase("apply");
        },
        hold: () => setPhase("idle"),
      };
      timer = setTimeout(next[phase], DURATIONS[phase]);
    }
    return () => clearTimeout(timer);
  }, [phase, typed, afterUnits.length, inView, reducedMotion]);

  const showBefore = phase === "idle" || phase === "select" || phase === "suggest" || phase === "press";
  const selected = phase === "select" || phase === "suggest" || phase === "press";
  const cardOpen = phase === "suggest" || phase === "press";
  const textClass = tibetan ? "font-tibetan text-xl leading-loose" : "text-base md:text-lg leading-relaxed";

  return (
    <div ref={ref} className="relative pb-24 sm:pb-20" aria-hidden="true">
      {/* App window */}
      <div className="relative bg-surface-elevated border border-border rounded-xl shadow-lg overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-surface">
          <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${appIconClass}`}>
            <AppIcon size={18} />
          </span>
          <span className="text-sm font-medium text-foreground-secondary">{t(appName)}</span>
        </div>

        <div className="relative px-6 py-6 min-h-[170px]">
          {/* Selection marker, like a text-selection handle */}
          <span
            className={`absolute left-2 top-6 bottom-6 w-1.5 rounded-full bg-primary transition-opacity duration-300 ${
              selected ? "opacity-100" : "opacity-0"
            }`}
          />

          {showBefore ? (
            <p className={`text-foreground ${textClass}`}>
              <span
                className={`rounded transition-colors duration-500 ${selected ? "bg-primary-subtle" : ""}`}
              >
                {before}
              </span>
            </p>
          ) : (
            <p className={`text-foreground ${textClass}`}>
              {afterUnits.slice(0, typed).join("")}
              {phase === "apply" && (
                <span className="inline-block w-0.5 h-5 bg-primary animate-pulse ml-0.5 align-middle" />
              )}
            </p>
          )}

          {/* Cursor over the text before the card opens */}
          <Cursor
            className={`absolute transition-all duration-700 ${
              phase === "idle" ? "right-16 bottom-10 opacity-100" : phase === "select" ? "right-24 bottom-8 opacity-100" : "opacity-0"
            }`}
          />

          {/* Yigly Checker button */}
          <span className="absolute right-4 bottom-4 w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center text-xs font-bold shadow-md">
            {phase === "hold" ? <CheckCircle2 size={20} /> : "YC"}
          </span>
        </div>
      </div>

      {/* Suggestion card */}
      <div
        className={`absolute left-4 right-4 sm:left-10 sm:-right-4 top-[42%] transition-all duration-500 ${
          cardOpen ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6 pointer-events-none"
        }`}
      >
        <div className="bg-surface-elevated border-2 border-primary/60 rounded-xl shadow-xl p-5">
          <div className="border-l-2 border-primary pl-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-primary mb-2">
              <Sparkles size={16} />
              {t(suggestionTitle)}
            </p>
            <p className={`text-foreground-secondary ${tibetan ? "font-tibetan text-lg leading-loose" : "text-sm leading-relaxed"}`}>
              {after.map((part, i) =>
                part.changed ? (
                  <span key={i} className="bg-success-subtle text-success font-medium rounded px-0.5">
                    {part.text}
                  </span>
                ) : (
                  <span key={i}>{part.text}</span>
                ),
              )}
            </p>
            <div className="relative flex items-center gap-3 mt-4">
              <span
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-200 ${
                  phase === "press"
                    ? "bg-primary text-on-primary scale-95 ring-4 ring-primary/25"
                    : "bg-surface border border-border text-foreground"
                }`}
              >
                {t("feature.accept")}
              </span>
              <span className="text-xs text-foreground-tertiary">{t("feature.dismiss")}</span>
              {/* Cursor travels to Accept */}
              <Cursor
                className={`absolute transition-all duration-700 ${
                  phase === "press" ? "left-10 top-3 opacity-100" : "left-40 -top-10 opacity-100"
                }`}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
