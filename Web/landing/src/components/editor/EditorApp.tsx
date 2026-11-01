"use client";

// ============================================
// EditorApp — the signed-in writing editor: a document on the left, help on the right.
// Review runs by itself; Rewrite, Humanize and Translate give results on the first click.
// ============================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { Bold, Copy, Download, Heading2, Italic, List, LogOut, Quote } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/contexts/AuthContext";
import { PLAN_LABEL, usedShare, wordsLeftText } from "@/lib/plan-display";
import { describeLength } from "@/lib/words";
import { Highlights } from "./highlights";
import { useReview } from "./useReview";
import { currentScope, type Scope } from "./doc-text";
import type { PanelContext } from "./common";
import { ReviewPanel } from "./ReviewPanel";
import { RewritePanel } from "./RewritePanel";
import { HumanizePanel } from "./HumanizePanel";
import { TranslatePanel } from "./TranslatePanel";
import { WritePanel } from "./WritePanel";
type Tab = "review" | "rewrite" | "humanize" | "translate" | "write";

const TABS: { id: Tab; label: string }[] = [
  { id: "review", label: "Review" },
  { id: "rewrite", label: "Rewrite" },
  { id: "humanize", label: "Humanize" },
  { id: "translate", label: "Translate" },
  { id: "write", label: "Write" },
];

const DRAFT_KEY = "yigly.draft";
const DEFAULT_TITLE = "Untitled document";

interface Draft {
  title: string;
  doc: unknown;
}

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function fileName(title: string): string {
  return (title.trim() || "document").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) + ".txt";
}

