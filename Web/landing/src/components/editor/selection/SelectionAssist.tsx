"use client";

// ============================================
// Selection assist's button and popup (docs/engineering/SELECTION-ASSIST.md §1). The logic is in
// useSelectionAssist; this draws it. Tabs reuse the side panels' pieces (Change, Skeleton, ErrorNote,
// CopyButton, the tone / voice names) and their endpoints; the side panels stay as they are.
// ============================================

import React, { useLayoutEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, X } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import type { ToneType } from "@/lib/api-types";
import { useLocale, useT, type MessageKey } from "@/lib/i18n";
import { markPaywallTrigger, track } from "@/lib/analytics";
import { findLanguage, languageLabel, SUGGESTED_LANGUAGES } from "@/lib/languages";
import { Change, TONE_KEY } from "../ReviewPanel";
import { LanguageSearch } from "../LanguageSearch";
import { CopyButton, ErrorNote, isTibetan, Skeleton } from "../common";
import type { SelectionAssist as Assist } from "./useSelectionAssist";
import { rangeRect } from "./useSelectionAssist";
import { FIX_KEY, TABS, type FixData, type Slot, type TabId, type TranslateData } from "./state";
import type { Editor } from "@tiptap/core";

const TONES: ToneType[] = ["formal", "simple", "standard", "friendly", "shorter", "longer", "academic", "funny"];
const VOICES: { value: string; label: MessageKey }[] = [
  { value: "natural", label: "editor.voice.natural" },
  { value: "scholar", label: "editor.voice.scholar" },
  { value: "storyteller", label: "editor.voice.storyteller" },
  { value: "concise", label: "editor.voice.concise" },
  { value: "custom", label: "editor.voice.custom" },
];
const MIN_SAMPLE = 50;
const TAB_LABEL: Record<TabId, MessageKey> = { fix: "editor.sa.fix", rewrite: "editor.rewrite", translate: "editor.translate", humanize: "editor.humanize" };
export const PRICING_HREF = "/#pricing";
const GAP = 8;
const GUTTER = 16;

/** Typing targets keep their focus; any other click in the popup keeps the editor's selection (rule 7). */
function keepSelection(e: React.MouseEvent) {
  const el = e.target as HTMLElement;
  if (el.closest("input, textarea, select")) return;
  e.preventDefault();
}

export function SelectionAssistView({ editor, assist, isPremium, voiceSample, translateTo }: { editor: Editor; assist: Assist; isPremium: boolean; voiceSample: string; translateTo: string }) {
  const t = useT();
  const { state, button } = assist;
  const upgrade = !isPremium || state.refused;

  return (
    <>
      {button && !state.open && (
        <button
          ref={(el) => {
            assist.buttonEl.current = el;
          }}
          type="button"
          className="yg-sa-btn"
          style={{ left: button.x, top: button.y }}
          aria-label={t("editor.sa.button")}
          title={t("editor.sa.button")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={assist.openPopup}
        >
          Y
          {!isPremium && (
            <span className="yg-sa-crown" aria-hidden>
              ♛
            </span>
          )}
        </button>
      )}
      {state.open && <Popup editor={editor} assist={assist} upgrade={upgrade} voiceSample={voiceSample} translateTo={translateTo} />}
    </>
  );
}

function Popup({ editor, assist, upgrade, voiceSample, translateTo }: { editor: Editor; assist: Assist; upgrade: boolean; voiceSample: string; translateTo: string }) {
  const t = useT();
  const { state } = assist;
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Below the selection, above when there is no room; kept inside the window.
  useLayoutEffect(() => {
    const place = () => {
      const el = assist.popupEl.current;
      const r = rangeRect(editor, state.range);
      if (!el || !r) return;
      const w = el.offsetWidth || 360;
      const h = el.offsetHeight || 200;
      let top = r.bottom + GAP;
      if (top + h > window.innerHeight - GAP && r.top - GAP - h >= GAP) top = r.top - GAP - h;
      const left = Math.max(GUTTER, Math.min(r.left, window.innerWidth - w - GUTTER));
      setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }));
    };
    place();
    const ro = typeof ResizeObserver !== "undefined" && assist.popupEl.current ? new ResizeObserver(place) : null;
    if (ro && assist.popupEl.current) ro.observe(assist.popupEl.current);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      ro?.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [editor, state.range, state.tab, state.results, assist.popupEl]);

  return (
    <div
      ref={(el) => {
        assist.popupEl.current = el;
      }}
      className="yg-sa-pop"
      role="dialog"
      aria-label={t("editor.sa.dialog")}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}
      onMouseDown={keepSelection}
    >
      <div className="yg-sa-head">
        <nav className="yg-sa-tabs" role="tablist">
          {TABS.map((tab) => (
            <button key={tab} type="button" role="tab" className="yg-sa-tab" aria-selected={state.tab === tab} disabled={upgrade} onClick={() => assist.setTab(tab)}>
              {t(TAB_LABEL[tab])}
            </button>
          ))}
        </nav>
        <button type="button" className="yg-iconbtn yg-sa-x" aria-label={t("editor.sa.close")} title={t("editor.sa.close")} onClick={assist.close}>
          <X size={16} />
        </button>
      </div>
      <div className="yg-sa-body" role="tabpanel">
        {upgrade ? (
          <div className="yg-premium" role="status">
            <p style={{ margin: "0 0 10px" }}>{t("editor.sa.premium")}</p>
            <Link className="yg-btn pri" href={PRICING_HREF} onClick={() => markPaywallTrigger("feature")}>
              {t("editor.seePlans")}
            </Link>
          </div>
        ) : (
          <>
            {state.stale && (
              <div className="yg-sa-note" role="status">
                <span>{t("editor.sa.changed")}</span>
                <button type="button" className="yg-btn sm" onClick={assist.checkAgain}>
                  {t("editor.sa.checkAgain")}
                </button>
              </div>
            )}
            {!state.stale && state.applied === state.tab && (
              <div className="yg-sa-note" role="status">
                <span>{t("editor.sa.applied")}</span>
                {state.undo.length > 0 && (
                  <button type="button" className="yg-btn sm" onClick={() => assist.undo()}>
                    {t("editor.sa.undo")}
                  </button>
                )}
              </div>
            )}
            {state.tab === "fix" && <FixTab assist={assist} />}
            {state.tab === "rewrite" && <RewriteTab assist={assist} />}
            {state.tab === "translate" && <TranslateTab assist={assist} translateTo={translateTo} />}
            {state.tab === "humanize" && <HumanizeTab assist={assist} voiceSample={voiceSample} />}
          </>
        )}
      </div>
    </div>
  );
}

