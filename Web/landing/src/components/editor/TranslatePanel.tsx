"use client";

// ============================================
// Translate — 95 languages with search, recent and suggested; translates as soon as
// a language is picked.
// ============================================

import React, { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { apiClient, ApiError } from "@/lib/api-client";
import { findLanguage, LANGUAGES, searchLanguages, SUGGESTED_LANGUAGES, type Language } from "@/lib/languages";
import { countWords } from "@/lib/words";
import { insertAfterScope, replaceScope, type Scope } from "./doc-text";
import {
  CopyButton,
  ErrorNote,
  isTibetan,
  scopeLimit,
  scopeStillValid,
  ScopeNote,
  Skeleton,
  toApiError,
  type PanelContext,
} from "./common";

const AUTO = "auto";
const RECENT_KEY = "yigly.recentLanguages";

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((c) => typeof c === "string" && findLanguage(c)) : [];
  } catch {
    return [];
  }
}

function nameOf(code: string): string {
  return code === AUTO ? "Detect language" : findLanguage(code)?.name ?? code;
}

function LanguagePicker({
  side,
  value,
  recent,
  onPick,
  onClose,
}: {
  side: "from" | "to";
  value: string;
  recent: string[];
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [kb, setKb] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  const sections = useMemo(() => {
    if (query.trim()) return [{ title: "", items: searchLanguages(query) }];
    const pick = (codes: string[]) => codes.map((c) => findLanguage(c)).filter(Boolean) as Language[];
    return [
      ...(recent.length ? [{ title: "Recent", items: pick(recent) }] : []),
      { title: "Suggested", items: pick(SUGGESTED_LANGUAGES) },
      { title: "All languages", items: LANGUAGES },
    ];
  }, [query, recent]);

  const flat = sections.flatMap((s) => s.items);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setKb((k) => Math.min(k + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setKb((k) => Math.max(k - 1, 0));
    } else if (e.key === "Enter" && flat[kb]) {
      e.preventDefault();
      onPick(flat[kb].code);
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  let index = -1;
  return (
    <div className="yg-picker">
      <input
        ref={input}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setKb(0);
        }}
        onKeyDown={onKey}
        placeholder={`Search ${LANGUAGES.length} languages…`}
        aria-label={side === "from" ? "Search the language to translate from" : "Search the language to translate to"}
        autoComplete="off"
      />
      <div className="yg-plist" role="listbox">
        {side === "from" && !query.trim() && (
          <button type="button" role="option" aria-selected={value === AUTO} className="yg-opt" onClick={() => onPick(AUTO)}>
            Detect language
          </button>
        )}
        {flat.length === 0 && <p className="yg-hint" style={{ padding: 8 }}>No match. Try the English name, e.g. “Tibetan”.</p>}
        {sections.map((s) => (
          <React.Fragment key={s.title || "results"}>
            {s.title && <h6>{s.title}</h6>}
            {s.items.map((l) => {
              index++;
              const i = index;
              return (
                <button
                  key={`${s.title}-${l.code}`}
                  type="button"
                  role="option"
                  aria-selected={value === l.code}
                  className={`yg-opt${kb === i && query.trim() ? " kb" : ""}`}
                  onClick={() => onPick(l.code)}
                >
                  <span>{l.name}</span>
                  {l.nativeName !== l.name && <small className={isTibetan(l.nativeName) ? "yg-bo" : undefined}>{l.nativeName}</small>}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

interface Result {
  scope: Scope;
  text: string;
  detected: string;
}

export function TranslatePanel({ ctx }: { ctx: PanelContext }) {
  const { editor, scope, maxChars, planLabel } = ctx;
  const [from, setFrom] = useState<string>(AUTO);
  const [to, setTo] = useState<string>(() => (isTibetan(scope.text) ? "english" : "tibetan"));
  const [picking, setPicking] = useState<"from" | "to" | null>(null);
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const cache = useRef(new Map<string, Result>());
  const limit = scopeLimit(maxChars);
  const tooLong = scope.text.length > limit;

  const key = `${from}\u0000${to}\u0000${scope.text}`;
  const result = cache.current.get(key);

  const translate = async (src: string, dst: string) => {
    if (!scope.text || tooLong || loading) return;
    const k = `${src}\u0000${dst}\u0000${scope.text}`;
    if (cache.current.has(k)) return;
    const asked = scope;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.translate({ text: asked.text, sourceLang: src, targetLang: dst });
      ctx.onCharged(countWords(asked.text).billable);
      cache.current.set(k, { scope: asked, text: res.translated_text ?? "", detected: res.source_language ?? src });
      ctx.onRunFinished();
    } catch (e) {
      setError(toApiError(e));
    } finally {
      setLoading(false);
    }
  };

  const pick = (code: string) => {
    const side = picking;
    setPicking(null);
    if (side === "from") {
      setFrom(code);
      translate(code, to);
    } else {
      setTo(code);
      const next = [code, ...recent.filter((c) => c !== code)].slice(0, 4);
      setRecent(next);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* not saved; fine */
      }
      translate(from, code);
    }
  };

  const swap = () => {
    if (from === AUTO) return;
    setFrom(to);
    setTo(from);
    translate(to, from);
  };

  const applyIfValid = (fn: () => void) => {
    if (!result) return;
    if (!scopeStillValid(editor, result.scope)) {
      toast.error("Your text changed since this was translated. Translate again.");
      return;
    }
    fn();
  };

  return (
    <div>
      <div className="yg-langs">
        <button type="button" className="yg-lang" aria-expanded={picking === "from"} onClick={() => setPicking(picking === "from" ? null : "from")}>
          <span>{nameOf(from)}</span>
          <span aria-hidden>▾</span>
        </button>
        <button type="button" className="yg-iconbtn" onClick={swap} disabled={from === AUTO} title={from === AUTO ? "Pick a source language to swap" : "Swap languages"} aria-label="Swap languages">
          ⇄
        </button>
        <button type="button" className="yg-lang" aria-expanded={picking === "to"} onClick={() => setPicking(picking === "to" ? null : "to")}>
          <span>{nameOf(to)}</span>
          <span aria-hidden>▾</span>
        </button>
      </div>
      {picking && (
        <LanguagePicker side={picking} value={picking === "from" ? from : to} recent={recent} onPick={pick} onClose={() => setPicking(null)} />
      )}
      <ScopeNote scope={scope} limit={limit} planLabel={planLabel} verb="translates" />
      <ErrorNote error={error} />
      {loading && <Skeleton lines={3} />}
      {!loading && !result && scope.text && !tooLong && (
        <button type="button" className="yg-btn pri block" onClick={() => translate(from, to)}>
          Translate to {nameOf(to)}
        </button>
      )}
      {result && (
        <div className="yg-result">
          {from === AUTO && result.detected && result.detected !== AUTO && (
            <p className="yg-hint" style={{ marginBottom: 6 }}>
              From {nameOf(result.detected.toLowerCase())}
            </p>
          )}
          <p className={isTibetan(result.text) ? "bo" : undefined}>{result.text}</p>
          <div className="yg-row">
            <button type="button" className="yg-btn pri" onClick={() => applyIfValid(() => replaceScope(editor, result.scope, result.text))}>
              Replace
            </button>
            <button type="button" className="yg-btn" onClick={() => applyIfValid(() => insertAfterScope(editor, result.scope, result.text))}>
              Insert below
            </button>
            <CopyButton text={result.text} />
          </div>
        </div>
      )}
    </div>
  );
}
