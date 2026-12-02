"use client";

// ============================================
// Profile → "Your dictionary": the user's personal dictionary (docs/engineering/PERSONAL-DICTIONARY-PLAN.md
// §3.4). Search, add a word by typing, remove (×), count n / the plan's limit, and why a word was refused.
// The list is kept by lib/dictionary-store.ts (this browser's copy, synced with the account).
// Words are rendered as React text only.
// ============================================

import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import { useLocale, type MessageKey } from "@/lib/i18n";
import { localNumber } from "@/lib/numbers";
import type { Dictionary, Rejected } from "@/lib/dictionary-store";
import { normalizeWord } from "../../../../../shared/basic-check/dictionary";

type Note = { kind: "refused"; word: string; problem: Rejected["problem"] } | { kind: "already"; word: string } | null;

/** Case and accents do not matter when searching. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function DictionarySection({ dictionary }: { dictionary: Dictionary }) {
  const { t, locale } = useLocale();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<Note>(null);
  const { words, pending, limit } = dictionary;
  const max = localNumber(locale, limit);

  const shown = useMemo(() => {
    const q = fold(query.trim());
    const list = q ? words.filter((w) => fold(w).includes(q)) : words;
    return [...list].sort((a, b) => a.localeCompare(b));
  }, [words, query]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const word = draft.trim();
    if (words.includes(normalizeWord(word))) {
      setNote({ kind: "already", word: normalizeWord(word) });
      return;
    }
    const rejected = dictionary.add([word]);
    if (rejected.length) {
      setNote({ kind: "refused", word: word.slice(0, 80), problem: rejected[0].problem });
      return;
    }
    setNote(null);
    setDraft("");
  };

  return (
    <section id="dictionary" aria-label={t("dictionary.title")}>
      <div className="pf-sh">
        <h2>{t("dictionary.title")}</h2>
        <span className="pf-status">
          {t("dictionary.count", { n: localNumber(locale, words.length), max })}
        </span>
      </div>
      <p className="pf-why">{t("dictionary.caption")}</p>
      <div className="pf-grid">
        <form className="pf-field" onSubmit={add}>
          <label htmlFor="pf-dict-add">{t("dictionary.addLabel")}</label>
          <div className="pf-row" style={{ flexWrap: "nowrap" }}>
            <input
              id="pf-dict-add"
              type="text"
              value={draft}
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
              placeholder={t("dictionary.addPlaceholder")}
              onChange={(e) => {
                setDraft(e.target.value);
                setNote(null);
              }}
            />
            <button type="submit" className="pf-btn pri">
              {t("dictionary.addButton")}
            </button>
          </div>
          {note && (
            <div className="pf-hint" role="alert">
              {note.kind === "already"
                ? t("dictionary.already", { word: note.word })
                : t("dictionary.notAdded", { word: note.word, problem: t(`dictionary.problem.${note.problem}` as MessageKey, { max }) })}
            </div>
          )}
        </form>
        <div className="pf-field">
          <label htmlFor="pf-dict-search">{t("dictionary.search")}</label>
          <input id="pf-dict-search" type="search" className="pf-search" value={query} autoComplete="off" spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>
      {pending > 0 && <p className="pf-hint">{t("dictionary.pending")}</p>}
      {words.length === 0 ? (
        <p className="pf-muted" style={{ marginTop: 12 }}>
          {t("dictionary.empty")}
        </p>
      ) : shown.length === 0 ? (
        <p className="pf-muted" style={{ marginTop: 12 }}>
          {t("dictionary.noMatch")}
        </p>
      ) : (
        <ul className="pf-words" aria-label={t("dictionary.title")}>
          {shown.map((w) => (
            <li key={w} className="pf-chip">
              <span lang={/[ༀ-࿿]/.test(w) ? "bo" : undefined}>{w}</span>
              <button type="button" aria-label={t("dictionary.remove", { word: w })} title={t("dictionary.remove", { word: w })} onClick={() => dictionary.remove([w])}>
                <X size={13} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
