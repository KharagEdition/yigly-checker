"use client";

// ============================================
// EditorApp — the signed-in writing editor: documents on the left, the page in the middle,
// help on the right. Review runs by itself; Rewrite, Humanize and Translate give results on
// the first click. Documents save to the account automatically.
// ============================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import TextAlign from "@tiptap/extension-text-align";
import { LogOut, MessageSquareWarning, PanelLeft } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LanguageToggle } from "@/components/LanguageToggle";
import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/contexts/AuthContext";
import type { ToneType } from "@/lib/api-types";
import { useLocale, useT, type MessageKey } from "@/lib/i18n";
import { localNumber } from "@/lib/numbers";
import { planName, validAllowance } from "@/lib/plan-display";
import { useProfile } from "@/lib/profile-store";
import { useDictionary } from "@/lib/dictionary-store";
import { DEVICE_AI_ENABLED } from "@/lib/config";
import { createWebDeviceAi, type DeviceAi } from "@/lib/device-ai";
import { track } from "@/lib/analytics";
import { openReport, ReportProblemSheet } from "@/components/feedback/FeedbackThumbs";
import { Highlights } from "./highlights";
import { useReview } from "./useReview";
import { useDocuments, type SaveState } from "./useDocuments";
import { currentScope, type Scope } from "./doc-text";
import { titleFieldValue, type PanelContext } from "./common";
import { Dock } from "./Dock";
import { AiToolsNotice, UsageMeter } from "./UsageMeter";
import { VerifyBanner } from "./VerifyBanner";
import { DocsSidebar } from "./DocsSidebar";
import { ReviewPanel } from "./ReviewPanel";
import { RewritePanel, type ToneRequest } from "./RewritePanel";
import { HumanizePanel } from "./HumanizePanel";
import { TranslatePanel } from "./TranslatePanel";
import { WritePanel } from "./WritePanel";
import { SelectionHighlight } from "./selection/highlight";
import { useSelectionAssist } from "./selection/useSelectionAssist";
import { SelectionAssistView } from "./selection/SelectionAssist";
import { useCloseOnOutsideClick } from "@/lib/selection-prefs";

type Tab = "review" | "rewrite" | "humanize" | "translate" | "write";

// beta: the tab shows a "Beta" pill (owner decision 2026-12-11; checking itself has none).
const TABS: { id: Tab; label: MessageKey; beta?: boolean }[] = [
  { id: "review", label: "editor.review" },
  { id: "rewrite", label: "editor.rewrite", beta: true },
  { id: "humanize", label: "editor.humanize", beta: true },
  { id: "translate", label: "editor.translate", beta: true },
  { id: "write", label: "editor.write", beta: true },
];

const SAVE_TEXT: Record<SaveState, MessageKey | null> = {
  idle: null,
  saving: "editor.save.saving",
  saved: "editor.save.saved",
  local: "editor.save.local",
  error: "editor.save.error",
  tooLarge: "editor.save.tooLarge",
  deleteError: "editor.save.deleteError",
};

const DOCS_OPEN_KEY = "yigly.docsOpen";