/** A failed request, per SELECTION-ASSIST.md §3.6. */
function SlotErrorNote({ slot, onRetry }: { slot: Slot | undefined; onRetry: () => void }) {
  const t = useT();
  if (slot?.status !== "error") return null;
  const { code, status, message } = slot.error;
  if (status === 422 || code === "VALIDATION_ERROR") {
    return (
      <div className="yg-error" role="alert">
        {t("editor.sa.selectAgain")}
      </div>
    );
  }
  return (
    <>
      <ErrorNote error={new ApiError(message, code, status)} />
      {(status === 0 || status >= 500) && (
        <button type="button" className="yg-btn sm" onClick={onRetry}>
          <RefreshCw size={13} aria-hidden /> {t("editor.sa.tryAgain")}
        </button>
      )}
    </>
  );
}

function FixTab({ assist }: { assist: Assist }) {
  const t = useT();
  const { state } = assist;
  const slot = state.results.fix[FIX_KEY];
  const locked = state.stale;
  if (!slot || slot.status === "loading") {
    return (
      <div aria-busy="true">
        <p className="yg-hint">{t("editor.sa.checking")}</p>
        <Skeleton />
      </div>
    );
  }
  if (slot.status === "error") return <SlotErrorNote slot={slot} onRetry={() => void assist.run("fix", FIX_KEY, true)} />;
  const items = (slot.data as FixData).items;
  const sure = items.filter((i) => !i.possible);
  if (!items.length) return <div className="yg-good">{t("editor.sa.noMistakes")}</div>;
  return (
    <div>
      {sure.length > 0 && (
        <div className="yg-bar">
          <span className="yg-spacer" />
          <button type="button" className="yg-btn sm pri" disabled={locked} onClick={() => assist.acceptFixes(sure.map((i) => i.id))}>
            {t("editor.acceptAll", { n: sure.length })}
          </button>
        </div>
      )}
      {items.map((i) => (
        <div key={i.id} className="yg-card open">
          <div className="yg-card-x">
            <Change issue={i} />
            {i.explanation && <p className="yg-why">{i.explanation}</p>}
            <div className="yg-row">
              {i.possible && i.options?.length ? (
                i.options.map((o) => (
                  <button key={o} type="button" className="yg-btn pri" disabled={locked} onClick={() => assist.acceptFixes([i.id], o)}>
                    <span className={isTibetan(o) ? "yg-bo" : undefined}>{o}</span>
                  </button>
                ))
              ) : !i.possible ? (
                <button type="button" className="yg-btn pri" disabled={locked} onClick={() => assist.acceptFixes([i.id])}>
                  {t("editor.accept")}
                </button>
              ) : null}
              <button type="button" className="yg-btn" onClick={() => assist.dismissFix(i.id)}>
                {t("editor.dismiss")}
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Chips({ options, value, onPick, label }: { options: { value: string; label: string }[]; value: string; onPick: (v: string) => void; label: string }) {
  return (
    <div className="yg-chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className="yg-chip" aria-pressed={value === o.value} onClick={() => onPick(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function RewriteTab({ assist }: { assist: Assist }) {
  const t = useT();
  const { state } = assist;
  const tone = state.choice.rewrite;
  const slot = state.results.rewrite[tone];
  const pick = (v: string) => {
    assist.choose("rewrite", v);
    track("tone_selected", { tone: v });
    void assist.run("rewrite", v);
  };
  return (
    <div>
      <Chips options={TONES.map((v) => ({ value: v, label: t(TONE_KEY[v]) }))} value={tone} onPick={pick} label={t("editor.style")} />
      {!slot && <p className="yg-hint">{t("editor.sa.pickTone")}</p>}
      {slot?.status === "loading" && <Skeleton />}
      <SlotErrorNote slot={slot} onRetry={() => void assist.run("rewrite", tone, true)} />
      {slot?.status === "done" && (
        <>
          {(slot.data as string[]).length === 0 && <p className="yg-hint">{t("editor.rewrite.none")}</p>}
          {(slot.data as string[]).map((v, i) => (
            <div key={i} className="yg-result">
              <p className={isTibetan(v) ? "bo" : undefined}>{v}</p>
              <div className="yg-row">
                <button type="button" className="yg-btn pri" disabled={state.stale} onClick={() => assist.replaceWith("rewrite", v)}>
                  {t("editor.replace")}
                </button>
                <CopyButton text={v} feature="tone" />
              </div>
            </div>
          ))}
          <button type="button" className="yg-btn sm" disabled={state.stale} onClick={() => void assist.run("rewrite", tone, true)}>
            <RefreshCw size={13} aria-hidden /> {t("editor.sa.more")}
          </button>
        </>
      )}
    </div>
  );
}

function TranslateTab({ assist, translateTo }: { assist: Assist; translateTo: string }) {
  const { t, locale } = useLocale();
  const { state } = assist;
  const lang = state.choice.translate;
  const slot = state.results.translate[lang];
  // Suggested chips, the default target, and whatever was picked from the full list.
  const codes = [...new Set([translateTo, ...SUGGESTED_LANGUAGES, lang])].filter((c) => findLanguage(c));
  const pick = (v: string) => {
    assist.choose("translate", v);
    track("translate_pair_selected", { source: "auto", target: v });
    void assist.run("translate", v);
  };
  const data = slot?.status === "done" ? (slot.data as TranslateData) : null;
  return (
    <div>
      <Chips options={codes.map((c) => ({ value: c, label: languageLabel(findLanguage(c)!, locale) }))} value={lang} onPick={pick} label={t("editor.lang.to")} />
      <LanguageSearch value={lang} label={t("editor.lang.to")} onPick={pick} />
      {!slot && <p className="yg-hint">{t("editor.sa.pickLanguage")}</p>}
      {slot?.status === "loading" && <Skeleton lines={3} />}
      <SlotErrorNote slot={slot} onRetry={() => void assist.run("translate", lang, true)} />
      {data && (
        <div className="yg-result">
          <p className={isTibetan(data.text) ? "bo" : undefined}>{data.text}</p>
          <div className="yg-row">
            <button type="button" className="yg-btn pri" disabled={state.stale} onClick={() => assist.replaceWith("translate", data.text)}>
              {t("editor.replace")}
            </button>
            <CopyButton text={data.text} feature="translation" />
          </div>
        </div>
      )}
    </div>
  );
}

function HumanizeTab({ assist, voiceSample }: { assist: Assist; voiceSample: string }) {
  const t = useT();
  const { state } = assist;
  const voice = state.choice.humanize;
  const slot = state.results.humanize[voice];
  // "My voice" only when a sample is saved (the side panel is where it is written).
  const voices = VOICES.filter((v) => v.value !== "custom" || voiceSample.trim().length >= MIN_SAMPLE);
  const pick = (v: string) => {
    assist.choose("humanize", v);
    track("humanize_voice_selected", { voice: v });
    void assist.run("humanize", v);
  };
  const text = slot?.status === "done" ? (slot.data as string) : null;
  return (
    <div>
      <Chips options={voices.map((v) => ({ value: v.value, label: t(v.label) }))} value={voice} onPick={pick} label={t("editor.voice")} />
      {!slot && <p className="yg-hint">{t("editor.sa.pickVoice")}</p>}
      {slot?.status === "loading" && <Skeleton lines={3} />}
      <SlotErrorNote slot={slot} onRetry={() => void assist.run("humanize", voice, true)} />
      {text !== null && (
        <div className="yg-result">
          <p className={isTibetan(text) ? "bo" : undefined}>{text}</p>
          <div className="yg-row">
            <button type="button" className="yg-btn pri" disabled={state.stale} onClick={() => assist.replaceWith("humanize", text)}>
              {t("editor.replace")}
            </button>
            <CopyButton text={text} feature="humanize" />
          </div>
        </div>
      )}
    </div>
  );
}
