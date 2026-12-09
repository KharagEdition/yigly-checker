"use client";

// ============================================
// MobileAssistantDemo - Phone mock of the Android floating assistant:
// type → pill checks → pill shows the count and first fix → tap opens the
// review sheet → Accept all → Undo → green tick. Mirrors the real app's
// AssistantPill / ReviewTab states. Loops while on screen.
// ============================================

import React, { useEffect, useMemo, useState } from "react";
import { useInView } from "react-intersection-observer";
import { Check, Undo2 } from "lucide-react";
import { graphemes, usePrefersReducedMotion } from "@/lib/demo-animation";
import { useLocale, type MessageKey } from "@/lib/i18n";
import { localNumber } from "@/lib/numbers";

type Segment =
  | { kind: "text"; text: string }
  | { kind: "error"; wrong: string; right: string; label: MessageKey };

// Tibetan sample needs a native speaker's review before launch.
const SEGMENTS: Segment[] = [
  { kind: "error", wrong: "ང་", right: "ངས་", label: "editor.type.grammar" },
  { kind: "text", text: "ཡིག་ཆ་ཞིག་བྲིས་སོང་། " },
  { kind: "error", wrong: "བོདཡིག་", right: "བོད་ཡིག་", label: "editor.type.punctuation" },
  { kind: "text", text: "སློབ་ཀྱི་ཡོད།" },
];
const ERRORS = SEGMENTS.filter((s): s is Extract<Segment, { kind: "error" }> => s.kind === "error");

type Phase = "typing" | "checking" | "found" | "tap" | "sheet" | "accept" | "undo" | "good" | "hold";

const DURATIONS: Record<Exclude<Phase, "typing">, number> = {
  checking: 900,
  found: 1500,
  tap: 350,
  sheet: 1700,
  accept: 450,
  undo: 1400,
  good: 1500,
  hold: 600,
};
const NEXT: Record<Exclude<Phase, "typing">, Phase> = {
  checking: "found",
  found: "tap",
  tap: "sheet",
  sheet: "accept",
  accept: "undo",
  undo: "good",
  good: "hold",
  hold: "typing",
};
const TYPE_MS = 45;

const KEY_ROWS = [10, 9, 7];
const KEY_COUNT = KEY_ROWS.reduce((a, b) => a + b, 0);