function Dock({ editor, words }: { editor: Editor; words: string }) {
  const btn = (label: string, active: boolean, onClick: () => void, icon: React.ReactNode, cls = "") => (
    <button type="button" title={label} aria-label={label} aria-pressed={active} className={`${active ? "on" : ""} ${cls}`} onClick={onClick}>
      {icon}
    </button>
  );
  const text = () => editor.getText({ blockSeparator: "\n\n" });
  return (
    <div className="yg-dock" role="toolbar" aria-label="Formatting">
      <span className="count" aria-live="polite">
        {words}
      </span>
      <span className="sep" />
      {btn("Heading", editor.isActive("heading"), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), <Heading2 size={17} />)}
      {btn("Bold", editor.isActive("bold"), () => editor.chain().focus().toggleBold().run(), <Bold size={16} />)}
      {btn("Italic", editor.isActive("italic"), () => editor.chain().focus().toggleItalic().run(), <Italic size={16} />)}
      {btn("List", editor.isActive("bulletList"), () => editor.chain().focus().toggleBulletList().run(), <List size={17} />, "hide-sm")}
      {btn("Quote", editor.isActive("blockquote"), () => editor.chain().focus().toggleBlockquote().run(), <Quote size={16} />, "hide-sm")}
      <span className="sep" />
      {btn("Copy all text", false, () => {
        navigator.clipboard.writeText(text());
        toast.success("Copied");
      }, <Copy size={16} />)}
      {btn("Download as text", false, () => {
        const title = (document.getElementById("yg-title") as HTMLInputElement | null)?.value ?? "";
        const url = URL.createObjectURL(new Blob([text()], { type: "text/plain;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName(title);
        a.click();
        URL.revokeObjectURL(url);
      }, <Download size={16} />)}
    </div>
  );
}

export function EditorApp() {
  const { user, plan, tier, wordUsage, refreshQuota, noteWordsUsed, signOut } = useAuth();
  const [tab, setTab] = useState<Tab>("review");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [saved, setSaved] = useState<"saved" | "saving" | "">("");
  const [docText, setDocText] = useState("");
  const [scope, setScope] = useState<Scope>({ text: "", range: null });
  const [menuOpen, setMenuOpen] = useState(false);
  const onIssueClick = useRef<(id: string) => void>(() => {});
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2] }, codeBlock: false, code: false, horizontalRule: false }),
      Placeholder.configure({ placeholder: "Start writing, or paste your text…" }),
      Highlights.configure({ onIssueClick: (id) => onIssueClick.current(id) }),
    ],
    editorProps: { attributes: { spellcheck: "false", "aria-label": "Your document", lang: "bo-en" } },
  });

  // Load the draft kept on this device.
  useEffect(() => {
    if (!editor) return;
    const draft = readDraft();
    if (draft) {
      setTitle(draft.title || DEFAULT_TITLE);
      try {
        editor.commands.setContent(draft.doc as never, false);
      } catch {
        /* unreadable draft: start empty */
      }
      setSaved("saved");
    }
    setDocText(editor.getText({ blockSeparator: "\n\n" }));
    setScope(currentScope(editor));
  }, [editor]);

  const save = useCallback(
    (nextTitle?: string) => {
      if (!editor) return;
      setSaved("saving");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        try {
          localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: nextTitle ?? title, doc: editor.getJSON() }));
          setSaved("saved");
        } catch {
          setSaved("");
        }
      }, 600);
    },
    [editor, title],
  );

  useEffect(() => {
    if (!editor) return;
    const onUpdate = () => {
      setDocText(editor.getText({ blockSeparator: "\n\n" }));
      setScope(currentScope(editor));
      save();
    };
    const onSelection = () => setScope(currentScope(editor));
    editor.on("update", onUpdate);
    editor.on("selectionUpdate", onSelection);
    return () => {
      editor.off("update", onUpdate);
      editor.off("selectionUpdate", onSelection);
    };
  }, [editor, save]);

  const refreshSoon = useCallback(() => {
    refreshQuota().catch(() => {
      /* the counter catches up on the next refresh */
    });
  }, [refreshQuota]);

  const review = useReview(editor, {
    maxChars: wordUsage?.maxChars ?? null,
    onCharged: noteWordsUsed,
    onRunFinished: refreshSoon,
    enabled: !wordUsage?.isExceeded,
  });

  onIssueClick.current = (id) => {
    setTab("review");
    setSheetOpen(true);
    review.setActiveId(id);
  };

  const ctx: PanelContext | null = useMemo(
    () =>
      editor
        ? {
            editor,
            scope,
            maxChars: wordUsage?.maxChars ?? null,
            isPremium: tier === "paid",
            planLabel: PLAN_LABEL[plan],
            onCharged: noteWordsUsed,
            onRunFinished: refreshSoon,
          }
        : null,
    [editor, scope, wordUsage?.maxChars, tier, plan, noteWordsUsed, refreshSoon],
  );

  const share = usedShare(wordUsage);
  const words = describeLength(docText);

  return (
    <div className={`yg${sheetOpen ? " sheet-open" : ""}`}>
      <header className="yg-top">
        <Link href="/" className="yg-logo" title="Yigly Checker home" aria-label="Yigly Checker home">
          YC
        </Link>
        <input
          id="yg-title"
          className="yg-title"
          value={title}
          aria-label="Document title"
          onChange={(e) => {
            setTitle(e.target.value);
            save(e.target.value);
          }}
          onFocus={(e) => e.target.select()}
        />
        <span className="yg-saved" aria-live="polite">
          {saved === "saving" ? "Saving…" : saved === "saved" ? "Saved on this device" : ""}
        </span>
        <span className="yg-spacer" />
        <Link href="/#pricing" className="yg-plan" title={wordUsage ? `${PLAN_LABEL[plan]} plan` : undefined}>
          <span>
            {PLAN_LABEL[plan]}
            <span className="txt"> · {wordsLeftText(wordUsage)}</span>
          </span>
          {wordUsage?.limit !== null && wordUsage && (
            <span className={`yg-meter${share > 0.8 ? " low" : ""}`} aria-hidden>
              <i style={{ width: `${Math.round(share * 100)}%` }} />
            </span>
          )}
        </Link>
        <ThemeToggle />
        <div style={{ position: "relative" }}>
          <button type="button" className="yg-iconbtn" aria-label="Account" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <Avatar src={user?.picture} alt={user?.name ?? "Account"} size="md" />
          </button>
          {menuOpen && (
            <div
              className="yg-picker"
              style={{ position: "absolute", right: 0, top: 40, width: 220, zIndex: 20, padding: 4 }}
              onMouseLeave={() => setMenuOpen(false)}
            >
              <p className="yg-hint" style={{ padding: "6px 8px", margin: 0 }}>
                {user?.email}
              </p>
              <Link className="yg-opt" href="/">
                Yigly Checker home
              </Link>
              <button type="button" className="yg-opt" onClick={() => signOut()}>
                <span>Sign out</span>
                <LogOut size={15} />
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="yg-main">
        <section className="yg-doc">
          <div className="yg-page">
            {wordUsage?.isExceeded && (
              <div className="yg-notice" role="status">
                You have used all your words for {wordUsage.period === "day" ? "today" : "this month"}. You can keep writing;
                checks start again when it resets.{" "}
                <Link className="yg-link" href="/#pricing">
                  See plans
                </Link>
              </div>
            )}
            <div className="yg-editor">
              <EditorContent editor={editor} />
            </div>
          </div>
          {editor && <Dock editor={editor} words={words} />}
        </section>

        <aside className={`yg-side${sheetOpen ? "" : " collapsed"}`} aria-label="Writing help">
          <nav className="yg-tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className="yg-tab"
                onClick={() => {
                  setSheetOpen(tab === t.id ? !sheetOpen : true);
                  setTab(t.id);
                }}
              >
                {t.label}
                {t.id === "review" && review.issues.length > 0 && <span className="yg-badge">{review.issues.length}</span>}
                {t.id === "humanize" && tier !== "paid" && (
                  <span className="yg-crown" title="Premium" aria-label="Premium">
                    ♛
                  </span>
                )}
              </button>
            ))}
          </nav>
          <div className="yg-body" role="tabpanel">
            {tab === "review" && <ReviewPanel review={review} docText={docText} />}
            {ctx && tab === "rewrite" && <RewritePanel ctx={ctx} />}
            {ctx && tab === "humanize" && <HumanizePanel ctx={ctx} />}
            {ctx && tab === "translate" && <TranslatePanel ctx={ctx} />}
            {ctx && tab === "write" && <WritePanel ctx={ctx} />}
          </div>
        </aside>
      </div>
    </div>
  );
}

