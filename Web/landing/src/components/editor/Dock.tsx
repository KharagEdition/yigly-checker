"use client";

// ============================================
// Dock — the floating toolbar under the document: word count (click for statistics),
// text style (normal, headings, lists, quote), bold/italic, alignment, copy, download.
// ============================================

import React, { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Copy,
  Download,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Type,
} from "lucide-react";
import { useLocale, type MessageKey } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { formatDuration, textStats } from "@/lib/text-stats";
import { countWords } from "@/lib/words";
import { localDigits, localNumber } from "@/lib/numbers";

type Menu = "stats" | "style" | "align" | null;

function fileName(title: string): string {
  return (title.trim() || "document").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) + ".txt";
}

/** Closes the open menu on an outside click or Escape. */
function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, ref]);
}

export function Dock({ editor, docText, title }: { editor: Editor; docText: string; title: string }) {
  const { t, locale } = useLocale();
  const [menu, setMenu] = useState<Menu>(null);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(menu !== null, () => setMenu(null), root);
  const stats = useMemo(() => (menu === "stats" ? textStats(docText) : null), [menu, docText]);

  const length = useMemo(() => {
    const c = countWords(docText);
    const parts: string[] = [];
    if (c.words || !c.tibetanSyllables) parts.push(t(c.words === 1 ? "editor.count.word" : "editor.count.words", { n: localNumber(locale, c.words) }));
    if (c.tibetanSyllables) parts.push(t("editor.count.syllables", { n: localNumber(locale, c.tibetanSyllables) }));
    return parts.join(" · ");
  }, [docText, t, locale]);

  const toggle = (m: Menu) => setMenu((cur) => (cur === m ? null : m));
  const run = (fn: () => void) => {
    fn();
    setMenu(null);
  };

  const styles: { key: MessageKey; icon: React.ReactNode; active: boolean; apply: () => void }[] = [
    { key: "editor.dock.normal", icon: <Pilcrow size={16} />, active: editor.isActive("paragraph") && !editor.isActive("bulletList") && !editor.isActive("orderedList") && !editor.isActive("blockquote"), apply: () => editor.chain().focus().setParagraph().run() },
    { key: "editor.dock.h1", icon: <Heading1 size={16} />, active: editor.isActive("heading", { level: 1 }), apply: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
    { key: "editor.dock.h2", icon: <Heading2 size={16} />, active: editor.isActive("heading", { level: 2 }), apply: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { key: "editor.dock.h3", icon: <Heading3 size={16} />, active: editor.isActive("heading", { level: 3 }), apply: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { key: "editor.dock.bullets", icon: <List size={16} />, active: editor.isActive("bulletList"), apply: () => editor.chain().focus().toggleBulletList().run() },
    { key: "editor.dock.numbers", icon: <ListOrdered size={16} />, active: editor.isActive("orderedList"), apply: () => editor.chain().focus().toggleOrderedList().run() },
    { key: "editor.dock.quote", icon: <Quote size={16} />, active: editor.isActive("blockquote"), apply: () => editor.chain().focus().toggleBlockquote().run() },
  ];
  const aligns: { key: MessageKey; value: "left" | "center" | "right"; icon: React.ReactNode }[] = [
    { key: "editor.dock.alignLeft", value: "left", icon: <AlignLeft size={16} /> },
    { key: "editor.dock.alignCenter", value: "center", icon: <AlignCenter size={16} /> },
    { key: "editor.dock.alignRight", value: "right", icon: <AlignRight size={16} /> },
  ];
  const currentAlign = aligns.find((a) => editor.isActive({ textAlign: a.value })) ?? aligns[0];
  const plain = () => editor.getText({ blockSeparator: "\n\n" });

  return (
    <div className="yg-dock" role="toolbar" aria-label={t("editor.dock.label")} ref={root}>
      <button type="button" className="count" aria-expanded={menu === "stats"} onClick={() => toggle("stats")}>
        {length} <ChevronDown size={13} aria-hidden />
      </button>
      {menu === "stats" && stats && (
        <div className="yg-pop yg-pop-left" role="dialog" aria-label={t("editor.stats.title")}>
          <dl className="yg-stats">
            <dt>{t("editor.stats.characters")}</dt>
            <dd>{localNumber(locale, stats.characters)}</dd>
            <dt>{t("editor.stats.noSpaces")}</dt>
            <dd>{localNumber(locale, stats.charactersNoSpaces)}</dd>
            <dt>{t("editor.stats.words")}</dt>
            <dd>{localNumber(locale, stats.words)}</dd>
            {stats.tibetanSyllables > 0 && (
              <>
                <dt>{t("editor.stats.syllables")}</dt>
                <dd>{localNumber(locale, stats.tibetanSyllables)}</dd>
              </>
            )}
            <dt>{t("editor.stats.sentences")}</dt>
            <dd>{localNumber(locale, stats.sentences)}</dd>
            <dt>{t("editor.stats.paragraphs")}</dt>
            <dd>{localNumber(locale, stats.paragraphs)}</dd>
            <dt>{t("editor.stats.reading")}</dt>
            <dd>{localDigits(locale, formatDuration(stats.readingSeconds))}</dd>
            <dt>{t("editor.stats.speaking")}</dt>
            <dd>{localDigits(locale, formatDuration(stats.speakingSeconds))}</dd>
          </dl>
          <p className="yg-hint" style={{ margin: "8px 0 0" }}>
            {t("editor.stats.note")}
          </p>
        </div>
      )}
      <span className="sep" />

      <button type="button" className="wide" title={t("editor.dock.style")} aria-label={t("editor.dock.style")} aria-expanded={menu === "style"} onClick={() => toggle("style")}>
        <Type size={16} /> <ChevronDown size={12} aria-hidden />
      </button>
      {menu === "style" && (
        <div className="yg-pop" role="menu">
          {styles.map((s) => (
            <button key={s.key} type="button" role="menuitemradio" aria-checked={s.active} className={`yg-opt${s.active ? " kb" : ""}`} onClick={() => run(s.apply)}>
              <span className="yg-row" style={{ gap: 8 }}>
                {s.icon}
                {t(s.key)}
              </span>
            </button>
          ))}
        </div>
      )}
      <button type="button" title={t("editor.dock.bold")} aria-label={t("editor.dock.bold")} aria-pressed={editor.isActive("bold")} className={editor.isActive("bold") ? "on" : ""} onClick={() => editor.chain().focus().toggleBold().run()}>
        <Bold size={16} />
      </button>
      <button type="button" title={t("editor.dock.italic")} aria-label={t("editor.dock.italic")} aria-pressed={editor.isActive("italic")} className={editor.isActive("italic") ? "on" : ""} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <Italic size={16} />
      </button>
      <button type="button" className="wide hide-sm" title={t("editor.dock.align")} aria-label={t("editor.dock.align")} aria-expanded={menu === "align"} onClick={() => toggle("align")}>
        {currentAlign.icon} <ChevronDown size={12} aria-hidden />
      </button>
      {menu === "align" && (
        <div className="yg-pop yg-pop-row" role="menu">
          {aligns.map((a) => (
            <button key={a.value} type="button" role="menuitemradio" aria-checked={a === currentAlign} title={t(a.key)} aria-label={t(a.key)} className={a === currentAlign ? "on" : ""} onClick={() => run(() => editor.chain().focus().setTextAlign(a.value).run())}>
              {a.icon}
            </button>
          ))}
        </div>
      )}
      <span className="sep" />
      <button
        type="button"
        title={t("editor.dock.copy")}
        aria-label={t("editor.dock.copy")}
        onClick={() => {
          navigator.clipboard.writeText(plain());
          track("text_copied", { feature: "document" });
          toast.success(t("editor.copied"));
        }}
      >
        <Copy size={16} />
      </button>
      <button
        type="button"
        title={t("editor.dock.download")}
        aria-label={t("editor.dock.download")}
        onClick={() => {
          const url = URL.createObjectURL(new Blob([plain()], { type: "text/plain;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = fileName(title);
          a.click();
          URL.revokeObjectURL(url);
          track("document_exported", { format: "txt" });
        }}
      >
        <Download size={16} />
      </button>
    </div>
  );
}