export function EditorApp() {
  const t = useT();
  const { user, plan, tier, quota, wordUsage, refreshQuota, noteWordsUsed, signOut } = useAuth();
  // The new plans' meter (English words and Tibetan syllables left), only when the server sends it.
  const allowance = validAllowance(quota?.allowance);
  const { loaded: profileLoaded, prefs, savePrefs } = useProfile();
  const { locale, setLocale } = useLocale();
  const autoCheck = prefs.autoCheck ?? true;

  // The interface language saved in the account wins once the profile has loaded.
  const appliedLanguage = useRef(false);
  useEffect(() => {
    if (!profileLoaded || appliedLanguage.current) return;
    appliedLanguage.current = true;
    if (prefs.interfaceLanguage && prefs.interfaceLanguage !== locale) setLocale(prefs.interfaceLanguage);
  }, [profileLoaded, prefs.interfaceLanguage, locale, setLocale]);
  const [tab, setTab] = useState<Tab>("review");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [docText, setDocText] = useState("");
  const [scope, setScope] = useState<Scope>({ text: "", range: null });
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [toneRequest, setToneRequest] = useState<ToneRequest | null>(null);
  const onIssueClick = useRef<(id: string) => void>(() => {});
  const resetReview = useRef<() => void>(() => {});
  const closeSelectionAssist = useRef<() => void>(() => {});
  const tRef = useRef(t);
  tRef.current = t;

  const editor = useEditor({
    immediatelyRender: false,
    // tiptap 3 stopped re-rendering on every transaction; the dock reads isActive() on render.
    shouldRerenderOnTransaction: true,
    extensions: [
      // StarterKit 3 also adds link, underline and a trailing paragraph; keep the 2.x schema.
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, codeBlock: false, code: false, horizontalRule: false, link: false, underline: false, trailingNode: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder: () => tRef.current("editor.placeholder") }),
      Highlights.configure({ onIssueClick: (id) => onIssueClick.current(id) }),
      SelectionHighlight,
    ],
    // No lang here: "bo-en" was not a valid language tag, and a document mixes Tibetan and English,
    // so it inherits the page language (set from the interface language).
    editorProps: { attributes: { spellcheck: "false", "aria-label": tRef.current("editor.documentLabel") } },
  });

  const documents = useDocuments(
    editor,
    t("editor.untitled"),
    () => {
      resetReview.current();
      closeSelectionAssist.current();
    },
    user?.uid ?? null,
  );

  /** Save pending edits to the account (briefly), then sign out; sign-out clears this device's copy. */
  const saveAndSignOut = async () => {
    await Promise.race([documents.flush().catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);
    await signOut();
  };

  // The documents list starts open on wide screens (remembered per device).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DOCS_OPEN_KEY);
      setDocsOpen(saved === null ? window.innerWidth >= 1200 : saved === "1");
    } catch {
      setDocsOpen(window.innerWidth >= 1200);
    }
  }, []);
  const toggleDocs = (open: boolean) => {
    setDocsOpen(open);
    try {
      localStorage.setItem(DOCS_OPEN_KEY, open ? "1" : "0");
    } catch {
      /* fine */
    }
  };

  useEffect(() => {
    if (!editor) return;
    const sync = () => {
      setDocText(editor.getText({ blockSeparator: "\n\n" }));
      setScope(currentScope(editor));
    };
    const onSelection = () => setScope(currentScope(editor));
    sync();
    editor.on("update", sync);
    editor.on("selectionUpdate", onSelection);
    return () => {
      editor.off("update", sync);
      editor.off("selectionUpdate", onSelection);
    };
  }, [editor]);

  // The page's accessible name follows the interface language.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setOptions({ editorProps: { ...editor.options.editorProps, attributes: { spellcheck: "false", "aria-label": t("editor.documentLabel") } } });
  }, [editor, t]);

  const refreshSoon = useCallback(() => {
    refreshQuota().catch(() => {
      /* the counter catches up on the next refresh */
    });
  }, [refreshQuota]);

  // The personal dictionary: synced on load, sign-in and focus; its words are never flagged.
  const dictionary = useDictionary(user?.uid ?? null);

  // English AI checks on Chrome's built-in model when it is on this device (flag off by default).
  const uidNow = useRef<string | null>(null);
  uidNow.current = user?.uid ?? null;
  const deviceAi = useRef<DeviceAi | null>(null);
  if (DEVICE_AI_ENABLED && !deviceAi.current) deviceAi.current = createWebDeviceAi(() => uidNow.current);

  const review = useReview(editor, {
    maxChars: wordUsage?.maxChars ?? null,
    onCharged: noteWordsUsed,
    onRunFinished: refreshSoon,
    enabled: !wordUsage?.isExceeded,
    auto: autoCheck,
    failedMessage: t("editor.failed"),
    uid: user?.uid ?? null,
    words: dictionary.words,
    deviceAi: deviceAi.current,
  });
  resetReview.current = review.reset;

  const [closeOnOutsideClick] = useCloseOnOutsideClick();
  const selectionAssist = useSelectionAssist(editor, {
    isPremium: tier === "paid",
    onCharged: noteWordsUsed,
    onRunFinished: refreshSoon,
    refreshPlan: refreshSoon,
    closeOnOutsideClick,
    failedMessage: t("editor.failed"),
    voiceSample: prefs.voiceSample ?? "",
    choice: { rewrite: prefs.rewriteStyle ?? "simple", translate: prefs.translateTo ?? "tibetan", humanize: "natural" },
    words: dictionary.words,
  });
  // Another document opened: the popup's text is gone.
  closeSelectionAssist.current = selectionAssist.close;

  onIssueClick.current = (id) => {
    setTab("review");
    setSheetOpen(true);
    review.setActiveId(id);
  };

  const tryTone = (tone: ToneType) => {
    setTab("rewrite");
    setSheetOpen(true);
    setToneRequest({ tone, nonce: Date.now() });
  };

  const ctx: PanelContext | null = useMemo(
    () =>
      editor
        ? {
            editor,
            scope,
            maxChars: wordUsage?.maxChars ?? null,
            isPremium: tier === "paid",
            planLabel: planName(plan, t),
            extras: wordUsage?.extras,
            onCharged: noteWordsUsed,
            onRunFinished: refreshSoon,
            prefs,
            savePrefs: (p) => savePrefs(p),
          }
        : null,
    [editor, scope, wordUsage?.maxChars, wordUsage?.extras, tier, plan, t, noteWordsUsed, refreshSoon, prefs, savePrefs],
  );

  const saveText = SAVE_TEXT[documents.saveState];

  return (
    <div className={`yg${sheetOpen ? " sheet-open" : ""}${docsOpen ? " docs-open" : ""}`}>
      <header className="yg-top">
        <button
          type="button"
          className="yg-iconbtn"
          aria-label={t(docsOpen ? "editor.docs.hide" : "editor.docs.show")}
          title={t(docsOpen ? "editor.docs.hide" : "editor.docs.show")}
          aria-expanded={docsOpen}
          onClick={() => toggleDocs(!docsOpen)}
        >
          <PanelLeft size={18} />
        </button>
        <Link href="/" className="yg-logo" title="Yigly Checker" aria-label="Yigly Checker">
          YC
        </Link>
        <input
          className="yg-title"
          value={titleFieldValue(documents.title, t("editor.untitled"))}
          aria-label={t("editor.titleLabel")}
          onChange={(e) => documents.setTitle(e.target.value)}
          onFocus={(e) => e.target.select()}
        />
        <span className={`yg-saved${documents.saveState === "error" || documents.saveState === "tooLarge" || documents.saveState === "deleteError" ? " warn" : ""}`} aria-live="polite">
          {saveText ? t(saveText) : ""}
        </span>
        <span className="yg-spacer" />
        <AiToolsNotice usage={wordUsage} />
        <UsageMeter plan={plan} quota={quota} usage={wordUsage} allowance={allowance} />
        <LanguageToggle className="yg-lang-toggle" onChange={(l) => savePrefs({ interfaceLanguage: l })} />
        <ThemeToggle />
        <div style={{ position: "relative" }}>
          <button type="button" className="yg-iconbtn" aria-label={t("editor.account")} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <Avatar src={user?.picture} alt={user?.name ?? ""} size="md" />
          </button>
          {menuOpen && (
            <div className="yg-pop yg-pop-right" onMouseLeave={() => setMenuOpen(false)}>
              <p className="yg-hint" style={{ padding: "6px 8px", margin: 0 }}>
                {user?.email}
              </p>
              <Link className="yg-opt" href="/writing/profile">
                {t("editor.profile")}
              </Link>
              <Link className="yg-opt" href="/">
                {t("editor.home")}
              </Link>
              <button
                type="button"
                className="yg-opt"
                onClick={() => {
                  setMenuOpen(false);
                  setReportOpen(true);
                  openReport();
                }}
              >
                <span>{t("feedback.report")}</span>
                <MessageSquareWarning size={15} />
              </button>
              <button type="button" className="yg-opt" onClick={() => void saveAndSignOut()}>
                <span>{t("editor.signOut")}</span>
                <LogOut size={15} />
              </button>
            </div>
          )}
        </div>
        {reportOpen && <ReportProblemSheet currentText={docText} onClose={() => setReportOpen(false)} />}
      </header>

      <div className="yg-main">
        {docsOpen && (
          <DocsSidebar
            docs={documents.docs}
            currentId={documents.currentId}
            currentTitle={documents.title}
            loaded={documents.loaded}
            listError={documents.listError}
            onOpen={(id) => {
              if (id !== documents.currentId) track("document_opened");
              documents.open(id);
              if (window.innerWidth < 900) toggleDocs(false);
            }}
            onCreate={() => {
              track("document_created");
              documents.create();
              if (window.innerWidth < 900) toggleDocs(false);
            }}
            onDelete={(id) => documents.remove(id)}
            onClose={() => toggleDocs(false)}
          />
        )}

        <section className="yg-doc">
          <div className="yg-page">
            <VerifyBanner />
            {wordUsage?.isExceeded && (
              <div className="yg-notice" role="status">
                {t(wordUsage.period === "day" ? "editor.outOfWordsDay" : "editor.outOfWordsMonth")}{" "}
                <Link className="yg-link" href="/#pricing">
                  {t("editor.seePlans")}
                </Link>
              </div>
            )}
            <div className="yg-editor">
              <EditorContent editor={editor} />
            </div>
            {editor && (
              <SelectionAssistView
                editor={editor}
                assist={selectionAssist}
                isPremium={tier === "paid"}
                voiceSample={prefs.voiceSample ?? ""}
                translateTo={prefs.translateTo ?? "tibetan"}
              />
            )}
          </div>
          {editor && <Dock editor={editor} docText={docText} title={documents.title} />}
        </section>

        <aside className={`yg-side${sheetOpen ? "" : " collapsed"}`} aria-label={t("editor.help")}>
          <nav className="yg-tabs" role="tablist">
            {TABS.map((tb) => (
              <button
                key={tb.id}
                type="button"
                role="tab"
                aria-selected={tab === tb.id}
                className="yg-tab"
                onClick={() => {
                  setSheetOpen(tab === tb.id ? !sheetOpen : true);
                  setTab(tb.id);
                }}
              >
                {t(tb.label)}
                {tb.beta && (
                  <span className="yg-beta" title={t("tool.betaHint")}>
                    {t("tool.beta")}
                  </span>
                )}
                {tb.id === "review" && review.issues.length > 0 && <span className="yg-badge">{localNumber(locale, review.issues.length)}</span>}
                {tb.id === "humanize" && tier !== "paid" && (
                  <span className="yg-crown" title={t("plan.premium")} aria-label={t("plan.premium")}>
                    ♛
                  </span>
                )}
              </button>
            ))}
          </nav>
          <div className="yg-body" role="tabpanel">
            {tab === "review" && <ReviewPanel review={review} docText={docText} onTryTone={tryTone} autoOff={!autoCheck} documentId={documents.currentId} documentTitle={documents.title} dictionary={dictionary} />}
            {ctx && tab === "rewrite" && <RewritePanel ctx={ctx} request={toneRequest} onRequestHandled={() => setToneRequest(null)} />}
            {ctx && tab === "humanize" && <HumanizePanel ctx={ctx} />}
            {ctx && tab === "translate" && <TranslatePanel ctx={ctx} />}
            {ctx && tab === "write" && <WritePanel ctx={ctx} />}
          </div>
        </aside>
      </div>
    </div>
  );
}