export default function MobileAssistantDemo() {
  const { t, locale } = useLocale();
  const reducedMotion = usePrefersReducedMotion();
  const { ref, inView } = useInView({ threshold: 0.35 });

  const units = useMemo(() => SEGMENTS.map((s) => graphemes(s.kind === "text" ? s.text : s.wrong)), []);
  const totalUnits = units.reduce((n, u) => n + u.length, 0);

  const [phase, setPhase] = useState<Phase>("typing");
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    if (reducedMotion) {
      setTyped(totalUnits);
      setPhase("good");
      return;
    }
    if (!inView) return;

    let timer: ReturnType<typeof setTimeout>;
    if (phase === "typing") {
      timer =
        typed < totalUnits
          ? setTimeout(() => setTyped((t) => t + 1), TYPE_MS)
          : setTimeout(() => setPhase("checking"), 300);
    } else {
      timer = setTimeout(() => {
        if (phase === "hold") setTyped(0);
        setPhase(NEXT[phase]);
      }, DURATIONS[phase]);
    }
    return () => clearTimeout(timer);
  }, [phase, typed, totalUnits, inView, reducedMotion]);

  const flagged = phase === "found" || phase === "tap" || phase === "sheet" || phase === "accept";
  const fixedText = phase === "undo" || phase === "good" || phase === "hold";
  const sheetOpen = phase === "sheet" || phase === "accept";

  // Message text, up to the typed position.
  let remaining = typed;
  const message = SEGMENTS.map((seg, i) => {
    const u = units[i];
    const shown = Math.max(0, Math.min(u.length, remaining));
    remaining -= shown;
    if (shown === 0) return null;
    if (seg.kind === "text") return <span key={i}>{u.slice(0, shown).join("")}</span>;
    if (fixedText) {
      return (
        <span key={i} className="bg-success-subtle text-success font-semibold rounded px-0.5 transition-colors">
          {seg.right}
        </span>
      );
    }
    if (flagged) {
      return (
        <span
          key={i}
          className="bg-error-subtle rounded px-0.5 underline decoration-wavy decoration-error underline-offset-[5px] decoration-2"
        >
          {seg.wrong}
        </span>
      );
    }
    return <span key={i}>{u.slice(0, shown).join("")}</span>;
  });

  const activeKey = phase === "typing" && typed > 0 ? (typed * 7) % KEY_COUNT : -1;

  return (
    <div ref={ref} className="relative mx-auto w-[300px]" aria-hidden="true">
      <div className="relative rounded-[2.5rem] border-[10px] border-foreground bg-surface-elevated shadow-xl overflow-hidden h-[600px]">
        {/* Compose screen */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <span className="text-lg text-foreground-secondary">{t("demo.compose")}</span>
          <span className="w-5 h-5 rounded bg-border-strong" />
        </div>
        <div className="px-5 pt-5 h-[230px]">
          <p className="font-tibetan text-[22px] leading-loose text-foreground">
            {message}
            {phase === "typing" && (
              <span className="inline-block w-0.5 h-6 bg-primary animate-pulse ml-0.5 align-middle" />
            )}
          </p>
        </div>

        {/* Floating pill: flat side against the right edge, like the app */}
        <div
          className={`absolute right-0 top-[250px] z-10 transition-opacity duration-200 ${
            sheetOpen ? "opacity-0" : "opacity-100"
          }`}
        >
          <div
            className={`flex items-center gap-2 pl-1 pr-2 py-1 rounded-l-full shadow-lg transition-all duration-300 ${
              phase === "undo" ? "bg-foreground" : "bg-surface-elevated border border-r-0 border-border"
            } ${phase === "tap" ? "scale-95" : ""}`}
          >
            {(phase === "typing" || phase === "hold") && (
              <span className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold">
                Y
              </span>
            )}
            {phase === "checking" && (
              <span className="relative w-9 h-9 rounded-full bg-primary-subtle text-primary flex items-center justify-center font-bold">
                Y
                <span className="absolute -inset-1 rounded-full border-[2.5px] border-primary border-t-transparent animate-spin" />
              </span>
            )}
            {flagged && (
              <>
                <span className="relative w-9 h-9 rounded-full bg-error text-white flex items-center justify-center font-bold animate-[pill-pop_0.5s_ease-out]">
                  {localNumber(locale, ERRORS.length)}
                  <span className="absolute inset-0 rounded-full bg-error/40 animate-ping" />
                </span>
                <span className="flex flex-col leading-tight pr-1">
                  <span className="text-(length:--ui-fs-2xs) text-foreground-secondary">{t(ERRORS[0].label)}</span>
                  <span className="font-tibetan text-base font-semibold text-primary">{ERRORS[0].right}</span>
                </span>
              </>
            )}
            {phase === "undo" && (
              <span className="flex items-center gap-1.5 px-2.5 py-2 text-background text-sm font-semibold">
                <Undo2 size={16} />
                {t("editor.sa.undo")}
              </span>
            )}
            {phase === "good" && (
              <span className="w-9 h-9 rounded-full bg-success text-white flex items-center justify-center">
                <Check size={20} strokeWidth={3} />
              </span>
            )}
          </div>
          {/* Finger tap */}
          <span
            className={`absolute left-4 top-3 w-7 h-7 rounded-full bg-foreground/25 transition-all duration-200 ${
              phase === "tap" ? "opacity-100 scale-100" : "opacity-0 scale-50"
            }`}
          />
        </div>

        {/* Keyboard */}
        <div className="absolute inset-x-0 bottom-0 bg-surface border-t border-border px-2 pt-3 pb-5 space-y-2">
          {KEY_ROWS.map((count, row) => {
            const offset = KEY_ROWS.slice(0, row).reduce((a, b) => a + b, 0);
            return (
              <div key={row} className="flex justify-center gap-1.5">
                {Array.from({ length: count }).map((_, i) => (
                  <span
                    key={i}
                    className={`w-6 h-8 rounded-md border border-border transition-colors duration-100 ${
                      offset + i === activeKey ? "bg-primary-subtle" : "bg-surface-elevated"
                    }`}
                  />
                ))}
              </div>
            );
          })}
          <div className="flex justify-center">
            <span className="w-40 h-8 rounded-md bg-surface-elevated border border-border" />
          </div>
        </div>

        {/* Review sheet */}
        <div
          className={`absolute inset-x-0 bottom-0 z-20 bg-surface-elevated rounded-t-3xl shadow-[0_-8px_30px_rgba(0,0,0,0.18)] border-t border-border px-4 pt-2 pb-5 transition-transform duration-500 ease-out ${
            sheetOpen ? "translate-y-0" : "translate-y-full"
          }`}
        >
          <span className="block mx-auto w-10 h-1 rounded-full bg-border-strong mb-3" />
          <div className="flex gap-1 p-1 rounded-xl bg-surface mb-4 text-xs font-medium">
            <span className="flex-1 text-center py-1.5 rounded-lg bg-surface-elevated text-primary shadow-sm">{t("editor.review")}</span>
            <span className="flex-1 text-center py-1.5 text-foreground-secondary">{t("editor.rewrite")}</span>
            <span className="flex-1 text-center py-1.5 text-foreground-secondary">{t("editor.translate")}</span>
          </div>
          <p className="text-sm font-semibold text-foreground mb-3">{t("demo.reviewSuggestions")}</p>
          <div className="space-y-2 mb-3">
            {ERRORS.map((e) => (
              <div key={e.label} className="border border-border rounded-xl px-3 py-2">
                <p className="text-(length:--ui-fs-2xs) text-foreground-secondary mb-0.5">{t(e.label)}</p>
                <p className="font-tibetan text-lg leading-snug">
                  <span className="text-error line-through">{e.wrong}</span>
                  <span className="text-foreground-tertiary mx-1.5">→</span>
                  <span className="text-success font-semibold">{e.right}</span>
                </p>
              </div>
            ))}
          </div>
          <span
            className={`block text-center py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
              phase === "accept"
                ? "bg-primary text-on-primary scale-95 ring-4 ring-primary/25"
                : "border border-primary text-primary"
            }`}
          >
            {t("editor.acceptAll", { n: ERRORS.length })}
          </span>
        </div>
      </div>
    </div>
  );
}
