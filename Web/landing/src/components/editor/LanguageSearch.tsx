"use client";

// A search box over every translation language with a short scrollable list under it. Used by the
// selection popup's Translate tab; the sidebar's TranslatePanel has its own fuller picker (recent,
// from/to) and the same list and CSS classes (.yg-opt).

import React, { useMemo, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { LANGUAGES, searchLanguages } from "@/lib/languages";
import { isTibetan } from "./common";

export function LanguageSearch({ value, label, onPick }: { value: string; label: string; onPick: (code: string) => void }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => searchLanguages(query), [query]);

  const choose = (code: string) => {
    setOpen(false);
    setQuery("");
    input.current?.blur();
    onPick(code);
  };

  return (
    <div className="yg-langsearch">
      <input
        ref={input}
        type="search"
        value={query}
        placeholder={t("editor.lang.search", { n: LANGUAGES.length })}
        aria-label={label}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && matches[0]) {
            e.preventDefault();
            choose(matches[0].code);
          }
        }}
      />
      {open && (
        <div className="yg-plist yg-langsearch-list" role="listbox" aria-label={label}>
          {matches.length === 0 && <p className="yg-hint" style={{ padding: 8 }}>{t("editor.lang.noMatch")}</p>}
          {matches.map((l) => (
            <button key={l.code} type="button" role="option" aria-selected={value === l.code} className="yg-opt" onClick={() => choose(l.code)}>
              <span>{l.name}</span>
              {l.nativeName !== l.name && (
                <small className={isTibetan(l.nativeName) ? "yg-bo" : undefined} dir={l.rtl ? "rtl" : undefined}>
                  {l.nativeName}
                </small>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
