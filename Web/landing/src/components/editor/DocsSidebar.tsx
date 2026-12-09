"use client";

// ============================================
// DocsSidebar — the user's documents (also written in the Android app), newest first.
// ============================================

import React, { useState } from "react";
import { FilePlus2, FileText, Search, Trash2, X } from "lucide-react";
import type { DocumentSummary } from "@/lib/api-types";
import { useLocale, useT, type Locale } from "@/lib/i18n";
import { formatDate } from "@/lib/dates";
import { localDigits } from "@/lib/numbers";
import { isTibetan, shownTitle } from "./common";

function when(ms: number, locale: Locale): string {
  const d = new Date(ms);
  const now = new Date();
  // Tibetan: 24-hour time (no AM/PM) and Tibetan date words.
  if (d.toDateString() === now.toDateString())
    return locale === "bo" ? localDigits(locale, d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })) : d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (locale === "bo") return formatDate(d, "bo", d.getFullYear() !== now.getFullYear() ? "full" : "day");
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

export function DocsSidebar({
  docs,
  currentId,
  currentTitle,
  loaded,
  listError,
  onOpen,
  onCreate,
  onDelete,
  onClose,
}: {
  docs: DocumentSummary[];
  currentId: string | null;
  currentTitle: string;
  loaded: boolean;
  listError: boolean;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { locale } = useLocale();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? docs.filter((d) => d.title.toLowerCase().includes(q) || d.content?.toLowerCase().includes(q)) : docs;

  return (
    <nav className="yg-docs" aria-label={t("editor.docs.title")}>
      <div className="yg-docs-head">
        <b>{t("editor.docs.title")}</b>
        <button type="button" className="yg-iconbtn yg-docs-close" onClick={onClose} aria-label={t("editor.docs.hide")} title={t("editor.docs.hide")}>
          <X size={16} />
        </button>
      </div>
      <button type="button" className="yg-btn block yg-docs-new" onClick={onCreate}>
        <FilePlus2 size={15} aria-hidden /> {t("editor.docs.new")}
      </button>
      {docs.length > 5 && (
        <label className="yg-docs-search">
          <Search size={14} aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("editor.docs.search")} aria-label={t("editor.docs.search")} />
        </label>
      )}
      <div className="yg-docs-list">
        {currentId === null && (
          <div className="yg-doc-item active" aria-current="true">
            <FileText size={15} aria-hidden />
            <span className="yg-doc-text">
              <span className="yg-doc-title">{shownTitle(currentTitle, t("editor.untitled"))}</span>
              <span className="yg-doc-meta">{t("editor.docs.unsaved")}</span>
            </span>
          </div>
        )}
        {!loaded && <p className="yg-hint" style={{ padding: "8px 10px" }}>{t("plan.loading")}</p>}
        {listError && <p className="yg-hint" style={{ padding: "8px 10px" }}>{t("editor.docs.listError")}</p>}
        {loaded && !listError && docs.length === 0 && currentId !== null && <p className="yg-hint" style={{ padding: "8px 10px" }}>{t("editor.docs.empty")}</p>}
        {shown.map((d) => (
          <div key={d.id} className={`yg-doc-item${d.id === currentId ? " active" : ""}`}>
            <button type="button" className="yg-doc-open" aria-current={d.id === currentId ? "true" : undefined} onClick={() => onOpen(d.id)}>
              <FileText size={15} aria-hidden />
              <span className="yg-doc-text">
                <span className={`yg-doc-title${isTibetan(d.title) ? " yg-bo" : ""}`}>{shownTitle(d.title, t("editor.untitled"))}</span>
                <span className="yg-doc-meta">
                  {d.lastEdited ? when(d.lastEdited, locale) : ""}
                  {d.preview ? ` · ${d.preview.slice(0, 40)}` : ""}
                </span>
              </span>
            </button>
            <button
              type="button"
              className="yg-iconbtn yg-doc-del"
              aria-label={t("editor.docs.delete", { title: d.title })}
              title={t("editor.docs.deleteShort")}
              onClick={() => {
                if (window.confirm(t("editor.docs.confirmDelete", { title: shownTitle(d.title, t("editor.untitled")) }))) onDelete(d.id);
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
      <p className="yg-hint yg-docs-foot">{t("editor.docs.shared")}</p>
    </nav>
  );
}
